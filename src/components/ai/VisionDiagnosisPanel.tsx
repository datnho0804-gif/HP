"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { MACHINES, PENDING } from "@/data";
import type { HmiSystem, InverterFault, IssueLevel, VisionResponse, VisionTask } from "@/types/contracts";
import { analyzeImage, isApiError, isOnline, isStaticBuildWithoutServer } from "@/lib/api/client";
import { runLocalVisionFallback } from "@/lib/ai/local-rule-engine";
import { hasActiveUserAiConfig, loadUserAiConfig, subscribeUserAiConfig } from "@/lib/ai/user-config";
import { getDb } from "@/lib/db";
import { prepareVisionImage, type PreparedVisionImage } from "@/lib/image";
import { IMAGE_INPUT_ACCEPT, isLikelyImageFile } from "@/lib/image-decode";
import {
  buildLocalOpticalVisionResponse,
  formatOpticalTelemetryHint,
  measureOpticalMetricsFromImageUrl,
  type OpticalImageMetrics,
} from "@/lib/ai/vision-local-analyzer";
import { recordInteraction } from "@/lib/knowledge/learning";
import { IconCamera, IconImage, IconThumbsDown, IconThumbsUp } from "@/components/ui/NativeIcons";
import {
  CONFIDENCE_LABELS,
  DETECTED_TYPE_LABELS,
  ISSUE_LEVEL_LABELS,
  NAMEPLATE_FIELDS,
  VISION_TASK_OPTIONS,
  buildVisionFollowUpPrompt,
  formatBytes,
  formatReadingValue,
  hmiSystemLabel,
  isVisionGuideOnly,
  visionQuestionText,
  visionReportText,
  visionTaskOption,
} from "@/lib/ai/vision-report";
import { AnswerFeedback } from "@/components/ai/CopilotLearning";

interface Props {
  modelCode: string;
  hmiSystem: HmiSystem;
  onModelChange?: (code: string) => void;
  /** Chuyển sang tab Hỏi đáp và gửi câu hỏi cho AI Kỹ sư */
  onAskAgent?: (prompt: string) => void;
}

interface PickedImage {
  file: File;
  previewUrl: string;
  prepared: PreparedVisionImage | null;
  metrics: OpticalImageMetrics | null;
}

interface ResultState {
  res: VisionResponse;
  task: VisionTask;
  note: string;
  interactionId: string | null;
}

const ISSUE_TONE: Record<IssueLevel, string> = {
  error: "border-l-red-500 bg-red-500/10 text-red-900 dark:text-red-200",
  warning: "border-l-amber-500 bg-amber-500/10 text-amber-950 dark:text-amber-200",
  info: "border-l-sky-500 bg-sky-500/10 text-sky-950 dark:text-sky-200",
};

const CONFIDENCE_TONE = {
  high: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  medium: "bg-sky-500/15 text-sky-800 dark:text-sky-300",
  low: "bg-amber-500/20 text-amber-900 dark:text-amber-200",
} as const;

function faultStatusLabel(f: InverterFault): string {
  if (f.status === "reference") return "Tham chiếu tài liệu hãng";
  if (f.status === "discrepancy") return "[DISCREPANCY]";
  if (f.status === "pending") return PENDING;
  return "Đã xác nhận";
}

