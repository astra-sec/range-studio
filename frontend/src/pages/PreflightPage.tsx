import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Info,
  ChevronDown,
  ChevronUp,
  X,
  Layers,
  ListChecks,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { getPreflightSummary, runPreflight } from "../api/client";
import { LogViewer } from "../components/LogViewer";
import { useI18n } from "../i18n";
import type { PreflightSummary } from "../types/api";

// Module-level cache persists across tab switches and page navigations
let _allPreflightCache: PreflightSummary | null = null;

export function invalidatePreflightClientCache() {
  _allPreflightCache = null;
}

export const PreflightPage: React.FC = () => {
  const { t, lang } = useI18n();
  const [datasetFilter, setDatasetFilter] = useState<"all" | "cve50" | "enterprise10">("all");
  const [showWarnings, setShowWarnings] = useState(false);
  const [viewMode, setViewMode] = useState<"tasks" | "images">("tasks");
  const [allSummary, setAllSummary] = useState<PreflightSummary | null>(() => _allPreflightCache);
  const [loading, setLoading] = useState<boolean>(() => _allPreflightCache === null);
  const [error, setError] = useState<string | null>(null);

  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(new Set());
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  const fetchAllSummary = useCallback(
    async (forceRefresh: boolean) => {
      if (!forceRefresh && _allPreflightCache) {
        setAllSummary(_allPreflightCache);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const data = await getPreflightSummary("all", forceRefresh);
        _allPreflightCache = data;
        setAllSummary(data);
      } catch (err: any) {
        setError(err?.message ?? t.common.error);
      } finally {
        setLoading(false);
      }
    },
    [t.common.error]
  );

  // Fetch once on first mount if cache is empty; switching back from other pages uses cache instantly
  useEffect(() => {
    if (!_allPreflightCache) {
      fetchAllSummary(false);
    }
  }, [fetchAllSummary]);

  // Instant 0ms client-side filtering across All / 50 CVE / 10 Enterprise (0 network requests)
  const summary = useMemo<PreflightSummary | null>(() => {
    if (!allSummary) return null;
    if (datasetFilter === "all") return allSummary;

    const tasks = allSummary.tasks.filter((task) => task.dataset_id === datasetFilter);
    const taskSlugSet = new Set(tasks.map((task) => task.slug));
    const taskImageSet = new Set<string>();
    for (const task of tasks) {
      for (const img of task.images) taskImageSet.add(img);
    }

    const images = allSummary.images
      .filter((img) => {
        if (img.dataset_ids && img.dataset_ids.length > 0) {
          return img.dataset_ids.includes(datasetFilter);
        }
        return img.tasks.some((s) => taskSlugSet.has(s)) || taskImageSet.has(img.image);
      })
      .map((img) => {
        const scopedTasks = img.tasks.filter((s) => taskSlugSet.has(s));
        return {
          ...img,
          tasks: scopedTasks,
          task_count: scopedTasks.length > 0 ? scopedTasks.length : img.task_count,
        };
      });

    const filteredImageNames = new Set(images.map((i) => i.image));
    const warnings = allSummary.warnings.filter((w) => {
      const hasTasks = Array.isArray(w.tasks) && w.tasks.length > 0;
      const hasImages = Array.isArray(w.images) && w.images.length > 0;
      if (!hasTasks && !hasImages) return true;
      if (hasTasks && w.tasks!.some((s) => taskSlugSet.has(s))) return true;
      if (hasImages && w.images!.some((im) => filteredImageNames.has(im))) return true;
      return false;
    });

    const totalImages = images.length;
    const readyImages = images.filter((i) => i.ready).length;
    const pendingImages = Math.max(0, totalImages - readyImages);

    return {
      dataset_id: datasetFilter,
      total_images: totalImages,
      ready_images: readyImages,
      pending_images: pendingImages,
      special_items_count: warnings.length,
      total_tasks: tasks.length,
      ready_tasks: tasks.filter((task) => task.ready).length,
      warnings,
      images,
      tasks,
    };
  }, [allSummary, datasetFilter]);

  const handleSwitchDataset = (next: "all" | "cve50" | "enterprise10") => {
    setDatasetFilter(next);
    setSelectedTasks(new Set());
  };

  const taskKey = (datasetId: string, slug: string) => `${datasetId}::${slug}`;

  const toggleTask = (key: string) => {
    setSelectedTasks((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAllPending = () => {
    if (!summary) return;
    const next = new Set<string>();
    for (const task of summary.tasks) {
      if (!task.ready) next.add(taskKey(task.dataset_id, task.slug));
    }
    setSelectedTasks(next);
  };

  const handleRunSelected = async () => {
    if (selectedTasks.size === 0) return;
    setRunningAction("selected");
    setError(null);
    try {
      const pairs = Array.from(selectedTasks).map((k) => {
        const [dataset_id, slug] = k.split("::");
        return { dataset_id, slug };
      });
      const res = await runPreflight({
        dataset_id: datasetFilter === "all" ? undefined : datasetFilter,
        task_slugs: pairs.map((p) => p.slug),
        tasks: pairs,
      });
      setActiveJobId(res.job_id);
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setRunningAction(null);
    }
  };

  const handleRunAll = async () => {
    setRunningAction("all");
    setError(null);
    try {
      const res = await runPreflight({
        dataset_id: datasetFilter === "all" ? undefined : datasetFilter,
      });
      setActiveJobId(res.job_id);
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setRunningAction(null);
    }
  };

  const handleRecheck = async () => {
    setRunningAction("recheck");
    setError(null);
    try {
      await fetchAllSummary(true);
    } finally {
      setRunningAction(null);
    }
  };

  const kindBadgeClass = (kind: string) => {
    if (kind === "custom") return "bg-indigo-500/15 text-indigo-300 border-indigo-500/35";
    if (kind === "base") return "bg-amber-500/15 text-amber-300 border-amber-500/35";
    return "bg-cyan-500/15 text-cyan-300 border-cyan-500/35";
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">{t.preflight.title}</h1>
          <p className="text-sm text-slate-400 mt-1">{t.preflight.subtitle}</p>
        </div>

        {/* Dataset Scope Filter */}
        <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-1">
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
              onClick={() => handleSwitchDataset(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                datasetFilter === id
                  ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/35"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: t.preflight.statTotal,
            value: summary?.total_images ?? 0,
            color: "text-slate-100",
            icon: <Box className="w-5 h-5 text-cyan-400" />,
          },
          {
            label: t.preflight.statReady,
            value: summary?.ready_images ?? 0,
            color: "text-emerald-300",
            icon: <CheckCircle2 className="w-5 h-5 text-emerald-400" />,
          },
          {
            label: t.preflight.statPending,
            value: summary?.pending_images ?? 0,
            color: "text-amber-300",
            icon: <Layers className="w-5 h-5 text-amber-400" />,
          },
          {
            label: t.preflight.statSpecial,
            value: summary?.special_items_count ?? 0,
            color: "text-indigo-300",
            icon: <ShieldAlert className="w-5 h-5 text-indigo-400" />,
          },
        ].map((card, idx) => {
          const isWarnCard = idx === 3 && (summary?.warnings.length ?? 0) > 0;
          return (
            <div
              key={card.label}
              onClick={isWarnCard ? () => setShowWarnings((v) => !v) : undefined}
              title={isWarnCard ? (lang === "zh" ? "点击展开或收起特殊提示详情" : "Click to toggle special notices") : undefined}
              className={`rounded-xl border bg-[#0b1120] p-4 flex items-center justify-between transition ${
                isWarnCard
                  ? showWarnings
                    ? "cursor-pointer border-indigo-500/60 bg-indigo-500/8"
                    : "cursor-pointer border-slate-800/90 hover:border-indigo-500/45 hover:bg-slate-900/70"
                  : "border-slate-800/90"
              }`}
            >
              <div>
                <div className="text-xs text-slate-400 flex items-center gap-1.5">
                  <span>{card.label}</span>
                  {isWarnCard && (
                    <span className="inline-flex items-center text-indigo-400">
                      {showWarnings ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  )}
                </div>
                <div className={`text-2xl font-bold font-mono mt-1 ${card.color}`}>
                  {loading && !summary ? "—" : card.value}
                </div>
              </div>
              <div
                className={`w-10 h-10 rounded-lg border flex items-center justify-center transition ${
                  isWarnCard
                    ? showWarnings
                      ? "bg-indigo-500/20 border-indigo-400/50"
                      : "bg-slate-900/90 border-indigo-500/30 hover:border-indigo-400/60"
                    : "bg-slate-900/90 border-slate-800"
                }`}
              >
                {card.icon}
              </div>
            </div>
          );
        })}
      </div>

      {/* Collapsible Warnings Panel (default collapsed; click 4th stat card to expand) */}
      {showWarnings && summary && summary.warnings.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-3.5 space-y-2">
          <div className="flex items-center justify-between pb-1 border-b border-slate-800/80">
            <span className="text-xs font-semibold text-slate-300">
              {lang === "zh" ? `特殊依赖与镜像源提示 (${summary.warnings.length})` : `Special Image & Registry Notices (${summary.warnings.length})`}
            </span>
            <button
              type="button"
              onClick={() => setShowWarnings(false)}
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition cursor-pointer"
              title={lang === "zh" ? "收起" : "Collapse"}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {summary.warnings.map((w, i) => {
            const isInfo = w.level === "info";
            return (
              <div
                key={w.code ?? i}
                className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${
                  isInfo
                    ? "border-cyan-500/35 bg-cyan-500/8 text-cyan-100"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-100"
                }`}
              >
                {isInfo ? (
                  <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="text-xs leading-relaxed">
                  {w.title && <div className="font-semibold mb-0.5">{w.title}</div>}
                  <div>{w.message}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Action Bar + View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0b1120] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={selectedTasks.size === 0 || runningAction !== null}
            onClick={handleRunSelected}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-45 text-white cursor-pointer"
          >
            {runningAction === "selected" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>
              {t.preflight.btnSelected}
              {selectedTasks.size > 0 ? ` (${selectedTasks.size})` : ""}
            </span>
          </button>

          <button
            type="button"
            disabled={runningAction !== null}
            onClick={handleRunAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-600/90 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
          >
            {runningAction === "all" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Box className="w-3.5 h-3.5" />
            )}
            <span>{t.preflight.btnAll}</span>
          </button>

          <button
            type="button"
            disabled={runningAction !== null || loading}
            onClick={handleRecheck}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                runningAction === "recheck" || loading ? "animate-spin" : ""
              }`}
            />
            <span>{t.preflight.btnRecheck}</span>
          </button>
        </div>

        {/* View Toggle */}
        <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("tasks")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              viewMode === "tasks"
                ? "bg-slate-800 text-cyan-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>{t.preflight.viewByTask}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("images")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              viewMode === "images"
                ? "bg-slate-800 text-cyan-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t.preflight.viewByImage}</span>
          </button>
        </div>
      </div>

      {/* Main Table */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b1120] overflow-hidden">
        {viewMode === "tasks" ? (
          <>
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900/60 border-b border-slate-800 text-xs">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={selectAllPending}
                  className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                >
                  {t.preflight.selectAllPending}
                </button>
                {selectedTasks.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTasks(new Set())}
                    className="text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {t.preflight.clearSelection}
                  </button>
                )}
              </div>
              <span className="text-slate-400">
                {t.preflight.selectedCount}:{" "}
                <strong className="text-cyan-300 font-mono">{selectedTasks.size}</strong>
              </span>
            </div>

            <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-950/95 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 w-10"></th>
                    <th className="py-2.5 px-3">{t.preflight.colTask}</th>
                    <th className="py-2.5 px-3">{t.preflight.colDataset}</th>
                    <th className="py-2.5 px-3">{t.preflight.colImages}</th>
                    <th className="py-2.5 px-3">{t.preflight.colMissing}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {summary?.tasks.length ? (
                    summary.tasks.map((task) => {
                      const key = taskKey(task.dataset_id, task.slug);
                      const checked = selectedTasks.has(key);
                      return (
                        <tr
                          key={key}
                          onClick={() => toggleTask(key)}
                          className={`hover:bg-slate-800/35 cursor-pointer transition-colors ${
                            checked ? "bg-cyan-500/8" : ""
                          }`}
                        >
                          <td className="py-2.5 px-4">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleTask(key)}
                              onClick={(e) => e.stopPropagation()}
                              className="rounded border-slate-600 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-semibold text-slate-100">{task.slug}</div>
                            {task.title && task.title !== task.slug && (
                              <div className="text-[11px] text-slate-400">{task.title}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                task.dataset_id === "cve50"
                                  ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/30"
                                  : "bg-indigo-500/10 text-indigo-300 border-indigo-500/30"
                              }`}
                            >
                              {task.dataset_id}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                                task.ready
                                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                  : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                              }`}
                            >
                              {task.ready ? t.common.ready : t.common.notReady} ({task.ready_images}/
                              {task.total_images})
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 max-w-md truncate">
                            {task.missing_images.length > 0 ? task.missing_images.join(", ") : "—"}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        {loading ? t.common.loading : t.common.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-950/95 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-4">{t.preflight.colImageName}</th>
                  <th className="py-2.5 px-3">{t.preflight.colKind}</th>
                  <th className="py-2.5 px-3">{t.preflight.colReady}</th>
                  <th className="py-2.5 px-3">{t.preflight.colRefCount}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {summary?.images.length ? (
                  summary.images.map((img) => (
                    <tr key={img.image} className="hover:bg-slate-800/35">
                      <td className="py-2.5 px-4 font-mono text-slate-100">
                        <div>{img.image}</div>
                        {img.note && (
                          <div className="text-[11px] font-sans text-amber-300/90 mt-0.5">
                            {img.note}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border ${kindBadgeClass(
                            img.kind
                          )}`}
                        >
                          {img.kind}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            img.ready
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {img.ready ? t.common.ready : t.common.notReady}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">{img.task_count}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      {loading ? t.common.loading : t.common.noData}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Embedded Bottom Live Log Panel */}
      <LogViewer
        jobId={activeJobId}
        title={t.preflight.liveLogsTitle}
        collapsible={false}
        defaultExpanded
        maxHeightClass="max-h-72"
        onComplete={() => fetchAllSummary(true)}
      />
    </div>
  );
};
