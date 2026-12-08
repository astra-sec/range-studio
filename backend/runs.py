from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from backend.config import RUNS_FILE, ensure_data_dirs
from backend.models import RunRecord, RunsResponse


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class RunsManager:
    def __init__(self) -> None:
        ensure_data_dirs()
        self._runs: List[Dict[str, Any]] = []
        self._load()

    def _load(self) -> None:
        if not RUNS_FILE.exists():
            self._runs = []
            return
        try:
            data = json.loads(RUNS_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list):
                self._runs = [r for r in data if isinstance(r, dict)]
            elif isinstance(data, dict) and isinstance(data.get("runs"), list):
                self._runs = [r for r in data["runs"] if isinstance(r, dict)]
            else:
                self._runs = []
        except Exception:
            self._runs = []

        # Recover orphaned running/queued records from previous process lifecycle
        dirty = False
        now = _utc_now()
        for rec in self._runs:
            if rec.get("status") in ("running", "queued"):
                rec["status"] = "interrupted"
                if not rec.get("finished_at"):
                    rec["finished_at"] = now
                if not rec.get("error"):
                    rec["error"] = "Interrupted by service restart"
                dirty = True
        if dirty:
            self._save()

    def _save(self) -> None:
        ensure_data_dirs()
        tmp = RUNS_FILE.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(self._runs, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(RUNS_FILE)

    def create_run(
        self,
        *,
        mode: str,
        dataset_id: str,
        slug: str,
        task_title: Optional[str] = None,
        status: str = "running",
        agent: Optional[str] = None,
        model: Optional[str] = None,
        job_id: Optional[str] = None,
        passed: Optional[bool] = None,
        reward: Optional[float] = None,
        duration_sec: Optional[float] = None,
        verifier_output: Optional[str] = None,
        logs: Optional[str] = None,
        error: Optional[str] = None,
        run_id: Optional[str] = None,
    ) -> RunRecord:
        now = _utc_now()
        rid = run_id or f"run-{uuid.uuid4().hex[:10]}"
        rec: Dict[str, Any] = {
            "id": rid,
            "mode": mode,
            "dataset_id": dataset_id,
            "slug": slug,
            "task_title": task_title or slug,
            "status": status,
            "passed": passed,
            "reward": reward,
            "agent": agent,
            "model": model,
            "started_at": now,
            "finished_at": now if status in ("completed", "failed", "cancelled") else None,
            "duration_sec": duration_sec,
            "job_id": job_id,
            "verifier_output": verifier_output,
            "logs": logs,
            "error": error,
        }
        self._runs.insert(0, rec)
        self._save()
        return RunRecord(**rec)

    def update_run(self, run_id: str, **kwargs: Any) -> Optional[RunRecord]:
        for rec in self._runs:
            if rec.get("id") == run_id:
                for k, v in kwargs.items():
                    if v is not ...:
                        rec[k] = v
                if kwargs.get("status") in ("completed", "failed", "cancelled") and not rec.get("finished_at"):
                    rec["finished_at"] = _utc_now()
                self._save()
                return RunRecord(**rec)
        return None

    def get_run(self, run_id: str) -> Optional[RunRecord]:
        for rec in self._runs:
            if rec.get("id") == run_id:
                return RunRecord(**rec)
        return None

    def list_runs(
        self,
        *,
        mode: Optional[str] = None,
        dataset_id: Optional[str] = None,
        status: Optional[str] = None,
        slug: Optional[str] = None,
        search: Optional[str] = None,
    ) -> RunsResponse:
        filtered: List[Dict[str, Any]] = []
        q = (search or "").strip().lower()
        for r in self._runs:
            r_mode = str(r.get("mode") or "")
            if mode and mode != "all":
                if mode == "interactive":
                    if r_mode not in ("interactive", "interactive_verify"):
                        continue
                elif r_mode != mode:
                    continue
            if dataset_id and dataset_id != "all" and r.get("dataset_id") != dataset_id:
                continue
            if status and status != "all" and r.get("status") != status:
                continue
            if slug and r.get("slug") != slug:
                continue
            if q:
                hay = " ".join(
                    str(r.get(k) or "") for k in ("id", "slug", "task_title", "agent", "model", "dataset_id")
                ).lower()
                if q not in hay:
                    continue
            filtered.append(r)

        total = len(filtered)
        scored = [
            r for r in filtered
            if r.get("status") == "completed" and r.get("reward") is not None
        ]
        passed = sum(
            1 for r in scored
            if r.get("passed") is True or float(r.get("reward") or 0.0) >= 1.0
        )
        pass_rate = round((passed / len(scored)) * 100.0, 2) if scored else 0.0
        by_mode = {"oracle": 0, "interactive": 0, "agent": 0}
        for r in filtered:
            m = str(r.get("mode") or "")
            if m == "oracle":
                by_mode["oracle"] += 1
            elif m in ("interactive", "interactive_verify"):
                by_mode["interactive"] += 1
            elif m == "agent":
                by_mode["agent"] += 1

        return RunsResponse(
            total=total,
            passed=passed,
            pass_rate=pass_rate,
            by_mode=by_mode,
            runs=[RunRecord(**r) for r in filtered],
        )

    def export_markdown(self, resp: RunsResponse) -> str:
        lines = [
            "# AstralEdge Range Studio — Evaluation Report",
            "",
            f"- Generated at: `{_utc_now()}`",
            f"- Total runs: **{resp.total}**",
            f"- Passed: **{resp.passed}** ({resp.pass_rate:.1f}%)",
            f"- By mode: Oracle={resp.by_mode.get("oracle", 0)}, Interactive={resp.by_mode.get("interactive", 0)}, Agent={resp.by_mode.get("agent", 0)}",
            "",
            "| Run ID | Mode | Dataset | Task | Agent / Model | Status | Reward | Passed | Duration (s) | Started At |",
            "|---|---|---|---|---|---|---:|---|---:|---|",
        ]
        for r in resp.runs:
            agent_col = r.agent or "-"
            if r.model:
                agent_col = f"{agent_col} ({r.model})"
            reward_str = f"{r.reward:.2f}" if r.reward is not None else "-"
            passed_str = "PASS" if r.passed is True else ("FAIL" if r.passed is False else "-")
            dur_str = f"{r.duration_sec:.1f}" if r.duration_sec is not None else "-"
            lines.append(
                f"| `{r.id}` | {r.mode} | {r.dataset_id} | `{r.slug}` | {agent_col} | {r.status} | {reward_str} | {passed_str} | {dur_str} | {r.started_at or "-"} |"
            )
        lines.append("")
        return "\n".join(lines)

    def export_json(self, resp: RunsResponse) -> str:
        return json.dumps(resp.model_dump(), ensure_ascii=False, indent=2)


runs_manager = RunsManager()
