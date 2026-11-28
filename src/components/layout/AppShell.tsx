"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { COMPANY } from "@/data";
import type { UserRole } from "@/types/contracts";
import { SETTING_KEYS, getDb } from "@/lib/db";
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
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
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
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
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
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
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
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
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
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" strokeLinecap="round" />
      </svg>
    ),
  },
];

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

  return (
    <div className="min-h-dvh bg-[var(--hp-canvas)] text-[var(--hp-ink)] lg:flex">
      {/* Desktop Left Industrial Sidebar */}
      <aside
        aria-label="Điều hướng chính"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-72 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[var(--hp-border)] lg:bg-[var(--hp-panel)]"
      >
        <div className="p-4 space-y-4 overflow-y-auto">
          <Link href="/dashboard" className="flex items-center gap-3 rounded-md p-1.5 hover:bg-[var(--hp-subpanel)]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0b4ea2] font-bold text-white shadow-xs">
              HP
            </span>
            <div className="min-w-0">
              <div className="text-base font-bold text-[var(--hp-ink)]">Hopphat TechOps Pro</div>
              <div className="text-xs font-medium text-[var(--hp-muted)]">{COMPANY.shortName} · Field Service PWA</div>
            </div>
          </Link>

          {/* Network & Offline Readiness Indicator */}
          <div
            role="status"
            aria-live="polite"
            className={`rounded-md border px-3 py-2 text-xs ${
              online
                ? "border-[#10b981] bg-[#10b981]/10 text-[#047857] dark:text-[#34d399]"
                : "border-[#f59e0b] bg-[#f59e0b]/15 text-[#b45309] dark:text-[#fbbf24]"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <span aria-hidden="true">{online ? "●" : "◆"}</span>
              <span>{online ? "Sẵn sàng ngoại tuyến (Online)" : "Chế độ Ngoại tuyến (Offline)"}</span>
            </div>
            <p className="mt-1 leading-relaxed text-[var(--hp-ink-secondary)]">
              {online
                ? "IndexedDB + Engine nội bộ hoạt động 100%."
                : "Đang mất mạng — mọi công cụ hiện trường vẫn chạy bình thường. Đồng bộ mây: Cần mạng."}
            </p>
          </div>

          {/* Role Preview Switcher & Factory Dark Mode */}
          <div className="hp-subpanel p-3 space-y-2.5">
            <div>
              <label htmlFor="desktop-role-switcher" className="mb-1 block text-xs font-bold text-[var(--hp-muted)]">
                Xem trước phân quyền (Role Preview):
              </label>
              <select
                id="desktop-role-switcher"
                aria-label="Chuyển vai trò xem trước"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="hp-touch w-full rounded-md border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm font-bold text-[var(--hp-ink)]"
              >
                <option value="field_engineer">Kỹ sư dịch vụ (Đầy đủ)</option>
                <option value="admin">Admin (Quản trị)</option>
                <option value="customer">Khách hàng (Ẩn nội bộ)</option>
              </select>
            </div>

            <button
              type="button"
              id="desktop-dark-toggle"
              onClick={toggleDarkMode}
              className="hp-touch flex w-full items-center justify-between rounded-md border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm font-bold text-[var(--hp-ink)] hover:border-[#0b4ea2]"
            >
              <span>Giao diện nhà xưởng:</span>
              <span>{darkMode ? "🌙 Tối (Tủ điện)" : "☀️ Sáng (Ngoài xưởng)"}</span>
            </button>
          </div>

          {/* 5 Primary Tabs */}
          <nav className="space-y-1">
            {PRIMARY_TABS.map((tab) => {
              const active = isTabActive(pathname, tab);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`hp-touch flex items-center gap-3 rounded-md px-3 py-2.5 text-base font-bold transition-colors ${
                    active
                      ? "bg-[#0b4ea2] text-white"
                      : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)]"
                  }`}
                >
                  {tab.icon()}
                  <span>{tab.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Secondary Quick Links */}
          {!isCustomer ? (
            <div className="border-t border-[var(--hp-border)] pt-3 space-y-1 text-sm">
              <Link
                href="/settings/knowledge"
                className="hp-touch flex items-center justify-between rounded-md px-3 py-2 font-semibold text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)]"
              >
                <span>Kho tài liệu Sổ HP (14)</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/cai-dat"
                className="hp-touch flex items-center justify-between rounded-md px-3 py-2 font-semibold text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)]"
              >
                <span>Cài đặt thiết bị</span>
                <span aria-hidden="true">⚙</span>
              </Link>
            </div>
          ) : null}
        </div>

        <div className="border-t border-[var(--hp-border)] p-4 space-y-2.5 bg-[var(--hp-subpanel)]">
          <div className="flex items-center justify-between text-xs text-[var(--hp-muted)]">
            <span>Vai trò: <strong className="text-[var(--hp-ink)]">{ROLE_LABELS[role]}</strong></span>
            {technicianName && !isCustomer ? <span className="truncate max-w-32">{technicianName}</span> : null}
          </div>
          <a
            href={COMPANY.hotlineTel}
            className="hp-touch flex w-full items-center justify-center gap-2 rounded-md bg-[#ef4444] px-3 py-2.5 text-sm font-bold text-white hover:bg-[#dc2626]"
          >
            <span aria-hidden="true">☎</span>
            <span className="hp-num">SOS Kỹ thuật: {COMPANY.hotline}</span>
          </a>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-24 lg:pb-10">
        {/* Mobile Top Instrument Bar */}
        <header className="sticky top-0 z-30 border-b border-[var(--hp-border)] bg-[var(--hp-panel)] lg:hidden">
          <div className="flex min-h-14 items-center justify-between gap-1.5 px-2.5 py-1.5">
            <Link href="/dashboard" className="hp-touch flex shrink-0 items-center gap-2 py-1">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#0b4ea2] text-sm font-bold text-white">
                HP
              </span>
              <div>
                <span className="block whitespace-nowrap text-sm font-bold leading-tight text-[var(--hp-ink)]">
                  TechOps Pro
                </span>
                <span
                  className={`block whitespace-nowrap text-[11px] font-semibold ${
                    online ? "text-[#10b981]" : "text-[#f59e0b]"
                  }`}
                >
                  {online ? "● Offline OK" : "◆ Cần mạng"}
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
                className="hp-touch rounded-md border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-2 py-1.5 text-xs font-bold text-[var(--hp-ink)]"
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
                className="hp-touch inline-flex items-center justify-center rounded-md border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-2.5 py-1.5 text-sm font-bold text-[var(--hp-ink)]"
              >
                {darkMode ? "☀️" : "🌙"}
              </button>
            </div>
          </div>

          {isCustomer ? (
            <div className="border-t border-[#f59e0b] bg-[#f59e0b]/15 px-3 py-1.5 text-xs font-semibold text-[#b45309] dark:text-[#fbbf24]">
              👁 Chế độ xem Khách hàng — Đã ẩn Sơ đồ mạch điện, mật khẩu VNC nâng cao, Base.vn, Sổ HP &amp; HRM nội bộ.
            </div>
          ) : !online ? (
            <div className="border-t border-[#f59e0b] bg-[#f59e0b]/15 px-3 py-1.5 text-xs font-semibold text-[#b45309] dark:text-[#fbbf24]">
              ◆ Đang mất mạng — Công cụ hiện trường chạy 100%; Đồng bộ đám mây: Cần mạng.
            </div>
          ) : null}
        </header>

        {/* Desktop Customer Preview Banner */}
        {isCustomer ? (
          <div className="hidden lg:flex items-center justify-between border-b border-[#f59e0b] bg-[#f59e0b]/15 px-6 py-2 text-sm font-semibold text-[#b45309] dark:text-[#fbbf24]">
            <span>
              👁 Đang ở chế độ xem trước <strong>Khách hàng (customer)</strong> — tự động khoá Sơ đồ điện, Mật khẩu kỹ thuật VNC, Base.vn, Sổ ghi chú HP và HRM/Công tác phí.
            </span>
            <button
              type="button"
              onClick={() => setRole("field_engineer")}
              className="hp-touch rounded-md bg-[#0b4ea2] px-3 py-1 text-xs font-bold text-white"
            >
              Trở về Kỹ sư dịch vụ
            </button>
          </div>
        ) : null}

        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-3 py-4 sm:px-5 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>

      {/* Floating SOS Button on Mobile (above bottom tab bar) */}
      <a
        href={COMPANY.hotlineTel}
        id="floating-sos-btn"
        aria-label={`SOS Gọi Hotline Hợp Phát ${COMPANY.hotline}`}
        className="hp-touch fixed right-3 bottom-20 z-30 inline-flex items-center gap-1.5 rounded-full bg-[#ef4444] px-3.5 py-2.5 text-xs font-bold text-white shadow-lg hover:bg-[#dc2626] lg:hidden"
      >
        <span aria-hidden="true">☎</span>
        <span className="hp-num">SOS {COMPANY.hotline}</span>
      </a>

      {/* Mobile Fixed 5-Tab Bottom Bar */}
      <nav
        aria-label="5 phân hệ chính"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--hp-border)] bg-[var(--hp-panel)] lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {PRIMARY_TABS.map((tab) => {
            const active = isTabActive(pathname, tab);
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`hp-touch flex flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] font-bold tracking-tight transition-colors ${
                    active
                      ? "bg-[#0b4ea2]/15 text-[#0b4ea2] dark:bg-[#3b82f6]/20 dark:text-[#60a5fa]"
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
