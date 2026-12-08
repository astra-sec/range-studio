export type Lang = "zh" | "en";

export type NavTab = "setup" | "preflight" | "ranges" | "runs" | "docs";

export type DatasetId = "cve50" | "enterprise10";

export type SubmissionMode = "flag" | "artifact" | "state";

export interface SystemSettings {
  hf_endpoint: string;
  pypi_index_url: string;
  proxy_url: string;
}

export interface SystemInfo {
  docker_ok: boolean;
  docker_version?: string | null;
  compose_ok: boolean;
  compose_version?: string | null;
  harbor_ok: boolean;
  harbor_version?: string | null;
  cpu_count: number;
  memory_total_gb: number;
  memory_available_gb?: number;
  disk_total_gb: number;
  disk_free_gb: number;
  hostname?: string;
  os_info?: string;
  settings?: SystemSettings;
}

export interface DatasetInfo {
  id: DatasetId;
  name: string;
  repo_id: string;
  description?: string;
  local_path?: string | null;
  downloaded: boolean;
  status: "not_ready" | "downloading" | "ready" | "error" | string;
  sha256_verified: boolean;
  permissions_restored: boolean;
  task_count: number;
  expected_task_count?: number;
  last_job_id?: string | null;
  error?: string | null;
}

export interface PreflightWarning {
  code?: string;
  level: "info" | "warning" | "error";
  title?: string;
  message: string;
  tasks?: string[];
  images?: string[];
}

export interface PreflightImageItem {
  image: string;
  kind: "upstream" | "custom" | "base" | string;
  ready: boolean;
  size_mb?: number | null;
  task_count: number;
  tasks: string[];
  dataset_ids?: string[];
  note?: string | null;
}

export interface PreflightTaskItem {
  dataset_id: DatasetId;
  slug: string;
  title?: string;
  ready: boolean;
  total_images: number;
  ready_images: number;
  missing_images: string[];
  images: string[];
  warnings?: string[];
}

export interface PreflightSummary {
  dataset_id?: string | null;
  total_images: number;
  ready_images: number;
  pending_images: number;
  special_items_count: number;
  total_tasks?: number;
  ready_tasks?: number;
  warnings: PreflightWarning[];
  images: PreflightImageItem[];
  tasks: PreflightTaskItem[];
}

export interface TaskResources {
  cpus?: number | string;
  memory_mb?: number;
  memory_gb?: number;
  memory?: string;
  network_mode?: string;
  services_count?: number;
  estimated_startup_sec?: number;
}

export interface TargetArtifact {
  path: string;
  description?: string;
  format?: string;
  exists?: boolean;
  size_bytes?: number;
}

export interface TaskSummary {
  dataset_id: DatasetId;
  slug: string;
  code?: string;
  title: string;
  industry?: string;
  product?: string;
  category?: string;
  difficulty?: string;
  submission_mode: SubmissionMode;
  images_ready: boolean;
  missing_images_count?: number;
  active_sandbox_id?: string | null;
  active_sandbox_status?: string | null;
  tags?: string[];
}

export interface SandboxInfo {
  sandbox_id: string;
  dataset_id: DatasetId;
  slug: string;
  status: "starting" | "running" | "stopping" | "stopped" | "error" | string;
  container_name?: string;
  docker_exec_cmd?: string;
  started_at?: string;
  job_id?: string | null;
  artifacts?: TargetArtifact[];
  last_verify?: VerifyResult | null;
  error?: string | null;
}

export interface VerifyResult {
  run_id?: string;
  sandbox_id?: string;
  status?: string;
  passed: boolean;
  reward: number;
  duration_sec?: number;
  verifier_output?: string;
  evidence?: string;
  error?: string | null;
  submitted_path?: string;
  timestamp?: string;
}

export interface TaskDetail extends TaskSummary {
  instruction_md: string;
  resources?: TaskResources;
  images?: { image: string; kind?: string; ready: boolean }[];
  missing_images?: string[];
  target_artifacts?: TargetArtifact[];
  extra_evidence_notes?: string | null;
  active_sandbox?: SandboxInfo | null;
  warnings?: string[];
}

export interface AgentInfo {
  id: string;
  name: string;
  description?: string;
  default_model?: string;
  requires_api_key?: boolean;
  env_hint?: string[];
}

export interface RunRecord {
  id: string;
  mode: "oracle" | "interactive" | "agent" | string;
  dataset_id: DatasetId | string;
  slug: string;
  task_title?: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | string;
  passed?: boolean | null;
  reward?: number | null;
  agent?: string | null;
  model?: string | null;
  started_at?: string;
  finished_at?: string | null;
  duration_sec?: number | null;
  job_id?: string | null;
  verifier_output?: string | null;
  logs?: string | null;
  error?: string | null;
}

export interface RunsResponse {
  total: number;
  passed: number;
  pass_rate: number;
  by_mode?: {
    oracle?: number;
    interactive?: number;
    agent?: number;
  };
  runs: RunRecord[];
}

export interface JobTriggerResponse {
  job_id: string;
  run_id?: string;
  sandbox_id?: string;
  status?: string;
  message?: string;
}

export interface JobStatusInfo {
  job_id: string;
  kind?: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | string;
  error?: string | null;
  result?: Record<string, any> | null;
}
