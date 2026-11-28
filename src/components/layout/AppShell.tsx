"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { COMPANY } from "@/data";
import type { UserRole } from "@/types/contracts";
import { SETTING_KEYS, getDb } from "@/lib/db";
import { assetPath } from "@/lib/asset-path";
import { AppUpdateBanner } from "@/components/layout/AppUpdateBanner";
import { ROLE_LABELS, useUiPreferences } from "@/components/providers/UiPreferencesContext";

interface PrimaryTab {
  href: string;
  matchPrefixes: string[];
  label: string;
  shortLabel: string;
  icon: () => ReactNode;
}

const PRIMARY_TABS: readonly PrimaryTab[] = [
  {
    href: "/dashboard",
    matchPrefixes: ["/dashboard", "/settings"],
    label: "Trang chủ",
    shortLabel: "Trang chủ",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5z" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: "/machines",
    matchPrefixes: ["/machines", "/may", "/calculators", "/tinh-mau"],
    label: "Thiết bị & Hạ tầng",
    shortLabel: "Thiết bị",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <rect x="3" y="4" width="18" height="6" rx="1.5" />
        <rect x="3" y="14" width="18" height="6" rx="1.5" />
        <circle cx="7" cy="7" r="1" fill="currentColor" />
        <circle cx="7" cy="17" r="1" fill="currentColor" />
      </svg>
    ),
  },
  {
    href: "/ai-copilot",
    matchPrefixes: ["/ai-copilot", "/hieu-chinh"],
    label: "AI Kỹ sư",
    shortLabel: "AI Kỹ sư",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2L12 3z" strokeLinejoin="round" />
        <path d="M19 16v4M17 18h4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    href: "/field-lab",
    matchPrefixes: ["/field-lab"],
    label: "Canh chỉnh & Lỗi",
    shortLabel: "Canh chỉnh",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M2 12h4l2.5-6 4 12 3-8 2.5 2H22" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: "/passports",
    matchPrefixes: ["/passports", "/reports", "/cai-dat"],
    label: "Hồ sơ & Biên bản",
    shortLabel: "Hồ sơ",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" strokeLinecap="round" />
      </svg>
    ),
  },
];

function SunIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" strokeLinecap="round" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" strokeLinejoin="round" />
    </svg>
  );
}

