"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { IconAlertTriangle, IconCheckCircle, IconX } from "@/components/ui/NativeIcons";

export interface ConfirmSheetProps {
  open: boolean;
  title: string;
  description?: string;
  detailLines?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Bottom Sheet xác nhận thao tác nguy hiểm/xoá — thay thế hoàn toàn `window.confirm()`.
 * Chuẩn native mobile (đồng bộ AI Studio ConfirmSheet): bo tròn đỉnh `rounded-t-[24px]`, thanh nắm kéo, hỗ trợ Dark Mode.
 */
export function ConfirmSheet({
  open,
  title,
  description,
  detailLines,
  confirmLabel = "Xoá",
  cancelLabel = "Huỷ",
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy, onCancel]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-sheet-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
        onClick={() => {
          if (!busy) onCancel();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-[460px] rounded-t-[24px] border-t border-[var(--hp-border)] bg-[var(--hp-panel)] px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-[24px] sm:border sm:pb-6">
        <div
          className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--hp-border-strong)] sm:hidden"
          aria-hidden="true"
        />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                destructive
                  ? "bg-red-500/12 text-[#dc2626] dark:text-red-400"
                  : "bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]"
              }`}
            >
              {destructive ? <IconAlertTriangle size={20} /> : <IconCheckCircle size={20} />}
            </div>
            <div>
              <h2
                id="confirm-sheet-title"
                className="text-[17px] font-semibold leading-snug text-[var(--hp-ink)]"
              >
                {title}
              </h2>
              {description ? (
                <p className="mt-1 text-[14px] leading-relaxed text-[var(--hp-muted)]">
                  {description}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Đóng hộp thoại xác nhận"
            className="-mr-2 -mt-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--hp-muted)] transition-colors hover:bg-[var(--hp-subpanel)]"
          >
            <IconX size={19} />
          </button>
        </div>

        {detailLines && detailLines.length > 0 ? (
          <div className="mt-4 divide-y divide-[var(--hp-border)] rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)]">
            {detailLines.map((line, index) => (
              <div key={index} className="hp-num px-3.5 py-2.5 text-[13px] text-[var(--hp-ink)]">
                {line}
              </div>
            ))}
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[48px] whitespace-nowrap rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-4 text-[14px] font-semibold text-[var(--hp-ink)] transition-transform hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={busy}
            className={`min-h-[48px] whitespace-nowrap rounded-xl px-4 text-[14px] font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60 ${
              destructive
                ? "bg-[#dc2626] hover:bg-red-700"
                : "bg-[#0056b3] hover:bg-[#004494]"
            }`}
          >
            {busy ? "Đang xử lý…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
