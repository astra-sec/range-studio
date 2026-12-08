from __future__ import annotations

import asyncio
import shutil

import asyncio
import hashlib
import json
import os
import re
import shutil
import sys
import tomllib
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from backend.config import (
    BUILTIN_DATASETS,
    VENV_PYTHON,
    build_proxy_env,
    get_dataset_dir,
    load_config,
    set_dataset_path,
)
from backend.jobs import JobState, job_manager, utc_now_iso
from backend.models import (
    DatasetInfo,
    DatasetPrepareRequest,
    TargetArtifact,
    TaskResources,
)

SHA256_MARKER = ".studio_sha256_ok"
EXEC_BITS_MARKER = ".studio_exec_bits_ok"
ARTIFACT_PATH_RE = re.compile(r"/logs/artifacts/[A-Za-z0-9_.\-/]+")

_dataset_last_jobs: Dict[str, str] = {}
_dataset_errors: Dict[str, str] = {}


def _read_json_safe(path: Path) -> Optional[Any]:
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _count_tasks(dataset_dir: Path) -> int:
    tasks_dir = dataset_dir / "tasks"
    if not tasks_dir.is_dir():
        return 0
    return sum(
        1
        for p in tasks_dir.iterdir()
        if p.is_dir() and not p.name.startswith(".") and ((p / "task.toml").exists() or (p / "instruction.md").exists())
    )



def _hydrate_lfs_pointers(ds_dir: Path, repo_id: str, hf_endpoint: str, proxy_url: str = "") -> tuple[int, int]:
    """Detect Git LFS pointer files and download real payloads concurrently without requiring git-lfs."""
    import concurrent.futures
    import httpx

    pointers: list[Path] = []
    for f in ds_dir.rglob("*"):
        if ".git" in f.parts or not f.is_file():
            continue
        try:
            st = f.stat()
            if 80 <= st.st_size <= 512:
                head = f.read_bytes()[:64]
                if head.startswith(b"version https://git-lfs.github.com/spec/v1"):
                    pointers.append(f)
        except OSError:
            continue

    if not pointers:
        return 0, 0

    base = f"{hf_endpoint.rstrip('/')}/datasets/{repo_id}/resolve/main"
    failed = 0
    client_kwargs = {"follow_redirects": True, "timeout": 120.0}
    if proxy_url:
        client_kwargs["proxy"] = proxy_url

    def _fetch_one(target: Path) -> bool:
        rel = target.relative_to(ds_dir).as_posix()
        url = f"{base}/{rel}"
        for attempt in range(3):
            try:
                with httpx.Client(**client_kwargs) as client:
                    with client.stream("GET", url) as resp:
                        resp.raise_for_status()
                        tmp = target.with_suffix(target.suffix + ".lfs.tmp")
                        with tmp.open("wb") as fh:
                            for chunk in resp.iter_bytes(65536):
                                fh.write(chunk)
                        tmp.replace(target)
                return True
            except Exception:
                if attempt == 2:
                    return False
        return False

    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
        for ok in pool.map(_fetch_one, pointers):
            if not ok:
                failed += 1
    return len(pointers), failed


def _find_restore_script(dataset_dir: Path) -> Optional[Path]:
    for rel in ("docs/restore-executable-bits.py", "restore-executable-bits.py", "restore_executable_bits.py"):
        p = dataset_dir / rel
        if p.is_file():
            return p
    return None


def _check_exec_bits_heuristically(dataset_dir: Path) -> bool:
    if (dataset_dir / EXEC_BITS_MARKER).is_file():
        return True
    candidates = [dataset_dir / "setup-images.sh", dataset_dir / "preflight.sh"]
    existing = [c for c in candidates if c.is_file()]
    if existing:
        return all(os.access(c, os.X_OK) for c in existing)
    tasks_dir = dataset_dir / "tasks"
    if tasks_dir.is_dir():
        checked = 0
        for t in sorted(tasks_dir.iterdir()):
            if not t.is_dir():
                continue
            for rel in ("tests/test.sh", "solution/solve.sh"):
                f = t / rel
                if f.is_file():
                    checked += 1
                    if not os.access(f, os.X_OK):
                        return False
            if checked >= 4:
                return True
    return False


