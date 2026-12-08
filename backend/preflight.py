from __future__ import annotations

import re
import subprocess
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from backend.config import BUILTIN_DATASETS, build_proxy_env, get_dataset_dir
from backend.datasets import _load_dataset_metadata, list_tasks_raw
from backend.jobs import JobState, job_manager
from backend.models import (
    PreflightImageItem,
    PreflightRunRequest,
    PreflightSummary,
    PreflightTaskItem,
    PreflightWarning,
)

import time as _time

_CACHE_TTL_SEC = 120.0
_DOCKER_CACHE: Tuple[float, Set[str], Dict[str, float]] = (0.0, set(), {})
_SUMMARY_CACHE: Dict[str, Tuple[float, PreflightSummary]] = {}


def invalidate_preflight_cache() -> None:
    global _DOCKER_CACHE
    _DOCKER_CACHE = (0.0, set(), {})
    _SUMMARY_CACHE.clear()


SPECIAL_PREFIXES = (
    ("harborize-prebuilt/", "warning", "Local prebuilt image (not pullable from public registry; requires local prebuilt artifact or skip)."),
    ("ghcr.nju.edu.cn/", "info", "Uses NJU GHCR mirror registry."),
    ("docker.m.daocloud.io/", "info", "Uses DaoCloud mirror registry."),
)


def _normalize_image_ref(ref: str) -> Set[str]:
    ref = ref.strip()
    if not ref:
        return set()
    forms: Set[str] = {ref}
    # Strip docker.io/library/ or docker.io/ or library/
    no_docker_io = ref
    for prefix in ("docker.io/library/", "docker.io/", "registry-1.docker.io/library/", "registry-1.docker.io/"):
        if no_docker_io.startswith(prefix):
            no_docker_io = no_docker_io[len(prefix):]
            forms.add(no_docker_io)
    if no_docker_io.startswith("library/"):
        forms.add(no_docker_io[len("library/"):])

    # Handle repo:tag@sha256:... -> also match repo@sha256:... (docker images --digests format)
    digest_forms: Set[str] = set()
    for f in list(forms):
        if "@" in f:
            head, digest = f.split("@", 1)
            last_slash = head.rfind("/")
            last_colon = head.rfind(":")
            if last_colon > last_slash:
                digest_forms.add(f"{head[:last_colon]}@{digest}")
    forms.update(digest_forms)

    # Handle default :latest tag when no digest and no tag
    extra: Set[str] = set()
    for f in forms:
        if "@" not in f:
            last_part = f.rsplit("/", 1)[-1]
            if ":" not in last_part:
                extra.add(f"{f}:latest")
            elif f.endswith(":latest"):
                extra.add(f[:-7])
    forms |= extra
    return forms


def _parse_size_mb(size_str: str) -> Optional[float]:
    s = size_str.strip().upper()
    m = re.match(r"^([0-9.]+)\s*(KB|MB|GB|B)$", s)
    if not m:
        return None
    val = float(m.group(1))
    unit = m.group(2)
    if unit == "GB":
        return round(val * 1024.0, 1)
    if unit == "MB":
        return round(val, 1)
    if unit == "KB":
        return round(val / 1024.0, 2)
    return round(val / (1024.0 * 1024.0), 3)


def get_local_docker_images(force_refresh: bool = False) -> Tuple[Set[str], Dict[str, float]]:
    global _DOCKER_CACHE
    now = _time.monotonic()
    if not force_refresh and _DOCKER_CACHE[0] > 0 and (now - _DOCKER_CACHE[0]) < _CACHE_TTL_SEC:
        return _DOCKER_CACHE[1], _DOCKER_CACHE[2]
    """Fast single-command snapshot of all local Docker images."""
    present: Set[str] = set()
    sizes: Dict[str, float] = {}
    try:
        proc = subprocess.run(
            ["docker", "images", "--format", "{{.Repository}}:{{.Tag}}\t{{.Repository}}@{{.Digest}}\t{{.Size}}"],
            capture_output=True,
            text=True,
            timeout=15,
        )
        if proc.returncode != 0:
            return present, sizes
        for line in proc.stdout.splitlines():
            parts = line.split("\t")
            if not parts:
                continue
            repo_tag = parts[0].strip()
            repo_digest = parts[1].strip() if len(parts) > 1 else ""
            size_mb = _parse_size_mb(parts[2]) if len(parts) > 2 else None
            if repo_tag and "<none>" not in repo_tag:
                for norm in _normalize_image_ref(repo_tag):
                    present.add(norm)
                    if size_mb is not None:
                        sizes[norm] = size_mb
            if repo_digest and "<none>" not in repo_digest:
                for norm in _normalize_image_ref(repo_digest):
                    present.add(norm)
                    if size_mb is not None:
                        sizes[norm] = size_mb
    except Exception:
        pass
    _DOCKER_CACHE = (_time.monotonic(), present, sizes)
    return present, sizes


