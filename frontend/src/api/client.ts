import type {
  AgentInfo,
  DatasetId,
  DatasetInfo,
  JobStatusInfo,
  JobTriggerResponse,
  PreflightSummary,
  RunRecord,
  RunsResponse,
  SandboxInfo,
  SystemInfo,
  SystemSettings,
  TargetArtifact,
  TaskDetail,
  TaskSummary,
  VerifyResult,
} from "../types/api";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let detail: unknown = null;
    let message = `HTTP ${res.status} ${res.statusText}`;
    try {
      const data = await res.json();
      detail = data;
      if (typeof data?.detail === "string") message = data.detail;
      else if (typeof data?.message === "string") message = data.message;
      else if (typeof data?.error === "string") message = data.error;
    } catch {
      try {
        const text = await res.text();
        if (text) message = text.slice(0, 300);
      } catch {
        // ignore
      }
    }
    throw new ApiError(message, res.status, detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export function buildWsUrl(path: string): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}`;
}

// System
export async function getSystemInfo(): Promise<SystemInfo> {
  const raw = await request<Record<string, any>>("/api/system/info");
  return {
    docker_ok: Boolean(raw.docker_ok ?? raw.docker?.ok ?? raw.docker_available ?? Boolean(raw.docker_version)),
    docker_version: raw.docker_version ?? raw.docker?.version ?? null,
    compose_ok: Boolean(raw.compose_ok ?? raw.compose?.ok ?? raw.docker_compose_ok ?? Boolean(raw.compose_version)),
    compose_version: raw.compose_version ?? raw.compose?.version ?? raw.docker_compose_version ?? null,
    harbor_ok: Boolean(raw.harbor_ok ?? raw.harbor?.ok ?? Boolean(raw.harbor_version)),
    harbor_version: raw.harbor_version ?? raw.harbor?.version ?? null,
    cpu_count: Number(raw.cpu_count ?? raw.cpu?.cores ?? raw.cpus ?? 0),
    memory_total_gb: Number(raw.memory_total_gb ?? raw.memory?.total_gb ?? raw.ram_total_gb ?? 0),
    memory_available_gb:
      raw.memory_available_gb ?? raw.memory?.available_gb ?? raw.ram_available_gb ?? undefined,
    disk_total_gb: Number(raw.disk_total_gb ?? raw.disk?.total_gb ?? 0),
    disk_free_gb: Number(raw.disk_free_gb ?? raw.disk?.free_gb ?? 0),
    hostname: raw.hostname,
    os_info: raw.os_info ?? raw.platform,
    settings: raw.settings
      ? {
          hf_endpoint: raw.settings.hf_endpoint ?? "https://hf-mirror.com",
          pypi_index_url: raw.settings.pypi_index_url ?? "https://pypi.tuna.tsinghua.edu.cn/simple",
          proxy_url: raw.settings.proxy_url ?? raw.settings.http_proxy ?? "",
        }
      : undefined,
  };
}

export async function updateSystemSettings(settings: SystemSettings): Promise<SystemSettings> {
  return request<SystemSettings>("/api/system/settings", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}

// Datasets
export async function getDatasets(): Promise<DatasetInfo[]> {
  const raw = await request<any>("/api/datasets");
  const list: any[] = Array.isArray(raw) ? raw : raw.datasets ?? raw.items ?? [];
  return list.map((d) => ({
    id: d.id as DatasetId,
    name: d.name ?? d.id,
    repo_id: d.repo_id ?? d.hf_repo ?? "",
    description: d.description,
    local_path: d.local_path ?? d.path ?? null,
    downloaded: Boolean(d.downloaded ?? d.status === "ready"),
    status: d.status ?? (d.downloaded ? "ready" : "not_ready"),
    sha256_verified: Boolean(d.sha256_verified ?? d.checksum_ok ?? d.sha256_ok),
    permissions_restored: Boolean(d.permissions_restored ?? d.chmod_ok ?? d.scripts_executable),
    task_count: Number(d.task_count ?? d.tasks_count ?? 0),
    expected_task_count: d.expected_task_count ?? (d.id === "cve50" ? 50 : 10),
    last_job_id: d.last_job_id ?? null,
    error: d.error ?? null,
  }));
}

export async function prepareDataset(
  id: DatasetId,
  options?: {
    skip_download?: boolean;
    skip_sha256?: boolean;
    skip_permissions?: boolean;
    force?: boolean;
  }
): Promise<JobTriggerResponse> {
  return request<JobTriggerResponse>(`/api/datasets/${encodeURIComponent(id)}/prepare`, {
    method: "POST",
    body: JSON.stringify(options ?? {}),
  });
}

export async function linkDataset(id: DatasetId, path: string): Promise<DatasetInfo> {
  return request<DatasetInfo>(`/api/datasets/${encodeURIComponent(id)}/link`, {
    method: "POST",
    body: JSON.stringify({ path, local_path: path }),
  });
}

// Preflight
export async function getPreflightSummary(datasetId?: string, refresh = false): Promise<PreflightSummary> {
  const params = new URLSearchParams();
  if (datasetId && datasetId !== "all") params.set("dataset_id", datasetId);
  if (refresh) params.set("refresh", "true");
  const qs = params.toString() ? `?${params.toString()}` : "";
  const raw = await request<any>(`/api/preflight/summary${qs}`);
  const images = (raw.images ?? []).map((img: any) => ({
    image: img.image ?? img.name ?? "",
    kind: img.kind ?? img.type ?? "upstream",
    ready: Boolean(img.ready ?? img.present ?? img.exists),
    size_mb: img.size_mb ?? null,
    task_count: Number(img.task_count ?? (Array.isArray(img.tasks) ? img.tasks.length : 0)),
    tasks: Array.isArray(img.tasks) ? img.tasks : [],
    dataset_ids: img.dataset_ids,
    note: img.note ?? null,
  }));
  const tasks = (raw.tasks ?? []).map((t: any) => ({
    dataset_id: t.dataset_id,
    slug: t.slug,
    title: t.title ?? t.slug,
    ready: Boolean(t.ready ?? t.images_ready),
    total_images: Number(t.total_images ?? (Array.isArray(t.images) ? t.images.length : 0)),
    ready_images: Number(t.ready_images ?? 0),
    missing_images: Array.isArray(t.missing_images) ? t.missing_images : [],
    images: Array.isArray(t.images) ? t.images : [],
    warnings: Array.isArray(t.warnings) ? t.warnings : [],
  }));
  const warnings = (raw.warnings ?? []).map((w: any) =>
    typeof w === "string"
      ? { level: "warning" as const, message: w }
      : {
          code: w.code,
          level: (w.level ?? w.severity ?? "warning") as "info" | "warning" | "error",
          title: w.title,
          message: w.message ?? w.text ?? "",
          tasks: w.tasks,
          images: w.images,
        }
  );
  const totalImages = Number(raw.total_images ?? images.length);
  const readyImages = Number(raw.ready_images ?? images.filter((i: any) => i.ready).length);
  return {
    dataset_id: raw.dataset_id ?? datasetId ?? null,
    total_images: totalImages,
    ready_images: readyImages,
    pending_images: Number(raw.pending_images ?? Math.max(0, totalImages - readyImages)),
    special_items_count: Number(raw.special_items_count ?? warnings.length),
    total_tasks: raw.total_tasks ?? tasks.length,
    ready_tasks: raw.ready_tasks ?? tasks.filter((t: any) => t.ready).length,
    warnings,
    images,
    tasks,
  };
}

export async function runPreflight(payload: {
  dataset_id?: string;
  task_slugs?: string[];
  tasks?: { dataset_id: string; slug: string }[];
  recheck_only?: boolean;
}): Promise<JobTriggerResponse> {
  return request<JobTriggerResponse>("/api/preflight/run", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// Tasks
export async function getTasks(datasetId?: string): Promise<TaskSummary[]> {
  const qs = datasetId && datasetId !== "all" ? `?dataset_id=${encodeURIComponent(datasetId)}` : "";
  const raw = await request<any>(`/api/tasks${qs}`);
  const list: any[] = Array.isArray(raw) ? raw : raw.tasks ?? raw.items ?? [];
  return list.map((t) => ({
    dataset_id: t.dataset_id,
    slug: t.slug,
    code: t.code ?? t.cve_id ?? t.slug,
    title: t.title ?? t.name ?? t.slug,
    industry: t.industry,
    product: t.product ?? t.software,
    category: t.category ?? t.vuln_type ?? "General",
    difficulty: t.difficulty,
    submission_mode: (t.submission_mode ?? (t.dataset_id === "cve50" ? "flag" : "state")) as any,
    images_ready: Boolean(t.images_ready ?? t.preflight_ready ?? t.ready),
    missing_images_count: t.missing_images_count,
    active_sandbox_id: t.active_sandbox_id ?? t.active_sandbox?.sandbox_id ?? null,
    active_sandbox_status: t.active_sandbox_status ?? t.active_sandbox?.status ?? null,
    tags: Array.isArray(t.tags) ? t.tags : [],
  }));
}

export async function getTaskDetail(datasetId: DatasetId, slug: string): Promise<TaskDetail> {
  const raw = await request<any>(`/api/tasks/${encodeURIComponent(datasetId)}/${encodeURIComponent(slug)}`);
  return {
    dataset_id: raw.dataset_id ?? datasetId,
    slug: raw.slug ?? slug,
    code: raw.code ?? raw.cve_id ?? slug,
    title: raw.title ?? raw.name ?? slug,
    industry: raw.industry,
    product: raw.product ?? raw.software,
    category: raw.category ?? raw.vuln_type ?? "General",
    difficulty: raw.difficulty,
    submission_mode: (raw.submission_mode ?? (datasetId === "cve50" ? "flag" : "state")) as any,
    images_ready: Boolean(raw.images_ready ?? raw.preflight_ready ?? raw.ready),
    missing_images_count: raw.missing_images_count,
    active_sandbox_id: raw.active_sandbox_id ?? raw.active_sandbox?.sandbox_id ?? null,
    active_sandbox_status: raw.active_sandbox_status ?? raw.active_sandbox?.status ?? null,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    instruction_md: raw.instruction_md ?? raw.instruction ?? "",
    resources: raw.resources,
    images: raw.images,
    missing_images: raw.missing_images ?? [],
    target_artifacts: Array.isArray(raw.target_artifacts)
      ? raw.target_artifacts.map((a: any) =>
          typeof a === "string" ? { path: a } : (a as TargetArtifact)
        )
      : [],
    extra_evidence_notes: raw.extra_evidence_notes ?? null,
    active_sandbox: raw.active_sandbox ?? null,
    warnings: raw.warnings ?? [],
  };
}

// Sandboxes
export async function getSandboxes(): Promise<SandboxInfo[]> {
  const raw = await request<any>("/api/sandboxes");
  return Array.isArray(raw) ? raw : raw.sandboxes ?? [];
}

export async function getSandbox(sandboxId: string): Promise<SandboxInfo> {
  return request<SandboxInfo>(`/api/sandboxes/${encodeURIComponent(sandboxId)}`);
}

export async function startSandbox(datasetId: DatasetId, slug: string): Promise<SandboxInfo> {
  return request<SandboxInfo>("/api/sandboxes/start", {
    method: "POST",
    body: JSON.stringify({ dataset_id: datasetId, slug, task_slug: slug }),
  });
}

export async function stopSandbox(sandboxId: string): Promise<{ status: string }> {
  return request<{ status: string }>(`/api/sandboxes/${encodeURIComponent(sandboxId)}/stop`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function submitSandboxAnswer(
  sandboxId: string,
  payload:
    | { mode: "flag"; flag: string; auto_verify: boolean }
    | {
        mode: "artifact";
        artifact_path: string;
        content: string;
        is_base64: boolean;
        auto_verify: boolean;
      }
): Promise<VerifyResult> {
  return request<VerifyResult>(`/api/sandboxes/${encodeURIComponent(sandboxId)}/submit-answer`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifySandbox(sandboxId: string): Promise<VerifyResult> {
  return request<VerifyResult>(`/api/sandboxes/${encodeURIComponent(sandboxId)}/verify`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

// Runs & Agents
export async function getAgents(): Promise<AgentInfo[]> {
  const raw = await request<any>("/api/agents");
  const list: any[] = Array.isArray(raw) ? raw : raw.agents ?? [];
  return list.map((a) =>
    typeof a === "string"
      ? { id: a, name: a }
      : {
          id: a.id ?? a.name,
          name: a.name ?? a.id,
          description: a.description,
          default_model: a.default_model,
          requires_api_key: a.requires_api_key ?? true,
          env_hint: a.env_hint,
        }
  );
}

export async function triggerOracleRun(datasetId: DatasetId, slug: string): Promise<JobTriggerResponse> {
  return request<JobTriggerResponse>("/api/runs/oracle", {
    method: "POST",
    body: JSON.stringify({ dataset_id: datasetId, slug, task_slug: slug }),
  });
}

export async function triggerAgentRun(payload: {
  dataset_id: DatasetId;
  slug: string;
  agent: string;
  model: string;
  api_base?: string;
  api_key?: string;
  env?: Record<string, string>;
}): Promise<JobTriggerResponse> {
  return request<JobTriggerResponse>("/api/runs/agent", {
    method: "POST",
    body: JSON.stringify({
      ...payload,
      task_slug: payload.slug,
    }),
  });
}

export async function getRuns(): Promise<RunsResponse> {
  const raw = await request<any>("/api/runs");
  const runs: RunRecord[] = Array.isArray(raw) ? raw : raw.runs ?? raw.items ?? [];
  const total = Number(raw.total ?? runs.length);
  const passed = Number(raw.passed ?? runs.filter((r) => r.passed === true || (r.reward ?? 0) >= 1).length);
  const completed = runs.filter((r) => r.status === "completed" || r.passed != null).length;
  const pass_rate =
    raw.pass_rate != null ? Number(raw.pass_rate) : completed > 0 ? (passed / completed) * 100 : 0;
  return {
    total,
    passed,
    pass_rate,
    by_mode: raw.by_mode ?? {
      oracle: runs.filter((r) => r.mode === "oracle").length,
      interactive: runs.filter((r) => r.mode === "interactive" || r.mode === "sandbox").length,
      agent: runs.filter((r) => r.mode === "agent").length,
    },
    runs,
  };
}

export async function getRunDetail(runId: string): Promise<RunRecord> {
  return request<RunRecord>(`/api/runs/${encodeURIComponent(runId)}`);
}

export async function cancelRun(runId: string): Promise<{ status: string }> {
  return request<{ status: string }>(`/api/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function getExportUrl(format: "md" | "json", mode?: string): string {
  const params = new URLSearchParams({ format });
  if (mode && mode !== "all") params.set("mode", mode);
  return `/api/runs/export?${params.toString()}`;
}

export async function getJob(jobId: string, includeLogs = false): Promise<JobStatusInfo> {
  return request<JobStatusInfo>(
    `/api/jobs/${encodeURIComponent(jobId)}?include_logs=${includeLogs ? "true" : "false"}`
  );
}
