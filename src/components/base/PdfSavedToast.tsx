"use client";

import { reshareSavedPdf, type PdfExportResult } from "@/lib/native-pdf-export";

/** Thông báo đã lưu PDF (HRM/HSTT) + chia sẻ lại qua Zalo trên APK */
export function PdfSavedToast({ result, onClose }: { result: PdfExportResult; onClose: () => void }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-3 bottom-[calc(96px+env(safe-area-inset-bottom))] left-3 z-50 mx-auto max-w-md rounded-xl border-2 border-[#10b981] bg-[#064e3b] p-4 text-white shadow-2xl lg:left-auto lg:right-6 lg:bottom-6"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-bold text-[#6ee7b7]">✓ Đã lưu file PDF ({result.sizeKb} KB)</p>
          <code className="hp-mono block break-all rounded bg-black/30 px-2 py-1 text-xs font-bold">{result.displayPath}</code>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng thông báo"
          className="min-h-[44px] shrink-0 rounded-lg bg-white/15 px-3 text-xs font-bold hover:bg-white/25"
        >
          ✕
        </button>
      </div>
      {result.uri ? (
        <button
          type="button"
          onClick={() => void reshareSavedPdf(result.uri!, result.fileName, `Đã lưu tại: ${result.displayPath}`)}
          className="mt-3 min-h-[48px] w-full rounded-lg bg-[#10b981] px-3 text-sm font-bold text-slate-950 hover:bg-[#34d399]"
        >
          📤 Chia sẻ qua Zalo / Mở xem PDF
        </button>
      ) : null}
    </div>
  );
}