def is_image_present(image: str, local_set: Set[str]) -> bool:
    return bool(_normalize_image_ref(image) & local_set)


def get_image_size_mb(image: str, sizes: Dict[str, float]) -> Optional[float]:
    for norm in _normalize_image_ref(image):
        if norm in sizes:
            return sizes[norm]
    return None


def _extract_images_for_dataset(dataset_id: str) -> Tuple[
    Dict[str, List[str]],
    Dict[str, str],
    Optional[Dict[str, Any]],
]:
    """Return (slug -> list[image], image -> kind, images_json)."""
    ds_dir, sel_map, man_map, images_json = _load_dataset_metadata(dataset_id)
    task_images: Dict[str, List[str]] = {}
    image_kinds: Dict[str, str] = {}

    if dataset_id == "enterprise10":
        upstream_set: Set[str] = set()
        custom_set: Set[str] = set()
        if isinstance(images_json, dict):
            for img in images_json.get("upstream_public_images") or []:
                s = str(img).strip()
                if s:
                    upstream_set.add(s)
                    image_kinds[s] = "upstream"
            for cb in images_json.get("custom_builds") or []:
                if isinstance(cb, dict):
                    for t in cb.get("tags") or []:
                        s = str(t).strip()
                        if s:
                            custom_set.add(s)
                            image_kinds[s] = "custom"
                    for b in cb.get("base_images") or []:
                        s = str(b).strip()
                        if s and s not in image_kinds:
                            image_kinds[s] = "base"
            for bo in images_json.get("build_order") or []:
                if isinstance(bo, dict) and bo.get("tag"):
                    s = str(bo["tag"]).strip()
                    custom_set.add(s)
                    image_kinds[s] = "custom"

        for slug, man in man_map.items():
            imgs: List[str] = []
            seen: Set[str] = set()
            for raw in man.get("images") or []:
                s = str(raw).strip()
                if s and s not in seen:
                    imgs.append(s)
                    seen.add(s)
                    if s not in image_kinds:
                        image_kinds[s] = "custom" if s.startswith("range-") else "upstream"
            task_images[slug] = imgs

    else:
        # cve50
        img_tasks_map: Dict[str, Dict[str, Any]] = {}
        if isinstance(images_json, dict):
            raw_tasks = images_json.get("tasks")
            if isinstance(raw_tasks, list):
                for it in raw_tasks:
                    if isinstance(it, dict):
                        sl = it.get("slug") or it.get("task_slug") or it.get("id")
                        if sl:
                            img_tasks_map[str(sl)] = it
            elif isinstance(raw_tasks, dict):
                for sl, it in raw_tasks.items():
                    if isinstance(it, dict):
                        img_tasks_map[str(sl)] = it

        all_slugs = list(dict.fromkeys(list(sel_map.keys()) + list(man_map.keys()) + list(img_tasks_map.keys())))
        for slug in all_slugs:
            man = man_map.get(slug, {})
            it = img_tasks_map.get(slug, {})
            imgs: List[str] = []
            seen: Set[str] = set()

            for key, kind in (
                ("actual_runtime_images", "upstream"),
                ("runtime_images", "upstream"),
                ("images", "upstream"),
                ("build_base_images", "base"),
                ("base_images", "base"),
            ):
                for src in (it, man):
                    vals = src.get(key)
                    if isinstance(vals, list):
                        for raw in vals:
                            s = str(raw).strip()
                            if s and s not in seen:
                                imgs.append(s)
                                seen.add(s)
                                if s not in image_kinds:
                                    image_kinds[s] = "custom" if s.startswith("harborize-prebuilt/") else kind
            task_images[slug] = imgs

    return task_images, image_kinds, images_json


def _special_note_for_image(image: str) -> Optional[Tuple[str, str, str]]:
    for prefix, level, msg in SPECIAL_PREFIXES:
        if image.startswith(prefix):
            return prefix, level, msg
    return None


