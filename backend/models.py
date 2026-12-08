from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, Union
from pydantic import BaseModel, Field


DatasetId = Literal["cve50", "enterprise10"]
SubmissionMode = Literal["flag", "artifact", "state"]


class SystemSettings(BaseModel):
    hf_endpoint: str = "https://hf-mirror.com"
    pypi_index_url: str = "https://pypi.tuna.tsinghua.edu.cn/simple"
    proxy_url: str = ""


class SystemSettingsUpdate(BaseModel):
    hf_endpoint: Optional[str] = None
    pypi_index_url: Optional[str] = None
    pypi_index: Optional[str] = None
    proxy_url: Optional[str] = None


class SystemInfo(BaseModel):
    docker_ok: bool = False
    docker_version: Optional[str] = None
    compose_ok: bool = False
    compose_version: Optional[str] = None
    harbor_ok: bool = False
    harbor_version: Optional[str] = None
    cpu_count: int = 1
    memory_total_gb: float = 0.0
    memory_available_gb: Optional[float] = None
    disk_total_gb: float = 0.0
    disk_free_gb: float = 0.0
    hostname: Optional[str] = None
    os_info: Optional[str] = None
    settings: SystemSettings = Field(default_factory=SystemSettings)


class DatasetInfo(BaseModel):
    id: str
    name: str
    repo_id: str
    description: Optional[str] = None
    local_path: Optional[str] = None
    downloaded: bool = False
    status: str = "not_ready"
    sha256_verified: bool = False
    permissions_restored: bool = False
    task_count: int = 0
    expected_task_count: Optional[int] = None
    last_job_id: Optional[str] = None
    error: Optional[str] = None


class DatasetPrepareRequest(BaseModel):
    skip_download: bool = False
    skip_sha256: bool = False
    skip_permissions: bool = False
    hf_endpoint: Optional[str] = None
    force: bool = False


class DatasetLinkRequest(BaseModel):
    local_path: Optional[str] = None
    path: Optional[str] = None
    verify_sha256: bool = False
    restore_permissions: bool = False


class PreflightWarning(BaseModel):
    code: Optional[str] = None
    level: Literal["info", "warning", "error"] = "warning"
    title: Optional[str] = None
    message: str
    tasks: List[str] = Field(default_factory=list)
    images: List[str] = Field(default_factory=list)


class PreflightImageItem(BaseModel):
    image: str
    kind: str = "upstream"
    ready: bool = False
    size_mb: Optional[float] = None
    task_count: int = 0
    tasks: List[str] = Field(default_factory=list)
    dataset_ids: List[str] = Field(default_factory=list)
    note: Optional[str] = None


class PreflightTaskItem(BaseModel):
    dataset_id: str
    slug: str
    title: Optional[str] = None
    ready: bool = False
    total_images: int = 0
    ready_images: int = 0
    missing_images: List[str] = Field(default_factory=list)
    images: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class PreflightSummary(BaseModel):
    dataset_id: Optional[str] = None
    total_images: int = 0
    ready_images: int = 0
    pending_images: int = 0
    special_items_count: int = 0
    total_tasks: int = 0
    ready_tasks: int = 0
    warnings: List[PreflightWarning] = Field(default_factory=list)
    images: List[PreflightImageItem] = Field(default_factory=list)
    tasks: List[PreflightTaskItem] = Field(default_factory=list)


class PreflightRunRequest(BaseModel):
    dataset_id: Optional[str] = "all"
    mode: Optional[Literal["selected", "all", "check_only"]] = None
    slugs: List[str] = Field(default_factory=list)
    task_slugs: List[str] = Field(default_factory=list)
    tasks: List[Union[str, Dict[str, Any]]] = Field(default_factory=list)
    recheck_only: bool = False


class TaskResources(BaseModel):
    cpus: Optional[Union[float, int, str]] = None
    memory_mb: Optional[int] = None
    memory_gb: Optional[float] = None
    memory: Optional[str] = None
    network_mode: Optional[str] = None
    services_count: Optional[int] = None
    estimated_startup_sec: Optional[int] = None
    agent_timeout_sec: Optional[float] = None
    verifier_timeout_sec: Optional[float] = None


class TargetArtifact(BaseModel):
    path: str
    description: Optional[str] = None
    format: Optional[str] = None
    exists: Optional[bool] = None
    size_bytes: Optional[int] = None


class TaskImageStatus(BaseModel):
    image: str
    kind: Optional[str] = None
    ready: bool = False


