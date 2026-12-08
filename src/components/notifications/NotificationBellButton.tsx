"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { SETTING_KEYS, getDb, setSetting } from "@/lib/db";
import {
  buildPlannedNotifications,
  normalizeReminderSettings,
} from "@/lib/reminders";
import type { PlannedNotification } from "@/types/contracts";

type ReminderKind = PlannedNotification["kind"];
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import {
  IconBell,
  IconCalendar,
  IconCheck,
  IconChevronRight,
  IconClock,
  IconFileText,
  IconSettings,
  IconWrench,
  IconX,
} from "@/components/ui/NativeIcons";

function formatShortWhen(iso: string): { label: string; isToday: boolean; isTomorrow: boolean } {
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
  if (sameDay) return { label: `Hôm nay · ${hh}:${mm}`, isToday: true, isTomorrow: false };
  if (isTomorrow) return { label: `Ngày mai · ${hh}:${mm}`, isToday: false, isTomorrow: true };
  const dd = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  return { label: `${dd}/${mo} · ${hh}:${mm}`, isToday: false, isTomorrow: false };
}

function getCategoryIcon(kind: ReminderKind) {
  switch (kind) {
    case "maintenance":
      return IconWrench;
    case "hstt":
      return IconFileText;
    case "advance":
      return IconCalendar;
    default:
      return IconClock;
  }
}

function getSeverityMeta(item: PlannedNotification, isToday: boolean) {
  const isOverdue = item.title.includes("QUÁ HẠN") || item.title.includes("Khẩn");
  if (isOverdue) {
    return {
      dot: "bg-[#dc2626]",
      text: "text-[#dc2626] dark:text-red-400",
      label: "Khẩn cấp",
    };
  }
  if (item.kind === "advance" || item.kind === "hstt" || isToday) {
    return {
      dot: "bg-[#d97706]",
      text: "text-[#d97706] dark:text-amber-400",
      label: "Sắp đến hạn",
    };
  }
  return {
    dot: "bg-[#059669]",
    text: "text-[#059669] dark:text-emerald-400",
    label: "Đúng hạn",
  };
}

export interface NotificationBellButtonProps {
  id?: string;
  className?: string;
}

/**
 * Biểu tượng Chuông Thông Báo (SVG nét mảnh strokeWidth=1.75) + chấm số việc chưa xử lý trong 3 ngày tới.
 * Bấm vào mở Bottom Sheet chuẩn AI Studio với 2 tab "Cần xử lý / Tất cả" và tick đánh dấu hoàn thành lưu Dexie.
 */
