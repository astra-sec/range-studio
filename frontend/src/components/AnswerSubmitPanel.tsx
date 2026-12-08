import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  FileCode2,
  FilePenLine,
  Flag,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import { getSandbox, submitSandboxAnswer, verifySandbox } from "../api/client";
import { useI18n } from "../i18n";
import type { SubmissionMode, TargetArtifact, VerifyResult } from "../types/api";

interface AnswerSubmitPanelProps {
  sandboxId: string;
  submissionMode: SubmissionMode;
  targetArtifacts?: TargetArtifact[];
  extraEvidenceNotes?: string | null;
  initialResult?: VerifyResult | null;
  onGraded?: (result: VerifyResult) => void;
}

export const AnswerSubmitPanel: React.FC<AnswerSubmitPanelProps> = ({
  sandboxId,
  submissionMode,
  targetArtifacts = [],
  extraEvidenceNotes,
  initialResult = null,
  onGraded,
}) => {
  const { t } = useI18n();

  // Flag mode state
  const [flagValue, setFlagValue] = useState("");

  // Artifact mode state
  const [artifacts, setArtifacts] = useState<TargetArtifact[]>(targetArtifacts);
  const [selectedPath, setSelectedPath] = useState<string>(targetArtifacts[0]?.path ?? "");
  const [artifactText, setArtifactText] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [refreshingArtifacts, setRefreshingArtifacts] = useState(false);
  const [writtenNotice, setWrittenNotice] = useState<string | null>(null);

  // Grading state
  const [submitting, setSubmitting] = useState(false);
  const [verifyingNow, setVerifyingNow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerifyResult | null>(initialResult);
  const [showVerifierLog, setShowVerifierLog] = useState(true);

  useEffect(() => {
    setResult(initialResult ?? null);
  }, [sandboxId, initialResult]);

  useEffect(() => {
    setArtifacts(targetArtifacts);
    if (targetArtifacts.length > 0 && !selectedPath) {
      setSelectedPath(targetArtifacts[0].path);
    }
  }, [targetArtifacts]);

  const refreshArtifactStatus = async () => {
    setRefreshingArtifacts(true);
    try {
      const sb = await getSandbox(sandboxId);
      if (Array.isArray(sb.artifacts) && sb.artifacts.length > 0) {
        setArtifacts(sb.artifacts);
        if (!selectedPath) setSelectedPath(sb.artifacts[0].path);
      }
      if (sb.last_verify && !result) {
        setResult(sb.last_verify);
      }
    } catch {
      // ignore
    } finally {
      setRefreshingArtifacts(false);
    }
  };

  useEffect(() => {
    if (submissionMode === "artifact" && sandboxId) {
      refreshArtifactStatus();
    }
  }, [sandboxId, submissionMode]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setUploadedFileName(null);
      setUploadedBase64(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      setUploadedFileName(file.name);
      setUploadedBase64(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitFlag = async () => {
    if (!flagValue.trim()) return;
    setSubmitting(true);
    setVerifyingNow(true);
    setError(null);
    setWrittenNotice(null);
    try {
      const res = await submitSandboxAnswer(sandboxId, {
        mode: "flag",
        flag: flagValue.trim(),
        auto_verify: true,
      });
      setResult(res);
      setShowVerifierLog(true);
      onGraded?.(res);
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setSubmitting(false);
      setVerifyingNow(false);
    }
  };

  const handleSubmitArtifact = async (autoVerify: boolean) => {
    if (!selectedPath) return;
    const useBase64 = Boolean(uploadedBase64);
    const content = useBase64 ? uploadedBase64! : artifactText;
    if (!content) return;
    setSubmitting(true);
    setVerifyingNow(autoVerify);
    setError(null);
    setWrittenNotice(null);
    try {
      const res = await submitSandboxAnswer(sandboxId, {
        mode: "artifact",
        artifact_path: selectedPath,
        content,
        is_base64: useBase64,
        auto_verify: autoVerify,
      });
      if (autoVerify) {
        setResult(res);
        setShowVerifierLog(true);
        onGraded?.(res);
      } else {
        setWrittenNotice(`${t.ranges.artifactWrittenHint}${res.submitted_path || selectedPath}`);
      }
      refreshArtifactStatus();
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setSubmitting(false);
      setVerifyingNow(false);
    }
  };

  const handleVerifyOnly = async () => {
    setSubmitting(true);
    setVerifyingNow(true);
    setError(null);
    setWrittenNotice(null);
    try {
      const res = await verifySandbox(sandboxId);
      setResult(res);
      setShowVerifierLog(true);
      onGraded?.(res);
      if (submissionMode === "artifact") refreshArtifactStatus();
    } catch (err: any) {
      setError(err?.message ?? t.common.error);
    } finally {
      setSubmitting(false);
      setVerifyingNow(false);
    }
  };

  const isPassed = result ? Boolean(result.passed || (result.reward ?? 0) >= 1) : false;

  return (
    <div className="rounded-xl border border-indigo-500/30 bg-[#0b1120] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">{t.ranges.answerPanelTitle}</h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
              {submissionMode === "flag"
                ? t.ranges.modeFlag
                : submissionMode === "artifact"
                ? t.ranges.modeArtifact
                : t.ranges.modeState}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">{t.ranges.answerPanelNote}</p>
        </div>
      </div>

      {/* Mode 1: Flag */}
      {submissionMode === "flag" && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.ranges.flagLabel}
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Flag className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={flagValue}
                  onChange={(e) => setFlagValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && flagValue.trim() && !submitting) handleSubmitFlag();
                  }}
                  placeholder={t.ranges.flagPlaceholder}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950 border border-slate-700/80 focus:border-cyan-500 focus:outline-none text-sm font-mono text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <button
                type="button"
                disabled={submitting || !flagValue.trim()}
                onClick={handleSubmitFlag}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-50 text-white shadow-sm transition-all cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>{t.ranges.btnSubmitFlag}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleVerifyOnly}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-cyan-400" />
                <span>{t.ranges.btnVerifyOnly}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">{t.ranges.flagVerifyOnlyHint}</p>
          </div>
        </div>
      )}

      {/* Mode 2: Artifact */}
      {submissionMode === "artifact" && (
        <div className="space-y-4">
          {extraEvidenceNotes && (
            <div className="text-xs text-slate-300 bg-cyan-500/5 border border-cyan-500/25 rounded-lg p-3 whitespace-pre-wrap">
              {extraEvidenceNotes}
            </div>
          )}

          {/* Artifact status list */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <FileCode2 className="w-4 h-4 text-cyan-400" />
                {t.ranges.artifactListTitle}
              </span>
              <button
                type="button"
                onClick={refreshArtifactStatus}
                disabled={refreshingArtifacts}
                className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingArtifacts ? "animate-spin" : ""}`} />
                <span>{t.common.refresh}</span>
              </button>
            </div>

            {artifacts.length === 0 ? (
              <div className="text-xs text-slate-500 py-1">{t.common.noData}</div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {artifacts.map((art) => (
                  <div
                    key={art.path}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <code className="font-mono text-slate-200 break-all">{art.path}</code>
                      {art.description && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{art.description}</div>
                      )}
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                        art.exists
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : "bg-slate-800 text-slate-400 border-slate-700"
                      }`}
                    >
                      {art.exists ? t.ranges.artifactExists : t.ranges.artifactMissing}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Submit artifact form */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.ranges.artifactSelectLabel}
              </label>
              <select
                value={selectedPath}
                onChange={(e) => setSelectedPath(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                {artifacts.map((a) => (
                  <option key={a.path} value={a.path}>
                    {a.path}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.ranges.artifactContentLabel}
              </label>
              <textarea
                rows={5}
                value={artifactText}
                onChange={(e) => {
                  setArtifactText(e.target.value);
                  if (e.target.value) {
                    setUploadedFileName(null);
                    setUploadedBase64(null);
                  }
                }}
                placeholder='{"key": "value"}'
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700/80 focus:border-cyan-500 focus:outline-none text-xs font-mono text-slate-100 placeholder:text-slate-600"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  {uploadedFileName ? `${uploadedFileName} (Base64)` : t.ranges.artifactUploadLabel}
                </span>
                <input type="file" className="hidden" onChange={handleFileChange} />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting || !selectedPath || (!artifactText && !uploadedBase64)}
                  onClick={() => handleSubmitArtifact(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-200 border border-slate-700 cursor-pointer"
                >
                  <FilePenLine className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{t.ranges.btnWriteOnly}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || !selectedPath || (!artifactText && !uploadedBase64)}
                  onClick={() => handleSubmitArtifact(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-50 text-white cursor-pointer"
                >
                  {submitting && verifyingNow ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileCheck2 className="w-3.5 h-3.5" />
                  )}
                  <span>{t.ranges.btnSubmitArtifact}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleVerifyOnly}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{t.ranges.btnVerifyOnly}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mode 3: State */}
      {submissionMode === "state" && (
        <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-4 space-y-3">
          <div className="text-sm font-semibold text-cyan-200">{t.ranges.stateCardTitle}</div>
          <p className="text-xs text-slate-300 leading-relaxed">{t.ranges.stateCardDesc}</p>
          {extraEvidenceNotes && (
            <div className="text-xs text-slate-300 bg-slate-950/80 border border-slate-800 rounded-lg p-3 whitespace-pre-wrap">
              {extraEvidenceNotes}
            </div>
          )}
          <div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleVerifyOnly}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-50 text-white cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              <span>{submitting ? t.ranges.verifying : t.ranges.btnVerifyState}</span>
            </button>
          </div>
        </div>
      )}

      {/* Verifying Progress Notice */}
      {submitting && verifyingNow && (
        <div className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-2.5 text-xs text-cyan-200 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
          <span>{t.ranges.verifyingSlowHint}</span>
        </div>
      )}

      {/* File Written Only Notice */}
      {writtenNotice && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-mono break-all">{writtenNotice}</span>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Grading Result Card */}
      {result && (
        <div
          className={`rounded-xl border p-4 space-y-3 ${
            isPassed
              ? "border-emerald-500/40 bg-emerald-500/10"
              : "border-rose-500/40 bg-rose-500/10"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {isPassed ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-400" />
              ) : (
                <XCircle className="w-6 h-6 text-rose-400" />
              )}
              <div>
                <div
                  className={`text-base font-bold tracking-wide ${
                    isPassed ? "text-emerald-300" : "text-rose-300"
                  }`}
                >
                  {isPassed
                    ? `PASS (${(result.reward ?? 1).toFixed(1)})`
                    : `FAIL (${(result.reward ?? 0).toFixed(1)})`}
                </div>
                <div className="text-[11px] text-slate-400">{t.ranges.gradeResultTitle}</div>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-300">
              {result.duration_sec != null && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  {result.duration_sec.toFixed(1)}
                  {t.common.seconds}
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowVerifierLog((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900/70 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                <span>{t.ranges.verifierOutput}</span>
                {showVerifierLog ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {showVerifierLog && (
            <pre className="p-3 rounded-lg bg-[#070b14] border border-slate-800 text-xs font-mono text-slate-200 overflow-x-auto max-h-64 whitespace-pre-wrap">
              {result.verifier_output || result.evidence || result.error || t.common.noVerifierOutput}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
