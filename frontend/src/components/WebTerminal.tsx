import React, { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Check, Copy, RefreshCw, Terminal as TerminalIcon } from "lucide-react";
import { buildWsUrl } from "../api/client";
import { useI18n } from "../i18n";
import { copyToClipboard } from "../utils/clipboard";

interface WebTerminalProps {
  sandboxId: string;
  dockerExecCmd?: string;
}

export const WebTerminal: React.FC<WebTerminalProps> = ({ sandboxId, dockerExecCmd }) => {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [connState, setConnState] = useState<"connecting" | "connected" | "disconnected">(
    "connecting"
  );
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !sandboxId) return;

    setConnState("connecting");

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      lineHeight: 1.3,
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
      theme: {
        background: "#070b14",
        foreground: "#e2e8f0",
        cursor: "#22d3ee",
        selectionBackground: "rgba(6, 182, 212, 0.3)",
        black: "#0f172a",
        red: "#f43f5e",
        green: "#10b981",
        yellow: "#f59e0b",
        blue: "#3b82f6",
        magenta: "#a855f7",
        cyan: "#06b6d4",
        white: "#e2e8f0",
        brightBlack: "#475569",
        brightRed: "#fb7185",
        brightGreen: "#34d399",
        brightYellow: "#fbbf24",
        brightBlue: "#60a5fa",
        brightMagenta: "#c084fc",
        brightCyan: "#22d3ee",
        brightWhite: "#f8fafc",
      },
      scrollback: 5000,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(el);

    const safeFit = () => {
      try {
        fitAddon.fit();
      } catch {
        // ignore if hidden
      }
    };
    safeFit();

    const wsUrl = buildWsUrl(`/api/ws/sandboxes/${encodeURIComponent(sandboxId)}/terminal`);
    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";

    const sendResize = () => {
      safeFit();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }));
      }
    };

    ws.onopen = () => {
      setConnState("connected");
      sendResize();
      term.focus();
    };

    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        // Support both JSON envelope and raw PTY output
        if (event.data.startsWith("{")) {
          try {
            const parsed = JSON.parse(event.data);
            if (parsed && typeof parsed === "object" && typeof parsed.data === "string") {
              term.write(parsed.data);
              return;
            }
            if (parsed && typeof parsed === "object" && typeof parsed.output === "string") {
              term.write(parsed.output);
              return;
            }
          } catch {
            // fall through to raw write
          }
        }
        term.write(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        term.write(new Uint8Array(event.data));
      }
    };

    ws.onerror = () => {
      setConnState("disconnected");
    };

    ws.onclose = () => {
      setConnState("disconnected");
      term.writeln("\r\n\x1b[33m[Terminal disconnected]\x1b[0m");
    };

    const dataDisposable = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "input", data }));
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      sendResize();
    });
    resizeObserver.observe(el);

    const onWinResize = () => sendResize();
    window.addEventListener("resize", onWinResize);

    return () => {
      window.removeEventListener("resize", onWinResize);
      resizeObserver.disconnect();
      dataDisposable.dispose();
      ws.close();
      term.dispose();
    };
  }, [sandboxId, reconnectSeq]);

  const handleCopyCmd = async () => {
    if (!dockerExecCmd) return;
    const ok = await copyToClipboard(dockerExecCmd);
    if (ok) {
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#070b14] overflow-hidden shadow-lg">
      {/* Top docker exec bar */}
      {dockerExecCmd && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-900/90 border-b border-slate-800/90">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-[11px] font-medium text-cyan-400 shrink-0">
              {t.ranges.dockerExecLabel}:
            </span>
            <code className="text-xs font-mono text-slate-200 bg-slate-950/90 px-2.5 py-1 rounded border border-slate-800 truncate">
              {dockerExecCmd}
            </code>
          </div>
          <button
            type="button"
            onClick={handleCopyCmd}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer shrink-0"
          >
            {copiedCmd ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">{t.common.copied}</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>{t.common.copy}</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Terminal Header */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#0b1120] border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <TerminalIcon className="w-4 h-4 text-cyan-400" />
          <span className="text-xs font-semibold text-slate-200">{t.ranges.terminalTitle}</span>
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] border ${
              connState === "connected"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : connState === "connecting"
                ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                : "bg-rose-500/15 text-rose-300 border-rose-500/30"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                connState === "connected"
                  ? "bg-emerald-400"
                  : connState === "connecting"
                  ? "bg-amber-400 animate-pulse"
                  : "bg-rose-400"
              }`}
            />
            {connState === "connected" ? t.common.connected : connState === "connecting" ? t.common.connecting : t.common.disconnected}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setReconnectSeq((n) => n + 1)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t.ranges.terminalReconnect}</span>
        </button>
      </div>

      {/* XTerm Container */}
      <div ref={hostRef} className="terminal-dark-surface w-full h-[380px] p-2 bg-[#070b14]" />
    </div>
  );
};