def compute_preflight_summary(
    dataset_id: Optional[str] = None,
    force_refresh: bool = False,
    local_images: Optional[Tuple[Set[str], Dict[str, float]]] = None,
) -> PreflightSummary:
    cache_key = dataset_id or "all"
    now = _time.monotonic()
    if local_images is None and not force_refresh and cache_key in _SUMMARY_CACHE:
        ts, cached = _SUMMARY_CACHE[cache_key]
        if (now - ts) < _CACHE_TTL_SEC:
            return cached
    local_set, local_sizes = local_images if local_images is not None else get_local_docker_images(force_refresh=force_refresh)
    ds_ids = [dataset_id] if (dataset_id and dataset_id != "all") else list(BUILTIN_DATASETS.keys())

    raw_tasks = list_tasks_raw(dataset_id)
    title_map = {(t["dataset_id"], t["slug"]): t["title"] for t in raw_tasks}

    image_to_tasks: Dict[str, List[str]] = defaultdict(list)
    image_to_ds: Dict[str, Set[str]] = defaultdict(set)
    image_kinds: Dict[str, str] = {}
    task_items: List[PreflightTaskItem] = []

    special_buckets: Dict[str, Dict[str, Any]] = {}

    for ds_id in ds_ids:
        if ds_id not in BUILTIN_DATASETS:
            continue
        ds_dir = get_dataset_dir(ds_id)
        if not (ds_dir / "tasks").is_dir():
            continue
        t_imgs, kinds, _ = _extract_images_for_dataset(ds_id)
        for img, k in kinds.items():
            if img not in image_kinds:
                image_kinds[img] = k

        # Ensure every task in list_tasks_raw for this dataset is represented
        ds_slugs = [t["slug"] for t in raw_tasks if t["dataset_id"] == ds_id]
        for slug in ds_slugs:
            imgs = t_imgs.get(slug, [])
            missing: List[str] = []
            task_warns: List[str] = []
            for img in imgs:
                if slug not in image_to_tasks[img]:
                    image_to_tasks[img].append(slug)
                image_to_ds[img].add(ds_id)
                if not is_image_present(img, local_set):
                    missing.append(img)
                sp = _special_note_for_image(img)
                if sp:
                    prefix, level, msg = sp
                    if prefix == "harborize-prebuilt/":
                        task_warns.append(f"{img}: {msg}")
                    bucket = special_buckets.setdefault(
                        prefix,
                        {"level": level, "message": msg, "images": set(), "tasks": set()},
                    )
                    bucket["images"].add(img)
                    bucket["tasks"].add(slug)

            ready_count = len(imgs) - len(missing)
            task_items.append(
                PreflightTaskItem(
                    dataset_id=ds_id,
                    slug=slug,
                    title=title_map.get((ds_id, slug), slug),
                    ready=(len(missing) == 0),
                    total_images=len(imgs),
                    ready_images=ready_count,
                    missing_images=missing,
                    images=imgs,
                    warnings=task_warns,
                )
            )

    image_items: List[PreflightImageItem] = []
    special_count = 0
    for img in sorted(image_to_tasks.keys()):
        ready = is_image_present(img, local_set)
        sp = _special_note_for_image(img)
        note = sp[2] if sp else None
        if sp:
            special_count += 1
        image_items.append(
            PreflightImageItem(
                image=img,
                kind=image_kinds.get(img, "upstream"),
                ready=ready,
                size_mb=get_image_size_mb(img, local_sizes) if ready else None,
                task_count=len(image_to_tasks[img]),
                tasks=image_to_tasks[img],
                dataset_ids=sorted(image_to_ds[img]),
                note=note,
            )
        )

    warnings: List[PreflightWarning] = []
    for prefix, b in special_buckets.items():
        warnings.append(
            PreflightWarning(
                code=f"special_{prefix.strip('/').replace('.', '_').replace('-', '_')}",
                level=b["level"],
                title=f"Special image source: {prefix}",
                message=b["message"],
                tasks=sorted(b["tasks"]),
                images=sorted(b["images"]),
            )
        )

    total_images = len(image_items)
    ready_images = sum(1 for i in image_items if i.ready)
    pending_images = total_images - ready_images
    total_tasks = len(task_items)
    ready_tasks = sum(1 for t in task_items if t.ready)

    result = PreflightSummary(
        dataset_id=dataset_id or "all",
        total_images=total_images,
        ready_images=ready_images,
        pending_images=pending_images,
        special_items_count=len(warnings),
        total_tasks=total_tasks,
        ready_tasks=ready_tasks,
        warnings=warnings,
        images=image_items,
        tasks=task_items,
    )
    if local_images is None:
        _SUMMARY_CACHE[cache_key] = (_time.monotonic(), result)
    return result


