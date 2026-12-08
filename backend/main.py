from __future__ import annotations

import asyncio
import importlib.metadata
import json
import os
import platform
import shutil
import socket
import subprocess
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import Body, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.config import (
    DATA_DIR,
    FRONTEND_DIST_DIR,
    VENV_HARBOR,
    ensure_data_dirs,
    load_config,
    update_settings,
)
from backend.datasets import (
    get_task_detail_base,
    link_local_dataset,
    list_datasets,
    list_tasks_raw,
    start_prepare_dataset_job,
)
from backend.harbor_runner import (
    get_supported_agents,
    sandbox_manager,
    start_agent_run,
    start_oracle_run,
)
from backend.jobs import job_manager
from backend.models import (
    AgentInfo,
    AgentRunRequest,
    DatasetInfo,
    DatasetLinkRequest,
    DatasetPrepareRequest,
    JobInfo,
    JobTriggerResponse,
    OracleRunRequest,
    PreflightRunRequest,
    PreflightSummary,
    RunRecord,
    RunsResponse,
    SandboxInfo,
    SandboxStartRequest,
    SandboxSubmitAnswerRequest,
    SystemInfo,
    SystemSettings,
    SystemSettingsUpdate,
    TaskDetail,
    TaskImageStatus,
    TaskSummary,
    VerifyResult,
)
from backend.preflight import (
    compute_preflight_summary,
    get_local_docker_images,
    start_preflight_job,
)
from backend.runs import runs_manager
from backend.terminal import run_container_terminal_ws


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_data_dirs()
    yield
    await sandbox_manager.shutdown()


