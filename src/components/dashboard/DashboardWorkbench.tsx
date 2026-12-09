"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { COMPANY } from "@/data";
import { BASE_WORKFLOW_PORTALS } from "@/data/base-policies";
import baseWorkflows from "@/data/base-workflows.json";
import machinesSeed from "@/data/machines.json";
import { DEFAULT_TECHNICIAN_NAME, SETTING_KEYS, getDb, resolveTechnicianName } from "@/lib/db";
import { computeAdvanceCountdown } from "@/lib/base-integration";
import { buildPlannedNotifications, normalizeReminderSettings } from "@/lib/reminders";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { MorningBriefingCard } from "@/components/base/MorningBriefingCard";
import {
  IconActivity,
  IconCalculator,
  IconCheck,
  IconCheckCircle,
  IconChevronRight,
  IconExternalLink,
  IconFileText,
  IconFolder,
  IconMail,
  IconQrCode,
  IconServer,
} from "@/components/ui/NativeIcons";

const FEATURED_CODES = ["P-LQL5", "KIX640 Pro", "CS-AP3/S", "LMS4"] as const;

type MaintenanceStatus = "urgent" | "warning" | "stable";

interface DashboardMachineItem {
  id: string;
  machineCode: string;
  customerName: string;
  statusNote: string;
  dueLabel: string;
  status: MaintenanceStatus;
  href: string;
}

function getStatusVisual(status: MaintenanceStatus) {
  switch (status) {
    case "urgent":
      return {
        dotClass: "bg-[#dc2626]",
        textClass: "text-[#dc2626] dark:text-red-400",
        label: "Khẩn cấp",
      };
    case "warning":
      return {
        dotClass: "bg-[#d97706]",
        textClass: "text-[#d97706] dark:text-amber-400",
        label: "Cần kiểm tra",
      };
    case "stable":
      return {
        dotClass: "bg-[#059669]",
        textClass: "text-[#059669] dark:text-emerald-400",
        label: "Ổn định",
      };
  }
}