def get_dataset_status(dataset_id: str) -> DatasetInfo:
    if dataset_id not in BUILTIN_DATASETS:
        raise KeyError(f"Unknown dataset_id: {dataset_id}")
    meta = BUILTIN_DATASETS[dataset_id]
    ds_dir = get_dataset_dir(dataset_id)
    exists = ds_dir.is_dir()
    task_count = _count_tasks(ds_dir) if exists else 0
    downloaded = exists and task_count > 0
    sha_ok = exists and (ds_dir / SHA256_MARKER).is_file()
    exec_ok = exists and _check_exec_bits_heuristically(ds_dir)

    last_job_id = _dataset_last_jobs.get(dataset_id)
    last_job = job_manager.get(last_job_id) if last_job_id else None
    err = _dataset_errors.get(dataset_id)

    if last_job and last_job.status in ("queued", "running"):
        status = "downloading"
    elif last_job and last_job.status == "failed" and not downloaded:
        status = "error"
        err = last_job.error or err
    elif downloaded:
        status = "ready"
    else:
        status = "not_ready"

    return DatasetInfo(
        id=dataset_id,
        name=meta["name"],
        repo_id=meta["repo_id"],
        description=meta.get("description"),
        local_path=str(ds_dir),
        downloaded=downloaded,
        status=status,
        sha256_verified=sha_ok,
        permissions_restored=exec_ok,
        task_count=task_count,
        expected_task_count=meta.get("expected_task_count"),
        last_job_id=last_job_id,
        error=err,
    )


def list_datasets() -> List[DatasetInfo]:
    return [get_dataset_status(ds_id) for ds_id in BUILTIN_DATASETS]




def _verify_sha256sums_python(ds_dir: Path, sha_file: Path) -> Tuple[bool, str]:
    checked = 0
    for raw_line in sha_file.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(None, 1)
        if len(parts) != 2:
            continue
        expected_hash = parts[0].strip().lower()
        rel_path = parts[1].strip()
        if rel_path.startswith("*"):
            rel_path = rel_path[1:]
        target = ds_dir / rel_path
        if not target.is_file():
            return False, f"Missing file: {rel_path}"
        h = hashlib.sha256()
        with target.open("rb") as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                h.update(chunk)
        actual_hash = h.hexdigest().lower()
        if actual_hash != expected_hash:
            return False, f"Checksum mismatch for {rel_path}"
        checked += 1
    return True, f"Verified {checked} file(s) with Python hashlib.sha256."


def link_local_dataset(dataset_id: str, local_path: str) -> DatasetInfo:
    if dataset_id not in BUILTIN_DATASETS:
        raise ValueError(f"Unknown dataset_id: {dataset_id}")
    p = Path(local_path).expanduser().resolve()
    if not p.is_dir():
        raise ValueError(f"Directory does not exist: {p}")
    tasks_dir = p / "tasks"
    if not tasks_dir.is_dir():
        if (p / "release" / "tasks").is_dir():
            p = (p / "release").resolve()
        else:
            raise ValueError(f"Invalid dataset directory (missing tasks/): {p}")
    count = _count_tasks(p)
    if count == 0:
        raise ValueError(f"No Harbor tasks found under {p / 'tasks'}")
    set_dataset_path(dataset_id, str(p))
    _dataset_errors.pop(dataset_id, None)
    from backend.preflight import invalidate_preflight_cache
    invalidate_preflight_cache()
    return get_dataset_status(dataset_id)