app = FastAPI(
    title="AstralEdge Range Studio API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _run_quick_cmd(cmd: List[str], timeout: float = 5.0) -> Optional[str]:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        if proc.returncode == 0:
            out = (proc.stdout or proc.stderr or "").strip()
            return out.splitlines()[0].strip() if out else ""
    except Exception:
        pass
    return None


def _get_memory_gb() -> tuple[float, Optional[float]]:
    meminfo = Path("/proc/meminfo")
    if meminfo.is_file():
        total_kb = 0
        avail_kb = 0
        try:
            for line in meminfo.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.startswith("MemTotal:"):
                    total_kb = int(line.split()[1])
                elif line.startswith("MemAvailable:"):
                    avail_kb = int(line.split()[1])
            if total_kb > 0:
                return round(total_kb / (1024 * 1024), 2), round(avail_kb / (1024 * 1024), 2)
        except Exception:
            pass
    return 0.0, None


def _get_harbor_version() -> Optional[str]:
    try:
        return importlib.metadata.version("harbor")
    except Exception:
        pass
    if VENV_HARBOR.exists():
        out = _run_quick_cmd([str(VENV_HARBOR), "--version"])
        if out:
            return out
    return _run_quick_cmd(["harbor", "--version"])


# ---------------------------------------------------------------------------
# System
# ---------------------------------------------------------------------------
@app.get("/api/system/info", response_model=SystemInfo)
async def api_system_info() -> SystemInfo:
    docker_info_ver = _run_quick_cmd(["docker", "info", "--format", "{{.ServerVersion}}"])
    docker_ok = docker_info_ver is not None
    docker_ver = (
        (docker_info_ver or _run_quick_cmd(["docker", "version", "--format", "{{.Server.Version}}"]))
        if docker_ok
        else None
    )
    compose_ver = _run_quick_cmd(["docker", "compose", "version", "--short"])
    harbor_ver = _get_harbor_version()
    mem_total, mem_avail = _get_memory_gb()
    ensure_data_dirs()
    disk = shutil.disk_usage(DATA_DIR)
    cfg = load_config()

    return SystemInfo(
        docker_ok=docker_ok,
        docker_version=docker_ver,
        compose_ok=bool(compose_ver),
        compose_version=compose_ver,
        harbor_ok=bool(harbor_ver),
        harbor_version=harbor_ver,
        cpu_count=os.cpu_count() or 1,
        memory_total_gb=mem_total,
        memory_available_gb=mem_avail,
        disk_total_gb=round(disk.total / (1024**3), 2),
        disk_free_gb=round(disk.free / (1024**3), 2),
        hostname=socket.gethostname(),
        os_info=f"{platform.system()} {platform.release()} ({platform.machine()})",
        settings=SystemSettings(
            hf_endpoint=cfg.get("hf_endpoint") or "https://hf-mirror.com",
            pypi_index_url=cfg.get("pypi_index_url") or "",
            proxy_url=cfg.get("proxy_url") or "",
        ),
    )


@app.put("/api/system/settings", response_model=SystemSettings)
async def api_update_system_settings(payload: SystemSettingsUpdate) -> SystemSettings:
    pypi_val = payload.pypi_index_url if payload.pypi_index_url is not None else payload.pypi_index
    cfg = update_settings(
        hf_endpoint=payload.hf_endpoint,
        pypi_index_url=pypi_val,
        proxy_url=payload.proxy_url,
    )
    return SystemSettings(
        hf_endpoint=cfg["hf_endpoint"],
        pypi_index_url=cfg["pypi_index_url"],
        proxy_url=cfg["proxy_url"],
    )


# ---------------------------------------------------------------------------
# Datasets
# ---------------------------------------------------------------------------
@app.get("/api/datasets", response_model=List[DatasetInfo])
async def api_list_datasets() -> List[DatasetInfo]:
    return list_datasets()


@app.post("/api/datasets/{dataset_id}/prepare", response_model=JobTriggerResponse)
async def api_prepare_dataset(
    dataset_id: str,
    payload: Optional[DatasetPrepareRequest] = Body(default=None),
) -> JobTriggerResponse:
    req = payload or DatasetPrepareRequest()
    try:
        job = start_prepare_dataset_job(dataset_id, req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return JobTriggerResponse(job_id=job.job_id, status=job.status, message=f"Started dataset prepare for {dataset_id}")


@app.post("/api/datasets/{dataset_id}/link", response_model=DatasetInfo)
async def api_link_dataset(dataset_id: str, payload: DatasetLinkRequest) -> DatasetInfo:
    path = (payload.local_path or payload.path or "").strip()
    if not path:
        raise HTTPException(status_code=400, detail="local_path is required")
    try:
        info = link_local_dataset(dataset_id, path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if payload.verify_sha256 or payload.restore_permissions:
        start_prepare_dataset_job(
            dataset_id,
            DatasetPrepareRequest(
                skip_download=True,
                skip_sha256=not payload.verify_sha256,
                skip_permissions=not payload.restore_permissions,
            ),
        )
    return info


# ---------------------------------------------------------------------------
# Preflight
# ---------------------------------------------------------------------------
@app.get("/api/preflight/summary", response_model=PreflightSummary)
async def api_preflight_summary(
    dataset_id: Optional[str] = Query(default=None),
    refresh: bool = Query(default=False),
) -> PreflightSummary:
    return await asyncio.to_thread(compute_preflight_summary, dataset_id, refresh)


@app.post("/api/preflight/run", response_model=JobTriggerResponse)
async def api_preflight_run(payload: PreflightRunRequest) -> JobTriggerResponse:
    job = start_preflight_job(payload)
    return JobTriggerResponse(job_id=job.job_id, status=job.status, message="Preflight job started")


# ---------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------
@app.get("/api/tasks", response_model=List[TaskSummary])
async def api_list_tasks(
    dataset_id: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    ready_only: bool = Query(default=False),
) -> List[TaskSummary]:
    local_images = await asyncio.to_thread(get_local_docker_images)
    summary = await asyncio.to_thread(compute_preflight_summary, dataset_id, local_images=local_images)
    pf_map = {(t.dataset_id, t.slug): t for t in summary.tasks}
    raw_tasks = list_tasks_raw(dataset_id)

    q = (search or "").strip().lower()
    items: List[TaskSummary] = []
    for raw in raw_tasks:
        ds_id = raw["dataset_id"]
        slug = raw["slug"]
        pf = pf_map.get((ds_id, slug))
        ready = pf.ready if pf else False
        missing_cnt = len(pf.missing_images) if pf else 0
        if ready_only and not ready:
            continue
        if q:
            hay = " ".join(
                str(raw.get(k) or "")
                for k in ("slug", "code", "title", "industry", "product", "category")
            ).lower()
            if q not in hay:
                continue
        sb = sandbox_manager.find_active_for_task(ds_id, slug)
        items.append(
            TaskSummary(
                dataset_id=ds_id,
                slug=slug,
                code=raw.get("code"),
                title=raw["title"],
                industry=raw.get("industry"),
                product=raw.get("product"),
                category=raw.get("category"),
                difficulty=raw.get("difficulty"),
                submission_mode=raw["submission_mode"],
                images_ready=ready,
                missing_images_count=missing_cnt,
                active_sandbox_id=sb.sandbox_id if sb else None,
                active_sandbox_status=sb.status if sb else None,
                tags=raw.get("tags") or [],
            )
        )
    return items


@app.get("/api/tasks/{dataset_id}/{slug}", response_model=TaskDetail)
async def api_task_detail(dataset_id: str, slug: str) -> TaskDetail:
    try:
        raw, instruction_md, resources = get_task_detail_base(dataset_id, slug)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    local_images = await asyncio.to_thread(get_local_docker_images)
    summary = await asyncio.to_thread(compute_preflight_summary, dataset_id, local_images=local_images)
    pf_task = next((t for t in summary.tasks if t.dataset_id == dataset_id and t.slug == slug), None)
    img_kind_map = {i.image: i.kind for i in summary.images}
    img_ready_map = {i.image: i.ready for i in summary.images}

    task_imgs: List[TaskImageStatus] = []
    missing_imgs: List[str] = []
    warnings: List[str] = []
    if pf_task:
        missing_imgs = list(pf_task.missing_images)
        warnings = list(pf_task.warnings)
        for im in pf_task.images:
            task_imgs.append(
                TaskImageStatus(
                    image=im,
                    kind=img_kind_map.get(im, "upstream"),
                    ready=img_ready_map.get(im, False),
                )
            )

    active_sb_info: Optional[SandboxInfo] = None
    active_sb = sandbox_manager.find_active_for_task(dataset_id, slug)
    target_artifacts = list(raw.get("target_artifacts") or [])
    if active_sb:
        active_sb_info = await sandbox_manager.get_sandbox_info(active_sb.sandbox_id, refresh_artifacts=True)
        if active_sb_info and active_sb_info.artifacts:
            target_artifacts = active_sb_info.artifacts

    return TaskDetail(
        dataset_id=dataset_id,
        slug=slug,
        code=raw.get("code"),
        title=raw["title"],
        industry=raw.get("industry"),
        product=raw.get("product"),
        category=raw.get("category"),
        difficulty=raw.get("difficulty"),
        submission_mode=raw["submission_mode"],
        images_ready=pf_task.ready if pf_task else False,
        missing_images_count=len(missing_imgs),
        active_sandbox_id=active_sb_info.sandbox_id if active_sb_info else None,
        active_sandbox_status=active_sb_info.status if active_sb_info else None,
        tags=raw.get("tags") or [],
        instruction_md=instruction_md,
        resources=resources,
        images=task_imgs,
        missing_images=missing_imgs,
        target_artifacts=target_artifacts,
        extra_evidence_notes=raw.get("extra_evidence_notes"),
        active_sandbox=active_sb_info,
        warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Sandboxes
# ---------------------------------------------------------------------------
@app.get("/api/sandboxes", response_model=List[SandboxInfo])
async def api_list_sandboxes() -> List[SandboxInfo]:
    return await sandbox_manager.list_sandboxes()


@app.post("/api/sandboxes/start", response_model=SandboxInfo)
async def api_start_sandbox(payload: SandboxStartRequest) -> SandboxInfo:
    slug = (payload.slug or payload.task_slug or "").strip()
    if not slug:
        raise HTTPException(status_code=400, detail="slug is required")
    try:
        return await sandbox_manager.start_sandbox(payload.dataset_id, slug)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/sandboxes/{sandbox_id}", response_model=SandboxInfo)
async def api_get_sandbox(sandbox_id: str) -> SandboxInfo:
    info = await sandbox_manager.get_sandbox_info(sandbox_id, refresh_artifacts=True)
    if not info:
        raise HTTPException(status_code=404, detail=f"Sandbox not found: {sandbox_id}")
    return info


@app.post("/api/sandboxes/{sandbox_id}/submit-answer", response_model=VerifyResult)
async def api_submit_sandbox_answer(
    sandbox_id: str,
    payload: SandboxSubmitAnswerRequest,
) -> VerifyResult:
    try:
        return await sandbox_manager.submit_answer(sandbox_id, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/sandboxes/{sandbox_id}/verify", response_model=VerifyResult)
async def api_verify_sandbox(sandbox_id: str) -> VerifyResult:
    try:
        return await sandbox_manager.verify_sandbox(sandbox_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/sandboxes/{sandbox_id}/stop")
async def api_stop_sandbox(sandbox_id: str) -> Dict[str, Any]:
    try:
        await sandbox_manager.stop_sandbox(sandbox_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return {"status": "stopped", "sandbox_id": sandbox_id}


@app.websocket("/api/ws/sandboxes/{sandbox_id}/terminal")
async def ws_sandbox_terminal(websocket: WebSocket, sandbox_id: str) -> None:
    container = sandbox_manager.get_container_name(sandbox_id)
    if not container:
        await websocket.accept()
        await websocket.send_text(f"\r\n[Sandbox '{sandbox_id}' is not running or has no container]\r\n")
        await websocket.close(code=1008)
        return
    await run_container_terminal_ws(websocket, container)


# ---------------------------------------------------------------------------
# Agents & Runs
# ---------------------------------------------------------------------------
@app.get("/api/agents", response_model=List[AgentInfo])
async def api_list_agents() -> List[AgentInfo]:
    return get_supported_agents()


@app.post("/api/runs/oracle", response_model=JobTriggerResponse)
async def api_run_oracle(payload: OracleRunRequest) -> JobTriggerResponse:
    slug = (payload.slug or payload.task_slug or "").strip()
    if not slug:
        raise HTTPException(status_code=400, detail="slug is required")
    try:
        job, run = start_oracle_run(payload.dataset_id, slug)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return JobTriggerResponse(job_id=job.job_id, run_id=run.id, status=job.status, message="Oracle run started")


@app.post("/api/runs/agent", response_model=JobTriggerResponse)
async def api_run_agent(payload: AgentRunRequest) -> JobTriggerResponse:
    slug = (payload.slug or payload.task_slug or "").strip()
    if not slug:
        raise HTTPException(status_code=400, detail="slug is required")
    try:
        job, run = start_agent_run(payload)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return JobTriggerResponse(job_id=job.job_id, run_id=run.id, status=job.status, message="Agent run started")


@app.get("/api/runs/export")
async def api_export_runs(
    format: str = Query(default="md", pattern="^(md|json)$"),
    mode: Optional[str] = Query(default=None),
    dataset_id: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
) -> Response:
    resp = runs_manager.list_runs(mode=mode, dataset_id=dataset_id, status=status)
    if format == "json":
        content = runs_manager.export_json(resp)
        return Response(
            content=content,
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="astraledge-range-evaluation.json"'},
        )
    content = runs_manager.export_markdown(resp)
    return Response(
        content=content,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="astraledge-range-evaluation.md"'},
    )


@app.get("/api/runs", response_model=RunsResponse)
async def api_list_runs(
    mode: Optional[str] = Query(default=None),
    dataset_id: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    slug: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
) -> RunsResponse:
    return runs_manager.list_runs(mode=mode, dataset_id=dataset_id, status=status, slug=slug, search=search)


@app.get("/api/runs/{run_id}", response_model=RunRecord)
async def api_get_run(run_id: str) -> RunRecord:
    rec = runs_manager.get_run(run_id)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Run not found: {run_id}")
    return rec


@app.post("/api/runs/{run_id}/cancel")
async def api_cancel_run(run_id: str) -> Dict[str, Any]:
    rec = runs_manager.get_run(run_id)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Run not found: {run_id}")
    if rec.job_id:
        await job_manager.cancel_job(rec.job_id)
    runs_manager.update_run(run_id, status="cancelled")
    return {"status": "cancelled", "run_id": run_id}


# ---------------------------------------------------------------------------
# Jobs & WebSocket Log Streaming
# ---------------------------------------------------------------------------
@app.get("/api/jobs/{job_id}", response_model=JobInfo)
async def api_get_job(job_id: str, include_logs: bool = Query(default=True)) -> JobInfo:
    job = job_manager.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job not found: {job_id}")
    return JobInfo(**job.to_dict(include_logs=include_logs))


@app.websocket("/api/ws/jobs/{job_id}")
async def ws_job_logs(websocket: WebSocket, job_id: str) -> None:
    await websocket.accept()
    job, history, queue = job_manager.subscribe(job_id)
    if not job:
        await websocket.send_text(json.dumps({"type": "status", "status": "failed", "error": f"Job not found: {job_id}"}))
        await websocket.close(code=1008)
        return

    try:
        # Replay existing log history
        for line in history:
            await websocket.send_text(json.dumps({"type": "log", "line": line}))
        # Send current status snapshot
        await websocket.send_text(
            json.dumps(
                {
                    "type": "status",
                    "status": job.status,
                    "stage": job.stage,
                    "progress": job.progress,
                    "result": job.result,
                    "error": job.error,
                    "finished_at": job.finished_at,
                }
            )
        )
        if job.status in ("completed", "failed", "cancelled"):
            await websocket.close()
            return

        # Stream live events
        while True:
            try:
                ev = await asyncio.wait_for(queue.get(), timeout=25.0)
                await websocket.send_text(json.dumps(ev, default=str))
                if ev.get("type") == "status" and ev.get("status") in ("completed", "failed", "cancelled"):
                    break
            except asyncio.TimeoutError:
                await websocket.send_text(json.dumps({"type": "heartbeat"}))
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        job_manager.unsubscribe(job_id, queue)
        try:
            await websocket.close()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Static Frontend SPA Mounting
# ---------------------------------------------------------------------------
if (FRONTEND_DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
async def serve_spa(full_path: str) -> Response:
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    if FRONTEND_DIST_DIR.is_dir():
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        if full_path and str(candidate).startswith(str(FRONTEND_DIST_DIR.resolve())) and candidate.is_file():
            return FileResponse(str(candidate))
        index_html = FRONTEND_DIST_DIR / "index.html"
        if index_html.is_file():
            return FileResponse(str(index_html))
    return HTMLResponse(
        content=(
            "<!doctype html><html><head><meta charset='utf-8'><title>AstralEdge Range Studio</title>"
            "<style>body{font-family:system-ui,sans-serif;background:#0b1120;color:#e2e8f0;display:flex;"
            "align-items:center;justify-content:center;min-height:100vh;margin:0}.card{max-width:520px;"
            "padding:2rem;border-radius:12px;background:#111827;border:1px solid #1e293b}code{color:#38bdf8}</style>"
            "</head><body><div class='card'><h2>AstralEdge Range Studio API is running</h2>"
            "<p>The frontend bundle (<code>frontend/dist</code>) has not been built yet. "
            "Run <code>bun run build</code> inside <code>frontend/</code> or use the Vite dev server.</p>"
            "<p>API docs: <a href='/docs' style='color:#38bdf8'>/docs</a></p></div></body></html>"
        ),
        status_code=200,
    )
