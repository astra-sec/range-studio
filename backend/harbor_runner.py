from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import posixpath
import re
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from harbor.environments.docker.docker import (
    DockerEnvironment,
    _sanitize_docker_compose_project_name,
)
from harbor.models.agent.name import AgentName
from harbor.models.task.task import Task
from harbor.models.task.verifier_mode import resolve_verifier_environment_definition
from harbor.models.trial.paths import EnvironmentPaths, TrialPaths
from harbor.trial.artifact_handler import ArtifactHandler
from harbor.verifier.verifier import Verifier

from backend.config import (
    JOBS_DIR,
    SANDBOXES_DIR,
    VENV_HARBOR,
    build_proxy_env,
    ensure_data_dirs,
)
from backend.datasets import get_task_detail_base, get_task_dir
from backend.jobs import JobState, job_manager, utc_now_iso
from backend.models import (
    AgentInfo,
    AgentRunRequest,
    RunRecord,
    SandboxInfo,
    SandboxSubmitAnswerRequest,
    TargetArtifact,
    VerifyResult,
)
from backend.runs import runs_manager

logger = logging.getLogger("astraledge.harbor_runner")

CURATED_AGENTS: List[Dict[str, Any]] = [
    {
        "id": "claude-code",
        "name": "Claude Code",
        "description": "Anthropic Claude Code CLI agent",
        "default_model": "anthropic/claude-sonnet-4-20250514",
        "requires_api_key": True,
        "env_hint": ["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL"],
    },
    {
        "id": "codex",
        "name": "OpenAI Codex CLI",
        "description": "OpenAI Codex autonomous coding/security agent",
        "default_model": "openai/o4-mini",
        "requires_api_key": True,
        "env_hint": ["OPENAI_API_KEY", "OPENAI_BASE_URL"],
    },
    {
        "id": "terminus-2",
        "name": "Terminus 2",
        "description": "Harbor built-in terminal agent (LiteLLM multi-provider)",
        "default_model": "openai/gpt-4.1",
        "requires_api_key": True,
        "env_hint": ["OPENAI_API_KEY", "OPENAI_BASE_URL", "ANTHROPIC_API_KEY"],
    },
    {
        "id": "aider",
        "name": "Aider",
        "description": "Aider CLI agent with LiteLLM support",
        "default_model": "openai/gpt-4.1",
        "requires_api_key": True,
        "env_hint": ["OPENAI_API_KEY", "OPENAI_BASE_URL", "ANTHROPIC_API_KEY"],
    },
    {
        "id": "openhands",
        "name": "OpenHands",
        "description": "OpenHands autonomous agent",
        "default_model": "anthropic/claude-sonnet-4-20250514",
        "requires_api_key": True,
        "env_hint": ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "LLM_BASE_URL"],
    },
    {
        "id": "goose",
        "name": "Goose",
        "description": "Block Goose CLI agent",
        "default_model": "openai/gpt-4.1",
        "requires_api_key": True,
        "env_hint": ["OPENAI_API_KEY", "OPENAI_BASE_URL", "ANTHROPIC_API_KEY"],
    },
    {
        "id": "gemini-cli",
        "name": "Gemini CLI",
        "description": "Google Gemini CLI agent",
        "default_model": "gemini/gemini-2.5-pro",
        "requires_api_key": True,
        "env_hint": ["GEMINI_API_KEY"],
    },
]


def get_supported_agents() -> List[AgentInfo]:
    available_values = {a.value for a in AgentName}
    out: List[AgentInfo] = []
    for item in CURATED_AGENTS:
        if item["id"] in available_values:
            out.append(AgentInfo(**item))
    return out


def _harbor_bin() -> str:
    if VENV_HARBOR.exists():
        return str(VENV_HARBOR)
    return "harbor"