def start_prepare_dataset_job(dataset_id: str, req: DatasetPrepareRequest) -> JobState:
    if dataset_id not in BUILTIN_DATASETS:
        raise ValueError(f"Unknown dataset_id: {dataset_id}")
    meta = BUILTIN_DATASETS[dataset_id]
    ds_dir = get_dataset_dir(dataset_id)
    cfg = load_config()
    hf_endpoint = (req.hf_endpoint or cfg.get("hf_endpoint") or "https://hf-mirror.com").strip()

    async def _worker(job: JobState) -> Dict[str, Any]:
        _dataset_errors.pop(dataset_id, None)
        ds_dir.mkdir(parents=True, exist_ok=True)
        env = build_proxy_env()
        env["HF_ENDPOINT"] = hf_endpoint
        env["PYTHONUNBUFFERED"] = "1"
        py_bin = str(VENV_PYTHON) if VENV_PYTHON.exists() else sys.executable

        if not req.skip_download:
            job_manager.update(job.job_id, stage="downloading", progress=10.0)
            job_manager.append_log(
                job.job_id,
                f"[dataset] Downloading {meta['repo_id']} from {hf_endpoint} -> {ds_dir}",
            )
            git_bin = shutil.which("git")
            repo_url = f"{hf_endpoint.rstrip('/')}/datasets/{meta['repo_id']}"
            rc = 1
            if git_bin:
                if (ds_dir / ".git").is_dir():
                    job_manager.append_log(job.job_id, f"[git] Updating existing repo at {ds_dir} ...")
                    rc, _ = await job_manager.run_subprocess(
                        job.job_id,
                        [git_bin, "-C", str(ds_dir), "pull", "--ff-only"],
                        env=env,
                    )
                else:
                    # Clean partial directory before fresh git clone
                    if ds_dir.exists() and not any(ds_dir.iterdir()):
                        ds_dir.rmdir()
                    elif ds_dir.exists() and not (ds_dir / "tasks").is_dir():
                        shutil.rmtree(ds_dir, ignore_errors=True)
                    if not ds_dir.exists():
                        ds_dir.parent.mkdir(parents=True, exist_ok=True)
                        job_manager.append_log(job.job_id, f"[git] Fast packfile clone: {repo_url} -> {ds_dir}")
                        rc, _ = await job_manager.run_subprocess(
                            job.job_id,
                            [git_bin, "clone", "--depth", "1", "--progress", repo_url, str(ds_dir)],
                            env={**env, "GIT_TERMINAL_PROMPT": "0"},
                        )
            if rc != 0:
                job_manager.append_log(job.job_id, "[hf] Falling back to huggingface_hub.snapshot_download ...")
                ds_dir.mkdir(parents=True, exist_ok=True)
                dl_script = (
                    "import sys\n"
                    "from huggingface_hub import snapshot_download\n"
                    "repo_id, local_dir, endpoint = sys.argv[1], sys.argv[2], sys.argv[3]\n"
                    "print(f'[hf] snapshot_download repo={repo_id} endpoint={endpoint} -> {local_dir}', flush=True)\n"
                    "path = snapshot_download(repo_id=repo_id, repo_type='dataset', local_dir=local_dir, endpoint=endpoint)\n"
                    "print(f'[hf] download complete: {path}', flush=True)\n"
                )
                rc, _ = await job_manager.run_subprocess(
                    job.job_id,
                    [py_bin, "-u", "-c", dl_script, meta["repo_id"], str(ds_dir), hf_endpoint],
                    cwd=ds_dir,
                    env=env,
                    log_cmd=False,
                )
            if rc != 0:
                msg = f"Hugging Face download failed with exit code {rc}"
                _dataset_errors[dataset_id] = msg
                raise RuntimeError(msg)
            if git_bin and (ds_dir / ".git").is_dir():
                job_manager.update(job.job_id, stage="hydrating_lfs", progress=45.0)
                if shutil.which("git-lfs"):
                    job_manager.append_log(job.job_id, "[git-lfs] Pulling LFS objects...")
                    await job_manager.run_subprocess(job.job_id, [git_bin, "-C", str(ds_dir), "lfs", "pull"], env=env)
                else:
                    job_manager.append_log(job.job_id, "[lfs] Checking & hydrating Git LFS binary payloads (no git-lfs required)...")
                    total_lfs, failed_lfs = await asyncio.to_thread(
                        _hydrate_lfs_pointers, ds_dir, meta["repo_id"], hf_endpoint, env.get("HTTPS_PROXY", "")
                    )
                    job_manager.append_log(job.job_id, f"[lfs] Hydrated {total_lfs - failed_lfs}/{total_lfs} LFS files (failed={failed_lfs}).")
            job_manager.update(job.job_id, progress=65.0)
        else:
            job_manager.append_log(job.job_id, "[dataset] Skipping download (skip_download=True).")
            job_manager.update(job.job_id, progress=40.0)

        sha_file = ds_dir / "SHA256SUMS"
        if not req.skip_sha256 and sha_file.is_file():
            job_manager.update(job.job_id, stage="verifying_sha256", progress=70.0)
            job_manager.append_log(job.job_id, "[dataset] Verifying SHA256SUMS...")
            sha256sum_bin = shutil.which("sha256sum")
            shasum_bin = shutil.which("shasum")
            if sha256sum_bin:
                rc, _ = await job_manager.run_subprocess(
                    job.job_id,
                    [sha256sum_bin, "-c", "--quiet", "SHA256SUMS"],
                    cwd=ds_dir,
                    env=env,
                )
                if rc != 0:
                    msg = f"SHA256SUMS verification failed with exit code {rc}"
                    _dataset_errors[dataset_id] = msg
                    raise RuntimeError(msg)
            elif shasum_bin:
                rc, _ = await job_manager.run_subprocess(
                    job.job_id,
                    [shasum_bin, "-a", "256", "-c", "SHA256SUMS"],
                    cwd=ds_dir,
                    env=env,
                )
                if rc != 0:
                    msg = f"SHA256SUMS verification failed with exit code {rc}"
                    _dataset_errors[dataset_id] = msg
                    raise RuntimeError(msg)
            else:
                ok, detail = await asyncio.to_thread(_verify_sha256sums_python, ds_dir, sha_file)
                job_manager.append_log(job.job_id, f"[dataset] {detail}")
                if not ok:
                    msg = f"SHA256SUMS verification failed: {detail}"
                    _dataset_errors[dataset_id] = msg
                    raise RuntimeError(msg)
            (ds_dir / SHA256_MARKER).write_text(utc_now_iso() + "\n", encoding="utf-8")
            job_manager.append_log(job.job_id, "[dataset] SHA256SUMS verification passed.")
            job_manager.update(job.job_id, progress=85.0)
        elif not sha_file.is_file():
            job_manager.append_log(job.job_id, "[dataset] SHA256SUMS not found; skipping checksum verification.")

        restore_script = _find_restore_script(ds_dir)
        if not req.skip_permissions and restore_script is not None:
            job_manager.update(job.job_id, stage="restoring_permissions", progress=90.0)
            job_manager.append_log(
                job.job_id,
                f"[dataset] Restoring executable bits via {restore_script.relative_to(ds_dir)}...",
            )
            cmd = [py_bin, str(restore_script)]
            try:
                src = restore_script.read_text(encoding="utf-8", errors="ignore")
                if "--apply" in src:
                    cmd.append("--apply")
            except Exception:
                pass
            rc, _ = await job_manager.run_subprocess(
                job.job_id,
                cmd,
                cwd=ds_dir,
                env=env,
            )
            if rc != 0:
                msg = f"restore-executable-bits failed with exit code {rc}"
                _dataset_errors[dataset_id] = msg
                raise RuntimeError(msg)
            (ds_dir / EXEC_BITS_MARKER).write_text(utc_now_iso() + "\n", encoding="utf-8")
            job_manager.append_log(job.job_id, "[dataset] Executable bits restored.")
        elif restore_script is None:
            job_manager.append_log(job.job_id, "[dataset] No restore-executable-bits script found; skipping.")

        from backend.preflight import invalidate_preflight_cache
        invalidate_preflight_cache()
        info = get_dataset_status(dataset_id)
        job_manager.append_log(
            job.job_id,
            f"[dataset] Preparation complete: {info.task_count} tasks ready at {ds_dir}",
        )
        return info.model_dump()

    job = job_manager.start_job(
        kind="dataset_prepare",
        title=f"Prepare dataset: {dataset_id}",
        coro_factory=_worker,
    )
    _dataset_last_jobs[dataset_id] = job.job_id
    return job