function useEngineStatus() {
  const [online, setOnline] = useState(true);
  const [byok, setByok] = useState(false);
  useEffect(() => {
    const sync = () => {
      setOnline(isOnline());
      setByok(hasActiveUserAiConfig(loadUserAiConfig()));
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    const unsub = subscribeUserAiConfig(sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      unsub();
    };
  }, []);
  return { online, byok };
}

/** Tab AI Vision: chụp / chọn ảnh → nén & đo quang học trên máy → AI đọc ảnh → đối chiếu dữ liệu Hợp Phát → kỹ sư xác nhận. */
export function VisionDiagnosisPanel({ modelCode, hmiSystem, onModelChange, onAskAgent }: Props) {
  const { online, byok } = useEngineStatus();
  const [task, setTask] = useState<VisionTask>("hmi-screen");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<PickedImage | null>(null);
  const [phase, setPhase] = useState<"idle" | "preparing" | "analyzing">("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pickSeqRef = useRef(0);
  const resultRef = useRef<HTMLDivElement>(null);

  const history = useLiveQuery(
    () =>
      getDb()
        .aiInteractions.orderBy("at")
        .reverse()
        .filter((i) => i.kind === "vision")
        .limit(5)
        .toArray(),
    [],
  );

  // Giải phóng URL xem trước khi đổi ảnh / rời tab.
  useEffect(() => {
    const url = picked?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [picked?.previewUrl]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const runAnalysis = useCallback(
    async (prepared: PreparedVisionImage, runTask: VisionTask, runNote: string, metrics: OpticalImageMetrics | null) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setPhase("analyzing");
      setError(null);
      setCopied(false);
      try {
        const trimmedNote = runNote.trim();
        const telemetry = metrics ? formatOpticalTelemetryHint(metrics) : "";
        const combinedNote = [trimmedNote, telemetry].filter(Boolean).join("\n").slice(0, 980);
        const rawRes = await analyzeImage(
          {
            imageBase64: prepared.imageBase64,
            mediaType: prepared.mediaType,
            task: runTask,
            hint: { modelCode, hmiSystem, ...(combinedNote ? { note: combinedNote } : {}) },
          },
          { signal: ctrl.signal },
        );
        if (ctrl.signal.aborted) return;
        if (isApiError(rawRes)) {
          setError(rawRes.message);
          return;
        }
        // Khi offline hoặc chưa gắn Cloud AI key, nâng cấp từ mốc chuẩn chung lên chẩn đoán quang học định lượng theo pixel ảnh
        const res: VisionResponse =
          isVisionGuideOnly(rawRes) && metrics
            ? buildLocalOpticalVisionResponse(metrics, {
                task: runTask,
                hint: { modelCode, hmiSystem, ...(trimmedNote ? { note: trimmedNote } : {}) },
              })
            : rawRes;
        let interactionId: string | null = null;
        if (!isVisionGuideOnly(res)) {
          const ctx = { task: runTask, modelCode, note: trimmedNote };
          try {
            const it = await recordInteraction(getDb(), {
              kind: "vision",
              question: visionQuestionText(ctx),
              answer: visionReportText(res, ctx),
              machineCode: res.enrichment.matchedModel?.code ?? modelCode,
              model: res.model,
            });
            interactionId = it.id;
          } catch {
            interactionId = null;
          }
        }
        setResult({ res, task: runTask, note: trimmedNote, interactionId });
        requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      } finally {
        if (abortRef.current === ctrl) {
          abortRef.current = null;
          setPhase("idle");
        }
      }
    },
    [modelCode, hmiSystem],
  );

  const handleFile = useCallback(
    async (file: File | null | undefined) => {
      if (!file) return;
      if (!isLikelyImageFile(file)) {
        setError("Tệp đã chọn không phải ảnh.");
        return;
      }
      const seq = ++pickSeqRef.current;
      abortRef.current?.abort();
      setError(null);
      setResult(null);
      const previewUrl = URL.createObjectURL(file);
      setPicked({ file, previewUrl, prepared: null, metrics: null });
      setPhase("preparing");
      let prepared: PreparedVisionImage;
      let metrics: OpticalImageMetrics | null = null;
      try {
        prepared = await prepareVisionImage(file);
        // Xem trước & đo quang học trên ảnh JPEG đã giải mã ⇒ HEIC/TIFF cũng hiển thị và đo được trên Android.
        const decodedPreview = prepared.resized ? `data:${prepared.mediaType};base64,${prepared.imageBase64}` : previewUrl;
        metrics = await measureOpticalMetricsFromImageUrl(decodedPreview);
        if (decodedPreview !== previewUrl && pickSeqRef.current === seq) {
          setPicked((p) => (p && p.file === file ? { ...p, previewUrl: decodedPreview } : p));
        }
      } catch (err) {
        if (pickSeqRef.current !== seq) return;
        setPhase("idle");
        setError(err instanceof Error ? err.message : "Không xử lý được ảnh.");
        return;
      }
      if (pickSeqRef.current !== seq) return;
      setPicked((p) => (p && p.file === file ? { ...p, prepared, metrics } : p));
      await runAnalysis(prepared, task, note, metrics);
    },
    [runAnalysis, task, note],
  );

  // Dán ảnh (Ctrl+V) trên máy tính.
  useEffect(() => {
    function onPaste(ev: ClipboardEvent) {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT")) return;
      const item = [...(ev.clipboardData?.items ?? [])].find((i) => i.kind === "file" && i.type.startsWith("image/"));
      const file = item?.getAsFile();
      if (file) {
        ev.preventDefault();
        void handleFile(file);
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFile]);

  function showReferenceGuide() {
    setError(null);
    setCopied(false);
    const res = runLocalVisionFallback({ imageBase64: "", mediaType: "image/png", task, hint: { modelCode, hmiSystem } });
    setResult({ res, task, note: "", interactionId: null });
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function clearImage() {
    pickSeqRef.current += 1;
    abortRef.current?.abort();
    setPicked(null);
    setResult(null);
    setError(null);
    setPhase("idle");
  }

  async function copyReport() {
    if (!result) return;
    const text = visionReportText(result.res, { task: result.task, modelCode, note: result.note });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError("Không sao chép được — trình duyệt chặn bộ nhớ tạm.");
    }
  }

  const busy = phase !== "idle";
  const staticNoServer = isStaticBuildWithoutServer({});
  const isCloudReady = online && (byok || !staticNoServer);
  const engineText = !online
    ? "Ngoại tuyến — phân tích quang học pixel nội bộ"
    : byok
      ? "AI Cloud · API AI riêng đã gắn"
      : staticNoServer
        ? "Chưa gắn API AI — phân tích quang học nội bộ (cài ở Cài đặt → API AI)"
        : "AI Cloud · máy chủ Hợp Phát";
  const currentTask = visionTaskOption(task);

  return (
    <section aria-labelledby="vision-diag-heading" className="hp-panel space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="hp-kicker">AI Vision</div>
          <h2 id="vision-diag-heading" className="mt-1 text-lg font-bold">
            Chẩn đoán hình ảnh
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--hp-muted)]">
            Chụp màn hình HMI, mã lỗi biến tần, nhãn thông số hoặc khay hạt. Ảnh được nén &amp; đo quang học ngay trên máy rồi gửi AI đọc; khi mất mạng vẫn trả số đo quang học thực tế cùng dải chuẩn Hợp Phát.
          </p>
        </div>
        <span
          role="status"
          className={`inline-flex min-h-[32px] shrink-0 items-center gap-2 self-start rounded-full border px-3 text-xs font-semibold ${
            isCloudReady
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
              : "border-amber-400/60 bg-amber-500/10 text-amber-900 dark:text-amber-200"
          }`}
        >
          <span aria-hidden className={`h-2 w-2 rounded-full ${isCloudReady ? "bg-emerald-500" : "bg-amber-500"}`} />
          {engineText}
        </span>
      </div>

      {/* Bước 1 — loại ảnh */}
      <fieldset>
        <legend className="text-sm font-bold">1. Loại ảnh</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {VISION_TASK_OPTIONS.map((o) => {
            const active = o.task === task;
            return (
              <button
                key={o.task}
                type="button"
                aria-pressed={active}
                onClick={() => setTask(o.task)}
                className={`flex min-h-[64px] flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? "border-transparent text-white [background-image:var(--hp-gradient-brand)]"
                    : "border-[var(--hp-border-strong)] bg-[var(--hp-panel)] hover:border-[var(--hp-blue-border)]"
                }`}
              >
                <span className="text-sm font-bold">
                  <span aria-hidden className="mr-1">
                    {o.icon}
                  </span>
                  {o.title}
                </span>
                <span className={`text-xs leading-snug ${active ? "text-white/90" : "text-[var(--hp-muted)]"}`}>{o.hint}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Bước 2 — ngữ cảnh */}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
        <div>
          <label htmlFor="vision-model" className="text-sm font-bold">
            2. Máy
          </label>
          {onModelChange ? (
            <select id="vision-model" value={modelCode} onChange={(e) => onModelChange(e.target.value)} className="hp-input mt-1.5 text-sm">
              {!MACHINES.some((m) => m.code === modelCode) ? <option value={modelCode}>{modelCode}</option> : null}
              {MACHINES.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.code}
                </option>
              ))}
            </select>
          ) : (
            <div id="vision-model" className="hp-input mt-1.5 flex items-center text-sm font-semibold">
              {modelCode}
            </div>
          )}
          <p className="mt-1 text-xs text-[var(--hp-muted)]">{hmiSystemLabel(hmiSystem)}</p>
        </div>
        <div>
          <label htmlFor="vision-note" className="text-sm font-bold">
            Ghi chú cho AI <span className="font-normal text-[var(--hp-muted)]">(tuỳ chọn)</span>
          </label>
          <input
            id="vision-note"
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: máy chạy 2 giờ thì báo lỗi, băng tải dừng đột ngột"
            className="hp-input mt-1.5 text-sm"
          />
        </div>
      </div>

      {/* Bước 3 — ảnh */}
      <div>
        <div className="text-sm font-bold">3. Ảnh {currentTask.title.toLowerCase()}</div>
        <input
          ref={cameraRef}
          type="file"
          accept={IMAGE_INPUT_ACCEPT}
          capture="environment"
          className="sr-only"
          aria-label="Chụp ảnh bằng camera"
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept={IMAGE_INPUT_ACCEPT}
          className="sr-only"
          aria-label="Chọn ảnh có sẵn"
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {!picked ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            className={`mt-2 flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
              dragOver ? "border-[var(--hp-accent)] bg-[var(--hp-blue-soft)]" : "border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)]"
            }`}
          >
            <div aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]">
              <IconCamera size={24} />
            </div>
            <p className="text-sm text-[var(--hp-ink-secondary)]">
              Chụp thẳng, đủ sáng, không loá. Trên máy tính có thể kéo thả hoặc dán ảnh (Ctrl+V).
            </p>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <button type="button" onClick={() => cameraRef.current?.click()} disabled={busy} className="hp-btn-primary px-5">
                <IconCamera size={18} />
                <span>Chụp ảnh</span>
              </button>
              <button type="button" onClick={() => galleryRef.current?.click()} disabled={busy} className="hp-btn-ghost px-5">
                <IconImage size={18} />
                <span>Chọn ảnh có sẵn</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,280px)_minmax(0,1fr)] sm:items-start">
            <div className="relative overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-black/80">
              <img src={picked.previewUrl} alt={`Ảnh ${currentTask.title} đã chọn`} className="max-h-72 w-full object-contain" />
              {busy ? (
                <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-semibold text-white">
                  <span aria-hidden className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  {phase === "preparing" ? "Đang nén ảnh…" : "AI đang đọc ảnh…"}
                </div>
              ) : null}
            </div>
            <div className="space-y-3">
              <p className="hp-num text-sm text-[var(--hp-ink-secondary)]">
                {picked.prepared ? (
                  <>
                    Ảnh gốc {formatBytes(picked.prepared.originalBytes)} → gửi {formatBytes(picked.prepared.bytes)}
                    {picked.prepared.width && picked.prepared.height ? ` · ${picked.prepared.width}×${picked.prepared.height} px` : ""}
                  </>
                ) : (
                  <>Ảnh gốc {formatBytes(picked.file.size)}</>
                )}
              </p>
              {picked.metrics ? (
                <div
                  aria-label="Thông số quang học đo trực tiếp trên ảnh"
                  className="flex flex-wrap gap-1.5 text-[11px] font-semibold"
                >
                  <span className="hp-num rounded-lg border border-[#e5e9f0] bg-[#f4f6f9] px-2.5 py-1 text-slate-700">
                    Sáng: {picked.metrics.meanBrightness}/255 ({picked.metrics.exposureLabel})
                  </span>
                  <span className="hp-num rounded-lg border border-[#e5e9f0] bg-[#f4f6f9] px-2.5 py-1 text-slate-700">
                    Tương phản σ={picked.metrics.contrastStd}
                  </span>
                  {picked.metrics.glareClipPct >= 8 ? (
                    <span className="hp-num rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-800">
                      Lóa: {picked.metrics.glareClipPct}%
                    </span>
                  ) : null}
                  {task === "product-sample" ? (
                    <span className="hp-num rounded-lg border border-[#d8e6f8] bg-[#ebf3fc] px-2.5 py-1 text-[#0056b3]">
                      Vùng tối {picked.metrics.darkSpotPct}% · Nhân sáng {picked.metrics.brightKernelPct}%
                    </span>
                  ) : null}
                  {task === "alarm" && picked.metrics.redAlertPct >= 0.8 ? (
                    <span className="hp-num rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-rose-700">
                      Điểm ảnh đỏ: {picked.metrics.redAlertPct}%
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !picked.prepared}
                  onClick={() => picked.prepared && void runAnalysis(picked.prepared, task, note, picked.metrics)}
                  className="hp-btn-primary min-h-[44px] px-5"
                >
                  {phase === "analyzing" ? "Đang chẩn đoán…" : result ? `Phân tích lại (${currentTask.title})` : "Phân tích ảnh"}
                </button>
                {phase === "analyzing" ? (
                  <button type="button" onClick={() => abortRef.current?.abort()} className="hp-btn-ghost min-h-[44px] px-4">
                    Huỷ
                  </button>
                ) : null}
                <button type="button" disabled={busy} onClick={() => cameraRef.current?.click()} className="hp-btn-ghost min-h-[44px] px-4">
                  Chụp lại
                </button>
                <button type="button" disabled={busy} onClick={() => galleryRef.current?.click()} className="hp-btn-ghost min-h-[44px] px-4">
                  Đổi ảnh
                </button>
                <button type="button" disabled={busy} onClick={clearImage} className="min-h-[44px] px-3 text-sm text-[var(--hp-muted)] underline-offset-2 hover:underline">
                  Bỏ ảnh
                </button>
              </div>
              <p aria-live="polite" className="sr-only">
                {phase === "analyzing" ? "AI đang đọc ảnh" : result ? "Đã có kết quả chẩn đoán" : ""}
              </p>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={showReferenceGuide}
          disabled={busy}
          className="mt-3 min-h-[44px] text-sm font-semibold text-[var(--hp-blue)] underline-offset-2 hover:underline"
        >
          Xem mốc chuẩn đối chiếu cho {modelCode} (không cần ảnh, chạy offline)
        </button>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-400/50 bg-red-500/10 px-3.5 py-3 text-sm font-semibold text-red-800">
          {error}
        </div>
      ) : null}

      {result ? (
        <div ref={resultRef} className="scroll-mt-24">
          <VisionResultCard
            state={result}
            modelCode={modelCode}
            copied={copied}
            onCopy={copyReport}
            onAsk={
              onAskAgent
                ? () => onAskAgent(buildVisionFollowUpPrompt(result.res, { task: result.task, modelCode, note: result.note }))
                : undefined
            }
          />
        </div>
      ) : null}

      {history && history.length > 0 ? (
        <details className="hp-subpanel px-4 py-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-bold">Ảnh đã chẩn đoán gần đây ({history.length})</summary>
          <ul className="mt-2 divide-y divide-[var(--hp-border)]">
            {history.map((h) => (
              <li key={h.id} className="py-2.5 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold">{h.question}</span>
                  <span className="hp-num text-xs text-[var(--hp-muted)]">{new Date(h.at).toLocaleString("vi-VN")}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[var(--hp-ink-secondary)]">
                  {h.correction ? `Kỹ sư sửa: ${h.correction}` : (h.answer.split("\n").find((l) => l.startsWith("Tóm tắt:")) ?? "").replace(/^Tóm tắt:\s*/, "")}
                </p>
                {h.rating ? (
                  <span className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hp-muted)]">
                    {h.rating === "up" ? (
                      <>
                        <IconThumbsUp size={14} className="text-emerald-600 dark:text-emerald-400" />
                        <span>Kỹ sư xác nhận đúng</span>
                      </>
                    ) : (
                      <>
                        <IconThumbsDown size={14} className="text-red-600 dark:text-red-400" />
                        <span>Kỹ sư báo sai</span>
                      </>
                    )}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-[var(--hp-muted)]">Chỉ lưu kết quả chữ trên máy này — ảnh không được lưu.</p>
        </details>
      ) : null}
    </section>
  );
}

function VisionResultCard({
  state,
  modelCode,
  copied,
  onCopy,
  onAsk,
}: {
  state: ResultState;
  modelCode: string;
  copied: boolean;
  onCopy: () => void;
  onAsk?: () => void;
}) {
  const { res, interactionId } = state;
  const a = res.analysis;
  const e = res.enrichment;
  const guideOnly = isVisionGuideOnly(res);
  const nameplateRows = a.nameplate ? NAMEPLATE_FIELDS.filter((f) => a.nameplate?.[f.key]) : [];
  const unknownCodes = a.alarmCodes.filter((c) => !e.inverterFaults.some((f) => c.toLowerCase().replace(/\s+/g, "").includes(f.code.toLowerCase())));

  return (
    <article aria-labelledby="vision-result-title" className="hp-fade-up space-y-4 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-4 sm:p-5">
      <header className="space-y-2">
        <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
          <span className="rounded-full bg-[var(--hp-blue-soft)] px-2.5 py-1 text-[var(--hp-blue)]">{DETECTED_TYPE_LABELS[a.detectedType]}</span>
          <span className="rounded-full bg-[var(--hp-blue-soft)] px-2.5 py-1 text-[var(--hp-blue)]">{hmiSystemLabel(a.hmiSystem)}</span>
          <span className="hp-num rounded-full border border-[var(--hp-border-strong)] px-2.5 py-1 text-[var(--hp-ink-secondary)]">{res.model}</span>
        </div>
        <h3 id="vision-result-title" className="text-base font-bold sm:text-lg">
          {a.screenTitle ?? visionTaskOption(state.task).title}
        </h3>
      </header>

      {guideOnly ? (
        <p className="rounded-xl border border-amber-400/60 bg-amber-500/10 px-3.5 py-2.5 text-sm font-semibold text-amber-900 dark:text-amber-200">
          Chế độ nội bộ: chưa đọc số từ ảnh. Dưới đây là mốc chuẩn để tự đối chiếu với máy — cần mạng và AI Cloud để đọc ảnh.
        </p>
      ) : null}

      <p className="text-base leading-relaxed">{a.summary}</p>

      {e.matchedModel ? (
        <p className="text-sm">
          Khớp danh mục:{" "}
          <Link href={`/machines?model=${encodeURIComponent(e.matchedModel.code)}`} className="font-semibold text-[var(--hp-blue)] underline-offset-2 hover:underline">
            {e.matchedModel.code}
          </Link>{" "}
          <span className="text-[var(--hp-muted)]">· {e.matchedModel.familyLabel}</span>
          {e.matchedModel.code !== modelCode ? <span className="text-[var(--hp-muted)]"> (khác máy đang chọn {modelCode})</span> : null}
        </p>
      ) : null}

      {a.readings.length > 0 ? (
        <section aria-label="Số đọc trên ảnh">
          <h4 className="text-sm font-bold">Số đọc trên ảnh ({a.readings.length})</h4>
          <ul className="mt-2 divide-y divide-[var(--hp-border)] overflow-hidden rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
            {a.readings.map((r, i) => (
              <li key={`${r.label}-${i}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-2.5">
                <span className="min-w-0 text-sm text-[var(--hp-ink-secondary)]">{r.label}</span>
                <span className="flex items-center gap-2">
                  <span className="hp-num text-base font-bold">{formatReadingValue(r)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${CONFIDENCE_TONE[r.confidence]}`}>{CONFIDENCE_LABELS[r.confidence]}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {e.readingIssues.length > 0 ? (
        <section aria-label="Đối chiếu dải chuẩn">
          <h4 className="text-sm font-bold">Đối chiếu dải chuẩn Hợp Phát</h4>
          <ul className="mt-2 space-y-1.5">
            {e.readingIssues.map((i, idx) => (
              <li key={idx} className={`rounded-lg border-l-4 px-3 py-2 text-sm ${ISSUE_TONE[i.level]}`}>
                <strong>{ISSUE_LEVEL_LABELS[i.level]}:</strong> {i.message}
              </li>
            ))}
          </ul>
        </section>
      ) : a.readings.length > 0 && !guideOnly ? (
        <p className="text-sm text-emerald-800 dark:text-emerald-200">Không phát hiện số đọc lệch dải chuẩn đã có trong dữ liệu.</p>
      ) : null}

      {nameplateRows.length > 0 ? (
        <section aria-label="Nhãn thông số">
          <h4 className="text-sm font-bold">Nhãn thông số</h4>
          <dl className="mt-2 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {nameplateRows.map((f) => (
              <div key={f.key} className="flex gap-2 text-sm">
                <dt className="min-w-[96px] text-[var(--hp-muted)]">{f.label}</dt>
                <dd className="hp-num font-semibold">{a.nameplate?.[f.key]}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {e.inverterFaults.length > 0 || unknownCodes.length > 0 ? (
        <section aria-label="Mã lỗi">
          <h4 className="text-sm font-bold">Mã lỗi đọc được</h4>
          {unknownCodes.length > 0 ? (
            <p className="mt-1.5 text-sm">
              {unknownCodes.map((c) => (
                <span key={c} className="hp-num mr-1.5 inline-block rounded-md bg-red-500/10 px-2 py-0.5 font-bold text-red-800 dark:text-red-200">
                  {c}
                </span>
              ))}
              <span className="text-[var(--hp-muted)]">— chưa có trong bảng lỗi biến tần của app.</span>
            </p>
          ) : null}
          <div className="mt-2 space-y-2">
            {e.inverterFaults.map((f, idx) => (
              <details key={f.code} open={idx === 0} className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3.5 py-2.5">
                <summary className="flex min-h-[36px] cursor-pointer flex-wrap items-center gap-2">
                  <span className="hp-num rounded-md bg-red-500/10 px-2 py-0.5 text-sm font-bold text-red-800 dark:text-red-200">{f.code}</span>
                  <span className="text-sm font-semibold">{f.name}</span>
                  <span className="text-xs text-[var(--hp-muted)]">· {faultStatusLabel(f)}</span>
                </summary>
                <div className="mt-2 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <div className="font-semibold">Nguyên nhân thường gặp</div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[var(--hp-ink-secondary)]">
                      {f.causes.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="font-semibold">Kiểm tra theo thứ tự</div>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-[var(--hp-ink-secondary)]">
                      {f.checks.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ol>
                  </div>
                </div>
                {f.note ? <p className="mt-2 text-xs text-[var(--hp-muted)]">{f.note}</p> : null}
              </details>
            ))}
          </div>
        </section>
      ) : null}

      {a.uncertainties.length > 0 ? (
        <section aria-label="Điểm chưa chắc chắn" className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-3.5 py-2.5">
          <h4 className="text-sm font-bold text-amber-950 dark:text-amber-100">Điểm chưa chắc chắn</h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-amber-950 dark:text-amber-100">
            {a.uncertainties.map((u, i) => (
              <li key={i}>{u}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {onAsk ? (
          <button type="button" onClick={onAsk} className="hp-btn-primary px-5">
            Hỏi AI Kỹ sư cách xử lý
          </button>
        ) : null}
        <button type="button" onClick={onCopy} className="hp-btn-ghost px-5">
          {copied ? "✓ Đã sao chép báo cáo" : "Sao chép báo cáo"}
        </button>
      </div>

      {interactionId ? <AnswerFeedback interactionId={interactionId} /> : null}
      {!guideOnly && res.usage ? (
        <p className="hp-num text-xs text-[var(--hp-muted)]">
          {res.usage.inputTokens} token vào · {res.usage.outputTokens} token ra
        </p>
      ) : null}
    </article>
  );
}
