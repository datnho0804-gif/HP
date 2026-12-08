"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { SETTING_KEYS, getDb } from "@/lib/db";
import {
  REMINDER_KIND_LABELS,
  buildPlannedNotifications,
  normalizeReminderSettings,
} from "@/lib/reminders";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { IconBell, IconChevronRight, IconClock, IconSettings, IconX } from "@/components/ui/NativeIcons";

function formatShortWhen(iso: string): { label: string; isToday: boolean } {
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrow.getFullYear() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getDate() === tomorrow.getDate();

  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return { label: `Hôm nay · ${hh}:${mm}`, isToday: true };
  if (isTomorrow) return { label: `Ngày mai · ${hh}:${mm}`, isToday: false };
  const dd = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  return { label: `${dd}/${mo} · ${hh}:${mm}`, isToday: false };
}

export interface NotificationBellButtonProps {
  id?: string;
  className?: string;
}

/**
 * Biểu tượng Chuông Thông Báo (SVG nét mảnh strokeWidth=1.75) + chấm số việc sắp đến hạn trong 3 ngày tới.
 * Bấm vào mở Bottom Sheet (rounded-t-[24px]) dạng Grouped Inset List.
 */
export function NotificationBellButton({ id = "btn-header-notifications", className = "" }: NotificationBellButtonProps) {
  const router = useRouter();
  const { isCustomer } = useUiPreferences();
  const [open, setOpen] = useState(false);

  const data = useLiveQuery(async () => {
    const db = getDb();
    const [settingRow, advances, maintenance] = await Promise.all([
      db.settings.get(SETTING_KEYS.notifySettings),
      db.baseAdvanceTracking.where("status").equals("open").toArray(),
      db.maintenanceReminders.where("status").equals("active").toArray(),
    ]);
    const settings = normalizeReminderSettings(settingRow?.value);
    const items = buildPlannedNotifications({
      now: new Date(),
      settings,
      advances,
      maintenance,
      horizonDays: 3,
      limit: 20,
    });
    return { settings, items };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (isCustomer) return null;

  const items = data?.items ?? [];
  const enabled = data?.settings.enabled ?? true;
  const count = items.length;
  const hasUrgent = items.some((it) => it.kind === "advance" || it.title.includes("QUÁ HẠN"));

  return (
    <>
      <button
        type="button"
        id={id}
        onClick={() => setOpen(true)}
        aria-label={count > 0 ? `Thông báo nhắc việc (${count} việc trong 3 ngày tới)` : "Thông báo nhắc việc"}
        className={`relative inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--hp-ink)] transition-transform hover:bg-[var(--hp-subpanel)] active:scale-[0.98] ${className}`}
      >
        <IconBell size={20} />
        {count > 0 ? (
          <span
            aria-hidden="true"
            className={`hp-num absolute right-1.5 top-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[var(--hp-panel)] ${
              hasUrgent ? "bg-[#dc2626]" : "bg-[#0056b3]"
            }`}
          >
            {count > 9 ? "9+" : count}
          </span>
        ) : null}
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="notifications-sheet-title"
              className="fixed inset-0 z-[65] flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] sm:items-center sm:p-4"
              onClick={() => setOpen(false)}
            >
              <div
                className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[24px] border border-[var(--hp-border)] bg-[var(--hp-canvas)] shadow-2xl sm:rounded-[24px]"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Drag handle + Header */}
                <div className="border-b border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 pb-3 pt-2.5 sm:px-5">
                  <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[var(--hp-border-strong)]" aria-hidden="true" />
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 id="notifications-sheet-title" className="text-[16px] font-bold text-[var(--hp-ink)]">
                        Nhắc việc hôm nay &amp; 3 ngày tới
                      </h2>
                      <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
                        {enabled
                          ? `${count} đầu việc sắp đến hạn trên thiết bị`
                          : "Đang tắt nhắc việc tự động"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Đóng bảng nhắc việc"
                      className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl bg-[var(--hp-subpanel)] text-[var(--hp-ink)] transition-transform active:scale-[0.98]"
                    >
                      <IconX size={18} />
                    </button>
                  </div>
                </div>

                {/* Body — Grouped Inset List */}
                <div className="flex-1 overflow-y-auto px-4 py-3.5 sm:px-5">
                  {items.length > 0 ? (
                    <div className="overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] divide-y divide-[var(--hp-border)]">
                      {items.map((item) => {
                        const when = formatShortWhen(item.at);
                        const isOverdue = item.title.includes("QUÁ HẠN");
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              router.push(item.route);
                            }}
                            className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.99]"
                          >
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                isOverdue || item.kind === "advance"
                                  ? "bg-red-500/12 text-red-600 dark:text-red-400"
                                  : when.isToday
                                    ? "bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]"
                                    : "bg-[var(--hp-subpanel)] text-[var(--hp-muted)]"
                              }`}
                            >
                              <IconClock size={18} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="shrink-0 rounded bg-[var(--hp-subpanel)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--hp-muted)]">
                                  {REMINDER_KIND_LABELS[item.kind]}
                                </span>
                                <span className="hp-num truncate text-[11px] font-semibold text-[var(--hp-blue)]">
                                  {when.label}
                                </span>
                              </div>
                              <div className="mt-0.5 truncate text-[13.5px] font-bold text-[var(--hp-ink)]">
                                {item.title}
                              </div>
                              <div className="truncate text-xs text-[var(--hp-muted)]">{item.body}</div>
                            </div>
                            <IconChevronRight size={17} className="text-[var(--hp-muted)]" />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 py-6 text-center">
                      <IconBell size={24} className="mx-auto text-[var(--hp-muted)]" />
                      <p className="mt-2 text-sm font-semibold text-[var(--hp-ink)]">
                        {enabled ? "Không có đầu việc nào trong 3 ngày tới" : "Nhắc việc đang tạm tắt"}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--hp-muted)]">
                        Hoàn ứng 30 ngày, chốt HSTT Thứ 5, check-in/out và lịch bảo dưỡng sẽ hiện tại đây.
                      </p>
                    </div>
                  )}
                </div>

                {/* Footer CTA */}
                <div className="border-t border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pb-4">
                  <Link
                    href="/cai-dat#nhac-viec"
                    onClick={() => setOpen(false)}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
                  >
                    <IconSettings size={17} />
                    <span>Bật / Cài đặt nhắc việc</span>
                  </Link>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