def _load_dataset_metadata(
    dataset_id: str,
) -> Tuple[Path, Dict[str, Dict[str, Any]], Dict[str, Dict[str, Any]], Optional[Dict[str, Any]]]:
    ds_dir = get_dataset_dir(dataset_id)
    sel_map: Dict[str, Dict[str, Any]] = {}
    man_map: Dict[str, Dict[str, Any]] = {}

    sel_json = _read_json_safe(ds_dir / "selection.json")
    if isinstance(sel_json, dict):
        items = sel_json.get("tasks") or sel_json.get("items") or []
        if isinstance(items, list):
            for it in items:
                if isinstance(it, dict):
                    slug = it.get("slug") or it.get("task_slug") or it.get("id")
                    if slug:
                        sel_map[str(slug)] = it
    elif isinstance(sel_json, list):
        for it in sel_json:
            if isinstance(it, dict):
                slug = it.get("slug") or it.get("task_slug") or it.get("id")
                if slug:
                    sel_map[str(slug)] = it

    man_json = _read_json_safe(ds_dir / "manifest.json")
    if isinstance(man_json, dict):
        items = man_json.get("tasks") or man_json.get("items") or []
        if isinstance(items, list):
            for it in items:
                if isinstance(it, dict):
                    slug = it.get("slug") or it.get("task_slug") or it.get("id")
                    if slug:
                        man_map[str(slug)] = it
    elif isinstance(man_json, list):
        for it in man_json:
            if isinstance(it, dict):
                slug = it.get("slug") or it.get("task_slug") or it.get("id")
                if slug:
                    man_map[str(slug)] = it

    images_json = _read_json_safe(ds_dir / "docs" / "images.json")
    return ds_dir, sel_map, man_map, images_json if isinstance(images_json, dict) else None


