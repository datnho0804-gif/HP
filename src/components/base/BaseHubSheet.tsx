"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BASE_WORKFLOW_PORTALS, type BaseWorkflowKey } from "@/data/base-policies";
import {
  formatBaseTechnicalReport,
  loadLocalEmployeeProfile,
  type BasePrefillReportData,
} from "@/lib/base-integration";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { IconCheck, IconExternalLink, IconSend, IconX } from "@/components/ui/NativeIcons";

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
  const { confirmBaseWorkflow, confirmTelegramSend } = useBaseActionConfirm();
  const [workflowKey, setWorkflowKey] = useState<BaseWorkflowKey>(defaultWorkflow);
  const [draftText, setDraftText] = useState("");
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sendingTg, setSendingTg] = useState(false);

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

  async function handleCopyAndOpen(forceWeb = false) {
    setSubmitting(true);
    try {
      await confirmBaseWorkflow(
        workflowKey,
        { rawText: draftText },
        {
          contextSource,
          forceWeb,
          onToast: (msg) => {
            setToast({ kind: "ok", text: msg });
            onSuccessToast?.(msg);
          },
        },
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendTelegram() {
    if (!draftText.trim()) return;
    setSendingTg(true);
    try {
      const portalLabel = BASE_WORKFLOW_PORTALS.find((p) => p.key === workflowKey)?.shortLabel ?? "Báo cáo Base.vn";
      const res = await confirmTelegramSend(draftText, portalLabel);
      if (!res) return;
      setToast({ kind: res.ok ? "ok" : "error", text: res.message });
      if (res.ok) onSuccessToast?.(res.message);
    } finally {
      setSendingTg(false);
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
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[24px] border border-[var(--hp-border)] bg-[var(--hp-canvas)] shadow-2xl sm:rounded-[24px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle + Header */}
        <div className="border-b border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 pb-3 pt-2.5 sm:px-5">
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[var(--hp-border-strong)]" aria-hidden="true" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--hp-blue)]">
                Base.vn · Gửi báo cáo nhanh
              </div>
              <h2 id="base-hub-sheet-title" className="text-[16px] font-bold text-[var(--hp-ink)]">
                Chọn luồng &amp; gửi nội dung
              </h2>
            </div>
            <button
              type="button"
              id="btn-close-base-hub-sheet"
              onClick={onClose}
              aria-label="Đóng bảng gửi báo cáo Base.vn"
              className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--hp-subpanel)] text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
            >
              <IconX size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
              1. Chọn cổng Base Workflow đích
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {targetPortals.map((portal) => {
                const active = portal.key === workflowKey;
                return (
                  <button
                    key={portal.key}
                    type="button"
                    id={`btn-sheet-wf-${portal.key}`}
                    onClick={() => handleSelectWorkflow(portal.key)}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition-transform active:scale-[0.98] ${
                      active
                        ? "border-[#0056b3] bg-[#0056b3] text-white"
                        : "border-[var(--hp-border)] bg-[var(--hp-panel)] text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
                    }`}
                  >
                    <span className="text-sm font-bold">{portal.shortLabel}</span>
                    <span className={`hp-mono text-[11px] ${active ? "text-blue-100" : "text-[var(--hp-muted)]"}`}>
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
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]"
            >
              2. Nội dung báo cáo (chỉnh sửa nếu cần)
            </label>
            <textarea
              id="textarea-base-sheet-report"
              rows={7}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] p-3 text-sm leading-relaxed text-[var(--hp-ink)] focus:border-[var(--hp-blue)] focus:outline-none"
            />
          </div>

          {toast ? (
            <div
              id="base-sheet-toast"
              role="status"
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                toast.kind === "ok"
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                  : "border-red-500/35 bg-red-500/10 text-red-800 dark:text-red-200"
              }`}
            >
              {toast.kind === "ok" ? <IconCheck size={15} /> : null}
              <span>{toast.text}</span>
            </div>
          ) : null}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pb-3.5">
          <button
            type="button"
            id="btn-sheet-open-web-url"
            disabled={submitting || !draftText.trim()}
            onClick={() => void handleCopyAndOpen(true)}
            title="Copy nội dung & mở thẳng URL luồng Base trên trình duyệt"
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[var(--hp-border)] bg-transparent px-3 text-xs font-semibold text-[var(--hp-muted)] transition-colors hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
          >
            <span>Mở link web</span>
            <IconExternalLink size={13} />
          </button>
          <button
            type="button"
            id="btn-sheet-send-telegram"
            disabled={sendingTg || !draftText.trim()}
            onClick={() => void handleSendTelegram()}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
          >
            <IconSend size={16} />
            <span>{sendingTg ? "Đang gửi…" : "Gửi Telegram"}</span>
          </button>
          <button
            type="button"
            id="btn-sheet-copy-open-base"
            disabled={submitting || !draftText.trim()}
            onClick={() => void handleCopyAndOpen(false)}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0056b3] px-5 text-sm font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98] disabled:opacity-60 sm:flex-none"
          >
            <span>{submitting ? "Đang copy & mở Base…" : "Copy & Mở Base.vn"}</span>
            <IconExternalLink size={15} />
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
        className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition-transform active:scale-[0.98] ${
          variant === "primary"
            ? "bg-[#0056b3] text-white hover:bg-[#004494]"
            : "border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
        } ${className}`}
      >
        <IconSend size={16} />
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