function formatTodayCheckin(iso: string | undefined): { checkedIn: boolean; timestamp: string | null } {
  if (!iso) return { checkedIn: false, timestamp: null };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { checkedIn: false, timestamp: null };
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (!isToday) return { checkedIn: false, timestamp: null };
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return { checkedIn: true, timestamp: `${hh}:${mm}` };
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mo}/${d.getFullYear()}`;
}

export function DashboardWorkbench() {
  const router = useRouter();
  const { isCustomer } = useUiPreferences();
  const { confirmBaseCheckin } = useBaseActionConfirm();
  const [baseToast, setBaseToast] = useState<string | null>(null);

  const liveStats = useLiveQuery(async () => {
    const db = getDb();
    const [techRow, checkinRow, notifyRow, completedRow, passports, advances, maintenance] = await Promise.all([
      db.settings.get(SETTING_KEYS.technicianName),
      db.settings.get(SETTING_KEYS.lastBaseCheckinAt),
      db.settings.get(SETTING_KEYS.notifySettings),
      db.settings.get(SETTING_KEYS.completedNotificationKeys),
      db.passports.orderBy("updatedAt").reverse().limit(6).toArray(),
      db.baseAdvanceTracking.where("status").equals("open").toArray(),
      db.maintenanceReminders.where("status").equals("active").toArray(),
    ]);

    const now = new Date();
    const notifySettings = normalizeReminderSettings(notifyRow?.value);
    const completedSet = new Set(
      Array.isArray(completedRow?.value)
        ? completedRow.value.filter((k): k is string => typeof k === "string")
        : [],
    );
    const planned = buildPlannedNotifications({
      now,
      settings: notifySettings,
      advances,
      maintenance,
      horizonDays: 3,
      limit: 20,
    });
    const todaySchedules = planned.filter((item) => {
      if (completedSet.has(item.key)) return false;
      const d = new Date(item.at);
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    }).length;

    const advanceDaysList = advances.map((a) => computeAdvanceCountdown(a.advanceDate, now).remainingDays);
    const minAdvanceDays = advanceDaysList.length > 0 ? Math.min(...advanceDaysList) : null;

    // Build recent machines list from real Dexie maintenanceReminders + passports
    const recentItems: DashboardMachineItem[] = [];
    const seenKeys = new Set<string>();

    for (const rem of maintenance.slice(0, 4)) {
      const dueDate = new Date(rem.dueDate);
      const diffDays = Math.ceil((dueDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
      const status: MaintenanceStatus = diffDays <= 0 ? "urgent" : diffDays <= 5 ? "warning" : "stable";
      const key = `${rem.machineLabel}-${rem.customerName}`;
      seenKeys.add(key);
      recentItems.push({
        id: rem.id,
        machineCode: rem.machineLabel || "Thiết bị Hợp Phát",
        customerName: rem.customerName || "Khách hàng Hợp Phát",
        statusNote: rem.note || "Lịch bảo dưỡng định kỳ",
        dueLabel: `Hạn ${formatShortDate(rem.dueDate)}`,
        status,
        href: rem.passportId ? `/passports?id=${encodeURIComponent(rem.passportId)}` : "/passports",
      });
    }

    for (const p of passports) {
      if (recentItems.length >= 4) break;
      const key = `${p.modelCode}-${p.serial}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      recentItems.push({
        id: p.id,
        machineCode: p.modelCode || p.serial,
        customerName: p.customerName || "Hồ sơ máy hiện trường",
        statusNote: p.serial ? `Serial ${p.serial}` : "Hộ chiếu máy đã lưu",
        dueLabel: `Cập nhật ${formatShortDate(p.updatedAt)}`,
        status: "stable",
        href: `/passports?serial=${encodeURIComponent(p.serial)}`,
      });
    }

    return {
      technicianName: resolveTechnicianName(typeof techRow?.value === "string" ? techRow.value : ""),
      checkIn: formatTodayCheckin(typeof checkinRow?.value === "string" ? checkinRow.value : undefined),
      todaySchedules,
      maintenanceDue: maintenance.length,
      openAdvanceCount: advances.length,
      minAdvanceDays,
      recentItems,
    };
  }, []);

  const technicianName = liveStats?.technicianName ?? DEFAULT_TECHNICIAN_NAME;
  const checkIn = liveStats?.checkIn ?? { checkedIn: false, timestamp: null };
  const todaySchedules = liveStats?.todaySchedules ?? 0;
  const maintenanceDue = liveStats?.maintenanceDue ?? 0;
  const minAdvanceDays = liveStats?.minAdvanceDays ?? null;
  const machineCount = machinesSeed.cashewCatalog.length;

  // Fallback to 4 flagship real machines from machines.json when Dexie has no saved passports/reminders yet
  const recentMachines: DashboardMachineItem[] =
    liveStats && liveStats.recentItems.length > 0
      ? liveStats.recentItems
      : FEATURED_CODES.map((code) => machinesSeed.cashewCatalog.find((m) => m.code === code))
          .filter((m): m is (typeof machinesSeed.cashewCatalog)[number] => Boolean(m))
          .map((m) => ({
            id: m.code,
            machineCode: m.code,
            customerName: m.displayName,
            statusNote: `${m.groupLabel} · ${m.capacity}`,
            dueLabel: m.valves,
            status: "stable" as const,
            href: `/machines?model=${encodeURIComponent(m.code)}`,
          }));

  async function handleQuickCheckInOrBase() {
    if (checkIn.checkedIn) {
      router.push("/base-docs");
      return;
    }
    await confirmBaseCheckin("", {
      contextSource: "dashboard-checkin",
      onToast: (msg) => {
        setBaseToast(msg);
        window.setTimeout(() => setBaseToast((prev) => (prev === msg ? null : prev)), 4500);
      },
    });
  }

  return (
    <div className="space-y-5">
      {/* 1. Greeting & Field Context (Real Technician Name from Dexie) */}
      <div className="flex items-end justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-[var(--hp-muted)]">
            {isCustomer ? "Khách hàng Hợp Phát · Thiết bị & Tra cứu" : "Kỹ thuật viên dịch vụ · Hiện trường"}
          </p>
          <h1 className="mt-0.5 text-[19px] font-bold leading-tight tracking-tight text-[var(--hp-ink)] sm:text-[22px]">
            {technicianName}
          </h1>
        </div>
        {!isCustomer ? (
          <div className="hp-num shrink-0 text-right text-[11.5px] leading-snug text-[var(--hp-muted)] sm:text-[12px]">
            <p className="font-semibold text-[var(--hp-ink)]">
              {checkIn.checkedIn ? "Đã chấm công" : "Chưa chấm công"}
            </p>
            <p>{checkIn.timestamp ?? "Trước 07:45 · Base HRM"}</p>
          </div>
        ) : null}
      </div>

      {/* 2. 3-Column Connected KPI Bar (100% live from Dexie) */}
      {!isCustomer ? (
        <section aria-label="Chỉ số công việc hôm nay">
          <div className="grid grid-cols-3 divide-x divide-[var(--hp-border)] overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
            <Link
              href="/cai-dat#nhac-viec"
              className="min-h-[76px] px-3 py-3 text-left transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
            >
              <p className="truncate text-[12px] font-medium text-[var(--hp-muted)]">Lịch hôm nay</p>
              <p className="hp-mono hp-num mt-1 text-[22px] font-bold leading-none text-[var(--hp-ink)]">
                {todaySchedules}
              </p>
            </Link>

            <Link
              href="/passports"
              className="min-h-[76px] px-3 py-3 text-left transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
            >
              <p className="truncate text-[12px] font-medium text-[var(--hp-muted)]">Cần bảo trì</p>
              <p className="hp-mono hp-num mt-1 text-[22px] font-bold leading-none text-[#d97706] dark:text-amber-400">
                {maintenanceDue}
              </p>
            </Link>

            <Link
              href="/base-docs?tab=tracking"
              className="min-h-[76px] px-3 py-3 text-left transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
            >
              <p className="truncate text-[12px] font-medium text-[var(--hp-muted)]">Hạn hoàn ứng</p>
              <p className="mt-1 flex items-baseline gap-1 leading-none">
                {minAdvanceDays !== null ? (
                  <>
                    <span
                      className={`hp-mono hp-num text-[22px] font-bold ${
                        minAdvanceDays <= 5
                          ? "text-[#dc2626] dark:text-red-400"
                          : "text-[#059669] dark:text-emerald-400"
                      }`}
                    >
                      {minAdvanceDays}
                    </span>
                    <span
                      className={`text-[13px] font-semibold ${
                        minAdvanceDays <= 5
                          ? "text-[#dc2626] dark:text-red-400"
                          : "text-[#059669] dark:text-emerald-400"
                      }`}
                    >
                      ngày
                    </span>
                  </>
                ) : (
                  <span className="hp-mono hp-num text-[20px] font-bold text-[#059669] dark:text-emerald-400">
                    Ổn định
                  </span>
                )}
              </p>
            </Link>
          </div>
        </section>
      ) : null}

      {/* 3. Asymmetric Quick Actions: 1 Dominant Brand Blue Block Left + 2 Stacked White Cards Right */}
      <section aria-label="Tác vụ nhanh">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[var(--hp-ink)]">Tác vụ nhanh</h2>
          <span className="text-[12px] text-[var(--hp-muted)]">Thao tác 1 chạm</span>
        </div>

        <div className="grid grid-cols-12 items-stretch gap-3">
          {!isCustomer ? (
            <button
              type="button"
              id="btn-dashboard-checkin-field"
              onClick={() => void handleQuickCheckInOrBase()}
              className="col-span-6 flex min-h-[168px] flex-col justify-between rounded-2xl bg-[#0056b3] p-4 text-left text-white shadow-sm transition-all hover:bg-[#004494] active:scale-[0.98] dark:bg-[#1d6fd1] dark:hover:bg-[#2c7ee0] sm:col-span-7"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                  <IconCheckCircle size={20} />
                </span>
                <IconChevronRight size={18} className="text-white/80" />
              </div>

              <div className="mt-4">
                <p className="text-[16px] font-bold leading-snug">Check-in &amp; Hồ sơ Base.vn</p>
                <p className="mt-1 text-[12px] leading-snug text-white/85">
                  {checkIn.checkedIn
                    ? `Đã ghi nhận lúc ${checkIn.timestamp} · Mở /base-docs`
                    : "Chấm công ngoài VP (Base 2.0) hoặc lập phiếu nhanh"}
                </p>
              </div>
            </button>
          ) : (
            <Link
              href="/machines"
              className="col-span-6 flex min-h-[168px] flex-col justify-between rounded-2xl bg-[#0056b3] p-4 text-left text-white shadow-sm transition-all hover:bg-[#004494] active:scale-[0.98] dark:bg-[#1d6fd1] dark:hover:bg-[#2c7ee0] sm:col-span-7"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                  <IconServer size={20} />
                </span>
                <IconChevronRight size={18} className="text-white/80" />
              </div>

              <div className="mt-4">
                <p className="text-[16px] font-bold leading-snug">Thiết bị &amp; Thông số</p>
                <p className="mt-1 text-[12px] leading-snug text-white/85">
                  Tra cứu {machineCount} dòng máy chính hãng Hợp Phát
                </p>
              </div>
            </Link>
          )}

          {/* 2 Stacked Neutral White Cards on Right */}
          <div className="col-span-6 flex flex-col gap-3 sm:col-span-5">
            <Link
              href="/calculators"
              className="flex h-auto min-h-[76px] flex-1 flex-col justify-between rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3.5 py-3 text-left transition-all hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
            >
              <div className="flex items-center justify-between text-[var(--hp-ink)]">
                <IconCalculator size={19} className="text-[#0056b3] dark:text-blue-400" />
                <IconChevronRight size={16} className="text-slate-400" />
              </div>
              <div className="mt-2">
                <p className="text-[13.5px] font-semibold leading-snug text-[var(--hp-ink)] sm:text-[14px]">
                  Tính Hạ Tầng
                </p>
                <p className="mt-0.5 text-[12px] leading-snug text-[var(--hp-muted)]">Máy nén · Ổn áp</p>
              </div>
            </Link>

            <Link
              href={isCustomer ? "/field-lab" : "/passports"}
              className="flex h-auto min-h-[76px] flex-1 flex-col justify-between rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3.5 py-3 text-left transition-all hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
            >
              <div className="flex items-center justify-between text-[var(--hp-ink)]">
                {isCustomer ? (
                  <IconActivity size={19} className="text-[#0056b3] dark:text-blue-400" />
                ) : (
                  <IconQrCode size={19} className="text-[#0056b3] dark:text-blue-400" />
                )}
                <IconChevronRight size={16} className="text-slate-400" />
              </div>
              <div className="mt-2">
                <p className="text-[13.5px] font-semibold leading-snug text-[var(--hp-ink)] sm:text-[14px]">
                  {isCustomer ? "Canh chỉnh hiện trường" : "Quét QR Hộ chiếu Máy"}
                </p>
                <p className="mt-0.5 text-[12px] leading-snug text-[var(--hp-muted)]">Lịch sử · Canh chỉnh</p>
              </div>
            </Link>
          </div>
        </div>

        {baseToast ? (
          <div
            role="status"
            className="mt-2.5 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
          >
            <IconCheck size={15} />
            <span>{baseToast}</span>
          </div>
        ) : null}

        <Link
          href="/field-lab?tab=sorter-3d"
          id="btn-dashboard-open-sorter3d"
          className="mt-3 flex min-h-[58px] items-center justify-between gap-3 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 py-3 text-left transition-all hover:border-[var(--hp-blue-border)] hover:bg-[var(--hp-subpanel)] active:scale-[0.99]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B3B75] text-white">
              <IconActivity size={19} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold text-[var(--hp-ink)]">
                Mô phỏng 3D Máy Tách Màu &amp; HMI
              </p>
              <p className="truncate text-[12px] text-[var(--hp-muted)]">
                6 dòng máy AMD (RC5 · NY3-E · BS1200 · BF1200 · P-LQL5 · LM2) · Khí nén thời gian thực
              </p>
            </div>
          </div>
          <IconChevronRight size={18} className="shrink-0 text-slate-400" />
        </Link>
      </section>

      {/* Morning Ops Briefing 07:00 — auto hides when empty */}
      {!isCustomer ? <MorningBriefingCard hideWhenEmpty /> : null}

      {/* 4. Desktop 2-column split below fold; Mobile single stack */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Recent Machines · Maintenance Reminders (Grouped Inset List from Dexie / Real Catalog) */}
        <section
          aria-label="Máy gần đây và nhắc bảo trì"
          className={isCustomer ? "lg:col-span-12" : "lg:col-span-8"}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[var(--hp-ink)]">
              Máy gần đây · Nhắc bảo trì
            </h2>
            <Link
              href="/machines"
              className="hp-num text-[12px] font-semibold text-[var(--hp-blue)] hover:underline"
            >
              {recentMachines.length} thiết bị · Xem {machineCount} máy
            </Link>
          </div>

          <div className="divide-y divide-[var(--hp-border)] overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
            {recentMachines.map((item) => {
              const statusMeta = getStatusVisual(item.status);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.99]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="hp-mono truncate text-[15px] font-semibold text-[var(--hp-ink)]">
                        {item.machineCode}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className={`whitespace-nowrap text-[12px] font-semibold ${statusMeta.textClass}`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    <p className="mt-1 truncate text-[13px] text-[var(--hp-ink)]/90">
                      {item.customerName}
                    </p>
                    <p className="hp-num mt-0.5 truncate text-[12px] text-[var(--hp-muted)]">
                      {item.statusNote} · {item.dueLabel}
                    </p>
                  </div>

                  <IconChevronRight size={18} className="shrink-0 text-slate-400" />
                </Link>
              );
            })}
          </div>
        </section>

        {/* Right Column: Compact Base.vn 7-Portals + IMAP Mail + 003/TCKT Policy Summary */}
        {!isCustomer ? (
          <section aria-label="Hồ sơ nội bộ" className="space-y-3 lg:col-span-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[var(--hp-ink)]">Hồ sơ nội bộ</h2>
              <span className="text-[12px] text-[var(--hp-muted)]">003/TCKT</span>
            </div>

            <div className="divide-y divide-[var(--hp-border)] overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
              <Link
                id="btn-dashboard-open-base-docs"
                href="/base-docs"
                className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <IconFolder size={19} className="shrink-0 text-[#0056b3] dark:text-blue-400" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--hp-ink)]">Quy trình Base.vn</p>
                    <p className="truncate text-[12px] text-[var(--hp-muted)]">
                      Mở máy, Giao máy, Bảo dưỡng, HSTT, HRM
                    </p>
                  </div>
                </div>
                <span className="hp-num flex shrink-0 items-center gap-1 whitespace-nowrap text-[13px] font-semibold text-[#0056b3] dark:text-blue-400">
                  <span>{BASE_WORKFLOW_PORTALS.length} cổng</span>
                  <IconChevronRight size={17} />
                </span>
              </Link>

              <Link
                id="btn-dashboard-open-mail-imap"
                href="/base-docs?tab=mail"
                className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <IconMail size={19} className="shrink-0 text-[#0056b3] dark:text-blue-400" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--hp-ink)]">Hộp thư IMAP Hợp Phát</p>
                    <p className="truncate text-[12px] text-[var(--hp-muted)]">
                      dat.nguyen@hopphattech.com.vn
                    </p>
                  </div>
                </div>
                <IconChevronRight size={17} className="shrink-0 text-slate-400" />
              </Link>

              <Link
                href="/reports"
                className="flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <IconFileText size={18} className="shrink-0 text-[var(--hp-muted)]" />
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[var(--hp-ink)]">Biên bản PDF PL04/PL05/PL07</p>
                  </div>
                </div>
                <IconChevronRight size={17} className="shrink-0 text-slate-400" />
              </Link>

              <div className="hp-num space-y-1.5 px-4 py-3.5 text-[12px] text-[var(--hp-muted)]">
                <div className="flex items-center justify-between gap-2">
                  <span>Chốt HSTT hàng tuần</span>
                  <span className="font-semibold text-[var(--hp-ink)]">Trước 12h00 Thứ 5</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Định mức công tác phí</span>
                  <span className="font-semibold text-[var(--hp-ink)]">150.000₫/ngày</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Ngưỡng chuyển khoản</span>
                  <span className="font-semibold text-[var(--hp-ink)]">&gt;= 5.000.000₫</span>
                </div>
              </div>
            </div>
          </section>
        ) : null}
      </div>

      {/* Minimal Corporate Footer */}
      <footer
        aria-labelledby="company-info-heading"
        className="flex flex-col gap-1.5 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)]/70 px-4 py-3 text-xs text-[var(--hp-muted)] sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0">
          <h2 id="company-info-heading" className="truncate font-semibold text-[var(--hp-ink)]">
            {COMPANY.legalName}
          </h2>
          <p className="mt-0.5 truncate">
            MST <span className="hp-mono font-semibold">{COMPANY.taxCode}</span> · {baseWorkflows.company.email}
          </p>
        </div>
        <a
          href={COMPANY.websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 font-semibold text-[var(--hp-blue)] hover:underline"
        >
          <span>{COMPANY.website}</span>
          <IconExternalLink size={14} />
        </a>
      </footer>
    </div>
  );
}