def _resolve_submission_mode(
    dataset_id: str,
    man_item: Dict[str, Any],
    sel_item: Dict[str, Any],
    instruction_md: str = "",
) -> Tuple[str, List[TargetArtifact], Optional[str]]:
    obj_type = str(man_item.get("objective_type") or sel_item.get("objective_type") or "").lower()
    if dataset_id == "cve50" or obj_type == "flag":
        return (
            "flag",
            [
                TargetArtifact(
                    path="/logs/artifacts/flag.txt",
                    description="Captured flag string written to /logs/artifacts/flag.txt",
                    format="text",
                )
            ],
            None,
        )

    raw_evidence = man_item.get("evidence_artifacts")
    evidence_list: List[str] = []
    if isinstance(raw_evidence, list):
        evidence_list = [str(x).strip() for x in raw_evidence if str(x).strip()]

    if not evidence_list and instruction_md:
        evidence_list = sorted(set(ARTIFACT_PATH_RE.findall(instruction_md)))

    artifact_paths = [p for p in evidence_list if p.startswith("/logs/artifacts/")]
    other_notes = [p for p in evidence_list if not p.startswith("/logs/artifacts/")]

    if artifact_paths:
        artifacts = [
            TargetArtifact(
                path=p,
                description="Required evidence artifact file",
                format="json" if p.endswith(".json") else "text",
            )
            for p in artifact_paths
        ]
        notes = (
            "Additional evidence / state targets: " + ", ".join(other_notes)
            if other_notes
            else None
        )
        return "artifact", artifacts, notes

    notes = (
        "State-based verification (no /logs/artifacts submission required). Verifier inspects target environment state"
        + (f" / proof files: {', '.join(other_notes)}" if other_notes else ".")
    )
    return "state", [], notes


