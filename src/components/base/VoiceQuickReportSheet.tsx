"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  buildLearnedCaseDraftFromFieldDraft,
  fieldDraftToBasePrefill,
  parseVoiceTranscriptToFieldDraft,
  type VoiceFieldDraft,
} from "@/lib/ai/phase2-field-automation";
import { openBaseWorkflowWithPrefill } from "@/lib/base-integration";
import { addLearnedCase } from "@/lib/learned-cases-db";
import {
  detectVoiceBackend,
  startVoiceInput,
  type VoiceSession,
} from "@/lib/voice-input";
import {
  buildPreviewLines,
  useBaseActionConfirm,
} from "@/components/providers/BaseActionConfirmProvider";
import type { BaseWorkflowKey } from "@/types/contracts";

const WORKFLOW_OPTIONS: ReadonlyArray<{ key: BaseWorkflowKey; label: string }> = [
  { key: "khac_phuc_su_co", label: "Khắc phục sự cố" },
  { key: "kiem_tra", label: "Kiểm tra / Bảo dưỡng" },
  { key: "giao_may", label: "Giao máy & Nghiệm thu" },
  { key: "xuat_lenh", label: "Xuất lệnh Vật tư" },
];

export interface VoiceQuickReportSheetProps {
  isOpen: boolean;
  onClose: () => void;
  initialTranscript?: string;
  /** Bản nháp điền sẵn (VD: từ Email-to-Job `parseEmailToJobDraft`) */
  initialDraft?: VoiceFieldDraft | null;
  /** Nhãn nguồn ngắn gọn (VD: "Từ Email Base.vn") */
  sourceNote?: string;
  onApplyToEform?: (draft: VoiceFieldDraft) => void;
  onSavedLearnedCase?: () => void;
}

