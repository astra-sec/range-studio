import React, { useCallback, useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Box,
  CheckCircle2,
  Clock,
  Cpu,
  Layers,
  FlaskConical,
  KeyRound,
  Loader2,
  MemoryStick,
  Network,
  Play,
  Plus,
  RefreshCw,
  Search,
  Square,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  getAgents,
  getRunDetail,
  getSandbox,
  getTaskDetail,
  getTasks,
  runPreflight,
  startSandbox,
  stopSandbox,
  triggerAgentRun,
  triggerOracleRun,
} from "../api/client";
import { AnswerSubmitPanel } from "../components/AnswerSubmitPanel";
import { LogViewer } from "../components/LogViewer";
import { WebTerminal } from "../components/WebTerminal";
import { useI18n } from "../i18n";
import type {
  AgentInfo,
  DatasetId,
  RunRecord,
  SandboxInfo,
  SubmissionMode,
  TaskDetail,
  TaskSummary,
} from "../types/api";

interface RangesPageProps {
  onSandboxesChanged?: () => void;
}

export const RangesPage: React.FC<RangesPageProps> = ({ onSandboxesChanged }) => {
  const { t } = useI18n();

  // Catalog state
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [datasetFilter, setDatasetFilter] = useState<"all" | "cve50" | "enterprise10">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [readyOnly, setReadyOnly] = useState(false);

  // Selected task detail workbench
  const [selectedRef, setSelectedRef] = useState<{ datasetId: DatasetId; slug: string } | null>(
    null
  );
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"sandbox" | "oracle" | "agent">("sandbox");

  // Single-task preflight
  const [preflightJobId, setPreflightJobId] = useState<string | null>(null);
  const [triggeringPreflight, setTriggeringPreflight] = useState(false);

  // Interactive Sandbox state
  const [sandbox, setSandbox] = useState<SandboxInfo | null>(null);
  const [sandboxJobId, setSandboxJobId] = useState<string | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState<"starting" | "stopping" | null>(null);

  // Oracle state
  const [oracleJobId, setOracleJobId] = useState<string | null>(null);
  const [oracleRunId, setOracleRunId] = useState<string | null>(null);
  const [oracleResult, setOracleResult] = useState<RunRecord | null>(null);
  const [oracleBusy, setOracleBusy] = useState(false);

  // Agent state
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [selectedAgent, setSelectedAgent] = useState("terminus-2");
  const [modelName, setModelName] = useState("openai/gpt-4o");
  const [modelTouched, setModelTouched] = useState(false);
  const [apiBase, setApiBase] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [envRows, setEnvRows] = useState<{ key: string; value: string }[]>([]);
  const [agentJobId, setAgentJobId] = useState<string | null>(null);
  const [agentRunId, setAgentRunId] = useState<string | null>(null);
  const [agentResult, setAgentResult] = useState<RunRecord | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const data = await getTasks();
      setTasks(data);
    } catch (err: any) {
      setListError(err?.message ?? t.common.error);
    } finally {
      setLoadingList(false);
    }
  }, [t.common.error]);

  useEffect(() => {
    loadTasks();
    getAgents()
      .then((list) => {
        setAgents(list);
        if (list.length > 0) {
          setSelectedAgent(list[0].id);
          if (list[0].default_model) setModelName(list[0].default_model);
        }
      })
      .catch(() => {
        setAgents([
          { id: "terminus-2", name: "Terminus 2" },
          { id: "claude-code", name: "Claude Code" },
          { id: "codex", name: "OpenAI Codex" },
        ]);
      });
  }, [loadTasks]);

  const loadDetail = useCallback(
    async (datasetId: DatasetId, slug: string) => {
      setLoadingDetail(true);
      setDetailError(null);
      try {
        const d = await getTaskDetail(datasetId, slug);
        setDetail(d);
        setSandbox(d.active_sandbox ?? null);
        if (d.active_sandbox?.job_id && d.active_sandbox.status === "starting") {
          setSandboxJobId(d.active_sandbox.job_id);
        }
      } catch (err: any) {
        setDetailError(err?.message ?? t.common.error);
      } finally {
        setLoadingDetail(false);
      }
    },
    [t.common.error]
  );

  const openTask = (task: TaskSummary) => {
    setSelectedRef({ datasetId: task.dataset_id, slug: task.slug });
    setActiveTab("sandbox");
    setPreflightJobId(null);
    setTriggeringPreflight(false);
    setSandboxJobId(null);
    setSandboxBusy(null);
    setOracleJobId(null);
    setOracleRunId(null);
    setOracleResult(null);
    setOracleBusy(false);
    setAgentJobId(null);
    setAgentRunId(null);
    setAgentResult(null);
    setAgentBusy(false);
    loadDetail(task.dataset_id, task.slug);
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of tasks) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set).sort();
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((item) => {
      if (datasetFilter !== "all" && item.dataset_id !== datasetFilter) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (readyOnly && !item.images_ready) return false;
      if (q) {
        const hay = [
          item.slug,
          item.code,
          item.title,
          item.industry,
          item.product,
          item.category,
          ...(item.tags ?? []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, datasetFilter, categoryFilter, readyOnly, searchQuery]);

  const submissionBadge = (mode: SubmissionMode) => {
    if (mode === "flag") {
      return (
        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
          {t.ranges.modeFlag}
        </span>
      );
    }
    if (mode === "artifact") {
      return (
        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
          {t.ranges.modeArtifact}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30">
        {t.ranges.modeState}
      </span>
    );
  };

  // Workbench handlers
  const handlePreflightThisTask = async () => {
    if (!detail) return;
    setTriggeringPreflight(true);
    setDetailError(null);
    try {
      const res = await runPreflight({
        dataset_id: detail.dataset_id,
        task_slugs: [detail.slug],
        tasks: [{ dataset_id: detail.dataset_id, slug: detail.slug }],
      });
      setPreflightJobId(res.job_id);
    } catch (err: any) {
      setDetailError(err?.message ?? t.common.error);
    } finally {
      setTriggeringPreflight(false);
    }
  };

  const handleStartSandbox = async () => {
    if (!detail) return;
    setSandboxBusy("starting");
    setDetailError(null);
    try {
      const sb = await startSandbox(detail.dataset_id, detail.slug);
      setSandbox(sb);
      if (sb.job_id) setSandboxJobId(sb.job_id);
      onSandboxesChanged?.();
    } catch (err: any) {
      setDetailError(err?.message ?? t.common.error);
    } finally {
      setSandboxBusy(null);
    }
  };

  const handleStopSandbox = async () => {
    if (!sandbox) return;
    if (!window.confirm(t.ranges.confirmStopSandbox)) return;
    setSandboxBusy("stopping");
    setDetailError(null);
    try {
      await stopSandbox(sandbox.sandbox_id);
      setSandbox(null);
      setSandboxJobId(null);
      onSandboxesChanged?.();
      loadTasks();
    } catch (err: any) {
      setDetailError(err?.message ?? t.common.error);
    } finally {
      setSandboxBusy(null);
    }
  };

  const handleSandboxJobComplete = async () => {
    if (!sandbox?.sandbox_id) {
      if (detail) await loadDetail(detail.dataset_id, detail.slug);
      return;
    }
    try {
      const latest = await getSandbox(sandbox.sandbox_id);
      setSandbox(latest);
      onSandboxesChanged?.();
    } catch {
      if (detail) await loadDetail(detail.dataset_id, detail.slug);
    }
  };

  const handleRunOracle = async () => {
    if (!detail) return;
    setOracleBusy(true);
    setOracleResult(null);
    setDetailError(null);
    try {
      const res = await triggerOracleRun(detail.dataset_id, detail.slug);
      setOracleJobId(res.job_id);
      setOracleRunId(res.run_id ?? null);
    } catch (err: any) {
      setDetailError(err?.message ?? t.common.error);
      setOracleBusy(false);
    }
  };

  const handleOracleComplete = async () => {
    setOracleBusy(false);
    if (oracleRunId) {
      try {
        const rec = await getRunDetail(oracleRunId);
        setOracleResult(rec);
      } catch {
        // ignore
      }
    }
  };

  const handleRunAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !selectedAgent || !modelName.trim()) return;
    setAgentBusy(true);
    setAgentResult(null);
    setDetailError(null);
    const env: Record<string, string> = {};
    for (const row of envRows) {
      if (row.key.trim()) env[row.key.trim()] = row.value;
    }
    try {
      const res = await triggerAgentRun({
        dataset_id: detail.dataset_id,
        slug: detail.slug,
        agent: selectedAgent,
        model: modelName.trim(),
        api_base: apiBase.trim() || undefined,
        api_key: apiKey.trim() || undefined,
        env: Object.keys(env).length > 0 ? env : undefined,
      });
      setAgentJobId(res.job_id);
      setAgentRunId(res.run_id ?? null);
    } catch (err: any) {
      setDetailError(err?.message ?? t.common.error);
      setAgentBusy(false);
    }
  };

  const handleAgentComplete = async () => {
    setAgentBusy(false);
    if (agentRunId) {
      try {
        const rec = await getRunDetail(agentRunId);
        setAgentResult(rec);
      } catch {
        // ignore
      }
    }
  };

  // Render Run Result Banner (shared by Oracle & Agent tabs)
  const renderRunResultCard = (rec: RunRecord | null) => {
    if (!rec) return null;
    const passed = Boolean(rec.passed || (rec.reward ?? 0) >= 1);
    return (
      <div
        className={`rounded-xl border p-4 space-y-2.5 ${
          passed
            ? "border-emerald-500/40 bg-emerald-500/10"
            : "border-rose-500/40 bg-rose-500/10"
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {passed ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : (
              <XCircle className="w-5 h-5 text-rose-400" />
            )}
            <span
              className={`font-bold text-sm ${passed ? "text-emerald-300" : "text-rose-300"}`}
            >
              {passed
                ? `PASS (${(rec.reward ?? 1).toFixed(1)})`
                : `FAIL (${(rec.reward ?? 0).toFixed(1)})`}
            </span>
          </div>
          {rec.duration_sec != null && (
            <span className="text-xs font-mono text-slate-300">
              {rec.duration_sec.toFixed(1)}
              {t.common.seconds}
            </span>
          )}
        </div>
        {(rec.verifier_output || rec.error) && (
          <pre className="p-3 rounded-lg bg-[#070b14] border border-slate-800 text-xs font-mono text-slate-200 overflow-x-auto max-h-56 whitespace-pre-wrap">
            {rec.verifier_output || rec.error}
          </pre>
        )}
      </div>
    );
  };

  // ================= DETAIL & WORKBENCH VIEW =================
  if (selectedRef) {
    const isSandboxRunning = sandbox?.status === "running";
    const isSandboxStarting = sandbox?.status === "starting" || sandboxBusy === "starting";

    return (
      <div className="space-y-5">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedRef(null);
              setDetail(null);
              loadTasks();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.common.backToList}</span>
          </button>

          {detail && (
            <button
              type="button"
              onClick={() => loadDetail(detail.dataset_id, detail.slug)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDetail ? "animate-spin" : ""}`} />
              <span>{t.common.refresh}</span>
            </button>
          )}
        </div>

        {detailError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {detailError}
          </div>
        )}

        {loadingDetail && !detail ? (
          <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-12 text-center text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-cyan-400" />
            {t.common.loading}
          </div>
        ) : detail ? (
          <>
            {/* Range Header Card */}
            <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-slate-800 text-cyan-300 border border-slate-700">
                      {detail.code || detail.slug}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                        detail.dataset_id === "cve50"
                          ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/30"
                          : "bg-indigo-500/10 text-indigo-300 border-indigo-500/30"
                      }`}
                    >
                      {detail.dataset_id === "cve50" ? t.common.cve50 : t.common.enterprise10}
                    </span>
                    {submissionBadge(detail.submission_mode)}
                    {detail.category && (
                      <span className="px-2 py-0.5 rounded text-[11px] bg-slate-800/80 text-slate-300 border border-slate-700/80">
                        {detail.category}
                      </span>
                    )}
                  </div>
                  <h1 className="text-xl font-bold text-slate-50 mt-2">{detail.title}</h1>
                  {(detail.industry || detail.product) && (
                    <div className="text-xs text-slate-400 mt-1">
                      {[detail.industry, detail.product].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                      detail.images_ready
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/35"
                    }`}
                  >
                    <Box className="w-3.5 h-3.5" />
                    {detail.images_ready ? t.common.ready : t.common.notReady}
                  </span>
                </div>
              </div>

              {/* Resource chips */}
              {detail.resources && (
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-300">
                  <span className="text-slate-500 font-medium">{t.ranges.resourcesTitle}:</span>
                  {detail.resources.cpus != null && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800">
                      <Cpu className="w-3.5 h-3.5 text-indigo-400" />
                      {detail.resources.cpus} CPU
                    </span>
                  )}
                  {(detail.resources.memory ||
                    detail.resources.memory_gb ||
                    detail.resources.memory_mb) && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800">
                      <MemoryStick className="w-3.5 h-3.5 text-cyan-400" />
                      {detail.resources.memory ??
                        (detail.resources.memory_gb
                          ? `${detail.resources.memory_gb} GB`
                          : `${detail.resources.memory_mb} MB`)}
                    </span>
                  )}
                  {detail.resources.network_mode && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800">
                      <Network className="w-3.5 h-3.5 text-emerald-400" />
                      {detail.resources.network_mode}
                    </span>
                  )}
                  {detail.resources.services_count != null && detail.resources.services_count > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800">
                      <Layers className="w-3.5 h-3.5 text-amber-400" />
                      {detail.resources.services_count} {t.ranges.containersUnit}
                    </span>
                  )}
                  {detail.resources.estimated_startup_sec != null &&
                    detail.resources.estimated_startup_sec > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {t.ranges.estStartupPrefix}
                        {detail.resources.estimated_startup_sec}
                        {t.common.seconds}
                      </span>
                    )}
                </div>
              )}

              {/* Missing Images Warning + Quick Preflight */}
              {!detail.images_ready && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-amber-100">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">{t.ranges.missingImagesBanner}</div>
                      {detail.missing_images && detail.missing_images.length > 0 && (
                        <div className="font-mono text-[11px] text-amber-200/80 mt-0.5">
                          {detail.missing_images.join(", ")}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={triggeringPreflight}
                    onClick={handlePreflightThisTask}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer shrink-0"
                  >
                    {triggeringPreflight ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Box className="w-3.5 h-3.5" />
                    )}
                    <span>{t.ranges.btnPreflightTask}</span>
                  </button>
                </div>
              )}

              {preflightJobId && (
                <LogViewer
                  jobId={preflightJobId}
                  title={`Preflight ${detail.slug}`}
                  collapsible
                  defaultExpanded
                  maxHeightClass="max-h-52"
                  onComplete={() => loadDetail(detail.dataset_id, detail.slug)}
                />
              )}
            </div>

            {/* Two-Column Workbench: Left Instruction, Right 3-Tab Operations */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Instruction Markdown */}
              <div className="xl:col-span-5 rounded-xl border border-slate-800/90 bg-[#0b1120] overflow-hidden">
                <div className="px-4 py-3 bg-slate-900/70 border-b border-slate-800 text-xs font-semibold text-slate-200">
                  {t.ranges.instructionTitle}
                </div>
                <div className="p-5 max-h-[760px] overflow-y-auto md-prose">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {detail.instruction_md || "_No instruction.md found._"}
                  </ReactMarkdown>
                </div>
              </div>

              {/* 3-Tab Operations Workbench */}
              <div className="xl:col-span-7 space-y-4">
                {/* Tabs */}
                <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[#0b1120] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActiveTab("sandbox")}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activeTab === "sandbox"
                        ? "bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 text-cyan-300 border border-cyan-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    <Terminal className="w-4 h-4" />
                    <span className="truncate">{t.ranges.tabSandbox}</span>
                    <span className="hidden sm:inline px-1.5 py-0.5 rounded text-[10px] bg-cyan-500/20 text-cyan-300">
                      {t.ranges.tabSandboxBadge}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("oracle")}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activeTab === "oracle"
                        ? "bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 text-cyan-300 border border-cyan-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    <FlaskConical className="w-4 h-4" />
                    <span className="truncate">{t.ranges.tabOracle}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("agent")}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activeTab === "agent"
                        ? "bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 text-cyan-300 border border-cyan-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    <Bot className="w-4 h-4" />
                    <span className="truncate">{t.ranges.tabAgent}</span>
                  </button>
                </div>

                {/* TAB 1: INTERACTIVE SANDBOX */}
                {activeTab === "sandbox" && (
                  <div className="space-y-4">
                    {/* Sandbox Control Bar */}
                    <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-slate-300 max-w-md">
                        {isSandboxRunning ? (
                          <span className="inline-flex items-center gap-2 text-emerald-300 font-semibold">
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                            {t.ranges.sandboxRunning} ({sandbox?.sandbox_id.slice(0, 12)})
                          </span>
                        ) : (
                          <span>{t.ranges.sandboxIdleHint}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {!isSandboxRunning && (
                          <button
                            type="button"
                            disabled={isSandboxStarting}
                            onClick={handleStartSandbox}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-50 text-white shadow-sm cursor-pointer"
                          >
                            {isSandboxStarting ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Play className="w-4 h-4" />
                            )}
                            <span>
                              {isSandboxStarting ? t.ranges.sandboxStarting : t.ranges.sandboxStart}
                            </span>
                          </button>
                        )}
                        {sandbox && (
                          <button
                            type="button"
                            disabled={sandboxBusy === "stopping"}
                            onClick={handleStopSandbox}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-600/90 hover:bg-rose-500 disabled:opacity-50 text-white cursor-pointer"
                          >
                            {sandboxBusy === "stopping" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Square className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {sandboxBusy === "stopping"
                                ? t.ranges.sandboxStopping
                                : t.ranges.sandboxStop}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Startup Log */}
                    {sandboxJobId && (
                      <LogViewer
                        jobId={sandboxJobId}
                        title="Sandbox Startup"
                        collapsible
                        defaultExpanded={!isSandboxRunning}
                        maxHeightClass="max-h-48"
                        onComplete={handleSandboxJobComplete}
                      />
                    )}

                    {/* Web Terminal + Answer Submit Panel when Running */}
                    {isSandboxRunning && sandbox && (
                      <>
                        <WebTerminal
                          sandboxId={sandbox.sandbox_id}
                          dockerExecCmd={sandbox.docker_exec_cmd}
                        />
                        <AnswerSubmitPanel
                          sandboxId={sandbox.sandbox_id}
                          submissionMode={detail.submission_mode}
                          targetArtifacts={
                            sandbox.artifacts?.length ? sandbox.artifacts : detail.target_artifacts
                          }
                          extraEvidenceNotes={detail.extra_evidence_notes}
                          initialResult={sandbox.last_verify ?? null}
                        />
                      </>
                    )}
                  </div>
                )}

                {/* TAB 2: ORACLE SELF-CHECK */}
                {activeTab === "oracle" && (
                  <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-5 space-y-4">
                    <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/8 p-3.5 text-xs text-cyan-100 leading-relaxed">
                      {t.ranges.oracleNotice}
                    </div>
                    <div>
                      <button
                        type="button"
                        disabled={oracleBusy}
                        onClick={handleRunOracle}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-50 text-white cursor-pointer"
                      >
                        {oracleBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <FlaskConical className="w-4 h-4" />
                        )}
                        <span>{oracleBusy ? t.ranges.runningOracle : t.ranges.btnRunOracle}</span>
                      </button>
                    </div>

                    {oracleJobId && (
                      <LogViewer
                        jobId={oracleJobId}
                        title={`Oracle Check: ${detail.slug}`}
                        defaultExpanded
                        maxHeightClass="max-h-72"
                        onComplete={handleOracleComplete}
                      />
                    )}
                    {renderRunResultCard(oracleResult)}
                  </div>
                )}

                {/* TAB 3: AGENT AUTO-EVAL */}
                {activeTab === "agent" && (
                  <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-5 space-y-4">
                    <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/8 p-3.5 text-xs text-indigo-100 leading-relaxed flex items-start gap-2.5">
                      <KeyRound className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                      <span>{t.ranges.agentNotice}</span>
                    </div>

                    <form onSubmit={handleRunAgent} className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            {t.ranges.agentSelect}
                          </label>
                          <select
                            value={selectedAgent}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const prevObj = agents.find((a) => a.id === selectedAgent);
                              const nextObj = agents.find((a) => a.id === nextId);
                              setSelectedAgent(nextId);
                              if (
                                nextObj?.default_model &&
                                (!modelTouched ||
                                  !modelName.trim() ||
                                  modelName === prevObj?.default_model)
                              ) {
                                setModelName(nextObj.default_model);
                                setModelTouched(false);
                              }
                            }}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                          >
                            {agents.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.id})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            {t.ranges.modelLabel}
                          </label>
                          <input
                            type="text"
                            required
                            value={modelName}
                            onChange={(e) => {
                              setModelName(e.target.value);
                              setModelTouched(true);
                            }}
                            placeholder={t.ranges.modelPlaceholder}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      {(() => {
                        const activeAgentObj = agents.find((a) => a.id === selectedAgent);
                        if (!activeAgentObj?.description && !activeAgentObj?.env_hint?.length) {
                          return null;
                        }
                        return (
                          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs space-y-1.5">
                            {activeAgentObj.description && (
                              <div className="text-slate-300">{activeAgentObj.description}</div>
                            )}
                            {activeAgentObj.env_hint && activeAgentObj.env_hint.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-slate-500">{t.ranges.agentEnvHintLabel}</span>
                                {activeAgentObj.env_hint.map((hint) => (
                                  <code
                                    key={hint}
                                    className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-cyan-300"
                                  >
                                    {hint}
                                  </code>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            {t.ranges.apiBaseLabel}
                          </label>
                          <input
                            type="text"
                            value={apiBase}
                            onChange={(e) => setApiBase(e.target.value)}
                            placeholder={t.ranges.apiBasePlaceholder}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            {t.ranges.apiKeyLabel}
                          </label>
                          <input
                            type="password"
                            autoComplete="off"
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                            placeholder={t.ranges.apiKeyPlaceholder}
                            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Custom Env KV */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-medium text-slate-300">
                            {t.ranges.customEnvLabel}
                          </label>
                          <button
                            type="button"
                            onClick={() => setEnvRows((r) => [...r, { key: "", value: "" }])}
                            className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{t.ranges.addEnvRow}</span>
                          </button>
                        </div>
                        {envRows.map((row, idx) => (
                          <div key={idx} className="flex gap-2">
                            <input
                              type="text"
                              value={row.key}
                              onChange={(e) =>
                                setEnvRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, key: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="ENV_KEY"
                              className="w-1/3 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100"
                            />
                            <input
                              type="text"
                              value={row.value}
                              onChange={(e) =>
                                setEnvRows((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, value: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="value"
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => setEnvRows((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="pt-1">
                        <button
                          type="submit"
                          disabled={agentBusy || !modelName.trim()}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-50 text-white cursor-pointer"
                        >
                          {agentBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Bot className="w-4 h-4" />
                          )}
                          <span>{agentBusy ? t.ranges.runningAgent : t.ranges.btnRunAgent}</span>
                        </button>
                      </div>
                    </form>

                    {agentJobId && (
                      <LogViewer
                        jobId={agentJobId}
                        title={`Agent Eval: ${selectedAgent} / ${modelName}`}
                        defaultExpanded
                        maxHeightClass="max-h-72"
                        onComplete={handleAgentComplete}
                      />
                    )}
                    {renderRunResultCard(agentResult)}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    );
  }

  // ================= CATALOG LIST VIEW =================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">{t.ranges.title}</h1>
          <p className="text-sm text-slate-400 mt-1">{t.ranges.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={loadTasks}
          disabled={loadingList}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? "animate-spin" : ""}`} />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-3.5 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5">
          {(
            [
              ["all", t.common.all],
              ["cve50", t.common.cve50],
              ["enterprise10", t.common.enterprise10],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDatasetFilter(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                datasetFilter === id
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
        >
          <option value="all">{t.ranges.allCategories}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.ranges.searchPlaceholder}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={readyOnly}
            onChange={(e) => setReadyOnly(e.target.checked)}
            className="rounded border-slate-600 bg-slate-950 text-cyan-500 focus:ring-cyan-500"
          />
          <span>{t.ranges.readyOnly}</span>
        </label>

        <span className="text-xs font-mono text-slate-400 ml-auto">
          {filteredTasks.length} {t.ranges.countUnit}
        </span>
      </div>

      {listError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {listError}
        </div>
      )}

      {/* Ranges Card Grid */}
      {loadingList ? (
        <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-12 text-center text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-cyan-400" />
          {t.common.loading}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-12 text-center text-sm text-slate-500">
          {t.common.noData}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTasks.map((task) => {
            const hasRunningSandbox =
              Boolean(task.active_sandbox_id) && task.active_sandbox_status === "running";
            return (
              <button
                key={`${task.dataset_id}::${task.slug}`}
                type="button"
                onClick={() => openTask(task)}
                className="text-left rounded-xl border border-slate-800/90 hover:border-cyan-500/45 bg-[#0b1120] hover:bg-[#0e1629] p-4 transition-all flex flex-col justify-between gap-3 cursor-pointer group"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-cyan-300 group-hover:text-cyan-200 truncate">
                      {task.code || task.slug}
                    </span>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        task.images_ready
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                      }`}
                    >
                      {task.images_ready ? t.common.ready : t.common.notReady}
                    </span>
                  </div>

                  <div className="text-sm font-semibold text-slate-100 line-clamp-2">
                    {task.title}
                  </div>

                  {(task.industry || task.product) && (
                    <div className="text-xs text-slate-400 truncate">
                      {[task.industry, task.product].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/70">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                      task.dataset_id === "cve50"
                        ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/25"
                        : "bg-indigo-500/10 text-indigo-300 border-indigo-500/25"
                    }`}
                  >
                    {task.dataset_id}
                  </span>
                  {task.category && (
                    <span className="px-2 py-0.5 rounded text-[10px] bg-slate-900 text-slate-300 border border-slate-800">
                      {task.category}
                    </span>
                  )}
                  {submissionBadge(task.submission_mode)}
                  {hasRunningSandbox && (
                    <span className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      {t.ranges.sandboxRunning}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
