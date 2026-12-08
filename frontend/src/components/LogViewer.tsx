import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  RefreshCw,
  TerminalSquare,
  Trash2,
  WifiOff,
  XCircle,
} from "lucide-react";
import { buildWsUrl, getJob } from "../api/client";
import { useI18n } from "../i18n";
import { copyToClipboard } from "../utils/clipboard";

interface LogViewerProps {
  jobId: string | null;
  title?: string;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  maxHeightClass?: string;
  onStatusChange?: (
    status: "connecting" | "streaming" | "completed" | "failed" | "disconnected"
  ) => void;
  onComplete?: (payload?: Record<string, any>) => void;
}

export const LogViewer: React.FC<LogViewerProps> = ({
  jobId,
  title,
  collapsible = false,
  defaultExpanded = true,
  maxHeightClass = "max-h-72",
  onStatusChange,
  onComplete,
}) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [lines, setLines] = useState<string[]>([]);
  const [status, setStatus] = useState<
    "idle" | "connecting" | "streaming" | "completed" | "failed" | "disconnected"
  >("idle");
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  const onStatusChangeRef = useRef(onStatusChange);

  onCompleteRef.current = onComplete;
  onStatusChangeRef.current = onStatusChange;

  useEffect(() => {
    if (!jobId) return;
    setExpanded(true);
    if (reconnectSeq === 0) setLines([]);
    setStatus("connecting");
    onStatusChangeRef.current?.("connecting");

    const wsUrl = buildWsUrl(`/api/ws/jobs/${encodeURIComponent(jobId)}`);
    let closedByCleanup = false;
    let finished = false;
    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      if (closedByCleanup) return;
      setStatus("streaming");
      onStatusChangeRef.current?.("streaming");
    };

    ws.onmessage = (ev) => {
      if (closedByCleanup) return;
      const raw = typeof ev.data === "string" ? ev.data : "";
      if (!raw) return;

      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed === "object" && parsed !== null) {
          const textLine =
            parsed.line ?? parsed.message ?? parsed.data ?? parsed.log ?? parsed.chunk;
          if (typeof textLine === "string" && textLine.length > 0) {
            setLines((prev) => [...prev, textLine]);
          }
          const st =
            parsed.status ?? parsed.state ?? (parsed.type === "done" ? "completed" : undefined);
          if (
            st === "completed" ||
            st === "succeeded" ||
            st === "done" ||
            st === "success" ||
            parsed.done === true
          ) {
            finished = true;
            const finalState =
              st === "failed" || st === "error" || parsed.ok === false ? "failed" : "completed";
            setStatus(finalState);
            onStatusChangeRef.current?.(finalState);
            onCompleteRef.current?.(parsed);
          } else if (st === "failed" || st === "error" || st === "cancelled") {
            finished = true;
            setStatus("failed");
            onStatusChangeRef.current?.("failed");
            onCompleteRef.current?.(parsed);
          }
          return;
        }
      } catch {
        // plain text frame
      }

      setLines((prev) => [...prev, raw]);
    };

    ws.onerror = () => {
      // Wait for onclose to inspect true backend job state
    };

    ws.onclose = () => {
      if (closedByCleanup || finished) return;
      // Query real job status from backend instead of assuming completed on disconnect
      getJob(jobId, false)
        .then((job) => {
          if (closedByCleanup) return;
          if (job.status === "completed") {
            finished = true;
            setStatus("completed");
            onStatusChangeRef.current?.("completed");
            onCompleteRef.current?.(job);
          } else if (job.status === "failed" || job.status === "cancelled") {
            finished = true;
            setStatus("failed");
            onStatusChangeRef.current?.("failed");
            onCompleteRef.current?.(job);
          } else {
            setStatus("disconnected");
            onStatusChangeRef.current?.("disconnected");
          }
        })
        .catch(() => {
          if (closedByCleanup) return;
          setStatus("disconnected");
          onStatusChangeRef.current?.("disconnected");
        });
    };

    return () => {
      closedByCleanup = true;
      ws.close();
    };
  }, [jobId, reconnectSeq]);

  // Reset reconnect counter when jobId changes
  useEffect(() => {
    setReconnectSeq(0);
  }, [jobId]);

  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [lines, autoScroll, expanded]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(lines.join("\n"));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  if (!jobId && lines.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-[#080d19] overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-900/70 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <TerminalSquare className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-200 truncate">
            {title ?? t.common.liveLogs}
          </span>
          {jobId && (
            <span className="text-[11px] font-mono text-slate-500 truncate hidden sm:inline">
              #{jobId.slice(0, 12)}
            </span>
          )}
          {status === "connecting" || status === "streaming" ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t.common.running}
            </span>
          ) : status === "completed" ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <CheckCircle2 className="w-3 h-3" />
              {t.common.completed}
            </span>
          ) : status === "failed" ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-rose-500/15 text-rose-300 border border-rose-500/30">
              <XCircle className="w-3 h-3" />
              {t.common.failed}
            </span>
          ) : status === "disconnected" ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-amber-500/15 text-amber-300 border border-amber-500/30">
              <WifiOff className="w-3 h-3" />
              {t.common.disconnected}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          {status === "disconnected" && jobId && (
            <button
              type="button"
              onClick={() => setReconnectSeq((n) => n + 1)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{t.common.reconnect}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] border transition-colors cursor-pointer ${
              autoScroll
                ? "bg-cyan-500/15 border-cyan-500/30 text-cyan-300"
                : "bg-slate-800/70 border-slate-700 text-slate-400"
            }`}
          >
            {t.common.autoScroll}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="p-1.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            title={t.common.copy}
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setLines([])}
            className="p-1.5 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            title={t.common.clear}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          {collapsible && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {expanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>{t.common.collapseLogs}</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>{t.common.expandLogs}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div
          ref={containerRef}
          className={`p-3.5 overflow-y-auto font-mono text-xs leading-relaxed text-slate-300 whitespace-pre-wrap break-all ${maxHeightClass}`}
        >
          {lines.length === 0 ? (
            <span className="text-slate-500">{t.common.waitingLogs}</span>
          ) : (
            lines.map((line, i) => (
              <div
                key={i}
                className={
                  /error|fail|exception|traceback/i.test(line)
                    ? "text-rose-300"
                    : /warn|notice/i.test(line)
                    ? "text-amber-300"
                    : /pass|success|ready|done|ok/i.test(line)
                    ? "text-emerald-300"
                    : "text-slate-300"
                }
              >
                {line}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
