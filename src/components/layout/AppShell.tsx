"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { APP_VERSION, SETTING_KEYS, getDb, resolveTechnicianName } from "@/lib/db";
import { assetPath } from "@/lib/asset-path";
import { AppUpdateBanner } from "@/components/layout/AppUpdateBanner";
import { ReminderScheduler } from "@/components/notifications/ReminderScheduler";
import { NotificationBellButton } from "@/components/notifications/NotificationBellButton";
import { useContinuousAi } from "@/components/providers/ContinuousAiProvider";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { BaseActionConfirmProvider } from "@/components/providers/BaseActionConfirmProvider";
import { IconChevronRight, IconSettings } from "@/components/ui/NativeIcons";

interface PrimaryTab {
  href: string;
  matchPrefixes: string[];
  label: string;
  shortLabel: string;
  icon: () => ReactNode;
}

const PRIMARY_TABS: readonly PrimaryTab[] = [
  {
    href: "/",
    matchPrefixes: ["/", "/dashboard", "/settings"],
    label: "Trang chủ",
    shortLabel: "Trang chủ",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5z" />
      </svg>
    ),
  },
  {
    href: "/machines",
    matchPrefixes: ["/machines", "/may", "/calculators", "/tinh-mau"],
    label: "Thiết bị & Hạ tầng",
    shortLabel: "Thiết bị",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="6" rx="1.5" />
        <rect x="3" y="14" width="18" height="6" rx="1.5" />
        <circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" />
        <circle cx="7" cy="17" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    href: "/ai-copilot",
    matchPrefixes: ["/ai-copilot"],
    label: "AI Kỹ sư",
    shortLabel: "AI Kỹ sư",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2L12 3z" />
        <path d="M19 16v4M17 18h4" />
      </svg>
    ),
  },
  {
    href: "/field-lab",
    matchPrefixes: ["/field-lab", "/hieu-chinh"],
    label: "Canh chỉnh & Lỗi",
    shortLabel: "Canh chỉnh",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12h4l2.5-6 4 12 3-8 2.5 2H22" />
      </svg>
    ),
  },
  {
    href: "/reports",
    matchPrefixes: ["/reports", "/passports", "/cai-dat", "/base-docs"],
    label: "Hồ sơ & Biên bản",
    shortLabel: "Hồ sơ",
    icon: () => (
      <svg className="h-[19px] w-[19px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </svg>
    ),
  },
];

