"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BASE_WORKFLOW_PORTALS, type BaseWorkflowKey } from "@/data/base-policies";
import {
  formatBaseTechnicalReport,
  loadLocalEmployeeProfile,
  openBaseWorkflowWithPrefill,
  type BasePrefillReportData,
} from "@/lib/base-integration";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

const CONTEXT_TARGET_KEYS: readonly BaseWorkflowKey[] = [
  "khac_phuc_su_co",
  "kiem_tra",
  "giao_may",
  "xuat_lenh",
  "mo_may",
];

export interface BaseHubSheetProps {
  open: boolean;
  onClose: () => void;
  defaultWorkflow?: BaseWorkflowKey;
  prefill?: BasePrefillReportData;
  contextSource?: string;
  onSuccessToast?: (message: string) => void;
}

export function BaseHubSheet({
  open,
  onClose,
  defaultWorkflow = "khac_phuc_su_co",
  prefill,
  contextSource = "app",
  onSuccessToast,
}: BaseHubSheetProps) {
  const [workflowKey, setWorkflowKey] = useState<BaseWorkflowKey>(defaultWorkflow);
  const [draftText, setDraftText] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // So theo nội dung, không theo tham chiếu: trang cha render lại (live query…) không được xoá bản nháp đang sửa
  const prefillKey = JSON.stringify(prefill ?? {});

  useEffect(() => {
    if (!open) return;
    setWorkflowKey(defaultWorkflow);
    setToast(null);
    const profile = loadLocalEmployeeProfile();
    const enriched: BasePrefillReportData = {
      ...prefill,
      technicianName: prefill?.technicianName || profile.fullName,
    };
    setDraftText(formatBaseTechnicalReport(defaultWorkflow, enriched));
    // prefill được so theo prefillKey
  }, [open, defaultWorkflow, prefillKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  function handleSelectWorkflow(nextKey: BaseWorkflowKey) {
    setWorkflowKey(nextKey);
    const profile = loadLocalEmployeeProfile();
    setDraftText(
      formatBaseTechnicalReport(nextKey, {
        ...prefill,
        technicianName: prefill?.technicianName || profile.fullName,
      }),
    );
  }

  async function handleCopyAndOpen() {
    setSubmitting(true);
    try {
      await openBaseWorkflowWithPrefill(
        workflowKey,
        { rawText: draftText },
        {
          contextSource,
          onToast: (msg) => {
            setToast(msg);
            onSuccessToast?.(msg);
          },
        },
      );
    } finally {
      setSubmitting(false);
    }
  }

  const targetPortals = BASE_WORKFLOW_PORTALS.filter((p) => CONTEXT_TARGET_KEYS.includes(p.key));

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="base-hub-sheet-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#d8dfe9] bg-[#f4f6f9] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#d8dfe9] bg-white px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#0056b3]">Base.vn · Gửi báo cáo nhanh</div>
            <h2 id="base-hub-sheet-title" className="text-base font-bold text-[#0f172a] sm:text-lg">
              Chọn luồng Base.vn &amp; Copy nội dung
            </h2>
          </div>
          <button
            type="button"
            id="btn-close-base-hub-sheet"
            onClick={onClose}
            aria-label="Đóng bảng gửi báo cáo Base.vn"
            className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl border border-[#d8dfe9] bg-[#f4f6f9] text-[#0f172a] hover:border-[#0056b3] hover:text-[#0056b3]"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-[#475569]">1. Chọn cổng Base Workflow đích</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {targetPortals.map((portal) => {
                const active = portal.key === workflowKey;
                return (
                  <button
                    key={portal.key}
                    type="button"
                    id={`btn-sheet-wf-${portal.key}`}
                    onClick={() => handleSelectWorkflow(portal.key)}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition-colors ${
                      active
                        ? "border-[#0056b3] bg-[#0056b3] text-white"
                        : "border-[#d8dfe9] bg-white text-[#0f172a] hover:border-[#0056b3]"
                    }`}
                  >
                    <span className="text-sm font-bold">{portal.shortLabel}</span>
                    <span className={`hp-mono text-[11px] ${active ? "text-blue-100" : "text-[#64748b]"}`}>
                      {portal.slug}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="textarea-base-sheet-report"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#475569]"
            >
              2. Nội dung tự điền (chỉnh sửa nếu cần trước khi Copy &amp; Mở Base)
            </label>
            <textarea
              id="textarea-base-sheet-report"
              rows={7}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full rounded-xl border border-[#cbd5e1] bg-white p-3 text-sm leading-relaxed text-[#0f172a] focus:border-[#0056b3] focus:outline-none"
            />
          </div>

          {toast ? (
            <div
              id="base-sheet-toast"
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-900"
            >
              ✓ {toast}
            </div>
          ) : null}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#d8dfe9] bg-white px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-4 text-sm font-semibold text-[#334155] hover:border-[#0056b3]"
          >
            Đóng
          </button>
          <button
            type="button"
            id="btn-sheet-copy-open-base"
            disabled={submitting || !draftText.trim()}
            onClick={() => void handleCopyAndOpen()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-5 text-sm font-bold text-white hover:bg-[#004494] disabled:opacity-60 sm:flex-none"
          >
            <span>{submitting ? "Đang copy & mở Base…" : "Copy & Mở Base.vn ↗"}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export interface BaseReportActionButtonProps {
  id?: string;
  label?: string;
  defaultWorkflow?: BaseWorkflowKey;
  prefill?: BasePrefillReportData;
  contextSource?: string;
  variant?: "primary" | "outline";
  className?: string;
}

/**
 * Nút ngữ cảnh "Gửi báo cáo sang Base.vn" gắn tại /, /field-lab, /reports.
 * Tự động ẩn hoàn toàn nếu userRole === 'customer' (isCustomer === true).
 */
export function BaseReportActionButton({
  id = "btn-send-report-base",
  label = "Gửi báo cáo sang Base.vn",
  defaultWorkflow = "khac_phuc_su_co",
  prefill,
  contextSource = "context",
  variant = "outline",
  className = "",
}: BaseReportActionButtonProps) {
  const { isCustomer } = useUiPreferences();
  const [open, setOpen] = useState(false);

  if (isCustomer) return null;

  return (
    <>
      <button
        type="button"
        id={id}
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors ${
          variant === "primary"
            ? "bg-[#0056b3] text-white hover:bg-[#004494]"
            : "border border-[#0056b3]/40 bg-white text-[#0056b3] hover:bg-[#eaf3fc]"
        } ${className}`}
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
          <path d="M22 2L11 13" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M22 2l-7 20-4-9-9-4 20-7z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>{label}</span>
      </button>

      <BaseHubSheet
        open={open}
        onClose={() => setOpen(false)}
        defaultWorkflow={defaultWorkflow}
        prefill={prefill}
        contextSource={contextSource}
      />
    </>
  );
}