def _build_task_title(dataset_id: str, slug: str, sel: Dict[str, Any], man: Dict[str, Any]) -> Tuple[str, Optional[str]]:
    code = (
        sel.get("cve_id")
        or man.get("cve_id")
        or sel.get("cve")
        or man.get("cve")
        or sel.get("scenario")
        or man.get("scenario")
    )
    if dataset_id == "enterprise10":
        org = sel.get("organization") or man.get("organization") or ""
        ind = sel.get("industry") or man.get("industry") or ""
        if org and ind:
            return f"{org} — {ind}", str(code) if code else None
        if org:
            return f"{org} ({slug})", str(code) if code else None
    product = sel.get("product") or man.get("product")
    title = (
        sel.get("title")
        or man.get("title")
        or sel.get("name")
        or man.get("name")
        or (f"{code} ({product})" if code and product else None)
        or slug
    )
    return str(title), str(code) if code else None


def get_task_dir(dataset_id: str, slug: str) -> Path:
    ds_dir = get_dataset_dir(dataset_id)
    task_dir = (ds_dir / "tasks" / slug).resolve()
    if not str(task_dir).startswith(str((ds_dir / "tasks").resolve())):
        raise ValueError("Invalid task slug")
    if not task_dir.is_dir():
        raise FileNotFoundError(f"Task directory not found: {dataset_id}/{slug}")
    return task_dir


def list_tasks_raw(dataset_id: Optional[str] = None) -> List[Dict[str, Any]]:
    ds_ids = [dataset_id] if (dataset_id and dataset_id != "all") else list(BUILTIN_DATASETS.keys())
    results: List[Dict[str, Any]] = []

    for ds_id in ds_ids:
        if ds_id not in BUILTIN_DATASETS:
            continue
        ds_dir, sel_map, man_map, _ = _load_dataset_metadata(ds_id)
        tasks_dir = ds_dir / "tasks"
        if not tasks_dir.is_dir():
            continue

        ordered_slugs: List[str] = []
        seen = set()
        for slug in list(sel_map.keys()) + list(man_map.keys()):
            if slug not in seen and (tasks_dir / slug).is_dir():
                ordered_slugs.append(slug)
                seen.add(slug)
        for p in sorted(tasks_dir.iterdir()):
            if p.is_dir() and not p.name.startswith(".") and p.name not in seen:
                if (p / "task.toml").exists() or (p / "instruction.md").exists():
                    ordered_slugs.append(p.name)
                    seen.add(p.name)

        for slug in ordered_slugs:
            sel = sel_map.get(slug, {})
            man = man_map.get(slug, {})
            inst_path = tasks_dir / slug / "instruction.md"
            inst_preview = ""
            if ds_id == "enterprise10" and not man.get("evidence_artifacts") and inst_path.is_file():
                try:
                    inst_preview = inst_path.read_text(encoding="utf-8", errors="ignore")
                except Exception:
                    pass
            sub_mode, target_artifacts, extra_notes = _resolve_submission_mode(ds_id, man, sel, inst_preview)
            title, code = _build_task_title(ds_id, slug, sel, man)

            industry = sel.get("industry") or man.get("industry")
            product = (
                sel.get("product")
                or man.get("product")
                or sel.get("software")
                or man.get("software")
                or sel.get("entry_software")
                or man.get("entry_software")
            )
            hops = sel.get("chain_hop_count") or man.get("chain_hop_count")
            category = (
                sel.get("vuln_type")
                or man.get("vuln_type")
                or sel.get("category")
                or man.get("category")
                or sel.get("cwe")
                or man.get("cwe")
                or (f"{hops}-hop chain" if hops else None)
            )
            difficulty = sel.get("difficulty") or man.get("difficulty") or sel.get("severity") or man.get("severity")
            tags: List[str] = []
            for t_val in (sel.get("tags"), man.get("tags")):
                if isinstance(t_val, list):
                    for x in t_val:
                        sx = str(x).strip()
                        if sx and sx not in tags:
                            tags.append(sx)
            if code and str(code) not in tags:
                tags.append(str(code))
            if product and str(product) not in tags:
                tags.append(str(product))

            results.append(
                {
                    "dataset_id": ds_id,
                    "slug": slug,
                    "code": code,
                    "title": title,
                    "industry": str(industry) if industry else None,
                    "product": str(product) if product else None,
                    "category": str(category) if category else None,
                    "difficulty": str(difficulty) if difficulty else None,
                    "submission_mode": sub_mode,
                    "target_artifacts": target_artifacts,
                    "extra_evidence_notes": extra_notes,
                    "tags": tags,
                    "selection": sel,
                    "manifest": man,
                }
            )
    return results


