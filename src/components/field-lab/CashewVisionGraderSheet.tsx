"use client";

import React, { useRef, useState } from "react";
import {
  analyzeCashewTrayPixels,
  type CashewGradeMetrics,
  type TrayBackgroundMode,
} from "@/lib/ai/phase3-cashew-vision";
import { openBaseWorkflowWithPrefill } from "@/lib/base-integration";
import {
  buildPreviewLines,
  useBaseActionConfirm,
} from "@/components/providers/BaseActionConfirmProvider";

export interface CashewVisionGraderSheetProps {
  isOpen: boolean;
  onClose: () => void;
  machineModel?: string;
  customerName?: string;
  onInsertIntoReport?: (summary: string, metrics: CashewGradeMetrics) => void;
}

export function CashewVisionGraderSheet({
  isOpen,
  onClose,
  machineModel = "",
  customerName = "",
  onInsertIntoReport,
}: CashewVisionGraderSheetProps) {
  const { confirmAction } = useBaseActionConfirm();
  const [background, setBackground] = useState<TrayBackgroundMode>("blue");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<CashewGradeMetrics | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  if (!isOpen) return null;

  const analyzeImageElement = (img: HTMLImageElement, bgMode: TrayBackgroundMode) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const maxDim = 480;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const result = analyzeCashewTrayPixels(imgData.data, w, h, bgMode);
    setMetrics(result);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setIsAnalyzing(true);

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);

    const img = new Image();
    img.onload = () => {
      try {
        analyzeImageElement(img, background);
      } catch {
        setErrorMsg("Không thể đọc dữ liệu ảnh khay hạt. Vui lòng thử chụp lại rõ ánh sáng.");
      } finally {
        setIsAnalyzing(false);
      }
    };
    img.onerror = () => {
      setIsAnalyzing(false);
      setErrorMsg("Tệp ảnh không hợp lệ.");
    };
    img.src = url;
  };

  const handleBackgroundChange = (nextBg: TrayBackgroundMode) => {
    setBackground(nextBg);
    if (!previewUrl) return;
    const img = new Image();
    img.onload = () => analyzeImageElement(img, nextBg);
    img.src = previewUrl;
  };

  const handleSendToBase = async () => {
    if (!metrics || metrics.status === "empty_tray") return;
    await confirmAction({
      title: "Gửi số liệu mẫu hạt sang Base.vn",
      description:
        "Giao máy – Chạy thử – Nghiệm thu — Sẽ copy số liệu mẫu hạt vào Clipboard và mở ứng dụng Base 2.0.",
      previewLines: buildPreviewLines(metrics.summaryLine),
      confirmLabel: "Copy & Mở Base",
      cancelLabel: "Hủy",
      onConfirm: async () => {
        await openBaseWorkflowWithPrefill("giao_may", {
          customerName: customerName || undefined,
          modelCode: machineModel || undefined,
          workDone: metrics.summaryLine,
        });
      },
    });
  };

  const badgeClass =
    metrics?.status === "empty_tray"
      ? "bg-slate-50 text-slate-700 border-slate-200"
      : metrics?.status === "too_full"
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : metrics?.afiAssessment === "dat_xuat_khau"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : metrics?.afiAssessment === "can_tinh_chinh"
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-rose-50 text-rose-700 border-rose-200";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chấm điểm mẫu hạt điều AFI bằng Camera"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-[var(--hp-panel)] p-4 pb-[max(16px,env(safe-area-inset-bottom))] text-[var(--hp-ink)] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--hp-border-strong)] sm:hidden" />

        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">Chấm mẫu hạt điều (AFI Offline)</h2>
            <p className="text-xs text-[var(--hp-muted)]">
              Trải đều hạt lên nền xanh lam hoặc trắng, chụp thẳng góc đủ sáng
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[var(--hp-subpanel)] text-sm font-semibold text-[var(--hp-muted)]"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        {/* Chọn màu nền khay */}
        <div className="mb-3 grid grid-cols-2 gap-2">
          {(
            [
              { id: "blue", label: "Nền Xanh lam (Khuyên dùng)" },
              { id: "white", label: "Nền Trắng sáng" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleBackgroundChange(opt.id)}
              className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                background === opt.id
                  ? "border-[var(--hp-blue)] bg-[var(--hp-blue)] text-white"
                  : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Nút chụp ảnh */}
        <label className="mb-3 flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--hp-blue)] px-4 text-sm font-bold text-white active:scale-[0.98]">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <path d="M4 7h3l2-2h6l2 2h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          <span>{isAnalyzing ? "Đang phân tích mẫu..." : "Chụp / Chọn ảnh khay điều"}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        <canvas ref={canvasRef} className="hidden" />

        {previewUrl && (
          <img
            src={previewUrl}
            alt="Ảnh khay mẫu hạt điều"
            className="mb-3 max-h-48 w-full rounded-xl border border-[var(--hp-border)] object-cover"
          />
        )}

        {errorMsg && (
          <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {errorMsg}
          </p>
        )}

        {metrics && (
          <div className="mb-4 space-y-3 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5">
            <div className={`rounded-xl border px-3 py-2 text-xs font-semibold ${badgeClass}`}>
              {metrics.summaryLine}
            </div>

            {metrics.status !== "empty_tray" && (
              <>
                <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                  <div className="rounded-xl bg-[var(--hp-panel)] p-2.5">
                    <div className="text-[11px] text-[var(--hp-muted)]">Trắng đạt</div>
                    <div className="text-lg font-bold text-emerald-600 tabular-nums">
                      {metrics.whiteOkPercent}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--hp-panel)] p-2.5">
                    <div className="text-[11px] text-[var(--hp-muted)]">Vàng / Sém</div>
                    <div className="text-lg font-bold text-amber-600 tabular-nums">
                      {metrics.scorchedYellowPercent}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--hp-panel)] p-2.5">
                    <div className="text-[11px] text-[var(--hp-muted)]">Nám / Lụa</div>
                    <div className="text-lg font-bold text-orange-600 tabular-nums">
                      {metrics.blemishLinenPercent}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--hp-panel)] p-2.5">
                    <div className="text-[11px] text-[var(--hp-muted)]">Đen / Sâu</div>
                    <div className="text-lg font-bold text-rose-600 tabular-nums">
                      {metrics.darkDefectPercent}%
                    </div>
                  </div>
                </div>

                {metrics.unknownPercent > 0 && (
                  <div className="flex items-center justify-between rounded-xl bg-[var(--hp-panel)] px-3 py-2 text-xs text-[var(--hp-muted)]">
                    <span>Vùng màu không xác định (vật lạ / phản chiếu)</span>
                    <span className="font-semibold text-[var(--hp-ink)] tabular-nums">
                      {metrics.unknownPercent}%
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-2 sm:flex-row">
                  {onInsertIntoReport && (
                    <button
                      type="button"
                      onClick={() => onInsertIntoReport(metrics.summaryLine, metrics)}
                      className="min-h-[46px] flex-1 rounded-xl bg-[var(--hp-blue)] px-3 text-xs font-bold text-white active:scale-[0.98]"
                    >
                      Đổ vào Biên bản Chạy thử
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSendToBase}
                    className="min-h-[46px] flex-1 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 text-xs font-semibold text-[var(--hp-ink)] active:scale-[0.98]"
                  >
                    Gửi Base.vn (hỏi xác nhận)
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default CashewVisionGraderSheet;
