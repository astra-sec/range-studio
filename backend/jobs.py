from __future__ import annotations

import asyncio
import os
import signal
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Optional, Sequence, Set, Tuple, Union


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class JobState:
    job_id: str
    kind: str
    title: str
    status: str = "queued"
    stage: str = ""
    progress: float = 0.0
    created_at: str = field(default_factory=utc_now_iso)
    started_at: Optional[str] = None
    finished_at: Optional[str] = None
    result: Optional[Any] = None
    error: Optional[str] = None
    logs: List[str] = field(default_factory=list)
    subscribers: Set[asyncio.Queue] = field(default_factory=set)
    task: Optional[asyncio.Task] = None
    procs: Set[asyncio.subprocess.Process] = field(default_factory=set)
    cancelled: bool = False

    def to_dict(self, include_logs: bool = False) -> Dict[str, Any]:
        d: Dict[str, Any] = {
            "job_id": self.job_id,
            "kind": self.kind,
            "title": self.title,
            "status": self.status,
            "stage": self.stage,
            "progress": self.progress,
            "created_at": self.created_at,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "result": self.result,
            "error": self.error,
            "logs_count": len(self.logs),
        }
        if include_logs:
            d["logs"] = list(self.logs)
        return d


class JobManager:
    MAX_LOG_LINES = 20000

    def __init__(self) -> None:
        self._jobs: Dict[str, JobState] = {}

    def get(self, job_id: str) -> Optional[JobState]:
        return self._jobs.get(job_id)

    def list_jobs(self) -> List[Dict[str, Any]]:
        return [
            j.to_dict(include_logs=False)
            for j in sorted(self._jobs.values(), key=lambda x: x.created_at, reverse=True)
        ]

    def create_job(self, kind: str, title: str = "", job_id: Optional[str] = None) -> JobState:
        jid = job_id or f"{kind}-{uuid.uuid4().hex[:10]}"
        job = JobState(job_id=jid, kind=kind, title=title or kind)
        self._jobs[jid] = job
        return job

    def _broadcast(self, job: JobState, payload: Dict[str, Any]) -> None:
        dead: List[asyncio.Queue] = []
        for q in list(job.subscribers):
            try:
                q.put_nowait(payload)
            except asyncio.QueueFull:
                try:
                    q.get_nowait()
                    q.put_nowait(payload)
                except Exception:
                    dead.append(q)
            except Exception:
                dead.append(q)
        for q in dead:
            job.subscribers.discard(q)

    def append_log(self, job_id: str, line: str) -> None:
        job = self._jobs.get(job_id)
        if not job:
            return
        clean = line.rstrip("\r\n")
        job.logs.append(clean)
        if len(job.logs) > self.MAX_LOG_LINES:
            del job.logs[: len(job.logs) - self.MAX_LOG_LINES]
        self._broadcast(job, {"type": "log", "line": clean, "timestamp": utc_now_iso()})

    def update(
        self,
        job_id: str,
        *,
        status: Optional[str] = None,
        stage: Optional[str] = None,
        progress: Optional[float] = None,
        result: Any = ...,
        error: Any = ...,
    ) -> None:
        job = self._jobs.get(job_id)
        if not job:
            return
        if status is not None:
            job.status = status
            if status == "running" and not job.started_at:
                job.started_at = utc_now_iso()
            elif status in ("completed", "failed", "cancelled"):
                job.finished_at = utc_now_iso()
        if stage is not None:
            job.stage = stage
        if progress is not None:
            job.progress = max(0.0, min(100.0, float(progress)))
        if result is not ...:
            job.result = result
        if error is not ...:
            job.error = error
        self._broadcast(
            job,
            {
                "type": "status",
                "status": job.status,
                "stage": job.stage,
                "progress": job.progress,
                "result": job.result,
                "error": job.error,
                "finished_at": job.finished_at,
            },
        )

    def start_job(
        self,
        kind: str,
        title: str,
        coro_factory: Callable[[JobState], Awaitable[Any]],
        *,
        job_id: Optional[str] = None,
    ) -> JobState:
        job = self.create_job(kind=kind, title=title, job_id=job_id)

        async def _runner() -> None:
            self.update(job.job_id, status="running", stage="starting", progress=0.0)
            try:
                res = await coro_factory(job)
                if job.cancelled:
                    self.update(job.job_id, status="cancelled", stage="cancelled")
                elif job.status not in ("completed", "failed", "cancelled"):
                    self.update(
                        job.job_id,
                        status="completed",
                        stage="done",
                        progress=100.0,
                        result=res,
                    )
            except asyncio.CancelledError:
                job.cancelled = True
                self.append_log(job.job_id, "[studio] Job cancelled.")
                self.update(job.job_id, status="cancelled", stage="cancelled")
            except Exception as exc:
                self.append_log(job.job_id, f"[studio] ERROR: {exc}")
                self.update(job.job_id, status="failed", stage="error", error=str(exc))

        job.task = asyncio.create_task(_runner())
        return job

    async def run_subprocess(
        self,
        job_id: str,
        cmd: Sequence[str],
        *,
        cwd: Optional[Union[str, Path]] = None,
        env: Optional[Dict[str, str]] = None,
        log_cmd: bool = True,
        line_callback: Optional[Callable[[str], None]] = None,
    ) -> Tuple[int, List[str]]:
        job = self._jobs.get(job_id)
        if log_cmd and job:
            self.append_log(job_id, "$ " + " ".join(str(c) for c in cmd))
        proc = await asyncio.create_subprocess_exec(
            *[str(c) for c in cmd],
            cwd=str(cwd) if cwd else None,
            env=env,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
            start_new_session=True,
        )
        if job:
            job.procs.add(proc)
        captured: List[str] = []
        try:
            assert proc.stdout is not None
            while True:
                raw = await proc.stdout.readline()
                if not raw:
                    break
                text = raw.decode("utf-8", errors="replace").rstrip("\r\n")
                captured.append(text)
                if job:
                    self.append_log(job_id, text)
                if line_callback:
                    try:
                        line_callback(text)
                    except Exception:
                        pass
            rc = await proc.wait()
            return rc, captured
        except asyncio.CancelledError:
            self._terminate_proc(proc)
            raise
        finally:
            if job:
                job.procs.discard(proc)

    @staticmethod
    def _terminate_proc(proc: asyncio.subprocess.Process) -> None:
        if proc.returncode is not None:
            return
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except Exception:
            try:
                proc.terminate()
            except Exception:
                pass

    async def cancel_job(self, job_id: str) -> bool:
        job = self._jobs.get(job_id)
        if not job:
            return False
        job.cancelled = True
        for proc in list(job.procs):
            self._terminate_proc(proc)
        if job.task and not job.task.done():
            job.task.cancel()
        self.update(job_id, status="cancelled", stage="cancelled")
        return True

    def subscribe(self, job_id: str) -> Tuple[Optional[JobState], List[str], asyncio.Queue]:
        job = self._jobs.get(job_id)
        q: asyncio.Queue = asyncio.Queue(maxsize=2000)
        if not job:
            return None, [], q
        history = list(job.logs)
        job.subscribers.add(q)
        return job, history, q

    def unsubscribe(self, job_id: str, q: asyncio.Queue) -> None:
        job = self._jobs.get(job_id)
        if job:
            job.subscribers.discard(q)


job_manager = JobManager()