function isTabActive(pathname: string, tab: PrimaryTab): boolean {
  return tab.matchPrefixes.some((prefix) => {
    if (prefix === "/") return pathname === "/";
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  });
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const { online, isCustomer } = useUiPreferences();
  const { runningNow, hasCloudKey, config: researchCfg } = useContinuousAi();

  const technicianName = useLiveQuery(async () => {
    const row = await getDb().settings.get(SETTING_KEYS.technicianName);
    return resolveTechnicianName(typeof row?.value === "string" ? row.value : "");
  }, []);

  const logoUrl = assetPath("/hopphat-logo.png");

  return (
    <BaseActionConfirmProvider>
      <div className="min-h-dvh text-[var(--hp-ink)] lg:flex">
      {/* Desktop sidebar */}
      <aside
        aria-label="Điều hướng chính"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[272px] lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[var(--hp-border)] lg:bg-[var(--hp-panel)]"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-5 space-y-5">
          <div className="space-y-2">
            {/* Logo công ty + Chuông thông báo */}
            <div className="flex items-center gap-2">
              <Link
                href="/"
                aria-label="Về Trang chủ"
                className="hp-keep-white flex min-h-[58px] flex-1 items-center justify-center rounded-[14px] border border-[var(--hp-border)] bg-white px-3 py-2 transition-transform active:scale-[0.98]"
              >
                <img src={logoUrl} alt="Hopphat Technologies" className="h-10 w-auto object-contain" />
              </Link>
              <NotificationBellButton
                id="btn-desktop-notifications"
                className="border border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
              />
            </div>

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
              const active =
                isTabActive(pathname, tab) &&
                !(tab.href === "/" && pathname.startsWith("/settings")) &&
                !(tab.href === "/reports" && (pathname.startsWith("/base-docs") || pathname.startsWith("/cai-dat")));
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`group flex min-h-[46px] items-center gap-3 rounded-xl px-2.5 py-1.5 text-[14.5px] font-semibold transition-all active:scale-[0.98] ${
                    active
                      ? "bg-[var(--hp-blue-soft)] text-[var(--hp-blue)] ring-1 ring-[var(--hp-blue-border)]"
                      : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      active
                        ? "bg-[#0056b3] text-white"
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
          <div className="space-y-1">
            <div className="hp-kicker px-3 pb-1.5">Hệ thống nội bộ</div>
            {[
              ...(!isCustomer ? [{ href: "/base-docs", label: "Hồ sơ Base.vn", match: "/base-docs" }] : []),
              { href: "/settings/knowledge", label: "Kho tài liệu HP", match: "/settings" },
              { href: "/cai-dat", label: "Cài đặt thiết bị", match: "/cai-dat" },
            ].map((item) => {
              const active = pathname.startsWith(item.match);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl px-3 py-1.5 text-[13.5px] font-medium transition-colors active:scale-[0.98] ${
                    active
                      ? "bg-[var(--hp-blue-soft)] font-semibold text-[var(--hp-blue)]"
                      : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  <span>{item.label}</span>
                  <IconChevronRight size={15} className="opacity-60" />
                </Link>
              );
            })}
          </div>
        </div>

        {/* Sidebar footer: kỹ sư + phiên bản */}
        <div className="border-t border-[var(--hp-border)] p-4">
          <div className="flex items-center justify-between text-[11.5px] text-[var(--hp-muted)]">
            <span className="truncate">{technicianName || "Kỹ sư dịch vụ"}</span>
            <span className="hp-mono shrink-0 rounded-md bg-[var(--hp-subpanel)] px-1.5 py-0.5">v{APP_VERSION}</span>
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(88px+env(safe-area-inset-bottom))] lg:pb-10">
        {/* Mobile frosted top bar — tràn nền lên sát mép trên Status Bar */}
        <header className="hp-glass sticky top-0 z-30 border-b border-[var(--hp-border)] pt-[env(safe-area-inset-top)] lg:hidden">
          <div className="flex min-h-[54px] items-center justify-between gap-2 px-3.5 py-1.5">
            <Link
              href="/"
              aria-label="Về Trang chủ"
              className="hp-keep-white inline-flex min-h-[40px] items-center rounded-xl bg-white px-2.5 py-1 transition-transform active:scale-[0.98]"
            >
              <img src={logoUrl} alt="Hopphat Technologies" className="h-8 w-auto object-contain" />
            </Link>

            <div className="flex items-center gap-1">
              <NotificationBellButton id="btn-mobile-notifications" />
              <Link
                href="/cai-dat"
                aria-label="Cài đặt thiết bị"
                className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--hp-ink)] transition-transform hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
              >
                <IconSettings size={20} />
              </Link>
            </div>
          </div>

          {!online ? (
            <div className="border-t border-amber-400/40 bg-amber-500/12 px-3.5 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
              Đang ngoại tuyến — mọi công cụ tra cứu &amp; biên bản hiện trường vẫn chạy 100%.
            </div>
          ) : null}
        </header>

        <AppUpdateBanner />
        <ReminderScheduler />

        <main id="main-content" className="hp-fade-up mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>

      {/* Mobile bottom 5-tab bar — tràn nền phủ gọn thanh cử chỉ dưới đáy (không còn dải đen) */}
      <nav
        aria-label="5 phân hệ chính"
        className="hp-glass fixed inset-x-0 bottom-0 z-30 border-t border-[var(--hp-border)] px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {PRIMARY_TABS.map((tab) => {
            const active = isTabActive(pathname, tab);
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-[16px] px-0.5 text-[10.5px] tracking-tight transition-transform active:scale-[0.98] ${
                    active ? "font-bold text-[var(--hp-blue)]" : "font-medium text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  <span
                    className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                      active ? "bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]" : ""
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
    </BaseActionConfirmProvider>
  );
}