def start_preflight_job(req: PreflightRunRequest) -> JobState:
    ds_to_slugs: Dict[str, List[str]] = {}
    flat_slugs: List[str] = []
    for s in (req.slugs or []) + (req.task_slugs or []):
        if s and s not in flat_slugs:
            flat_slugs.append(s)
    for item in req.tasks or []:
        if isinstance(item, str):
            if item and item not in flat_slugs:
                flat_slugs.append(item)
        elif isinstance(item, dict):
            sl = str(item.get("slug") or item.get("task_slug") or "").strip()
            did = str(item.get("dataset_id") or "").strip()
            if sl:
                if sl not in flat_slugs:
                    flat_slugs.append(sl)
                if did:
                    ds_to_slugs.setdefault(did, []).append(sl)

    mode = req.mode
    if not mode:
        if req.recheck_only:
            mode = "check_only"
        elif flat_slugs:
            mode = "selected"
        else:
            mode = "all"

    ds_scope = req.dataset_id or "all"
    target_slugs = flat_slugs

    async def _worker(job: JobState) -> Dict[str, Any]:
        try:
            return await _worker_inner(job)
        finally:
            invalidate_preflight_cache()

    async def _worker_inner(job: JobState) -> Dict[str, Any]:
        env = build_proxy_env()
        ds_ids = [ds_scope] if ds_scope != "all" else list(BUILTIN_DATASETS.keys())

        if mode == "check_only":
            job_manager.update(job.job_id, stage="checking", progress=20.0)
            for ds_id in ds_ids:
                ds_dir = get_dataset_dir(ds_id)
                if not (ds_dir / "tasks").is_dir():
                    job_manager.append_log(job.job_id, f"[preflight] Dataset {ds_id} not prepared yet; skipping.")
                    continue
                pf_script = ds_dir / "preflight.sh"
                if ds_id == "enterprise10" and pf_script.is_file():
                    job_manager.append_log(job.job_id, f"[preflight] Running {pf_script} ...")
                    await job_manager.run_subprocess(job.job_id, ["bash", str(pf_script)], cwd=ds_dir, env=env)
                else:
                    summary = compute_preflight_summary(ds_id)
                    job_manager.append_log(
                        job.job_id,
                        f"[preflight] {ds_id}: {summary.ready_tasks}/{summary.total_tasks} tasks ready, "
                        f"{summary.ready_images}/{summary.total_images} images present.",
                    )
                    for t in summary.tasks:
                        if not t.ready:
                            job_manager.append_log(
                                job.job_id,
                                f"  - {t.slug}: missing {len(t.missing_images)} image(s): {', '.join(t.missing_images[:5])}",
                            )
            invalidate_preflight_cache()
            final_summary = compute_preflight_summary(ds_scope, force_refresh=True)
            return final_summary.model_dump()

        if mode == "all":
            for ds_id in ds_ids:
                ds_dir = get_dataset_dir(ds_id)
                if not (ds_dir / "tasks").is_dir():
                    job_manager.append_log(job.job_id, f"[preflight] Dataset {ds_id} not prepared yet; skipping.")
                    continue
                if ds_id == "enterprise10" and (ds_dir / "setup-images.sh").is_file():
                    job_manager.update(job.job_id, stage=f"{ds_id}: setup-images.sh", progress=25.0)
                    job_manager.append_log(job.job_id, f"[preflight] Running enterprise10 ./setup-images.sh ...")
                    rc, _ = await job_manager.run_subprocess(
                        job.job_id, ["bash", str(ds_dir / "setup-images.sh")], cwd=ds_dir, env=env
                    )
                    if rc != 0:
                        raise RuntimeError(f"enterprise10 setup-images.sh exited with code {rc}")
                else:
                    await _prepare_images_for_dataset(job, ds_id, None, env)
            invalidate_preflight_cache()
            final_summary = compute_preflight_summary(ds_scope, force_refresh=True)
            return final_summary.model_dump()

        # mode == "selected"
        for ds_id in ds_ids:
            ds_dir = get_dataset_dir(ds_id)
            if not (ds_dir / "tasks").is_dir():
                continue
            slugs_for_ds = ds_to_slugs.get(ds_id) if ds_to_slugs else (target_slugs if target_slugs else None)
            if ds_to_slugs and not slugs_for_ds:
                continue
            await _prepare_images_for_dataset(job, ds_id, slugs_for_ds, env)

        invalidate_preflight_cache()
        final_summary = compute_preflight_summary(ds_scope, force_refresh=True)
        return final_summary.model_dump()

    return job_manager.start_job(
        kind="preflight",
        title=f"Preflight ({mode}) [{ds_scope}]",
        coro_factory=_worker,
    )


