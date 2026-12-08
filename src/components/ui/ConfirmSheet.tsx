"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

export interface ConfirmSheetProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Bottom Sheet xác nhận thao tác nguy hiểm/xoá — thay thế hoàn toàn `window.confirm()`.
 * Chuẩn native mobile: bo tròn đỉnh `rounded-t-[24px]`, thanh nắm kéo, hỗ trợ Dark Mode.
 */
export function ConfirmSheet({
  open,
  title,
  description,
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
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-sheet-title"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-t-[24px] border border-[var(--hp-border)] bg-[var(--hp-panel)] px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 shadow-2xl transition-transform sm:rounded-[24px] sm:pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--hp-border-strong)]" aria-hidden="true" />

        <h2 id="confirm-sheet-title" className="text-[17px] font-bold leading-snug text-[var(--hp-ink)]">
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--hp-muted)]">{description}</p>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-[var(--hp-ink)] transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={`inline-flex min-h-[48px] items-center justify-center rounded-xl px-4 text-sm font-bold text-white transition-transform active:scale-[0.98] disabled:opacity-60 ${
              destructive
                ? "bg-[#dc2626] hover:bg-[#b91c1c]"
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
