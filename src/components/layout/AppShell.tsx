"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { COMPANY } from "@/data";
import type { UserRole } from "@/types/contracts";
import { APP_VERSION, SETTING_KEYS, getDb, resolveTechnicianName } from "@/lib/db";
import { assetPath } from "@/lib/asset-path";
import { AppUpdateBanner } from "@/components/layout/AppUpdateBanner";
import { useContinuousAi } from "@/components/providers/ContinuousAiProvider";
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
  const { runningNow, hasCloudKey, config: researchCfg } = useContinuousAi();

  const technicianName = useLiveQuery(async () => {
    const row = await getDb().settings.get(SETTING_KEYS.technicianName);
    return resolveTechnicianName(typeof row?.value === "string" ? row.value : "");
  }, []);

  const logoUrl = assetPath("/images/hopphat-logo.png");

  return (
    <div className="min-h-dvh text-[var(--hp-ink)] lg:flex">
      {/* Desktop sidebar */}
      <aside
        aria-label="Điều hướng chính"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[272px] lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[var(--hp-border)] lg:bg-[var(--hp-panel)]"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-5 space-y-5">
          <div className="space-y-2">
            {/* Brand card */}
            <Link href="/dashboard" className="hp-hero block p-4">
              <div className="flex items-center gap-3">
                <span className="hp-keep-white flex h-11 w-12 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-sm">
                  <img src={logoUrl} alt="Logo Hợp Phát" className="h-full w-full object-contain" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-base font-bold tracking-tight">TechOps Pro</div>
                  <div className="hp-hero-muted truncate text-xs font-medium">{COMPANY.shortName} · Kỹ thuật</div>
                </div>
              </div>
              <div
                role="status"
                aria-live="polite"
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white ring-1 ring-white/25"
              >
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${online ? "bg-emerald-300" : "bg-amber-300"}`} />
                {online ? "Sẵn sàng ngoại tuyến" : "Đang ngoại tuyến"}
              </div>
            </Link>

            {runningNow || (hasCloudKey && researchCfg.enabled) ? (
              <Link
                href="/ai-copilot?tab=research"
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2 text-[11.5px] font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
              >
                <span className="flex items-center gap-2 truncate">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      runningNow ? "animate-pulse bg-[var(--hp-blue)]" : "bg-emerald-500"
                    }`}
                  />
                  <span className="truncate">
                    {runningNow ? "AI đang nghiên cứu…" : `AI tự học (${researchCfg.intervalMinutes}p)`}
                  </span>
                </span>
                <span className="hp-num shrink-0 text-[10.5px] text-[var(--hp-muted)]">
                  {researchCfg.dailyCountUsed}/{researchCfg.dailyLimit}
                </span>
              </Link>
            ) : null}
          </div>

          {/* Primary navigation */}
          <nav className="space-y-1">
            <div className="hp-kicker px-3 pb-1.5">Phân hệ</div>
            {PRIMARY_TABS.map((tab) => {
              // Sidebar có mục riêng cho "Hệ thống nội bộ" ⇒ không sáng "Trang chủ" khi đang ở /settings
              const active = isTabActive(pathname, tab) && !(tab.href === "/dashboard" && pathname.startsWith("/settings"));
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`group flex min-h-[46px] items-center gap-3 rounded-xl px-2.5 py-1.5 text-[14.5px] font-semibold transition-all ${
                    active
                      ? "bg-[var(--hp-blue-soft)] text-[var(--hp-blue)] ring-1 ring-[var(--hp-blue-border)]"
                      : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      active
                        ? "text-white shadow-sm [background-image:var(--hp-gradient-brand)]"
                        : "bg-[var(--hp-subpanel)] text-[var(--hp-muted)] group-hover:text-[var(--hp-blue)]"
                    }`}
                  >
                    {tab.icon()}
                  </span>
                  <span className="truncate">{tab.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Internal shortcuts */}
          {!isCustomer ? (
            <div className="space-y-1">
              <div className="hp-kicker px-3 pb-1.5">Hệ thống nội bộ</div>
              {[
                { href: "/settings/knowledge", label: "Kho tài liệu HP", match: "/settings" },
                { href: "/cai-dat", label: "Cài đặt thiết bị", match: "/cai-dat" },
              ].map((item) => {
                const active = pathname.startsWith(item.match);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[42px] items-center justify-between rounded-xl px-3 py-1.5 text-[13.5px] font-medium transition-colors ${
                      active
                        ? "bg-[var(--hp-blue-soft)] font-semibold text-[var(--hp-blue)]"
                        : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                    }`}
                  >
                    <span>{item.label}</span>
                    <svg className="h-3.5 w-3.5 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </Link>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Sidebar footer: role + theme + version */}
        <div className="border-t border-[var(--hp-border)] p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="desktop-role-switcher" className="sr-only">
              Chuyển vai trò xem trước
            </label>
            <select
              id="desktop-role-switcher"
              aria-label="Chuyển vai trò xem trước"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="h-10 flex-1 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-[13px] font-semibold text-[var(--hp-ink)]"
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
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] text-[var(--hp-ink)] transition-colors hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)]"
            >
              {darkMode ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>

          <div className="flex items-center justify-between text-[11.5px] text-[var(--hp-muted)]">
            <span className="truncate">{technicianName && !isCustomer ? technicianName : ROLE_LABELS[role]}</span>
            <span className="hp-mono shrink-0 rounded-md bg-[var(--hp-subpanel)] px-1.5 py-0.5">v{APP_VERSION}</span>
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-10">
        {/* Mobile frosted top bar */}
        <header className="hp-glass sticky top-0 z-30 border-b border-[var(--hp-border)] pt-[env(safe-area-inset-top)] lg:hidden">
          <div className="flex min-h-[58px] items-center justify-between gap-2 px-3.5 py-2">
            <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 py-0.5">
              <span className="hp-keep-white flex h-9 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-[var(--hp-border)]">
                <img src={logoUrl} alt="Logo Hợp Phát" className="h-full w-full object-contain" />
              </span>
              <div className="min-w-0">
                <span className="block truncate text-[15px] font-bold leading-tight tracking-tight text-[var(--hp-ink)]">
                  TechOps Pro
                </span>
                <span
                  className={`flex items-center gap-1.5 whitespace-nowrap text-[11.5px] font-semibold ${
                    online ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-amber-500"}`} />
                  {online ? "Sẵn sàng ngoại tuyến" : "Đang ngoại tuyến"}
                </span>
              </div>
            </Link>

            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="mobile-role-switcher" className="sr-only">
                Chọn vai trò xem trước
              </label>
              <select
                id="mobile-role-switcher"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="h-10 max-w-[108px] rounded-full border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] pl-3 pr-1.5 text-xs font-semibold text-[var(--hp-ink)]"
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
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] text-[var(--hp-ink)]"
              >
                {darkMode ? <SunIcon /> : <MoonIcon />}
              </button>
            </div>
          </div>

          {isCustomer ? (
            <div className="border-t border-amber-400/50 bg-amber-500/12 px-3.5 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
              Chế độ xem <strong>Khách hàng</strong> — đã ẩn sơ đồ điện, mật khẩu VNC, Base.vn, Sổ HP &amp; HRM nội bộ.
            </div>
          ) : !online ? (
            <div className="border-t border-amber-400/50 bg-amber-500/12 px-3.5 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
              Đang mất mạng — mọi công cụ tra cứu &amp; biên bản hiện trường vẫn chạy 100%.
            </div>
          ) : null}
        </header>

        {/* Desktop customer preview banner */}
        {isCustomer ? (
          <div className="hidden lg:flex items-center justify-between border-b border-amber-400/50 bg-amber-500/12 px-6 py-2 text-xs font-medium text-amber-900 dark:text-amber-200">
            <span>
              Đang ở chế độ xem <strong>Khách hàng</strong> — tự động khoá sơ đồ điện, mật khẩu VNC, Base.vn, Sổ HP và HRM/HSTT nội bộ.
            </span>
            <button
              type="button"
              onClick={() => setRole("field_engineer")}
              className="rounded-lg bg-[#0b4ea2] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Trở về Kỹ sư
            </button>
          </div>
        ) : null}

        <AppUpdateBanner />

        <main id="main-content" className="hp-fade-up mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>

      {/* Mobile floating 5-tab bar */}
      <nav
        aria-label="5 phân hệ chính"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 lg:hidden"
      >
        <ul className="hp-glass grid grid-cols-5 rounded-[22px] border border-[var(--hp-border)] p-1.5 shadow-[var(--hp-shadow-float)]">
          {PRIMARY_TABS.map((tab) => {
            const active = isTabActive(pathname, tab);
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl px-0.5 text-[11px] font-semibold tracking-tight transition-colors ${
                    active ? "text-[var(--hp-blue)]" : "text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  <span
                    className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                      active ? "bg-[var(--hp-blue-soft)]" : ""
                    }`}
                  >
                    {tab.icon()}
                  </span>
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
