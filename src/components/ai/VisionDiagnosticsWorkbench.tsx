"use client";

import { useState } from "react";
import type { HmiSystem, VisionResponse, VisionTask } from "@/types/contracts";
import { analyzeImage, isApiError } from "@/lib/api/client";
import { hasActiveUserAiConfig, loadUserAiConfig } from "@/lib/ai/user-config";
import {
  buildLocalOpticalVisionResponse,
  formatOpticalTelemetryHint,
  prepareVisionImage,
  type OpticalImageMetrics,
} from "@/lib/ai/vision-local-analyzer";
import { getDb, SETTING_KEYS, getSetting } from "@/lib/db";
import { memorizeAiAnswer } from "@/lib/knowledge/auto-memory";

interface Props {
  modelCode: string;
  hmiSystem: HmiSystem;
  onAskDeepReasoning: (prompt: string) => void;
}

const VISION_PRESETS: ReadonlyArray<{ id: VisionTask; title: string; subtitle: string }> = [
  {
    id: "hmi-screen",
    title: "1. Màn hình HMI",
    subtitle: "Đọc thông số, sóng nền 64–192 & kiểm vượt ngưỡng",
  },
  {
    id: "alarm",
    title: "2. Tủ điện / Biến tần",
    subtitle: "Nhận diện đèn báo đỏ/vàng & mã lỗi Inovance ErrXX",
  },
  {
    id: "product-sample",
    title: "3. Khay hạt điều",
    subtitle: "Đánh giá tỷ lệ sót phế, vỏ lụa, đốm & hạt tốt lẫn phế",
  },
  {
    id: "nameplate",
    title: "4. Nhãn máy (Nameplate)",
    subtitle: "Trích xuất Model, Serial, Điện áp & khớp danh mục HP",
  },
];

const CONFIDENCE_STYLE = {
  high: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  medium: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  low: "bg-red-500/15 text-red-800 dark:text-red-300",
} as const;

const CONFIDENCE_LABEL = {
  high: "Tin cậy cao",
  medium: "Trung bình",
  low: "Cần đối chiếu",
} as const;

