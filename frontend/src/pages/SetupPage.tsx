import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Cpu,
  Database,
  Download,
  FolderSymlink,
  HardDrive,
  Loader2,
  MemoryStick,
  RefreshCw,
  Save,
  Server,
  Settings2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  getDatasets,
  getSystemInfo,
  linkDataset,
  prepareDataset,
  updateSystemSettings,
} from "../api/client";
import { LogViewer } from "../components/LogViewer";
import { invalidatePreflightClientCache } from "./PreflightPage";
import { useI18n } from "../i18n";
import type { DatasetId, DatasetInfo, NavTab, SystemInfo, SystemSettings } from "../types/api";

interface SetupPageProps {
  onNavigate: (tab: NavTab) => void;
}

const DEFAULT_HF_CN = "https://hf-mirror.com";
const DEFAULT_HF_OFFICIAL = "https://huggingface.co";

export const SetupPage: React.FC<SetupPageProps> = ({ onNavigate }) => {
  const { t, lang } = useI18n();
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [datasets, setDatasets] = useState<DatasetInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Settings form
  const [hfMode, setHfMode] = useState<"cn" | "official" | "custom">("cn");
  const [settings, setSettings] = useState<SystemSettings>({
    hf_endpoint: DEFAULT_HF_CN,
    pypi_index_url: "https://pypi.tuna.tsinghua.edu.cn/simple",
    proxy_url: "",
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Per-dataset active job & link state
  const [datasetJobs, setDatasetJobs] = useState<Record<string, string | null>>({});
  const [preparingId, setPreparingId] = useState<string | null>(null);
  const [linkingId, setLinkingId] = useState<DatasetId | null>(null);
  const [linkPath, setLinkPath] = useState("");
  const [linkSubmitting, setLinkSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [info, ds] = await Promise.all([getSystemInfo(), getDatasets()]);
      setSysInfo(info);
      setDatasets(ds);
      if (info.settings) {
        setSettings(info.settings);
        if (info.settings.hf_endpoint === DEFAULT_HF_CN) setHfMode("cn");
        else if (info.settings.hf_endpoint === DEFAULT_HF_OFFICIAL) setHfMode("official");
        else setHfMode("custom");
      }
      setDatasetJobs((prev) => {
        const next = { ...prev };
        for (const d of ds) {
          if (d.last_job_id && !next[d.id]) next[d.id] = d.last_job_id;
        }
        return next;
      });
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setLoading(false);
    }
  }, [t.common.error]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleHfPreset = (mode: "cn" | "official" | "custom") => {
    setHfMode(mode);
    if (mode === "cn") {
      setSettings((s) => ({ ...s, hf_endpoint: DEFAULT_HF_CN }));
    } else if (mode === "official") {
      setSettings((s) => ({ ...s, hf_endpoint: DEFAULT_HF_OFFICIAL }));
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSaved(false);
    setError(null);
    try {
      await updateSystemSettings(settings);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePrepare = async (id: DatasetId) => {
    setPreparingId(id);
    setError(null);
    try {
      const res = await prepareDataset(id);
      setDatasetJobs((prev) => ({ ...prev, [id]: res.job_id }));
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setPreparingId(null);
    }
  };

  const handleVerifyPerms = async (id: DatasetId) => {
    setPreparingId(id);
    setError(null);
    try {
      const res = await prepareDataset(id, { skip_download: true });
      setDatasetJobs((prev) => ({ ...prev, [id]: res.job_id }));
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setPreparingId(null);
    }
  };

  const handleLinkSubmit = async (id: DatasetId) => {
    if (!linkPath.trim()) return;
    setLinkSubmitting(true);
    setError(null);
    try {
      await linkDataset(id, linkPath.trim());
      invalidatePreflightClientCache();
      setLinkingId(null);
      setLinkPath("");
      await loadData();
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setLinkSubmitting(false);
    }
  };

  const envReady = Boolean(sysInfo?.docker_ok && sysInfo?.compose_ok && sysInfo?.harbor_ok);
  const [showEnvPanel, setShowEnvPanel] = useState(false);
  useEffect(() => {
    if (sysInfo && !(sysInfo.docker_ok && sysInfo.compose_ok && sysInfo.harbor_ok)) {
      setShowEnvPanel(true);
    }
  }, [sysInfo]);
  const anyDatasetReady = datasets.some((d) => d.status === "ready" || d.task_count > 0);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">{t.setup.title}</h1>
          <p className="text-sm text-slate-400 mt-1">{t.setup.subtitle}</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{t.common.refresh}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("preflight")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white shadow-sm transition-all cursor-pointer"
          >
            <span>{t.setup.goToPreflight}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4-Step Progress Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {t.setup.steps.map((step, idx) => {
          const done = (idx === 0 && envReady) || (idx === 1 && anyDatasetReady);
          const active = (idx === 0 && !envReady) || (idx === 1 && envReady && !anyDatasetReady) || (idx === 2 && anyDatasetReady);
          return (
            <button
              key={step.title}
              type="button"
              onClick={() => {
                if (idx === 2) onNavigate("preflight");
                if (idx === 3) onNavigate("ranges");
              }}
              className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                done
                  ? "bg-emerald-500/8 border-emerald-500/35"
                  : active
                  ? "bg-cyan-500/8 border-cyan-500/40 shadow-[0_0_16px_rgba(6,182,212,0.08)]"
                  : "bg-[#0b1120] border-slate-800/80 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-bold ${
                    done ? "text-emerald-300" : active ? "text-cyan-300" : "text-slate-300"
                  }`}
                >
                  {step.title}
                </span>
                {done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      active ? "bg-cyan-400 animate-pulse" : "bg-slate-600"
                    }`}
                  />
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{step.desc}</p>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Open-Source Datasets */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-cyan-400" />
          <h2 className="text-base font-semibold text-slate-100">{t.setup.datasetsTitle}</h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {datasets.map((ds) => {
            const isCve = ds.id === "cve50";
            const activeJobId = datasetJobs[ds.id] ?? null;
            const isReady = ds.status === "ready" || (ds.downloaded && ds.task_count > 0);

            return (
              <div
                key={ds.id}
                className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                            isCve
                              ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                              : "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                          }`}
                        >
                          {ds.id}
                        </span>
                        <h3 className="text-base font-bold text-slate-100">
                          {isCve ? t.common.cve50 : t.common.enterprise10}
                        </h3>
                      </div>
                      <div className="text-xs font-mono text-slate-400 mt-1">
                        {ds.repo_id ||
                          (isCve
                            ? "AstralEdge/web-vuln-harborized-v1-1120"
                            : "AstralEdge/enterprise-range-harborized-v1-1127")}
                      </div>
                      <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                        {isCve ? t.setup.datasetCveDesc : t.setup.datasetEntDesc}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                        isReady
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                          : "bg-amber-500/15 text-amber-300 border-amber-500/35"
                      }`}
                    >
                      {isReady ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      {isReady ? t.common.ready : t.common.notReady}
                    </span>
                  </div>

                  {/* Status Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-lg bg-slate-950/80 border border-slate-800/80 p-2.5">
                      <div className="text-[11px] text-slate-500">{t.setup.statusDownload}</div>
                      <div
                        className={`text-xs font-semibold mt-0.5 ${
                          ds.downloaded ? "text-emerald-300" : "text-slate-400"
                        }`}
                      >
                        {ds.downloaded ? t.common.ready : t.common.notReady}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-950/80 border border-slate-800/80 p-2.5">
                      <div className="text-[11px] text-slate-500">{t.setup.statusSha256}</div>
                      <div
                        className={`text-xs font-semibold mt-0.5 ${
                          ds.sha256_verified ? "text-emerald-300" : "text-slate-400"
                        }`}
                      >
                        {ds.sha256_verified ? "OK" : "—"}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-950/80 border border-slate-800/80 p-2.5">
                      <div className="text-[11px] text-slate-500">{t.setup.statusPerms}</div>
                      <div
                        className={`text-xs font-semibold mt-0.5 ${
                          ds.permissions_restored ? "text-emerald-300" : "text-slate-400"
                        }`}
                      >
                        {ds.permissions_restored ? "OK" : "—"}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-950/80 border border-slate-800/80 p-2.5">
                      <div className="text-[11px] text-slate-500">{t.setup.statusTasks}</div>
                      <div className="text-xs font-bold text-cyan-300 mt-0.5 font-mono">
                        {ds.task_count} / {ds.expected_task_count ?? (isCve ? 50 : 10)}
                      </div>
                    </div>
                  </div>

                  {ds.local_path && (
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 bg-slate-950/60 px-2.5 py-1.5 rounded border border-slate-800/70">
                      <span className="text-slate-500 shrink-0">{t.setup.localPath}:</span>
                      <code className="font-mono text-slate-300 truncate">{ds.local_path}</code>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={preparingId === ds.id}
                      onClick={() => handlePrepare(ds.id)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-50 text-white shadow-sm transition-all cursor-pointer"
                    >
                      {preparingId === ds.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {preparingId === ds.id ? t.setup.btnPreparing : t.setup.btnPrepare}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setLinkingId(linkingId === ds.id ? null : ds.id);
                        setLinkPath(ds.local_path ?? "");
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                    >
                      <FolderSymlink className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{t.setup.btnLink}</span>
                    </button>

                    {ds.downloaded && (!ds.sha256_verified || !ds.permissions_restored) && (
                      <button
                        type="button"
                        disabled={preparingId === ds.id}
                        onClick={() => handleVerifyPerms(ds.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{t.setup.btnVerifyPerms}</span>
                      </button>
                    )}
                  </div>

                  {/* Inline Link Local Directory Form */}
                  {linkingId === ds.id && (
                    <div className="rounded-lg border border-cyan-500/30 bg-slate-950/90 p-3 space-y-2">
                      <div className="text-xs text-slate-300">{t.setup.linkPrompt}</div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={linkPath}
                          onChange={(e) => setLinkPath(e.target.value)}
                          placeholder="/path/to/dataset"
                          className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-cyan-500 focus:outline-none text-xs font-mono text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={linkSubmitting || !linkPath.trim()}
                          onClick={() => handleLinkSubmit(ds.id)}
                          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white cursor-pointer"
                        >
                          {t.setup.linkConfirm}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Collapsible Live Log Stream */}
                  {activeJobId && (
                    <LogViewer
                      jobId={activeJobId}
                      title={`${ds.id} prepare`}
                      collapsible
                      defaultExpanded
                      maxHeightClass="max-h-52"
                      onComplete={() => { invalidatePreflightClientCache(); loadData(); }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {/* Collapsible Environment Self-Check & Mirror/Proxy Settings */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowEnvPanel((v) => !v)}
          className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-900/50 transition-colors cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
              <span className={`w-2 h-2 rounded-full ${envReady ? "bg-emerald-400" : "bg-amber-400 animate-pulse"}`} />
              {envReady
                ? (lang === "zh" ? "运行环境已就绪" : "Host Environment Ready")
                : (lang === "zh" ? "环境自检存在待处理项（点击查看）" : "Environment Needs Attention")}
            </span>
            {sysInfo && (
              <span className="text-slate-400 font-mono text-[11px]">
                Docker {sysInfo.docker_version || "—"} · Compose {sysInfo.compose_version || "—"} · Harbor {sysInfo.harbor_version || "—"} · {sysInfo.cpu_count}C / {Math.round(sysInfo.memory_total_gb)}GB
              </span>
            )}
            <span className="text-slate-500">·</span>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <SlidersHorizontal className="w-3 h-3 text-cyan-400" />
              <span>{lang === "zh" ? "镜像源" : "Mirror"}:</span>
              <span className="font-mono text-slate-300">{(settings.hf_endpoint || "hf-mirror.com").replace(/^https?:\/\//, "")}</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-cyan-400 font-medium shrink-0">
            <span>{showEnvPanel ? (lang === "zh" ? "收起详情" : "Hide") : (lang === "zh" ? "环境与代理配置" : "Env & Proxy Settings")}</span>
            {showEnvPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </span>
        </button>

        {showEnvPanel && (
          <div className="p-4 pt-2 border-t border-slate-800/80">
      {/* Top Row: Environment Self-Check + Mirror Settings */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Environment Self-Check */}
        <section className="xl:col-span-7 rounded-xl border border-slate-800/90 bg-[#0b1120] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">{t.setup.envTitle}</h2>
            </div>
            {sysInfo?.hostname && (
              <span className="text-xs font-mono text-slate-500">{sysInfo.hostname}</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                label: t.setup.docker,
                ok: sysInfo?.docker_ok,
                ver: sysInfo?.docker_version,
              },
              {
                label: t.setup.compose,
                ok: sysInfo?.compose_ok,
                ver: sysInfo?.compose_version,
              },
              {
                label: t.setup.harbor,
                ok: sysInfo?.harbor_ok,
                ver: sysInfo?.harbor_version,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">{item.label}</span>
                  {item.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-400" />
                  )}
                </div>
                <div className="text-xs font-mono text-slate-100 truncate">
                  {item.ver || (item.ok ? t.setup.installed : t.setup.missing)}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 p-3 flex items-center gap-3">
              <Cpu className="w-5 h-5 text-indigo-400 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-400">{t.setup.cpu}</div>
                <div className="text-sm font-bold text-slate-100">
                  {sysInfo ? `${sysInfo.cpu_count} vCPU` : "—"}
                </div>
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 p-3 flex items-center gap-3">
              <MemoryStick className="w-5 h-5 text-cyan-400 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-400">{t.setup.memory}</div>
                <div className="text-sm font-bold text-slate-100">
                  {sysInfo
                    ? sysInfo.memory_available_gb != null
                      ? `${sysInfo.memory_available_gb.toFixed(1)} / ${sysInfo.memory_total_gb.toFixed(1)} GB`
                      : `${sysInfo.memory_total_gb.toFixed(1)} GB`
                    : "—"}
                </div>
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 p-3 flex items-center gap-3">
              <HardDrive className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <div className="text-[11px] text-slate-400">{t.setup.disk}</div>
                <div className="text-sm font-bold text-slate-100">
                  {sysInfo
                    ? `${sysInfo.disk_free_gb.toFixed(1)} / ${sysInfo.disk_total_gb.toFixed(1)} GB`
                    : "—"}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Mirror & Proxy Settings */}
        <section className="xl:col-span-5 rounded-xl border border-slate-800/90 bg-[#0b1120] p-5">
          <form onSubmit={handleSaveSettings} className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-indigo-400" />
                <h2 className="text-sm font-semibold text-slate-100">{t.setup.settingsTitle}</h2>
              </div>
              {settingsSaved && (
                <span className="text-xs text-emerald-400 font-medium">{t.common.saved}</span>
              )}
            </div>
            <p className="text-xs text-slate-400">{t.setup.settingsHint}</p>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.setup.hfMirrorLabel}
              </label>
              <div className="grid grid-cols-3 gap-1.5 mb-2">
                {(
                  [
                    ["cn", t.setup.hfMirrorCn],
                    ["official", t.setup.hfMirrorOfficial],
                    ["custom", t.setup.hfMirrorCustom],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleHfPreset(key)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer truncate ${
                      hfMode === key
                        ? "bg-cyan-500/15 border-cyan-500/45 text-cyan-300"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={settings.hf_endpoint}
                onChange={(e) => {
                  setHfMode("custom");
                  setSettings((s) => ({ ...s, hf_endpoint: e.target.value }));
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-xs font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {t.setup.pypiLabel}
              </label>
              <input
                type="text"
                value={settings.pypi_index_url}
                onChange={(e) => setSettings((s) => ({ ...s, pypi_index_url: e.target.value }))}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-xs font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {t.setup.proxyLabel}
              </label>
              <input
                type="text"
                value={settings.proxy_url}
                onChange={(e) => setSettings((s) => ({ ...s, proxy_url: e.target.value }))}
                placeholder={t.setup.proxyPlaceholder}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-xs font-mono text-slate-100 placeholder:text-slate-600"
              />
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors cursor-pointer"
              >
                {savingSettings ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{savingSettings ? t.common.saving : t.common.save}</span>
              </button>
            </div>
          </form>
        </section>
      </div>


          </div>
        )}
      </div>

    </div>
  );
};