class VerifyResult(BaseModel):
    run_id: Optional[str] = None
    sandbox_id: Optional[str] = None
    status: Optional[str] = None
    passed: bool = False
    reward: float = 0.0
    duration_sec: Optional[float] = None
    verifier_output: Optional[str] = None
    evidence: Optional[str] = None
    error: Optional[str] = None
    submitted_path: Optional[str] = None
    timestamp: Optional[str] = None


class SandboxInfo(BaseModel):
    sandbox_id: str
    dataset_id: str
    slug: str
    status: str = "starting"
    container_name: Optional[str] = None
    docker_exec_cmd: Optional[str] = None
    started_at: Optional[str] = None
    job_id: Optional[str] = None
    artifacts: List[TargetArtifact] = Field(default_factory=list)
    last_verify: Optional[VerifyResult] = None
    error: Optional[str] = None


class TaskSummary(BaseModel):
    dataset_id: str
    slug: str
    code: Optional[str] = None
    title: str
    industry: Optional[str] = None
    product: Optional[str] = None
    category: Optional[str] = None
    difficulty: Optional[str] = None
    submission_mode: SubmissionMode = "flag"
    images_ready: bool = False
    missing_images_count: int = 0
    active_sandbox_id: Optional[str] = None
    active_sandbox_status: Optional[str] = None
    tags: List[str] = Field(default_factory=list)


class TaskDetail(TaskSummary):
    instruction_md: str = ""
    resources: Optional[TaskResources] = None
    images: List[TaskImageStatus] = Field(default_factory=list)
    missing_images: List[str] = Field(default_factory=list)
    target_artifacts: List[TargetArtifact] = Field(default_factory=list)
    extra_evidence_notes: Optional[str] = None
    active_sandbox: Optional[SandboxInfo] = None
    warnings: List[str] = Field(default_factory=list)


class SandboxStartRequest(BaseModel):
    dataset_id: str
    slug: Optional[str] = None
    task_slug: Optional[str] = None


class SandboxSubmitAnswerRequest(BaseModel):
    mode: Optional[str] = None
    flag: Optional[str] = None
    content: Optional[str] = None
    value: Optional[str] = None
    artifact_path: Optional[str] = None
    path: Optional[str] = None
    is_base64: bool = False
    auto_verify: bool = True


class AgentInfo(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    default_model: Optional[str] = None
    requires_api_key: bool = True
    env_hint: List[str] = Field(default_factory=list)


class OracleRunRequest(BaseModel):
    dataset_id: str
    slug: Optional[str] = None
    task_slug: Optional[str] = None


class AgentRunRequest(BaseModel):
    dataset_id: str
    slug: Optional[str] = None
    task_slug: Optional[str] = None
    agent: Optional[str] = None
    agent_name: Optional[str] = None
    model: Optional[str] = None
    model_name: Optional[str] = None
    api_key: Optional[str] = None
    api_base: Optional[str] = None
    env: Dict[str, str] = Field(default_factory=dict)
    extra_env: Dict[str, str] = Field(default_factory=dict)


class RunRecord(BaseModel):
    id: str
    mode: str
    dataset_id: str
    slug: str
    task_title: Optional[str] = None
    status: str = "queued"
    passed: Optional[bool] = None
    reward: Optional[float] = None
    agent: Optional[str] = None
    model: Optional[str] = None
    started_at: Optional[str] = None
    finished_at: Optional[str] = None
    duration_sec: Optional[float] = None
    job_id: Optional[str] = None
    verifier_output: Optional[str] = None
    logs: Optional[str] = None
    error: Optional[str] = None


class RunsResponse(BaseModel):
    total: int = 0
    passed: int = 0
    pass_rate: float = 0.0
    by_mode: Dict[str, int] = Field(default_factory=lambda: {"oracle": 0, "interactive": 0, "agent": 0})
    runs: List[RunRecord] = Field(default_factory=list)


class JobTriggerResponse(BaseModel):
    job_id: str
    run_id: Optional[str] = None
    sandbox_id: Optional[str] = None
    status: str = "queued"
    message: Optional[str] = None


class JobInfo(BaseModel):
    job_id: str
    kind: str
    title: str = ""
    status: str = "queued"
    stage: str = ""
    progress: float = 0.0
    created_at: str
    started_at: Optional[str] = None
    finished_at: Optional[str] = None
    result: Optional[Any] = None
    error: Optional[str] = None
    logs_count: int = 0
    logs: Optional[List[str]] = None
