"use client";

import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { BaseCopySource, BaseLinkKey, BaseReportPrefill } from "@/types/contracts";
import { BasePrefixNotice } from "./BasePrefixNotice";
import { BaseReportComposer } from "./BaseReportComposer";
import { useBaseContext } from "./useBaseContext";

interface Props {
  open: boolean;
  onClose: () => void;
  source: BaseCopySource;
  /** Ảnh chụp dữ liệu trang lúc bấm mở — đổi `instanceKey` để nạp lại */
  prefill: BaseReportPrefill;
  instanceKey: number;
  defaultLinkKey?: BaseLinkKey;
  allowedLinkKeys?: readonly BaseLinkKey[];
  /** Dòng phụ dưới tiêu đề, vd "Từ Biên bản Chạy thử" */
  contextLabel?: string;
}

/** Bảng trượt (mobile) / hộp thoại (máy tính) soạn báo cáo gửi sang Base Workflow ngay tại trang đang làm. */
export function BaseHubSheet({
  open,
  onClose,
  source,
  prefill,
  instanceKey,
  defaultLinkKey,
  allowedLinkKeys,
  contextLabel,
}: Props) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const { loaded, workflowPrefix, technicianName } = useBaseContext();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        id="base-hub-sheet"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--hp-border)] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[17px] font-bold leading-snug text-[var(--hp-ink)]">
              Gửi báo cáo sang Base.vn
            </h2>
            {contextLabel ? <p className="text-[12.5px] text-[var(--hp-muted)]">{contextLabel}</p> : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            id="btn-close-base-hub-sheet"
            onClick={onClose}
            aria-label="Đóng"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--hp-border)] text-[18px] font-bold text-[var(--hp-ink)] hover:bg-[var(--hp-subpanel)]"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] sm:px-5">
          {loaded ? (
            <>
              <BasePrefixNotice workflowPrefix={workflowPrefix} />
              <BaseReportComposer
                key={instanceKey}
                workflowPrefix={workflowPrefix}
                technicianName={technicianName}
                source={source}
                initial={prefill}
                defaultLinkKey={defaultLinkKey}
                allowedLinkKeys={allowedLinkKeys}
              />
            </>
          ) : (
            <p className="text-sm text-[var(--hp-muted)]">Đang đọc cài đặt trên máy…</p>
          )}
          <Link
            href="/base-docs?tab=theo-doi"
            onClick={onClose}
            className="block text-center text-[13px] font-semibold text-[var(--hp-blue)] underline-offset-2 hover:underline"
          >
            Xem lịch sử sao chép &amp; hồ sơ Base.vn →
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}