export function VoiceQuickReportSheet({
  isOpen,
  onClose,
  initialTranscript = "",
  initialDraft = null,
  sourceNote,
  onApplyToEform,
  onSavedLearnedCase,
}: VoiceQuickReportSheetProps) {
  const { confirmAction } = useBaseActionConfirm();
  const [transcript, setTranscript] = useState(initialDraft?.rawTranscript ?? initialTranscript);
  const [isListening, setIsListening] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<VoiceFieldDraft>(() =>
    initialDraft ?? parseVoiceTranscriptToFieldDraft(initialTranscript)
  );
  const sessionRef = useRef<VoiceSession | null>(null);

  const voiceAvailable = useMemo(() => detectVoiceBackend() !== "none", []);

  useEffect(() => {
    if (!isOpen) {
      sessionRef.current?.stop();
      sessionRef.current = null;
      setIsListening(false);
      return;
    }
    if (initialDraft) {
      setTranscript(initialDraft.rawTranscript || initialTranscript);
      setDraft(initialDraft);
      setStatusMsg(sourceNote ?? "Đã tự bóc tách sẵn dữ liệu — kiểm tra lại trước khi xác nhận.");
    } else if (initialTranscript) {
      setTranscript(initialTranscript);
      setDraft(parseVoiceTranscriptToFieldDraft(initialTranscript));
    }
  }, [isOpen, initialTranscript, initialDraft, sourceNote]);

  if (!isOpen) return null;

  const handleToggleVoice = async () => {
    if (isListening) {
      sessionRef.current?.stop();
      sessionRef.current = null;
      setIsListening(false);
      return;
    }

    setStatusMsg("Đang nghe... hãy đọc tên xưởng, dòng máy, áp khí, lỗi và hạng mục đã làm.");
    setIsListening(true);
    try {
      sessionRef.current = await startVoiceInput(
        {
          onPartial: (partial) => {
            setTranscript(partial);
          },
          onFinal: (finalText) => {
            const merged = transcript.trim()
              ? `${transcript.trim()}. ${finalText.trim()}`
              : finalText.trim();
            setTranscript(merged);
            setDraft(parseVoiceTranscriptToFieldDraft(merged));
            setStatusMsg("Đã tự bóc tách thông tin — kiểm tra lại trước khi xác nhận.");
          },
          onError: (msg) => {
            setStatusMsg(msg);
          },
          onEnd: () => {
            setIsListening(false);
            sessionRef.current = null;
          },
        },
        "vi-VN"
      );
    } catch {
      setIsListening(false);
      setStatusMsg("Không mở được micro trên thiết bị này — bạn có thể gõ nhanh bên dưới.");
    }
  };

  const handleReparse = () => {
    setDraft(parseVoiceTranscriptToFieldDraft(transcript));
    setStatusMsg("Đã cập nhật lại các trường từ nội dung mô tả.");
  };

  const handleSendBase = async () => {
    const prefill = fieldDraftToBasePrefill(draft);
    const workflowLabel =
      WORKFLOW_OPTIONS.find((w) => w.key === draft.workflowKey)?.label ?? "Base 2.0";
    const preview = buildPreviewLines(
      [
        `Khách hàng: ${draft.customerName || "---"}`,
        `Dòng máy: ${draft.machineModel || "---"} ${draft.serialNumber ? `(${draft.serialNumber})` : ""}`,
        `Áp khí: ${draft.airPressureMpa ? `${draft.airPressureMpa} MPa` : "---"} | Điện áp: ${draft.voltage || "---"}`,
        `Lỗi: ${draft.issueSummary || "---"}`,
        `Đã làm: ${draft.workDone || "---"}`,
      ].join("\n")
    );

    const approved = await confirmAction({
      title: `Xác nhận gửi báo cáo sang Base.vn — ${workflowLabel}`,
      description:
        "Sẽ tự copy nội dung phiếu vào Clipboard, lưu lịch sử và mở ứng dụng Base 2.0 (hoặc web nếu chưa cài).",
      previewLines: preview,
      confirmLabel: "Copy & Mở Base",
      cancelLabel: "Hủy",
      onConfirm: async () => {
        await openBaseWorkflowWithPrefill(draft.workflowKey, prefill, {
          contextSource: "voice-quick-report",
        });
      },
    });
    if (!approved) return;

    setStatusMsg("Đã copy báo cáo và mở Base.vn.");
  };

  const handleSaveLearnedCase = async () => {
    const caseDraft = buildLearnedCaseDraftFromFieldDraft(draft);
    const approved = await confirmAction({
      title: "Chốt vào Trí nhớ Kỹ sư Trưởng",
      description:
        "Sẽ lưu ca thực chiến vào HopphatLearnedCasesDB (Offline trên máy) và nhân bản sang Kho tri thức AI.",
      previewLines: buildPreviewLines(
        `Model: ${caseDraft.modelCode}\nLỗi: ${caseDraft.symptom}\nCách xử lý: ${caseDraft.verifiedFix}`
      ),
      confirmLabel: "Lưu kinh nghiệm",
      cancelLabel: "Hủy",
      onConfirm: async () => {
        await addLearnedCase(caseDraft);
      },
    });
    if (!approved) return;

    onSavedLearnedCase?.();
    setStatusMsg("Đã lưu ca thực chiến vào Trí nhớ Kỹ sư.");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Nói nhanh lập phiếu hiện trường"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-[var(--hp-panel)] p-4 pb-[max(16px,env(safe-area-inset-bottom))] text-[var(--hp-ink)] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--hp-border-strong)] sm:hidden" />

        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">Nói nhanh lập phiếu (20s)</h2>
            <p className="text-xs text-[var(--hp-muted)]">
              Đọc tự nhiên — tự bóc tách vào Base 2.0, Biên bản &amp; Trí nhớ Kỹ sư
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

        {/* Nút Micro chính */}
        <div className="mb-3 flex gap-2">
          <button
            type="button"
            disabled={!voiceAvailable}
            onClick={handleToggleVoice}
            className={`flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white transition active:scale-[0.98] disabled:opacity-50 ${
              isListening ? "bg-[var(--hp-red)]" : "bg-[var(--hp-blue)]"
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 10a7 7 0 0 0 14 0M12 19v3M8 22h8" strokeLinecap="round" />
            </svg>
            <span>{isListening ? "Đang nghe — Bấm để dừng" : "Bấm nói tiếng Việt"}</span>
          </button>
          <button
            type="button"
            onClick={handleReparse}
            className="min-h-[50px] rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3.5 text-xs font-semibold text-[var(--hp-ink)]"
          >
            Bóc tách
          </button>
        </div>

        <textarea
          rows={3}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="VD: Nhà máy Minh Hưng, máy P-LQL5 serial HP24081, áp khí 0.35 MPa, lỗi sót lụa kim cam sau, đã lau kính tăng độ nhạy 42, thay 2 van LD"
          className="mb-3 w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 text-sm text-[var(--hp-ink)] focus:border-[var(--hp-blue)] focus:outline-none"
        />

        {statusMsg && (
          <p className="mb-3 rounded-xl bg-[var(--hp-blue-soft)] px-3 py-2 text-xs font-medium text-[var(--hp-blue)]">
            {statusMsg}
          </p>
        )}

        {/* Chọn luồng Base */}
        <div className="mb-3 grid grid-cols-2 gap-1.5">
          {WORKFLOW_OPTIONS.map((opt) => {
            const active = draft.workflowKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, workflowKey: opt.key }))}
                className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-semibold transition ${
                  active
                    ? "border-[var(--hp-blue)] bg-[var(--hp-blue)] text-white"
                    : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Các trường bóc tách nhanh (cho sửa trực tiếp) */}
        <div className="mb-4 space-y-2 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={draft.customerName}
              onChange={(e) => setDraft((p) => ({ ...p, customerName: e.target.value }))}
              placeholder="Khách hàng / Xưởng"
              className="min-h-[42px] rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-2.5 text-xs"
            />
            <input
              type="text"
              value={draft.machineModel}
              onChange={(e) => setDraft((p) => ({ ...p, machineModel: e.target.value }))}
              placeholder="Dòng máy (VD: P-LQL5)"
              className="min-h-[42px] rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-2.5 text-xs"
            />
            <input
              type="text"
              value={draft.airPressureMpa}
              onChange={(e) => setDraft((p) => ({ ...p, airPressureMpa: e.target.value }))}
              placeholder="Áp khí (MPa)"
              className="min-h-[42px] rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-2.5 text-xs tabular-nums"
            />
            <input
              type="text"
              value={draft.partsUsed}
              onChange={(e) => setDraft((p) => ({ ...p, partsUsed: e.target.value }))}
              placeholder="Linh kiện sử dụng"
              className="min-h-[42px] rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-2.5 text-xs"
            />
          </div>
          <input
            type="text"
            value={draft.issueSummary}
            onChange={(e) => setDraft((p) => ({ ...p, issueSummary: e.target.value }))}
            placeholder="Hiện trạng / Lỗi"
            className="min-h-[42px] w-full rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-2.5 text-xs"
          />
          <input
            type="text"
            value={draft.workDone}
            onChange={(e) => setDraft((p) => ({ ...p, workDone: e.target.value }))}
            placeholder="Hạng mục đã thực hiện"
            className="min-h-[42px] w-full rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-2.5 text-xs"
          />
        </div>

        {/* 3 Hành động (đều qua khóa xác nhận 2 chạm) */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleSendBase}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--hp-blue)] px-4 text-sm font-bold text-white active:scale-[0.98]"
          >
            Gửi sang Base 2.0 (hỏi xác nhận)
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSaveLearnedCase}
              className="min-h-[46px] rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-xs font-semibold text-[var(--hp-ink)] active:scale-[0.98]"
            >
              Chốt Trí nhớ Kỹ sư
            </button>
            {onApplyToEform ? (
              <button
                type="button"
                onClick={() => onApplyToEform(draft)}
                className="min-h-[46px] rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-xs font-semibold text-[var(--hp-ink)] active:scale-[0.98]"
              >
                Đổ vào Biên bản PDF
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-xs font-semibold text-[var(--hp-muted)]"
              >
                Đóng
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default VoiceQuickReportSheet;