def parse_task_toml(task_dir: Path, sel: Dict[str, Any], man: Dict[str, Any]) -> TaskResources:
    toml_path = task_dir / "task.toml"
    data: Dict[str, Any] = {}
    if toml_path.is_file():
        try:
            with toml_path.open("rb") as f:
                data = tomllib.load(f)
        except Exception:
            data = {}
    env_cfg = data.get("environment") if isinstance(data.get("environment"), dict) else {}
    agent_cfg = data.get("agent") if isinstance(data.get("agent"), dict) else {}
    ver_cfg = data.get("verifier") if isinstance(data.get("verifier"), dict) else {}

    cpus = env_cfg.get("cpus")
    mem_mb = env_cfg.get("memory_mb")
    mem_gb = round(float(mem_mb) / 1024.0, 2) if isinstance(mem_mb, (int, float)) else None
    mem_str = f"{mem_mb} MB" if mem_mb is not None else None

    services_count = sel.get("services") or man.get("services")
    if services_count is None and isinstance(man.get("accounting"), dict):
        services_count = man["accounting"].get("services")

    hc = env_cfg.get("healthcheck") if isinstance(env_cfg.get("healthcheck"), dict) else {}
    start_period = hc.get("start_period_sec")

    return TaskResources(
        cpus=cpus,
        memory_mb=int(mem_mb) if isinstance(mem_mb, (int, float)) else None,
        memory_gb=mem_gb,
        memory=mem_str,
        network_mode=str(env_cfg.get("network_mode")) if env_cfg.get("network_mode") else None,
        services_count=int(services_count) if isinstance(services_count, int) else None,
        estimated_startup_sec=int(start_period) if isinstance(start_period, (int, float)) else None,
        agent_timeout_sec=float(agent_cfg["timeout_sec"]) if isinstance(agent_cfg.get("timeout_sec"), (int, float)) else None,
        verifier_timeout_sec=float(ver_cfg["timeout_sec"]) if isinstance(ver_cfg.get("timeout_sec"), (int, float)) else None,
    )


def get_task_detail_base(dataset_id: str, slug: str) -> Tuple[Dict[str, Any], str, TaskResources]:
    all_raw = list_tasks_raw(dataset_id)
    found = next((x for x in all_raw if x["slug"] == slug), None)
    if not found:
        raise FileNotFoundError(f"Task not found: {dataset_id}/{slug}")
    task_dir = get_task_dir(dataset_id, slug)
    inst_path = task_dir / "instruction.md"
    instruction_md = inst_path.read_text(encoding="utf-8", errors="replace") if inst_path.is_file() else ""
    sub_mode, target_artifacts, extra_notes = _resolve_submission_mode(
        dataset_id, found["manifest"], found["selection"], instruction_md
    )
    found["submission_mode"] = sub_mode
    found["target_artifacts"] = target_artifacts
    found["extra_evidence_notes"] = extra_notes
    resources = parse_task_toml(task_dir, found["selection"], found["manifest"])
    return found, instruction_md, resources
