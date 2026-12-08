"use client";

import { useState } from "react";
import {
  buildHsttCode,
  computeAdvanceCountdown,
  formatVnDate,
  formatVndCurrency,
  type BaseAdvanceRecord,
  type BaseCopyHistoryRecord,
  type BaseEmployeeProfile,
} from "@/lib/base-integration";
import { getDb, newId, nowIso } from "@/lib/db";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { MorningBriefingCard } from "@/components/base/MorningBriefingCard";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import { IconCheck, IconExternalLink, IconSend, IconTrash } from "@/components/ui/NativeIcons";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface HistoryTrackerTabProps {
  profile: BaseEmployeeProfile;
  advances: BaseAdvanceRecord[];
  history: BaseCopyHistoryRecord[];
  onToast: (msg: string) => void;
}

export function HistoryTrackerTab({ profile, advances, history, onToast }: HistoryTrackerTabProps) {
  const { confirmBaseWorkflow, confirmTelegramSend } = useBaseActionConfirm();
  const [newAdvCode, setNewAdvCode] = useState("");
  const [newAdvDestination, setNewAdvDestination] = useState("");
  const [newAdvPurpose, setNewAdvPurpose] = useState("");
  const [newAdvAmount, setNewAdvAmount] = useState<string>("");
  const [newAdvDate, setNewAdvDate] = useState<string>(todayIso());
  const [sendingEntryId, setSendingEntryId] = useState<string | null>(null);
  const [pendingDeleteAdv, setPendingDeleteAdv] = useState<BaseAdvanceRecord | null>(null);

  async function handleAddManualAdvance(e: React.FormEvent) {
    e.preventDefault();
    const amount = Math.max(0, Math.round(Number(newAdvAmount) || 0));
    if (!amount) return;
    const code = newAdvCode.trim() || buildHsttCode("ĐNTU-CTP", profile.employeeCode, newAdvDate);
    await getDb().baseAdvanceTracking.put({
      id: newId(),
      documentCode: code,
      purpose: newAdvPurpose.trim() || "Tạm ứng công tác phí",
      customerOrDestination: newAdvDestination.trim() || "Nhà máy khách hàng",
      amountVnd: amount,
      advanceDate: newAdvDate,
      status: "open",
      updatedAt: nowIso(),
    });
    setNewAdvCode("");
    setNewAdvDestination("");
    setNewAdvPurpose("");
    setNewAdvAmount("");
    onToast(`Đã thêm khoản tạm ứng ${code} vào danh sách theo dõi 30 ngày.`);
  }

  async function handleToggleAdvanceSettled(item: BaseAdvanceRecord) {
    const nextStatus = item.status === "open" ? "settled" : "open";
    await getDb().baseAdvanceTracking.update(item.id, {
      status: nextStatus,
      settledAt: nextStatus === "settled" ? nowIso() : undefined,
      updatedAt: nowIso(),
    });
  }

  async function confirmDeleteAdvance() {
    if (!pendingDeleteAdv) return;
    await getDb().baseAdvanceTracking.delete(pendingDeleteAdv.id);
    setPendingDeleteAdv(null);
    onToast("Đã xoá khoản tạm ứng.");
  }

  async function handleSendEntryTelegram(entry: BaseCopyHistoryRecord) {
    setSendingEntryId(entry.id);
    try {
      const res = await confirmTelegramSend(entry.content, entry.workflowLabel);
      if (res) onToast(res.message);
    } finally {
      setSendingEntryId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Advance 30-day Countdown Tracker */}
      <section aria-labelledby="advance-tracker-heading" className="hp-panel p-4 sm:p-5 space-y-4">
        <div>
          <h2 id="advance-tracker-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
            Theo dõi tạm ứng (Hạn hoàn ứng 30 ngày)
          </h2>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
            Cảnh báo khi còn &le; 7 ngày để hoàn ứng đúng hạn Phòng TCKT.
          </p>
        </div>

        <form
          onSubmit={(e) => void handleAddManualAdvance(e)}
          className="grid grid-cols-1 gap-2.5 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div>
            <label htmlFor="adv-code" className="mb-1 block text-[11px] font-bold text-[var(--hp-muted)]">
              Mã ĐNTU (trống tự tạo)
            </label>
            <input
              id="adv-code"
              type="text"
              value={newAdvCode}
              onChange={(e) => setNewAdvCode(e.target.value)}
              placeholder="ĐNTU-CTP/HPT/..."
              className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 text-xs text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="adv-dest" className="mb-1 block text-[11px] font-bold text-[var(--hp-muted)]">
              Khách hàng / Điểm đến
            </label>
            <input
              id="adv-dest"
              type="text"
              value={newAdvDestination}
              onChange={(e) => setNewAdvDestination(e.target.value)}
              placeholder="VD: Bình Phước"
              className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 text-xs text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="adv-amount" className="mb-1 block text-[11px] font-bold text-[var(--hp-muted)]">
              Số tiền (VNĐ)
            </label>
            <input
              id="adv-amount"
              type="number"
              min={0}
              step={50000}
              value={newAdvAmount}
              onChange={(e) => setNewAdvAmount(e.target.value)}
              placeholder="VD: 3000000"
              className="hp-num min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 text-xs text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="adv-date" className="mb-1 block text-[11px] font-bold text-[var(--hp-muted)]">
              Ngày nhận tạm ứng
            </label>
            <input
              id="adv-date"
              type="date"
              value={newAdvDate}
              onChange={(e) => setNewAdvDate(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 text-xs text-[var(--hp-ink)]"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              id="btn-add-advance"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#0056b3] px-3 text-xs font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
            >
              + Thêm tạm ứng
            </button>
          </div>
        </form>

        {advances.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] p-4 text-center text-xs text-[var(--hp-muted)]">
            Chưa có khoản tạm ứng nào đang theo dõi.
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-[var(--hp-border)] divide-y divide-[var(--hp-border)]">
            {advances.map((item) => {
              const cd = computeAdvanceCountdown(item.advanceDate);
              const isSettled = item.status === "settled";
              const badgeTone = isSettled
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                : cd.severity === "overdue"
                  ? "bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/30"
                  : cd.severity === "warning"
                    ? "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30"
                    : "bg-[var(--hp-blue-soft)] text-[var(--hp-blue)] border-[var(--hp-blue-border)]";
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-2.5 bg-[var(--hp-panel)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="hp-mono text-xs font-bold text-[var(--hp-ink)]">{item.documentCode}</span>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badgeTone}`}>
                        {isSettled ? <IconCheck size={12} /> : null}
                        <span>
                          {isSettled
                            ? "Đã hoàn ứng"
                            : cd.remainingDays < 0
                              ? `QUÁ HẠN ${Math.abs(cd.remainingDays)} ngày`
                              : `Còn ${cd.remainingDays}/30 ngày (${cd.dueDateVn})`}
                        </span>
                      </span>
                    </div>
                    <div className="hp-num text-sm font-bold text-[var(--hp-blue)]">{formatVndCurrency(item.amountVnd)}</div>
                    <div className="truncate text-xs text-[var(--hp-muted)]">
                      {item.customerOrDestination} · Nhận {formatVnDate(item.advanceDate)}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleAdvanceSettled(item)}
                      className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
                    >
                      {isSettled ? "Mở lại" : "Đã hoàn ứng"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteAdv(item)}
                      aria-label={`Xoá khoản tạm ứng ${item.documentCode}`}
                      className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-red-500/30 bg-[var(--hp-subpanel)] px-2.5 text-red-600 transition-transform hover:bg-red-500/10 active:scale-[0.98] dark:text-red-400"
                    >
                      <IconTrash size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 15 Recent Copied Reports — Grouped Inset List + Telegram button */}
      <section aria-labelledby="recent-copies-heading" className="hp-panel p-4 sm:p-5 space-y-3">
        <div>
          <h2 id="recent-copies-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
            15 bản copy gần nhất
          </h2>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
            Copy lại lên Base.vn hoặc gửi nhanh bản sao sang Telegram chỉ với 1 chạm.
          </p>
        </div>

        {history.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] p-4 text-center text-xs text-[var(--hp-muted)]">
            Chưa có lịch sử copy nào. Mọi thao tác Copy &amp; Mở Base.vn sẽ tự lưu tại đây.
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-[var(--hp-border)] divide-y divide-[var(--hp-border)]">
            {history.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-2.5 bg-[var(--hp-panel)] p-3.5 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--hp-blue)]">
                      {entry.workflowLabel}
                    </span>
                    <span className="hp-num text-[11px] text-[var(--hp-muted)]">{formatVnDate(entry.createdAt)}</span>
                  </div>
                  <p className="line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-[var(--hp-ink-secondary)]">
                    {entry.content}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={sendingEntryId === entry.id}
                    onClick={() => void handleSendEntryTelegram(entry)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
                  >
                    <IconSend size={14} />
                    <span>{sendingEntryId === entry.id ? "Đang gửi…" : "Gửi Telegram"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void confirmBaseWorkflow(
                        entry.workflowKey,
                        { rawText: entry.content },
                        { contextSource: "recent-recopy", skipHistory: true, onToast },
                      )
                    }
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#0056b3] px-3.5 text-xs font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
                  >
                    <span>Copy &amp; Mở Base</span>
                    <IconExternalLink size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Morning Briefing offline manager */}
      <MorningBriefingCard hideWhenEmpty={false} />

      <ConfirmSheet
        open={pendingDeleteAdv !== null}
        title={pendingDeleteAdv ? `Xoá khoản tạm ứng "${pendingDeleteAdv.documentCode}"?` : "Xoá khoản tạm ứng?"}
        description="Khoản tạm ứng này sẽ bị gỡ khỏi danh sách theo dõi hạn 30 ngày."
        confirmLabel="Xoá"
        onConfirm={confirmDeleteAdvance}
        onCancel={() => setPendingDeleteAdv(null)}
      />
    </div>
  );
}
