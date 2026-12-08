import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Download,
  Eye,
  FileBarChart2,
  FlaskConical,
  Loader2,
  RefreshCw,
  StopCircle,
  Terminal,
  X,
  XCircle,
} from "lucide-react";
import { cancelRun, getExportUrl, getRunDetail, getRuns } from "../api/client";
import { useI18n } from "../i18n";
import type { RunRecord, RunsResponse } from "../types/api";

export const RunsPage: React.FC = () => {
  const { t } = useI18n();
  const [data, setData] = useState<RunsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modeFilter, setModeFilter] = useState<"all" | "oracle" | "interactive" | "agent">("all");

  const [selectedRun, setSelectedRun] = useState<RunRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getRuns();
      setData(res);
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setLoading(false);
    }
  }, [t.common.error]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const hasActiveRuns = Boolean(
    data?.runs?.some((r) => r.status === "running" || r.status === "queued")
  );
  useEffect(() => {
    if (!hasActiveRuns) return;
    const timer = window.setInterval(() => {
      getRuns()
        .then((res) => setData(res))
        .catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [hasActiveRuns]);

  const handleViewDetail = async (run: RunRecord) => {
    setSelectedRun(run);
    setLoadingDetail(true);
    try {
      const full = await getRunDetail(run.id);
      setSelectedRun(full);
    } catch {
      // keep summary record
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCancel = async (runId: string) => {
    setCancellingId(runId);
    try {
      await cancelRun(runId);
      await loadRuns();
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setCancellingId(null);
    }
  };

  const filteredRuns = (data?.runs ?? []).filter((r) => {
    if (modeFilter === "all") return true;
    if (modeFilter === "interactive") return r.mode === "interactive" || r.mode === "sandbox";
    return r.mode === modeFilter;
  });

  const statusLabel = (st: string) => {
    if (st === "running") return t.common.running;
    if (st === "queued") return t.common.queued;
    if (st === "completed") return t.common.completed;
    if (st === "failed") return t.common.failed;
    if (st === "cancelled") return t.common.cancelled;
    return st;
  };

  const modeBadge = (mode: string) => {
    if (mode === "oracle") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
          <FlaskConical className="w-3 h-3" />
          {t.runs.modeOracleLabel}
        </span>
      );
    }
    if (mode === "agent") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
          <Bot className="w-3 h-3" />
          {t.runs.modeAgentLabel}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
        <Terminal className="w-3 h-3" />
        {t.runs.modeInteractiveLabel}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">{t.runs.title}</h1>
          <p className="text-sm text-slate-400 mt-1">{t.runs.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={getExportUrl("md", modeFilter)}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.runs.exportMd}</span>
          </a>
          <a
            href={getExportUrl("json", modeFilter)}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>{t.runs.exportJson}</span>
          </a>
          <button
            type="button"
            onClick={loadRuns}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        {[
          { label: t.runs.statTotal, value: data?.total ?? 0, accent: "text-slate-100" },
          {
            label: t.runs.statPassRate,
            value: data ? `${data.pass_rate.toFixed(1)}%` : "0.0%",
            accent: "text-emerald-300",
          },
          {
            label: t.runs.statOracle,
            value: data?.by_mode?.oracle ?? 0,
            accent: "text-cyan-300",
          },
          {
            label: t.runs.statInteractive,
            value: data?.by_mode?.interactive ?? 0,
            accent: "text-emerald-300",
          },
          {
            label: t.runs.statAgent,
            value: data?.by_mode?.agent ?? 0,
            accent: "text-indigo-300",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-800/90 bg-[#0b1120] p-4"
          >
            <div className="text-xs text-slate-400">{card.label}</div>
            <div className={`text-2xl font-bold font-mono mt-1 ${card.accent}`}>
              {loading ? "—" : card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Mode Filter */}
      <div className="inline-flex rounded-lg bg-[#0b1120] border border-slate-800 p-1">
        {(
          [
            ["all", t.common.all],
            ["oracle", t.runs.statOracle],
            ["interactive", t.runs.statInteractive],
            ["agent", t.runs.statAgent],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => setModeFilter(m)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              modeFilter === m
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Runs Table */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950/90 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">{t.runs.colId}</th>
                <th className="py-3 px-3">{t.runs.colTask}</th>
                <th className="py-3 px-3">{t.runs.colMode}</th>
                <th className="py-3 px-3">{t.runs.colAgentModel}</th>
                <th className="py-3 px-3">{t.runs.colStatus}</th>
                <th className="py-3 px-3">{t.runs.colReward}</th>
                <th className="py-3 px-3">{t.runs.colDuration}</th>
                <th className="py-3 px-3">{t.runs.colTime}</th>
                <th className="py-3 px-4 text-right">{t.runs.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1.5 text-cyan-400" />
                    {t.common.loading}
                  </td>
                </tr>
              ) : filteredRuns.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    {t.common.noData}
                  </td>
                </tr>
              ) : (
                filteredRuns.map((run) => {
                  const isRunning = run.status === "running" || run.status === "queued";
                  const passed = run.passed === true || (run.reward ?? 0) >= 1;
                  const hasGrade = run.passed != null || run.reward != null;
                  return (
                    <tr
                      key={run.id}
                      onClick={() => handleViewDetail(run)}
                      className="hover:bg-slate-800/35 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-slate-300">
                        {run.id.slice(0, 12)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-mono font-semibold text-slate-100">{run.slug}</div>
                        <div className="text-[11px] text-slate-500">{run.dataset_id}</div>
                      </td>
                      <td className="py-3 px-3">{modeBadge(run.mode)}</td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {run.agent || run.model
                          ? [run.agent, run.model].filter(Boolean).join(" / ")
                          : "—"}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                            isRunning
                              ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                              : run.status === "completed"
                              ? "bg-slate-800 text-slate-200 border-slate-700"
                              : run.status === "cancelled"
                              ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                              : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                          }`}
                        >
                          {isRunning && <Loader2 className="w-3 h-3 animate-spin" />}
                          {statusLabel(run.status)}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {hasGrade ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              passed
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                            }`}
                          >
                            {passed ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            {passed
                              ? `PASS (${(run.reward ?? 1).toFixed(1)})`
                              : `FAIL (${(run.reward ?? 0).toFixed(1)})`}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-400">
                        {run.duration_sec != null
                          ? `${run.duration_sec.toFixed(1)}${t.common.seconds}`
                          : "—"}
                      </td>
                      <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                        {run.started_at ? new Date(run.started_at).toLocaleString() : "—"}
                      </td>
                      <td
                        className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleViewDetail(run)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>{t.runs.btnView}</span>
                        </button>
                        {isRunning && (
                          <button
                            type="button"
                            disabled={cancellingId === run.id}
                            onClick={() => handleCancel(run.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600/80 hover:bg-rose-500 text-white cursor-pointer"
                          >
                            <StopCircle className="w-3 h-3" />
                            <span>{t.runs.btnCancel}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Run Detail Modal */}
      {selectedRun && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedRun(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-700 bg-[#0b1120] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900/90 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <FileBarChart2 className="w-4 h-4 text-cyan-400" />
                <span className="text-sm font-bold text-slate-100">{t.runs.detailTitle}</span>
                <span className="font-mono text-xs text-slate-400">#{selectedRun.id}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRun(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
                  <div className="text-slate-500">{t.runs.colTask}</div>
                  <div className="font-mono font-semibold text-slate-100 mt-0.5">
                    {selectedRun.slug}
                  </div>
                  {selectedRun.task_title && selectedRun.task_title !== selectedRun.slug && (
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                      {selectedRun.task_title}
                    </div>
                  )}
                </div>
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
                  <div className="text-slate-500">{t.runs.colMode}</div>
                  <div className="mt-1">{modeBadge(selectedRun.mode)}</div>
                </div>
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
                  <div className="text-slate-500">{t.runs.colReward}</div>
                  <div className="font-mono font-bold text-cyan-300 mt-0.5">
                    {selectedRun.reward != null ? selectedRun.reward.toFixed(1) : "—"}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
                  <div className="text-slate-500">{t.runs.colDuration}</div>
                  <div className="font-mono text-slate-200 mt-0.5">
                    {selectedRun.duration_sec != null
                      ? `${selectedRun.duration_sec.toFixed(1)}${t.common.seconds}`
                      : "—"}
                  </div>
                </div>
              </div>

              {loadingDetail && (
                <div className="flex items-center gap-2 text-cyan-300">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.common.loading}</span>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-1.5">
                  {t.runs.verifierLog}
                </div>
                <pre className="p-3.5 rounded-lg bg-[#070b14] border border-slate-800 font-mono text-xs text-slate-200 overflow-x-auto max-h-60 whitespace-pre-wrap">
                  {selectedRun.verifier_output || selectedRun.error || t.common.noVerifierOutput}
                </pre>
              </div>

              {selectedRun.logs && (
                <div>
                  <div className="text-xs font-semibold text-slate-300 mb-1.5">
                    {t.runs.fullLog}
                  </div>
                  <pre className="p-3.5 rounded-lg bg-[#070b14] border border-slate-800 font-mono text-xs text-slate-300 overflow-x-auto max-h-72 whitespace-pre-wrap">
                    {selectedRun.logs}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