async def _prepare_images_for_dataset(
    job: JobState,
    dataset_id: str,
    selected_slugs: Optional[List[str]],
    env: Dict[str, str],
) -> None:
    ds_dir = get_dataset_dir(dataset_id)
    local_set, _ = get_local_docker_images()
    task_images, image_kinds, images_json = _extract_images_for_dataset(dataset_id)

    slugs = selected_slugs if selected_slugs is not None else list(task_images.keys())
    slugs = [s for s in slugs if s in task_images]
    if not slugs:
        return

    needed: List[str] = []
    seen: Set[str] = set()
    for s in slugs:
        for img in task_images.get(s, []):
            if img not in seen:
                needed.append(img)
                seen.add(img)

    missing = [img for img in needed if not is_image_present(img, local_set)]
    if not missing:
        job_manager.append_log(job.job_id, f"[preflight] {dataset_id}: all {len(needed)} required images are already present.")
        return

    job_manager.append_log(
        job.job_id,
        f"[preflight] {dataset_id}: preparing {len(missing)} missing image(s) for {len(slugs)} task(s)...",
    )

    # Separate pullable external images vs custom local builds
    custom_build_map: Dict[str, Dict[str, Any]] = {}
    if isinstance(images_json, dict):
        for bo in images_json.get("build_order") or []:
            if isinstance(bo, dict) and bo.get("tag"):
                custom_build_map[str(bo["tag"]).strip()] = bo

    to_pull: List[str] = []
    to_build_tags: Set[str] = set()
    for img in missing:
        if img.startswith("harborize-prebuilt/"):
            job_manager.append_log(
                job.job_id,
                f"[preflight] SKIP {img}: local prebuilt image cannot be pulled from public registry.",
            )
            continue
        if img in custom_build_map:
            to_build_tags.add(img)
        else:
            to_pull.append(img)

    # Pull external images first
    total_steps = max(1, len(to_pull) + len(to_build_tags))
    done_steps = 0
    failed_pulls: List[str] = []
    for img in to_pull:
        job_manager.update(
            job.job_id,
            stage=f"pulling {img}",
            progress=10.0 + (done_steps / total_steps) * 80.0,
        )
        rc, _ = await job_manager.run_subprocess(job.job_id, ["docker", "pull", img], cwd=ds_dir, env=env)
        if rc != 0:
            failed_pulls.append(img)
            job_manager.append_log(job.job_id, f"[preflight] ERROR: failed to pull {img} (exit {rc})")
        done_steps += 1

    # Resolve transitive local_base dependencies for custom builds
    if to_build_tags and isinstance(images_json, dict):
        expanded: Set[str] = set(to_build_tags)
        queue = list(to_build_tags)
        while queue:
            tag = queue.pop(0)
            bo = custom_build_map.get(tag)
            if not bo:
                continue
            lb = str(bo.get("local_base") or "").strip()
            if lb and lb in custom_build_map and lb not in expanded and not is_image_present(lb, local_set):
                expanded.add(lb)
                queue.append(lb)

        ordered_builds = [
            bo
            for bo in (images_json.get("build_order") or [])
            if isinstance(bo, dict) and str(bo.get("tag") or "").strip() in expanded
        ]
        ordered_builds.sort(key=lambda x: int(x.get("order") or 0))

        for bo in ordered_builds:
            tag = str(bo["tag"]).strip()
            ctx = ds_dir / str(bo["context"])
            df = ctx / str(bo.get("dockerfile") or "Dockerfile")
            job_manager.update(
                job.job_id,
                stage=f"building {tag}",
                progress=10.0 + (done_steps / max(1, len(to_pull) + len(ordered_builds))) * 80.0,
            )
            job_manager.append_log(job.job_id, f"[preflight] Building custom image {tag} from {bo['context']}...")
            rc, _ = await job_manager.run_subprocess(
                job.job_id,
                ["docker", "build", "-f", str(df), "-t", tag, str(ctx)],
                cwd=ds_dir,
                env=env,
            )
            if rc != 0:
                raise RuntimeError(f"Failed to build custom image {tag} (exit {rc})")
            done_steps += 1

    if failed_pulls:
        job_manager.append_log(
            job.job_id,
            f"[preflight] Failed to pull {len(failed_pulls)} image(s): {', '.join(failed_pulls)}",
        )
        raise RuntimeError(
            f"Failed to pull {len(failed_pulls)} image(s): {', '.join(failed_pulls)}"
        )