export function NotificationBellButton({ id = "btn-header-notifications", className = "" }: NotificationBellButtonProps) {
  const router = useRouter();
  const { isCustomer } = useUiPreferences();
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<"pending" | "all">("pending");

  const data = useLiveQuery(async () => {
    const db = getDb();
    const [settingRow, completedRow, advances, maintenance] = await Promise.all([
      db.settings.get(SETTING_KEYS.notifySettings),
      db.settings.get(SETTING_KEYS.completedNotificationKeys),
      db.baseAdvanceTracking.where("status").equals("open").toArray(),
      db.maintenanceReminders.where("status").equals("active").toArray(),
    ]);
    const settings = normalizeReminderSettings(settingRow?.value);
    const completedKeys = Array.isArray(completedRow?.value)
      ? (completedRow.value.filter((k): k is string => typeof k === "string"))
      : [];
    const items = buildPlannedNotifications({
      now: new Date(),
      settings,
      advances,
      maintenance,
      horizonDays: 3,
      limit: 20,
    });
    return { settings, items, completedKeys };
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
  const completedSet = new Set(data?.completedKeys ?? []);
  const pendingItems = items.filter((it) => !completedSet.has(it.key));
  const pendingCount = pendingItems.length;
  const visibleItems = filterMode === "pending" ? pendingItems : items;
  const hasUrgent = pendingItems.some((it) => it.kind === "advance" || it.title.includes("QUÁ HẠN"));

  async function handleToggleComplete(key: string) {
    const db = getDb();
    const next = new Set(completedSet);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    // Giữ tối đa 100 khoá hoàn thành gần nhất để không phình storage
    const serialized = Array.from(next).slice(-100);
    await setSetting(db, SETTING_KEYS.completedNotificationKeys, serialized);
  }

  return (
    <>
      <button
        type="button"
        id={id}
        onClick={() => setOpen(true)}
        aria-label={
          pendingCount > 0
            ? `Thông báo nhắc việc (${pendingCount} việc chưa xử lý trong 3 ngày tới)`
            : "Thông báo nhắc việc"
        }
        className={`relative inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--hp-ink)] transition-transform hover:bg-[var(--hp-subpanel)] active:scale-[0.98] ${className}`}
      >
        <IconBell size={20} />
        {pendingCount > 0 ? (
          <span
            aria-hidden="true"
            className={`hp-num absolute right-1.5 top-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[var(--hp-panel)] ${
              hasUrgent ? "bg-[#dc2626]" : "bg-[#0056b3]"
            }`}
          >
            {pendingCount > 9 ? "9+" : pendingCount}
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
                className="flex max-h-[85dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-[24px] border-t border-[var(--hp-border)] bg-[var(--hp-canvas)] shadow-2xl sm:rounded-[24px] sm:border"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Drag handle + Header + 2-Tab Segmented Switch */}
                <div className="rounded-t-[24px] border-b border-[var(--hp-border)] bg-[var(--hp-panel)] px-5 pb-3 pt-3">
                  <div
                    className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--hp-border-strong)] sm:hidden"
                    aria-hidden="true"
                  />

                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <IconBell size={19} className="mt-0.5 shrink-0 text-[#0056b3] dark:text-blue-400" />
                      <div>
                        <h2
                          id="notifications-sheet-title"
                          className="text-[16px] font-semibold text-[var(--hp-ink)]"
                        >
                          Lịch nhắc 3 ngày tới
                        </h2>
                        <p className="hp-num mt-0.5 text-[12px] text-[var(--hp-muted)]">
                          {enabled
                            ? `${pendingCount} việc chưa xử lý · Check-in, Bảo dưỡng, HSTT & Hoàn ứng`
                            : "Đang tắt nhắc việc tự động trên thiết bị"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Đóng lịch nhắc việc"
                      className="-mr-2 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--hp-muted)] transition-colors hover:bg-[var(--hp-subpanel)]"
                    >
                      <IconX size={19} />
                    </button>
                  </div>

                  {/* 2 Tabs: Cần xử lý / Tất cả */}
                  <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-canvas)] p-1">
                    <button
                      type="button"
                      id="btn-notify-tab-pending"
                      onClick={() => setFilterMode("pending")}
                      className={`hp-num min-h-[38px] whitespace-nowrap rounded-lg text-[13px] font-semibold transition-colors ${
                        filterMode === "pending"
                          ? "bg-[var(--hp-panel)] text-[var(--hp-ink)] shadow-xs"
                          : "text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
                      }`}
                    >
                      Cần xử lý ({pendingCount})
                    </button>
                    <button
                      type="button"
                      id="btn-notify-tab-all"
                      onClick={() => setFilterMode("all")}
                      className={`hp-num min-h-[38px] whitespace-nowrap rounded-lg text-[13px] font-semibold transition-colors ${
                        filterMode === "all"
                          ? "bg-[var(--hp-panel)] text-[var(--hp-ink)] shadow-xs"
                          : "text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
                      }`}
                    >
                      Tất cả ({items.length})
                    </button>
                  </div>
                </div>

                {/* Body — Grouped Inset List with Complete Checkbox */}
                <div className="flex-1 overflow-y-auto px-4 py-4">
                  {visibleItems.length === 0 ? (
                    <div className="rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-5 py-8 text-center">
                      <IconBell size={24} className="mx-auto text-[var(--hp-muted)]" />
                      <p className="mt-2 text-[14px] font-semibold text-[var(--hp-ink)]">
                        {enabled
                          ? filterMode === "pending" && items.length > 0
                            ? "Đã hoàn tất tất cả nhắc việc"
                            : "Không có đầu việc nào trong 3 ngày tới"
                          : "Nhắc việc đang tạm tắt"}
                      </p>
                      <p className="mt-1 text-[13px] text-[var(--hp-muted)]">
                        Không còn mốc Check-in, Bảo dưỡng hoặc HSTT nào chưa xử lý trong 3 ngày tới.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--hp-border)] overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
                      {visibleItems.map((item) => {
                        const when = formatShortWhen(item.at);
                        const CategoryIcon = getCategoryIcon(item.kind);
                        const meta = getSeverityMeta(item, when.isToday);
                        const completed = completedSet.has(item.key);
                        return (
                          <div key={item.key} className="flex items-start gap-3 px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleComplete(item.key)}
                              aria-label={
                                completed
                                  ? `Bỏ đánh dấu hoàn thành: ${item.title}`
                                  : `Đánh dấu hoàn thành: ${item.title}`
                              }
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                                completed
                                  ? "border-[#059669] bg-[#059669] text-white"
                                  : "border-slate-300 bg-[var(--hp-panel)] hover:border-[#0056b3] dark:border-slate-600"
                              }`}
                            >
                              {completed ? <IconCheck size={14} strokeWidth={2.5} /> : null}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="hp-num flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--hp-muted)]">
                                <CategoryIcon size={14} />
                                <span>{when.label}</span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                                  <span className={meta.text}>{meta.label}</span>
                                </span>
                              </div>

                              <p
                                className={`mt-1 text-[14px] font-semibold leading-snug ${
                                  completed
                                    ? "text-[var(--hp-muted)] line-through"
                                    : "text-[var(--hp-ink)]"
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="mt-0.5 text-[13px] leading-snug text-[var(--hp-muted)]">
                                {item.body}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setOpen(false);
                                router.push(item.route);
                              }}
                              aria-label={`Đi tới màn hình xử lý ${item.title}`}
                              className="-mr-2 flex min-h-[44px] min-w-[36px] shrink-0 items-center justify-center text-slate-400 transition-colors hover:text-[#0056b3] dark:hover:text-blue-400"
                            >
                              <IconChevronRight size={18} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Footer CTA */}
                <div className="rounded-b-none border-t border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3.5 sm:rounded-b-[24px] sm:pb-3.5">
                  <Link
                    href="/cai-dat#nhac-viec"
                    onClick={() => setOpen(false)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[14px] font-semibold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
                  >
                    <IconSettings size={18} />
                    <span>Cài đặt nhắc việc</span>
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
