"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { COMPANY } from "@/data";
import baseWorkflows from "@/data/base-workflows.json";
import machinesSeed from "@/data/machines.json";
import { SETTING_KEYS, getDb, resolveTechnicianName } from "@/lib/db";
import { assetPath } from "@/lib/asset-path";
import { openBaseWorkflowWithPrefill } from "@/lib/base-integration";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { BaseReportActionButton } from "@/components/base/BaseHubSheet";
import { MorningBriefingCard } from "@/components/base/MorningBriefingCard";
import {
  IconActivity,
  IconCheck,
  IconChevronRight,
  IconExternalLink,
  IconFileText,
  IconFolder,
  IconMail,
  IconMapPin,
  IconServer,
  IconSettings,
  IconSparkles,
} from "@/components/ui/NativeIcons";

const FEATURED_CODES = ["P-LQL5", "LMS4", "KIX640 Pro", "CS-AP3/S"] as const;

export function DashboardWorkbench() {
  const { isCustomer, online } = useUiPreferences();
  const [baseToast, setBaseToast] = useState<string | null>(null);

  const liveStats = useLiveQuery(async () => {
    const db = getDb();
    const [techRow, passportCount, openAdvanceCount, reportCount, sessionCount, unreadMailCount] = await Promise.all([
      db.settings.get(SETTING_KEYS.technicianName),
      db.passports.count(),
      db.baseAdvanceTracking.where("status").equals("open").count(),
      db.fieldReports.count(),
      db.calibrationSessions.count(),
      db.cachedEmails.filter((m) => m.unread && !m.isPromotional).count(),
    ]);
    return {
      technicianName: resolveTechnicianName(typeof techRow?.value === "string" ? techRow.value : ""),
      passportCount,
      openAdvanceCount,
      reportCount,
      sessionCount,
      unreadMailCount,
    };
  }, []);

  const technicianName = liveStats?.technicianName ?? "Ks. Nguyễn Thành Đạt";
  const machineCount = machinesSeed.cashewCatalog.length;
  const passportCount = liveStats?.passportCount ?? 0;
  const openAdvanceCount = liveStats?.openAdvanceCount ?? 0;
  const reportCount = liveStats?.reportCount ?? 0;
  const sessionCount = liveStats?.sessionCount ?? 0;
  const unreadMailCount = liveStats?.unreadMailCount ?? 0;

  const featuredMachines = FEATURED_CODES.map((code) =>
    machinesSeed.cashewCatalog.find((m) => m.code === code),
  ).filter((m): m is (typeof machinesSeed.cashewCatalog)[number] => Boolean(m));

  return (
    <div className="space-y-5">
      <h1 className="sr-only">Trang chủ</h1>

      {/* 1. Thanh trạng thái đầu trang gọn: Tên KTV + chấm xanh Offline + icon Cài đặt */}
      <section
        aria-label="Thông tin kỹ sư"
        className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 py-3"
      >
        <div className="min-w-0">
          <div className="truncate text-[16px] font-bold text-[var(--hp-ink)]">{technicianName}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[var(--hp-muted)]">
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${online ? "bg-emerald-500" : "bg-amber-500"}`}
            />
            <span>{online ? "Offline sẵn sàng" : "Đang Offline"}</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isCustomer ? (
            <BaseReportActionButton
              id="btn-dashboard-send-base"
              label="Gửi báo cáo"
              contextSource="dashboard"
              className="!min-h-[42px] !rounded-xl !border-[var(--hp-border-strong)] !bg-[var(--hp-subpanel)] !px-3 !text-xs !text-[var(--hp-ink)]"
            />
          ) : null}
          <Link
            href="/cai-dat"
            aria-label="Mở Cài đặt thiết bị"
            className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            <IconSettings size={19} />
          </Link>
        </div>
      </section>

      {/* 2. Dải nút tác vụ 1 chạm (min-h-[52px]) — 1 Primary CTA #0056b3 + nút phụ xám nhạt + Hộp thư IMAP */}
      <section aria-label="Tác vụ nhanh 1 chạm" className="space-y-2.5">
        {!isCustomer ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                id="btn-dashboard-checkin-field"
                onClick={() =>
                  void openBaseWorkflowWithPrefill(
                    "cham_cong",
                    { locationNote: "" },
                    {
                      contextSource: "dashboard-checkin",
                      onToast: (msg) => {
                        setBaseToast(msg);
                        window.setTimeout(() => setBaseToast((prev) => (prev === msg ? null : prev)), 4000);
                      },
                    },
                  )
                }
                className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl bg-[#0056b3] px-2 py-2.5 text-center text-[12.5px] font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98] sm:flex-row sm:gap-2 sm:text-sm"
              >
                <IconMapPin size={18} />
                <span className="leading-tight">Check-in Base</span>
              </button>

              <Link
                href="/field-lab"
                className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2 py-2.5 text-center text-[12.5px] font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] sm:flex-row sm:gap-2 sm:text-sm"
              >
                <IconActivity size={18} className="text-[var(--hp-blue)]" />
                <span className="leading-tight">Canh chỉnh</span>
              </Link>

              <Link
                id="btn-dashboard-open-base-docs"
                href="/base-docs"
                className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2 py-2.5 text-center text-[12.5px] font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] sm:flex-row sm:gap-2 sm:text-sm"
              >
                <IconFolder size={18} className="text-[var(--hp-blue)]" />
                <span className="leading-tight">Hồ sơ Base</span>
              </Link>
            </div>

            <Link
              id="btn-dashboard-open-mail-imap"
              href="/base-docs?tab=mail"
              className="hp-panel hp-panel-interactive flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5 transition-transform active:scale-[0.99]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]">
                  <IconMail size={18} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-[var(--hp-ink)]">Hộp thư IMAP Hợp Phát</div>
                  <div className="truncate text-xs text-[var(--hp-muted)]">
                    Đọc mail công việc &amp; tạo Bản tin sáng offline
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {unreadMailCount > 0 ? (
                  <span className="hp-num rounded-full bg-[#0056b3] px-2 py-0.5 text-[11px] font-bold text-white">
                    {unreadMailCount} mới
                  </span>
                ) : null}
                <IconChevronRight size={17} className="text-[var(--hp-muted)]" />
              </div>
            </Link>
          </>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <Link
              href="/field-lab"
              className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl bg-[#0056b3] px-2 py-2.5 text-center text-[12.5px] font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98] sm:flex-row sm:gap-2 sm:text-sm"
            >
              <IconActivity size={18} />
              <span className="leading-tight">Canh chỉnh</span>
            </Link>
            <Link
              href="/machines"
              className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2 py-2.5 text-center text-[12.5px] font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] sm:flex-row sm:gap-2 sm:text-sm"
            >
              <IconServer size={18} className="text-[var(--hp-blue)]" />
              <span className="leading-tight">Thiết bị</span>
            </Link>
            <Link
              href="/reports"
              className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2 py-2.5 text-center text-[12.5px] font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] sm:flex-row sm:gap-2 sm:text-sm"
            >
              <IconFileText size={18} className="text-[var(--hp-blue)]" />
              <span className="leading-tight">Biên bản</span>
            </Link>
          </div>
        )}

        {baseToast ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
          >
            <IconCheck size={15} />
            <span>{baseToast}</span>
          </div>
        ) : null}
      </section>

      {/* 3. Lưới 2×2 phân hệ tối giản với chỉ số thật (tabular-nums) */}
      <section aria-labelledby="modules-grid-heading" className="space-y-2">
        <h2 id="modules-grid-heading" className="hp-kicker px-0.5">
          Phân hệ vận hành
        </h2>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Link
            href="/machines"
            className="hp-panel hp-panel-interactive flex flex-col justify-between gap-3 p-3.5 transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]">
                <IconServer size={18} />
              </span>
              <span className="hp-num text-xl font-extrabold text-[var(--hp-ink)]">{machineCount}</span>
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-[var(--hp-ink)]">Thiết bị &amp; Hạ tầng</h3>
              <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
                <span className="hp-num">{machineCount}</span> model · <span className="hp-num">{passportCount}</span> hồ sơ máy
              </p>
            </div>
          </Link>

          <Link
            href={!isCustomer ? "/base-docs?tab=tracking" : "/ai-copilot"}
            className="hp-panel hp-panel-interactive flex flex-col justify-between gap-3 p-3.5 transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--hp-subpanel)] text-[var(--hp-blue)]">
                {!isCustomer ? <IconFolder size={18} /> : <IconSparkles size={18} />}
              </span>
              <span className="hp-num text-xl font-extrabold text-[var(--hp-ink)]">
                {!isCustomer ? openAdvanceCount : sessionCount}
              </span>
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-[var(--hp-ink)]">
                {!isCustomer ? "Tạm ứng & Base" : "AI Kỹ sư"}
              </h3>
              <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
                {!isCustomer ? (
                  <>
                    <span className="hp-num">{openAdvanceCount}</span> khoản đang theo dõi
                  </>
                ) : (
                  "Chẩn đoán & hiệu chỉnh"
                )}
              </p>
            </div>
          </Link>

          <Link
            href="/reports"
            className="hp-panel hp-panel-interactive flex flex-col justify-between gap-3 p-3.5 transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--hp-subpanel)] text-[var(--hp-blue)]">
                <IconFileText size={18} />
              </span>
              <span className="hp-num text-xl font-extrabold text-[var(--hp-ink)]">{reportCount}</span>
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-[var(--hp-ink)]">Biên bản PDF</h3>
              <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
                <span className="hp-num">{reportCount}</span> biên bản đã lưu
              </p>
            </div>
          </Link>

          <Link
            href="/ai-copilot"
            className="hp-panel hp-panel-interactive flex flex-col justify-between gap-3 p-3.5 transition-transform active:scale-[0.98]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--hp-subpanel)] text-[var(--hp-blue)]">
                <IconSparkles size={18} />
              </span>
              <span className="hp-num text-xl font-extrabold text-[var(--hp-ink)]">{sessionCount}</span>
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-[var(--hp-ink)]">AI Kỹ sư &amp; HMI</h3>
              <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
                <span className="hp-num">{sessionCount}</span> phiên hiệu chỉnh
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* Bản tin sáng 07:00 — tự ẩn hoàn toàn trên Trang chủ khi chưa có bản tin lưu cục bộ */}
      {!isCustomer ? <MorningBriefingCard hideWhenEmpty /> : null}

      {/* Thiết bị chủ lực */}
      <section aria-labelledby="featured-machines-heading" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id="featured-machines-heading" className="hp-kicker px-0.5">
            Thiết bị chủ lực
          </h2>
          <Link
            href="/machines"
            className="inline-flex min-h-[36px] items-center gap-0.5 text-xs font-bold text-[var(--hp-blue)] hover:underline"
          >
            <span>Xem {machineCount} máy</span>
            <IconChevronRight size={15} />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {featuredMachines.map((m) => (
            <Link
              key={m.code}
              href={`/machines?model=${encodeURIComponent(m.code)}`}
              className="hp-panel hp-panel-interactive flex flex-col p-2.5 transition-transform active:scale-[0.98]"
            >
              <div className="hp-photo-stage flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[10px] p-2">
                <img
                  src={assetPath(m.image)}
                  alt={`${m.code} — ${m.displayName}`}
                  loading="lazy"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="px-0.5 pb-0.5 pt-2">
                <div className="hp-mono text-sm font-bold text-[var(--hp-ink)]">{m.code}</div>
                <div className="mt-0.5 truncate text-[11px] text-[var(--hp-muted)]">{m.groupLabel}</div>
                <div className="hp-num mt-1 text-xs font-semibold text-[var(--hp-blue)]">{m.capacity}</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Lối tắt nội bộ dạng Grouped Inset List (chỉ Sổ HP & Kho tri thức — đã bỏ khối #base-vn-hub trùng) */}
      {!isCustomer ? (
        <section id="so-ghi-chu-hp-card" aria-labelledby="notebook-hp-heading" className="space-y-2">
          <h2 id="notebook-hp-heading" className="hp-kicker px-0.5">
            Tài liệu nội bộ
          </h2>
          <div className="hp-panel overflow-hidden divide-y divide-[var(--hp-border)]">
            <a
              href={baseWorkflows.soGhiChuHp.url}
              target="_blank"
              rel="noopener noreferrer"
              id="btn-open-so-hp"
              className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.99]"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-[var(--hp-ink)]">{baseWorkflows.soGhiChuHp.title}</div>
                <div className="truncate text-xs text-[var(--hp-muted)]">12 tài liệu Google Drive &amp; sổ tay nội bộ</div>
              </div>
              <IconExternalLink size={16} className="text-[var(--hp-muted)]" />
            </a>
            <Link
              href="/settings/knowledge"
              id="btn-goto-knowledge-sync"
              className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.99]"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-[var(--hp-ink)]">Kho tri thức AI cục bộ</div>
                <div className="truncate text-xs text-[var(--hp-muted)]">Quản lý tài liệu kỹ thuật học ngoại tuyến</div>
              </div>
              <IconChevronRight size={17} className="text-[var(--hp-muted)]" />
            </Link>
          </div>
        </section>
      ) : null}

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