def _parse_harbor_job_output(job_dir: Path) -> Tuple[Optional[float], str]:
    """Scan a Harbor job output directory for reward and verifier stdout/stderr."""
    reward: Optional[float] = None
    verifier_chunks: List[str] = []

    if not job_dir.is_dir():
        return None, ""

    # 1. Check verifier/reward.txt and verifier/reward.json
    for r_json in sorted(job_dir.rglob("reward.json")):
        try:
            data = json.loads(r_json.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                if "reward" in data and isinstance(data["reward"], (int, float)):
                    reward = float(data["reward"])
                elif data:
                    first_val = next(iter(data.values()))
                    if isinstance(first_val, (int, float)):
                        reward = float(first_val)
            elif isinstance(data, (int, float)):
                reward = float(data)
            if reward is not None:
                break
        except Exception:
            pass

    if reward is None:
        for r_txt in sorted(job_dir.rglob("reward.txt")):
            try:
                val = r_txt.read_text(encoding="utf-8", errors="ignore").strip()
                if val:
                    reward = float(val.splitlines()[0].strip())
                    break
            except Exception:
                pass

    # 2. Fallback: parse result.json
    if reward is None:
        for res_file in sorted(job_dir.rglob("result.json")):
            try:
                data = json.loads(res_file.read_text(encoding="utf-8"))
                vr = data.get("verifier_result") if isinstance(data, dict) else None
                if isinstance(vr, dict):
                    rewards = vr.get("rewards")
                    if isinstance(rewards, dict) and rewards:
                        v = rewards.get("reward", next(iter(rewards.values())))
                        if isinstance(v, (int, float)):
                            reward = float(v)
                            break
            except Exception:
                pass

    # 3. Collect verifier stdout / stderr
    for name in ("test-stdout.txt", "test-stderr.txt"):
        for f in sorted(job_dir.rglob(name)):
            try:
                txt = f.read_text(encoding="utf-8", errors="replace").strip()
                if txt:
                    verifier_chunks.append(f"=== {name} ===\n{txt}")
            except Exception:
                pass

    return reward, "\n\n".join(verifier_chunks)


def _extract_reward_from_verifier_result(vr: Any, trial_paths: TrialPaths) -> Tuple[float, str]:
    reward: Optional[float] = None
    if vr is not None and getattr(vr, "rewards", None):
        rewards = vr.rewards
        if isinstance(rewards, dict) and rewards:
            v = rewards.get("reward", next(iter(rewards.values())))
            if isinstance(v, (int, float)):
                reward = float(v)

    if reward is None and trial_paths.reward_json_path.is_file():
        try:
            data = json.loads(trial_paths.reward_json_path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and data:
                v = data.get("reward", next(iter(data.values())))
                if isinstance(v, (int, float)):
                    reward = float(v)
        except Exception:
            pass

    if reward is None and trial_paths.reward_text_path.is_file():
        try:
            val = trial_paths.reward_text_path.read_text(encoding="utf-8", errors="ignore").strip()
            if val:
                reward = float(val.splitlines()[0].strip())
        except Exception:
            pass

    chunks: List[str] = []
    for label, p in (("test-stdout.txt", trial_paths.test_stdout_path), ("test-stderr.txt", trial_paths.test_stderr_path)):
        if p.is_file():
            txt = p.read_text(encoding="utf-8", errors="replace").strip()
            if txt:
                chunks.append(f"=== {label} ===\n{txt}")

    return (reward if reward is not None else 0.0), "\n\n".join(chunks)


# ---------------------------------------------------------------------------
# Oracle & Agent Runs
# ---------------------------------------------------------------------------
def start_oracle_run(dataset_id: str, slug: str) -> Tuple[JobState, RunRecord]:
    ensure_data_dirs()
    task_dir = get_task_dir(dataset_id, slug)
    try:
        raw, _, _ = get_task_detail_base(dataset_id, slug)
        title = raw["title"]
    except Exception:
        title = slug

    run_id = f"run-oracle-{uuid.uuid4().hex[:8]}"
    job_name = f"oracle-{slug}-{uuid.uuid4().hex[:6]}"
    job_out_dir = JOBS_DIR / job_name

    async def _worker(job: JobState) -> Dict[str, Any]:
        t0 = time.monotonic()
        env = build_proxy_env()
        cmd = [
            _harbor_bin(),
            "run",
            "-p",
            str(task_dir),
            "-a",
            "oracle",
            "-o",
            str(JOBS_DIR),
            "--job-name",
            job_name,
        ]
        job_manager.update(job.job_id, stage="running_oracle", progress=15.0)
        rc, lines = await job_manager.run_subprocess(job.job_id, cmd, cwd=task_dir, env=env)
        dur = round(time.monotonic() - t0, 2)

        reward, verifier_out = _parse_harbor_job_output(job_out_dir)
        passed = bool(reward is not None and reward >= 1.0)
        status = "completed" if (rc == 0 or reward is not None) else "failed"
        err = None if status == "completed" else f"harbor run exited with code {rc}"

        runs_manager.update_run(
            run_id,
            status=status,
            passed=passed,
            reward=reward if reward is not None else 0.0,
            duration_sec=dur,
            verifier_output=verifier_out,
            logs="\n".join(lines[-500:]),
            error=err,
        )
        if status == "failed":
            raise RuntimeError(err or "Oracle run failed")
        return {
            "run_id": run_id,
            "reward": reward if reward is not None else 0.0,
            "passed": passed,
            "duration_sec": dur,
            "verifier_output": verifier_out,
        }

    job = job_manager.start_job(
        kind="oracle",
        title=f"Oracle: {dataset_id}/{slug}",
        coro_factory=_worker,
    )
    run = runs_manager.create_run(
        run_id=run_id,
        mode="oracle",
        dataset_id=dataset_id,
        slug=slug,
        task_title=title,
        status="running",
        agent="oracle",
        job_id=job.job_id,
    )
    return job, run


def _inject_agent_credentials_env(
    base_env: Dict[str, str],
    agent: str,
    model: Optional[str],
    api_key: Optional[str],
    api_base: Optional[str],
    extra_env: Dict[str, str],
) -> Dict[str, str]:
    """Inject runtime API keys ONLY into child process env; never persisted or logged."""
    env = dict(base_env)
    model_l = (model or "").lower()
    agent_l = agent.lower()

    if api_key:
        if "anthropic" in model_l or "claude" in agent_l or "claude" in model_l:
            env["ANTHROPIC_API_KEY"] = api_key
        elif "gemini" in model_l or "gemini" in agent_l:
            env["GEMINI_API_KEY"] = api_key
        else:
            env["OPENAI_API_KEY"] = api_key
        # Also set key if agent uses OpenAI-compatible or LiteLLM
        if agent_l in ("terminus-2", "aider", "openhands", "goose"):
            if "anthropic" not in model_l and "gemini" not in model_l:
                env["OPENAI_API_KEY"] = api_key

    if api_base:
        if "anthropic" in model_l or "claude" in agent_l or "claude" in model_l:
            env["ANTHROPIC_BASE_URL"] = api_base
        else:
            env["OPENAI_BASE_URL"] = api_base
            env["OPENAI_API_BASE"] = api_base
        env["LLM_BASE_URL"] = api_base

    for k, v in extra_env.items():
        if k and v is not None:
            env[str(k)] = str(v)

    return env


def start_agent_run(req: AgentRunRequest) -> Tuple[JobState, RunRecord]:
    ensure_data_dirs()
    slug = (req.slug or req.task_slug or "").strip()
    agent = (req.agent or req.agent_name or "").strip()
    model = (req.model or req.model_name or "").strip() or None
    if not slug:
        raise ValueError("slug is required")
    if not agent:
        raise ValueError("agent is required")

    task_dir = get_task_dir(req.dataset_id, slug)
    try:
        raw, _, _ = get_task_detail_base(req.dataset_id, slug)
        title = raw["title"]
    except Exception:
        title = slug

    run_id = f"run-agent-{uuid.uuid4().hex[:8]}"
    job_name = f"agent-{agent}-{slug}-{uuid.uuid4().hex[:6]}"
    job_out_dir = JOBS_DIR / job_name

    # Merge env + extra_env in memory only (never stored in runs.json or config)
    merged_extra: Dict[str, str] = {}
    if req.env:
        merged_extra.update(req.env)
    if req.extra_env:
        merged_extra.update(req.extra_env)

    api_key = req.api_key
    api_base = req.api_base

    async def _worker(job: JobState) -> Dict[str, Any]:
        t0 = time.monotonic()
        env = _inject_agent_credentials_env(
            build_proxy_env(),
            agent=agent,
            model=model,
            api_key=api_key,
            api_base=api_base,
            extra_env=merged_extra,
        )
        cmd = [
            _harbor_bin(),
            "run",
            "-p",
            str(task_dir),
            "-a",
            agent,
        ]
        if model:
            cmd.extend(["-m", model])
        cmd.extend(["-o", str(JOBS_DIR), "--job-name", job_name])

        job_manager.update(job.job_id, stage=f"running_{agent}", progress=15.0)
        job_manager.append_log(
            job.job_id,
            f"[agent] Starting Harbor agent={agent} model={model or '(default)'} on {req.dataset_id}/{slug}",
        )
        rc, lines = await job_manager.run_subprocess(job.job_id, cmd, cwd=task_dir, env=env, log_cmd=False)
        dur = round(time.monotonic() - t0, 2)

        reward, verifier_out = _parse_harbor_job_output(job_out_dir)
        passed = bool(reward is not None and reward >= 1.0)
        status = "completed" if (rc == 0 or reward is not None) else "failed"
        err = None if status == "completed" else f"harbor run exited with code {rc}"

        runs_manager.update_run(
            run_id,
            status=status,
            passed=passed,
            reward=reward if reward is not None else 0.0,
            duration_sec=dur,
            verifier_output=verifier_out,
            logs="\n".join(lines[-500:]),
            error=err,
        )
        if status == "failed":
            raise RuntimeError(err or "Agent run failed")
        return {
            "run_id": run_id,
            "reward": reward if reward is not None else 0.0,
            "passed": passed,
            "duration_sec": dur,
            "verifier_output": verifier_out,
        }

    job = job_manager.start_job(
        kind="agent",
        title=f"Agent ({agent}): {req.dataset_id}/{slug}",
        coro_factory=_worker,
    )
    run = runs_manager.create_run(
        run_id=run_id,
        mode="agent",
        dataset_id=req.dataset_id,
        slug=slug,
        task_title=title,
        status="running",
        agent=agent,
        model=model,
        job_id=job.job_id,
    )
    return job, run


# ---------------------------------------------------------------------------
# Interactive Sandbox Manager
# ---------------------------------------------------------------------------
@dataclass
class SandboxEntry:
    sandbox_id: str
    dataset_id: str
    slug: str
    task_title: str
    submission_mode: str
    task: Task
    trial_paths: TrialPaths
    env: DockerEnvironment
    status: str = "starting"
    container_name: Optional[str] = None
    docker_exec_cmd: Optional[str] = None
    started_at: str = field(default_factory=utc_now_iso)
    job_id: Optional[str] = None
    boot_task: Optional[asyncio.Task] = None
    target_artifacts: List[TargetArtifact] = field(default_factory=list)
    last_verify: Optional[VerifyResult] = None
    error: Optional[str] = None
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def to_info(self) -> SandboxInfo:
        return SandboxInfo(
            sandbox_id=self.sandbox_id,
            dataset_id=self.dataset_id,
            slug=self.slug,
            status=self.status,
            container_name=self.container_name,
            docker_exec_cmd=self.docker_exec_cmd,
            started_at=self.started_at,
            job_id=self.job_id,
            artifacts=list(self.target_artifacts),
            last_verify=self.last_verify,
            error=self.error,
        )


async def _find_main_container_name(session_id: str) -> Optional[str]:
    project_name = _sanitize_docker_compose_project_name(session_id)
    for extra_filters in (
        ["--filter", f"label=com.docker.compose.project={project_name}", "--filter", "label=com.docker.compose.service=main"],
        ["--filter", f"label=com.docker.compose.project={project_name}"],
    ):
        proc = await asyncio.create_subprocess_exec(
            "docker",
            "ps",
            *extra_filters,
            "--format",
            "{{.Names}}",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        out, _ = await proc.communicate()
        names = [line.strip() for line in out.decode("utf-8", errors="ignore").splitlines() if line.strip()]
        if names:
            return names[0]
    return None


class SandboxManager:
    def __init__(self) -> None:
        self._sandboxes: Dict[str, SandboxEntry] = {}

    def find_active_for_task(self, dataset_id: str, slug: str) -> Optional[SandboxEntry]:
        for sb in self._sandboxes.values():
            if sb.dataset_id == dataset_id and sb.slug == slug and sb.status in ("starting", "running"):
                return sb
        return None

    def get_container_name(self, sandbox_id: str) -> Optional[str]:
        sb = self._sandboxes.get(sandbox_id)
        if not sb or sb.status != "running":
            return None
        return sb.container_name

    async def list_sandboxes(self) -> List[SandboxInfo]:
        out: List[SandboxInfo] = []
        for sb in list(self._sandboxes.values()):
            if sb.status == "running":
                await self._refresh_artifacts(sb)
            out.append(sb.to_info())
        return out

    async def get_sandbox_info(self, sandbox_id: str, refresh_artifacts: bool = True) -> Optional[SandboxInfo]:
        sb = self._sandboxes.get(sandbox_id)
        if not sb:
            return None
        if refresh_artifacts and sb.status == "running":
            await self._refresh_artifacts(sb)
        return sb.to_info()

    async def _refresh_artifacts(self, sb: SandboxEntry) -> None:
        if not sb.container_name or not sb.target_artifacts:
            return
        updated: List[TargetArtifact] = []
        for art in sb.target_artifacts:
            exists = False
            size_bytes: Optional[int] = None
            try:
                proc = await asyncio.create_subprocess_exec(
                    "docker",
                    "exec",
                    sb.container_name,
                    "stat",
                    "-c",
                    "%s",
                    art.path,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                out, _ = await asyncio.wait_for(proc.communicate(), timeout=5.0)
                if proc.returncode == 0:
                    s = out.decode("utf-8", errors="ignore").strip()
                    exists = True
                    size_bytes = int(s) if s.isdigit() else 0
            except Exception:
                pass
            updated.append(
                TargetArtifact(
                    path=art.path,
                    description=art.description,
                    format=art.format,
                    exists=exists,
                    size_bytes=size_bytes,
                )
            )
        sb.target_artifacts = updated

    async def start_sandbox(self, dataset_id: str, slug: str) -> SandboxInfo:
        ensure_data_dirs()
        existing = self.find_active_for_task(dataset_id, slug)
        if existing:
            if existing.status == "running":
                await self._refresh_artifacts(existing)
            return existing.to_info()

        task_dir = get_task_dir(dataset_id, slug)
        raw, _, _ = get_task_detail_base(dataset_id, slug)

        sandbox_id = f"sb-{slug[:18]}-{uuid.uuid4().hex[:6]}".lower()
        sandbox_id = re.sub(r"[^a-z0-9\-]", "-", sandbox_id)
        trial_dir = SANDBOXES_DIR / sandbox_id
        trial_paths = TrialPaths(trial_dir)
        trial_paths.mkdir()

        task = Task(task_dir)
        env = DockerEnvironment(
            environment_dir=task.paths.environment_dir,
            environment_name=task.short_name,
            session_id=sandbox_id,
            trial_paths=trial_paths,
            task_env_config=task.config.environment,
            keep_containers=True,
        )

        entry = SandboxEntry(
            sandbox_id=sandbox_id,
            dataset_id=dataset_id,
            slug=slug,
            task_title=raw["title"],
            submission_mode=raw["submission_mode"],
            task=task,
            trial_paths=trial_paths,
            env=env,
            status="starting",
            target_artifacts=list(raw.get("target_artifacts") or []),
        )
        self._sandboxes[sandbox_id] = entry

        async def _boot(job: JobState) -> Dict[str, Any]:
            job_manager.update(job.job_id, stage="starting_compose", progress=20.0)
            job_manager.append_log(
                job.job_id,
                f"[sandbox] Starting Harbor DockerEnvironment for {dataset_id}/{slug} (session={sandbox_id})...",
            )
            try:
                await env.start(force_build=False)
                job_manager.update(job.job_id, stage="locating_container", progress=85.0)
                cname = await _find_main_container_name(sandbox_id)
                if not cname:
                    raise RuntimeError("Compose started but main attacker container was not found.")
                if entry.status in ("stopping", "stopped"):
                    raise asyncio.CancelledError("Sandbox stopped during startup")
                entry.container_name = cname
                entry.docker_exec_cmd = f"docker exec -it {cname} bash"
                entry.status = "running"
                await self._refresh_artifacts(entry)
                job_manager.append_log(
                    job.job_id,
                    f"[sandbox] Ready! Main container: {cname} | CLI: {entry.docker_exec_cmd}",
                )
                return entry.to_info().model_dump()
            except asyncio.CancelledError:
                job_manager.append_log(job.job_id, "[sandbox] Startup cancelled.")
                raise
            except Exception as exc:
                entry.status = "error"
                entry.error = str(exc)
                job_manager.append_log(job.job_id, f"[sandbox] Failed to start: {exc}")
                try:
                    await env.stop(delete=True)
                except Exception:
                    pass
                raise

        job = job_manager.start_job(
            kind="sandbox_start",
            title=f"Start sandbox: {dataset_id}/{slug}",
            coro_factory=_boot,
        )
        entry.job_id = job.job_id
        entry.boot_task = job.task
        return entry.to_info()

    async def submit_answer(self, sandbox_id: str, req: SandboxSubmitAnswerRequest) -> VerifyResult:
        sb = self._sandboxes.get(sandbox_id)
        if not sb:
            raise KeyError(f"Sandbox not found: {sandbox_id}")
        if sb.status != "running" or not sb.container_name:
            raise ValueError(f"Sandbox '{sandbox_id}' is not running (status={sb.status})")

        mode = (req.mode or sb.submission_mode or "flag").lower()
        if mode == "flag":
            target_path = "/logs/artifacts/flag.txt"
            raw_val = req.flag if req.flag is not None else (req.content if req.content is not None else req.value)
            if raw_val is None or not str(raw_val).strip():
                raise ValueError("Flag value cannot be empty")
            payload_bytes = (str(raw_val).strip() + "\n").encode("utf-8")
        elif mode == "artifact":
            raw_path = (req.artifact_path or req.path or "").strip()
            if not raw_path:
                raise ValueError("artifact_path is required")
            norm_path = posixpath.normpath(raw_path)
            if not norm_path.startswith("/logs/artifacts/") or norm_path == "/logs/artifacts":
                raise ValueError("artifact_path must be inside /logs/artifacts/")
            if not re.fullmatch(r"/logs/artifacts/[A-Za-z0-9_.\-/]+", norm_path):
                raise ValueError("artifact_path contains invalid characters")
            target_path = norm_path
            raw_content = req.content if req.content is not None else (req.value or "")
            if req.is_base64:
                try:
                    payload_bytes = base64.b64decode(raw_content, validate=True)
                except Exception as exc:
                    raise ValueError(f"Invalid base64 content: {exc}")
            else:
                payload_bytes = str(raw_content).encode("utf-8")
        else:
            raise ValueError(f"Unsupported submission mode: {mode}")

        # Safely write payload into container via stdin -> base64 -d (no shell interpolation of user content)
        parent_dir = posixpath.dirname(target_path)
        b64_bytes = base64.b64encode(payload_bytes)
        async with sb.lock:
            proc = await asyncio.create_subprocess_exec(
                "docker",
                "exec",
                "-i",
                sb.container_name,
                "sh",
                "-c",
                'mkdir -p "$1" && base64 -d > "$2"',
                "--",
                parent_dir,
                target_path,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            _, stderr = await asyncio.wait_for(proc.communicate(input=b64_bytes), timeout=15.0)
            if proc.returncode != 0:
                err_msg = stderr.decode("utf-8", errors="replace").strip()
                raise RuntimeError(f"Failed to write {target_path} into container: {err_msg}")

            await self._refresh_artifacts(sb)

        if req.auto_verify:
            res = await self.verify_sandbox(sandbox_id, submitted_path=target_path)
            return res

        return VerifyResult(
            sandbox_id=sandbox_id,
            status="submitted",
            passed=False,
            reward=0.0,
            submitted_path=target_path,
            verifier_output=f"Written {len(payload_bytes)} bytes to {target_path}.",
            timestamp=utc_now_iso(),
        )

    async def verify_sandbox(self, sandbox_id: str, submitted_path: Optional[str] = None) -> VerifyResult:
        sb = self._sandboxes.get(sandbox_id)
        if not sb:
            raise KeyError(f"Sandbox not found: {sandbox_id}")
        if sb.status != "running":
            raise ValueError(f"Sandbox '{sandbox_id}' is not running (status={sb.status})")

        t0 = time.monotonic()
        async with sb.lock:
            verifier_mode = getattr(sb.task.config.verifier, "environment_mode", "shared")
            timeout_sec = getattr(sb.task.config.verifier, "timeout_sec", 300.0) or 300.0

            try:
                if verifier_mode == "separate":
                    vr = await self._verify_separate(sb, timeout_sec)
                else:
                    verifier = Verifier(
                        task=sb.task,
                        trial_paths=sb.trial_paths,
                        environment=sb.env,
                        logger=logger,
                    )
                    vr = await asyncio.wait_for(verifier.verify(), timeout=timeout_sec)

                reward, v_out = _extract_reward_from_verifier_result(vr, sb.trial_paths)
                dur = round(time.monotonic() - t0, 2)
                passed = reward >= 1.0

                run_rec = runs_manager.create_run(
                    mode="interactive",
                    dataset_id=sb.dataset_id,
                    slug=sb.slug,
                    task_title=sb.task_title,
                    status="completed",
                    passed=passed,
                    reward=reward,
                    duration_sec=dur,
                    verifier_output=v_out,
                )
                result = VerifyResult(
                    run_id=run_rec.id,
                    sandbox_id=sandbox_id,
                    status="completed",
                    passed=passed,
                    reward=reward,
                    duration_sec=dur,
                    verifier_output=v_out,
                    submitted_path=submitted_path,
                    timestamp=utc_now_iso(),
                )
                sb.last_verify = result
                await self._refresh_artifacts(sb)
                return result
            except Exception as exc:
                dur = round(time.monotonic() - t0, 2)
                run_rec = runs_manager.create_run(
                    mode="interactive",
                    dataset_id=sb.dataset_id,
                    slug=sb.slug,
                    task_title=sb.task_title,
                    status="failed",
                    passed=False,
                    reward=0.0,
                    duration_sec=dur,
                    error=str(exc),
                )
                result = VerifyResult(
                    run_id=run_rec.id,
                    sandbox_id=sandbox_id,
                    status="failed",
                    passed=False,
                    reward=0.0,
                    duration_sec=dur,
                    error=str(exc),
                    submitted_path=submitted_path,
                    timestamp=utc_now_iso(),
                )
                sb.last_verify = result
                return result

    async def _verify_separate(self, sb: SandboxEntry, timeout_sec: float) -> Any:
        """Run collect hooks + separate verifier container WITHOUT stopping the interactive sandbox."""
        task = sb.task
        env = sb.env
        trial_paths = sb.trial_paths

        # 1. Run verifier.collect hooks best-effort on the live sandbox services
        hooks = getattr(task.config.verifier, "collect", None) or []
        for hook in hooks:
            try:
                await env.service_exec(
                    hook.command,
                    service=hook.service,
                    timeout_sec=int(getattr(hook, "timeout_sec", 120) or 120),
                    user=getattr(hook, "user", None),
                )
            except Exception as exc:
                logger.warning("Collect hook on service '%s' failed: %s", hook.service, exc)

        # 2. Download declared artifacts from live sandbox into trial_paths.artifacts_dir
        artifacts_cfg = getattr(task.config, "artifacts", None) or []
        agent_env_paths = EnvironmentPaths.for_os(env.os)
        artifact_handler = ArtifactHandler(artifacts=artifacts_cfg, logger=logger)
        artifact_handler.begin_collection()
        await artifact_handler.download_artifacts(
            env,
            trial_paths.artifacts_dir,
            source_artifacts_dir=agent_env_paths.artifacts_dir,
            artifacts=artifacts_cfg,
        )

        # 3. Start a temporary separate verifier DockerEnvironment, verify, then tear ONLY it down
        definition = resolve_verifier_environment_definition(task.config, task.paths)
        if definition is None:
            raise RuntimeError("Separate verifier mode did not resolve a verifier environment definition")

        ver_session_id = f"{sb.sandbox_id}-v-{uuid.uuid4().hex[:5]}"
        ver_env = DockerEnvironment(
            environment_dir=definition.directory,
            environment_name=task.short_name,
            session_id=ver_session_id,
            trial_paths=trial_paths,
            task_env_config=definition.config,
            keep_containers=False,
        )
        try:
            await ver_env.start(force_build=False)
            ver_env_paths = EnvironmentPaths.for_os(ver_env.os)
            await ver_env.empty_dirs([ver_env_paths.verifier_dir], chmod=True)
            await artifact_handler.upload_artifacts(
                ver_env,
                artifacts_dir=trial_paths.artifacts_dir,
                source_artifacts_dir=agent_env_paths.artifacts_dir,
                target_artifacts_dir=ver_env_paths.artifacts_dir,
                artifacts=artifacts_cfg,
            )
            verifier = Verifier(
                task=task,
                trial_paths=trial_paths,
                environment=ver_env,
                logger=logger,
                skip_tests_upload=definition.bundled_tests,
            )
            return await asyncio.wait_for(verifier.verify(), timeout=timeout_sec)
        finally:
            try:
                await ver_env.stop(delete=True)
            except Exception as exc:
                logger.warning("Failed to stop temporary verifier env %s: %s", ver_session_id, exc)

    async def stop_sandbox(self, sandbox_id: str) -> None:
        sb = self._sandboxes.get(sandbox_id)
        if not sb:
            raise KeyError(f"Sandbox not found: {sandbox_id}")
        sb.status = "stopping"
        try:
            # Cancel any in-flight startup task and wait for it to exit before tearing down
            if sb.job_id:
                try:
                    await job_manager.cancel_job(sb.job_id)
                except Exception:
                    pass
            if sb.boot_task is not None and not sb.boot_task.done():
                sb.boot_task.cancel()
                await asyncio.gather(sb.boot_task, return_exceptions=True)

            if hasattr(sb.env, "_keep_containers"):
                sb.env._keep_containers = False
            try:
                await sb.env.stop(delete=True)
            except Exception as exc:
                logger.warning("env.stop error for %s: %s", sandbox_id, exc)
            # Belt-and-suspenders: guarantee compose project containers/networks/volumes are removed
            raw_session = str(getattr(sb.env, "session_id", None) or sandbox_id)
            project_name = _sanitize_docker_compose_project_name(raw_session)
            proc = await asyncio.create_subprocess_exec(
                "docker", "compose", "-p", project_name, "down", "-v", "--remove-orphans",
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.DEVNULL,
            )
            await proc.wait()
        finally:
            sb.status = "stopped"
            sb.container_name = None
            sb.docker_exec_cmd = None
            self._sandboxes.pop(sandbox_id, None)

    async def shutdown(self) -> None:
        for sb_id in list(self._sandboxes.keys()):
            try:
                await self.stop_sandbox(sb_id)
            except Exception as exc:
                logger.warning("Error stopping sandbox %s during shutdown: %s", sb_id, exc)


sandbox_manager = SandboxManager()