function isTabActive(pathname: string, tab: PrimaryTab): boolean {
  if (tab.href === "/dashboard" && pathname === "/") return true;
  return tab.matchPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const { role, isCustomer, darkMode, online, setRole, toggleDarkMode } = useUiPreferences();

  const technicianName = useLiveQuery(async () => {
    const row = await getDb().settings.get(SETTING_KEYS.technicianName);
    return typeof row?.value === "string" && row.value.trim() ? row.value.trim() : null;
  }, []);

  const logoUrl = assetPath("/images/hopphat-logo.png");

  return (
    <div className="min-h-dvh bg-[var(--hp-canvas)] text-[var(--hp-ink)] lg:flex">
      {/* Desktop Left Sidebar — Sleek 256px Navigation */}
      <aside
        aria-label="Điều hướng chính"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[var(--hp-border)] lg:bg-[var(--hp-panel)]"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3.5 py-4 space-y-5">
          {/* Brand Header */}
          <div className="space-y-3">
            <Link
              href="/dashboard"
              className="flex items-center gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-[var(--hp-subpanel)]"
            >
              <span className="flex h-10 w-12 shrink-0 items-center justify-center rounded-lg border border-[#e2e8f0] bg-white p-1 shadow-xs">
                <img
                  src={logoUrl}
                  alt="Logo Hợp Phát"
                  className="h-full w-full object-contain"
                />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[15px] font-bold tracking-tight text-[var(--hp-ink)]">
                  TechOps Pro
                </div>
                <div className="truncate text-[11px] font-medium text-[var(--hp-muted)]">
                  {COMPANY.shortName} · Kỹ thuật
                </div>
              </div>
            </Link>

            {/* Compact Live Offline Readiness Pill */}
            <div
              role="status"
              aria-live="polite"
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                online
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${online ? "bg-emerald-500" : "bg-amber-500"}`}
              />
              <span className="truncate">
                {online ? "Sẵn sàng ngoại tuyến" : "Chế độ Ngoại tuyến"}
              </span>
            </div>
          </div>

          {/* 5 Primary Navigation Tabs */}
          <nav className="space-y-1">
            {PRIMARY_TABS.map((tab) => {
              const active = isTabActive(pathname, tab);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[42px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-all ${
                    active
                      ? "bg-[#0b4ea2] text-white shadow-xs"
                      : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  {tab.icon()}
                  <span className="truncate">{tab.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Compact Internal Shortcuts */}
          {!isCustomer ? (
            <div className="border-t border-[var(--hp-border)] pt-3 space-y-1">
              <div className="px-3 pb-1 text-[11px] font-semibold text-[var(--hp-muted)]">
                Hệ thống nội bộ
              </div>
              <Link
                href="/settings/knowledge"
                className={`flex min-h-[38px] items-center justify-between rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  pathname.startsWith("/settings")
                    ? "bg-[var(--hp-blue-soft)] font-semibold text-[var(--hp-blue)]"
                    : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)]"
                }`}
              >
                <span>Kho tài liệu HP (14)</span>
                <svg className="h-3.5 w-3.5 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <Link
                href="/cai-dat"
                className={`flex min-h-[38px] items-center justify-between rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  pathname.startsWith("/cai-dat")
                    ? "bg-[var(--hp-blue-soft)] font-semibold text-[var(--hp-blue)]"
                    : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)]"
                }`}
              >
                <span>Cài đặt thiết bị</span>
                <svg className="h-3.5 w-3.5 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </div>
          ) : null}
        </div>

        {/* Clean Sidebar Footer: Role + Theme + Version */}
        <div className="border-t border-[var(--hp-border)] bg-[var(--hp-subpanel)]/70 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="desktop-role-switcher" className="sr-only">
              Chuyển vai trò xem trước
            </label>
            <select
              id="desktop-role-switcher"
              aria-label="Chuyển vai trò xem trước"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="h-9 flex-1 rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 text-xs font-semibold text-[var(--hp-ink)]"
            >
              <option value="field_engineer">Kỹ sư dịch vụ</option>
              <option value="admin">Admin quản trị</option>
              <option value="customer">Chế độ Khách hàng</option>
            </select>

            <button
              type="button"
              id="desktop-dark-toggle"
              onClick={toggleDarkMode}
              title={darkMode ? "Chuyển giao diện sáng" : "Chuyển chế độ tối nhà xưởng"}
              aria-label={darkMode ? "Chuyển giao diện sáng" : "Chuyển chế độ tối nhà xưởng"}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] text-[var(--hp-ink)] transition-colors hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)]"
            >
              {darkMode ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[var(--hp-muted)]">
            <span className="truncate">
              {technicianName && !isCustomer ? technicianName : ROLE_LABELS[role]}
            </span>
            <span className="hp-mono shrink-0">v2.2</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-22 lg:pb-10">
        {/* Mobile Sticky Frosted Top Bar */}
        <header className="sticky top-0 z-30 border-b border-[var(--hp-border)] bg-[var(--hp-panel)]/95 backdrop-blur-md lg:hidden">
          <div className="flex min-h-14 items-center justify-between gap-2 px-3 py-1.5">
            <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 py-0.5">
              <span className="flex h-8 w-10 shrink-0 items-center justify-center rounded-lg border border-[#e2e8f0] bg-white p-0.5">
                <img src={logoUrl} alt="Logo Hợp Phát" className="h-full w-full object-contain" />
              </span>
              <div className="min-w-0">
                <span className="block truncate text-sm font-bold leading-tight text-[var(--hp-ink)]">
                  TechOps Pro
                </span>
                <span
                  className={`flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold ${
                    online ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-amber-500"}`} />
                  {online ? "Ngoại tuyến sẵn sàng" : "Chế độ Ngoại tuyến"}
                </span>
              </div>
            </Link>

            <div className="flex shrink-0 items-center gap-1.5">
              <label htmlFor="mobile-role-switcher" className="sr-only">
                Chọn vai trò xem trước
              </label>
              <select
                id="mobile-role-switcher"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="h-9 rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-2 text-xs font-semibold text-[var(--hp-ink)]"
              >
                <option value="field_engineer">Kỹ sư</option>
                <option value="admin">Admin</option>
                <option value="customer">Khách hàng</option>
              </select>

              <button
                type="button"
                id="mobile-dark-toggle"
                onClick={toggleDarkMode}
                aria-label={darkMode ? "Chuyển chế độ sáng" : "Chuyển chế độ tối nhà xưởng"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)]"
              >
                {darkMode ? <SunIcon /> : <MoonIcon />}
              </button>
            </div>
          </div>

          {isCustomer ? (
            <div className="border-t border-amber-400/50 bg-amber-500/12 px-3 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
              Chế độ xem <strong>Khách hàng</strong> — đã ẩn sơ đồ điện, mật khẩu VNC, Base.vn, Sổ HP &amp; HRM nội bộ.
            </div>
          ) : !online ? (
            <div className="border-t border-amber-400/50 bg-amber-500/12 px-3 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
              Đang mất mạng — mọi công cụ tra cứu &amp; biên bản hiện trường vẫn chạy 100%.
            </div>
          ) : null}
        </header>

        {/* Desktop Customer Preview Banner */}
        {isCustomer ? (
          <div className="hidden lg:flex items-center justify-between border-b border-amber-400/50 bg-amber-500/12 px-6 py-2 text-xs font-medium text-amber-900 dark:text-amber-200">
            <span>
              Đang ở chế độ xem <strong>Khách hàng</strong> — tự động khoá sơ đồ điện, mật khẩu VNC, Base.vn, Sổ HP và HRM/HSTT nội bộ.
            </span>
            <button
              type="button"
              onClick={() => setRole("field_engineer")}
              className="rounded-lg bg-[#0b4ea2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#083b7c]"
            >
              Trở về Kỹ sư
            </button>
          </div>
        ) : null}

        <AppUpdateBanner />

        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-3.5 py-4 sm:px-6 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>

      {/* Mobile Fixed 5-Tab Bottom Bar */}
      <nav
        aria-label="5 phân hệ chính"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--hp-border)] bg-[var(--hp-panel)]/95 backdrop-blur-md lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {PRIMARY_TABS.map((tab) => {
            const active = isTabActive(pathname, tab);
            return (
              <li key={tab.href} className="relative">
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 top-0 h-[2.5px] rounded-b-full bg-[var(--hp-blue)]"
                  />
                ) : null}
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[54px] flex-col items-center justify-center gap-1 px-0.5 py-1.5 text-[11px] font-semibold tracking-tight transition-colors ${
                    active
                      ? "text-[var(--hp-blue)]"
                      : "text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  {tab.icon()}
                  <span className="whitespace-nowrap leading-none">{tab.shortLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