export function VisionDiagnosticsWorkbench({ modelCode, hmiSystem, onAskDeepReasoning }: Props) {
  const [task, setTask] = useState<VisionTask>("hmi-screen");
  const [contextNote, setContextNote] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<OpticalImageMetrics | null>(null);
  const [sizeKb, setSizeKb] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VisionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [memorizeNotice, setMemorizeNotice] = useState<string | null>(null);

  const hasCloudKey = typeof window !== "undefined" && hasActiveUserAiConfig(loadUserAiConfig());

  async function persistVisionToMemory(res: VisionResponse, silent = false) {
    try {
      const db = getDb();
      const autoMem = await getSetting<boolean>(db, SETTING_KEYS.aiAutoMemorize, true);
      if (silent && autoMem === false) return;
      const readingsText = res.analysis.readings
        .map((r) => `- ${r.label}: ${r.value}${r.unit ? ` ${r.unit}` : ""} (${CONFIDENCE_LABEL[r.confidence]})`)
        .join("\n");
      const faultsText = res.enrichment.inverterFaults
        .map((f) => `- ${f.code} (${f.name}): ${f.checks.join("; ")}`)
        .join("\n");
      const body = [
        `Chế độ chẩn đoán ảnh: ${VISION_PRESETS.find((p) => p.id === task)?.title ?? task} · Máy ${modelCode}`,
        contextNote.trim() ? `Ghi chú kỹ sư: ${contextNote.trim()}` : "",
        `Kết luận: ${res.analysis.summary}`,
        readingsText ? `Thông số đọc được:\n${readingsText}` : "",
        faultsText ? `Mã lỗi biến tần khớp chuẩn:\n${faultsText}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
      await memorizeAiAnswer(db, {
        question: `Chẩn đoán hình ảnh ${res.analysis.screenTitle ?? task} (${modelCode})`,
        answer: body,
        machineCode: res.enrichment.matchedModel?.code ?? modelCode,
        model: res.model,
      });
      if (!silent) {
        setMemorizeNotice("✓ Đã ghi nhớ kết quả chẩn đoán hình ảnh vào Kho tri thức AI (dùng lại cả khi offline).");
      }
    } catch {
      if (!silent) setMemorizeNotice("Không lưu được vào IndexedDB trên thiết bị.");
    }
  }

  async function handleFileSelect(file: File | null) {
    if (!file) return;
    setLoading(true);
    setError(null);
    setMemorizeNotice(null);

    try {
      const prepared = await prepareVisionImage(file);
      setPreviewUrl(prepared.previewDataUrl);
      setMetrics(prepared.metrics);
      setSizeKb(prepared.sizeKb);

      const telemetryNote = formatOpticalTelemetryHint(prepared.metrics);
      const combinedNote = [contextNote.trim(), telemetryNote].filter(Boolean).join(" | ");

      const res = await analyzeImage({
        imageBase64: prepared.imageBase64,
        mediaType: prepared.mediaType,
        task,
        hint: {
          modelCode,
          hmiSystem,
          note: combinedNote,
        },
      });

      if (isApiError(res)) {
        // Fallback ngay sang bộ phân tích quang học pixel nội bộ nếu lỗi mạng/API
        const localOptical = buildLocalOpticalVisionResponse(prepared.metrics, {
          task,
          hint: { modelCode, hmiSystem, note: contextNote.trim() },
        });
        setResult(localOptical);
        setError(`API Cloud tạm lỗi (${res.message}) — đã tự động chạy Bộ phân tích quang học nội bộ trên ảnh thực tế.`);
        return;
      }

      // Nếu API trả về bản hướng dẫn tĩnh (khi server chưa gắn key & không có BYOK) → nâng cấp bằng số đo quang học thực tế trên ảnh!
      if (res.model.startsWith("hopphat-local-vision")) {
        const enrichedLocal = buildLocalOpticalVisionResponse(prepared.metrics, {
          task,
          hint: { modelCode, hmiSystem, note: contextNote.trim() },
        });
        setResult(enrichedLocal);
      } else {
        setResult(res);
        void persistVisionToMemory(res, true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể xử lý tệp ảnh đã chọn.");
    } finally {
      setLoading(false);
    }
  }

  async function runQuickDiagnosticCheck() {
    setLoading(true);
    setError(null);
    setMemorizeNotice(null);
    const tinyPng =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    try {
      const res = await analyzeImage({
        imageBase64: tinyPng,
        mediaType: "image/png",
        task,
        hint: { modelCode, hmiSystem, note: contextNote.trim() || undefined },
      });
      if (isApiError(res)) setError(res.message);
      else setResult(res);
    } finally {
      setLoading(false);
    }
  }

  function handleAskDeepFromVision() {
    if (!result) return;
    const summaryLines = [
      `Tôi vừa chẩn đoán ảnh (${result.analysis.screenTitle ?? task}) của máy ${result.enrichment.matchedModel?.code ?? modelCode} (HMI ${result.analysis.hmiSystem ?? hmiSystem}).`,
      `Tóm tắt từ AI Vision: ${result.analysis.summary}`,
      result.analysis.readings.length > 0
        ? `Các thông số đọc được: ${result.analysis.readings.map((r) => `${r.label}=${r.value}${r.unit ? ` ${r.unit}` : ""}`).join("; ")}.`
        : "",
      result.analysis.alarmCodes.length > 0 ? `Mã lỗi phát hiện: ${result.analysis.alarmCodes.join(", ")}.` : "",
      "Hãy suy luận nguyên nhân gốc rễ, tính toán kiểm chứng (nếu có số liệu) và đề xuất từng bước chỉnh máy cụ thể.",
    ]
      .filter(Boolean)
      .join(" ");
    onAskDeepReasoning(summaryLines);
  }

  return (
    <section id="vision-diagnostics-workbench" aria-labelledby="vision-diag-heading" className="hp-panel p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="hp-kicker">API AI Vision tích hợp sẵn · Đa hãng &amp; Quang học nội bộ</div>
          <h2 id="vision-diag-heading" className="mt-0.5 text-base font-bold sm:text-lg">
            Chẩn đoán hình ảnh AI Vision (4 Chế độ hiện trường)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--hp-muted)]">
            Tự nén ảnh camera xuống chuẩn tối ưu (&le; 1400 px), đo thông số quang học trực tiếp và gọi API AI Vision (Gemini / Vertex / GPT-4o / Claude / Groq / Pixtral / Server tích hợp) để đọc màn hình HMI, mã lỗi biến tần, khay hạt và nhãn máy.
          </p>
        </div>
        <span
          className={`shrink-0 self-start rounded-full px-3 py-1 text-[11px] font-bold ${
            hasCloudKey
              ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
              : "bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]"
          }`}
        >
          {hasCloudKey ? "● Vision Cloud BYOK sẵn sàng" : "● Vision Server / Quang học nội bộ"}
        </span>
      </div>

      {/* 4 Preset Cards */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {VISION_PRESETS.map((preset) => {
          const active = task === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              id={`btn-vision-preset-${preset.id}`}
              aria-pressed={active}
              onClick={() => setTask(preset.id)}
              className={`min-h-[54px] rounded-xl border p-3 text-left transition-colors ${
                active
                  ? "border-[var(--hp-blue)] bg-[var(--hp-blue-soft)] text-[var(--hp-ink)] ring-1 ring-[var(--hp-blue)]/40"
                  : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)] hover:border-[var(--hp-border-strong)]"
              }`}
            >
              <div className="text-xs font-bold">{preset.title}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-[var(--hp-muted)]">{preset.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* Optional Engineer Context Note */}
      <div className="space-y-1.5">
        <label htmlFor="vision-context-note" className="block text-xs font-semibold text-[var(--hp-muted)]">
          Ghi chú ngữ cảnh kèm ảnh (tuỳ chọn — giúp AI đọc đúng dòng máy, nước bắn hoặc mã lỗi):
        </label>
        <input
          id="vision-context-note"
          type="text"
          value={contextNote}
          onChange={(e) => setContextNote(e.target.value)}
          placeholder={`VD: Máy ${modelCode} chạy nước 2 hạt W320, hoặc biến tần báo Err04…`}
          className="hp-input !min-h-[40px] text-xs"
        />
      </div>

      {/* Upload / Camera / Quick Check Actions */}
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="hp-btn-primary !min-h-[42px] cursor-pointer px-4 text-xs">
          <span>📷 Chụp ảnh trực tiếp</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
          />
        </label>

        <label className="hp-btn-ghost !min-h-[42px] cursor-pointer px-4 text-xs">
          <span>🖼 Chọn ảnh từ máy</span>
          <input
            id="input-vision-gallery"
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
          />
        </label>

        <button
          type="button"
          id="btn-vision-quick-demo"
          onClick={() => void runQuickDiagnosticCheck()}
          disabled={loading}
          className="hp-btn-ghost !min-h-[42px] px-3.5 text-xs disabled:opacity-60"
        >
          {loading ? "Đang chẩn đoán…" : "Chạy bộ đối chiếu chuẩn"}
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs font-semibold text-amber-900 dark:text-amber-200"
        >
          {error}
        </div>
      ) : null}

      {/* Image Preview + Optical Telemetry + Structured Diagnosis Result */}
      {previewUrl || result ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {previewUrl ? (
            <div className="hp-subpanel p-3 space-y-2.5 lg:col-span-4">
              <div className="overflow-hidden rounded-lg border border-[var(--hp-border)] bg-black/20">
                <img
                  src={previewUrl}
                  alt="Ảnh hiện trường đang chẩn đoán"
                  className="max-h-60 w-full object-contain"
                />
              </div>
              {metrics ? (
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="rounded-lg bg-[var(--hp-panel)] px-2 py-1.5">
                    <span className="text-[var(--hp-muted)]">Kích thước:</span>{" "}
                    <strong className="hp-mono">{metrics.width}×{metrics.height}</strong>
                    {sizeKb ? <span className="text-[var(--hp-muted)]"> ({sizeKb} KB)</span> : null}
                  </div>
                  <div className="rounded-lg bg-[var(--hp-panel)] px-2 py-1.5">
                    <span className="text-[var(--hp-muted)]">Ánh sáng:</span>{" "}
                    <strong className="hp-mono">{metrics.meanBrightness}/255</strong> ({metrics.exposureLabel})
                  </div>
                  <div className="rounded-lg bg-[var(--hp-panel)] px-2 py-1.5">
                    <span className="text-[var(--hp-muted)]">Tương phản σ:</span>{" "}
                    <strong className="hp-mono">{metrics.contrastStd}</strong>
                  </div>
                  <div className="rounded-lg bg-[var(--hp-panel)] px-2 py-1.5">
                    <span className="text-[var(--hp-muted)]">Điểm đỏ/tối:</span>{" "}
                    <strong className="hp-mono">{metrics.redAlertPct}% / {metrics.darkSpotPct}%</strong>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {result ? (
            <div className={`hp-subpanel p-4 space-y-3.5 text-xs sm:text-sm ${previewUrl ? "lg:col-span-8" : "lg:col-span-12"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hp-border)] pb-2.5">
                <div>
                  <div className="font-bold text-[var(--hp-blue)]">
                    {result.analysis.screenTitle || "Kết quả phân tích AI Vision"}
                  </div>
                  <div className="hp-mono mt-0.5 text-[11px] text-[var(--hp-muted)]">
                    Engine: {result.model}
                    {result.analysis.hmiSystem ? ` · HMI ${result.analysis.hmiSystem.toUpperCase()}` : ""}
                    {result.enrichment.matchedModel ? ` · Khớp máy ${result.enrichment.matchedModel.code}` : ""}
                  </div>
                </div>
                <span className="rounded-full bg-[var(--hp-blue-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--hp-blue)]">
                  {result.analysis.detectedType}
                </span>
              </div>

              <p className="leading-relaxed text-[var(--hp-ink)]">{result.analysis.summary}</p>

              {/* Extracted Readings */}
              {result.analysis.readings.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
                    Thông số trích xuất ({result.analysis.readings.length})
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {result.analysis.readings.map((r, idx) => (
                      <div
                        key={`${r.label}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--hp-ink)] truncate">{r.label}</div>
                          <div className="hp-mono font-bold text-[var(--hp-blue)]">
                            {r.value}
                            {r.unit ? <span className="font-normal text-[var(--hp-muted)]"> {r.unit}</span> : null}
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${CONFIDENCE_STYLE[r.confidence]}`}>
                          {CONFIDENCE_LABEL[r.confidence]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Nameplate card */}
              {result.analysis.nameplate ? (
                <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3 text-xs space-y-1">
                  <div className="font-bold text-[var(--hp-ink)]">Thông tin Nhãn máy (Nameplate)</div>
                  <div className="grid grid-cols-2 gap-1.5 text-[var(--hp-ink-secondary)]">
                    <span>Hãng: <strong>{result.analysis.nameplate.brand ?? "—"}</strong></span>
                    <span>Model: <strong>{result.analysis.nameplate.model ?? "—"}</strong></span>
                    <span>Serial: <strong className="hp-mono">{result.analysis.nameplate.serial ?? "—"}</strong></span>
                    <span>Điện áp: <strong>{result.analysis.nameplate.voltage ?? "—"}</strong></span>
                    <span>Công suất: <strong>{result.analysis.nameplate.power ?? "—"}</strong></span>
                    <span>Ngày SX: <strong>{result.analysis.nameplate.manufactureDate ?? "—"}</strong></span>
                  </div>
                </div>
              ) : null}

              {/* Matched Inovance Inverter Faults */}
              {result.enrichment.inverterFaults.length > 0 ? (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs space-y-1.5">
                  <div className="font-bold text-red-800 dark:text-red-300">
                    ⚠ Khớp mã lỗi biến tần Inovance ({result.enrichment.inverterFaults.map((f) => f.code).join(", ")})
                  </div>
                  {result.enrichment.inverterFaults.map((f) => (
                    <div key={f.code} className="space-y-0.5 text-[var(--hp-ink)]">
                      <div className="font-bold">{f.code} — {f.name}</div>
                      <div>• Nguyên nhân: {f.causes.join("; ")}</div>
                      <div>• Đo kiểm: {f.checks.join("; ")}</div>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Out-of-range reading warnings */}
              {result.enrichment.readingIssues.length > 0 ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                  <div className="font-bold text-amber-900 dark:text-amber-200">
                    Cảnh báo thông số vượt ngưỡng chuẩn ({result.enrichment.readingIssues.length})
                  </div>
                  {result.enrichment.readingIssues.map((iss, i) => (
                    <div key={i} className="text-[var(--hp-ink)]">• {iss.message}</div>
                  ))}
                </div>
              ) : null}

              {/* Uncertainties */}
              {result.analysis.uncertainties.length > 0 ? (
                <ul className="list-disc pl-4 text-xs text-[var(--hp-muted)] space-y-0.5">
                  {result.analysis.uncertainties.map((u, i) => (
                    <li key={i}>{u}</li>
                  ))}
                </ul>
              ) : null}

              {/* Action buttons */}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  id="btn-vision-ask-agent"
                  onClick={handleAskDeepFromVision}
                  className="hp-btn-primary !min-h-[38px] px-3.5 text-xs"
                >
                  Hỏi AI suy luận sâu từ ảnh này →
                </button>
                <button
                  type="button"
                  id="btn-vision-memorize"
                  onClick={() => void persistVisionToMemory(result, false)}
                  className="hp-btn-ghost !min-h-[38px] px-3.5 text-xs"
                >
                  Lưu chẩn đoán vào Kho AI
                </button>
              </div>

              {memorizeNotice ? (
                <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  {memorizeNotice}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
