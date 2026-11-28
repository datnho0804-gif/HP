"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { COMPANY } from "@/data";
import { SETTING_KEYS, getDb } from "@/lib/db";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: (active: boolean) => ReactNode;
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/",
    label: "Trang chủ",
    shortLabel: "Trang chủ",
    icon: () => (
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5z" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: "/may",
    label: "Danh mục máy",
    shortLabel: "Danh mục",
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
    href: "/hieu-chinh",
    label: "Hiệu chỉnh HMI",
    shortLabel: "Hiệu chỉnh",
    icon: () => (
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
        <circle cx="9" cy="6" r="2.2" fill="currentColor" />
        <circle cx="15" cy="12" r="2.2" fill="currentColor" />
        <circle cx="10" cy="18" r="2.2" fill="currentColor" />
      </svg>
    ),
  },
  {
    href: "/tinh-mau",
    label: "Tính mẫu thử",
    shortLabel: "Tính mẫu",
    icon: () => (
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h8M8 12h3M13 12h3M8 16h3M13 16h3" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    href: "/cai-dat",
    label: "Cài đặt",
    shortLabel: "Cài đặt",
    icon: () => (
      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="3.2" />
        <path
          d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
];

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const [online, setOnline] = useState<boolean>(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const technicianName = useLiveQuery(async () => {
    const row = await getDb().settings.get(SETTING_KEYS.technicianName);
    return typeof row?.value === "string" && row.value.trim() ? row.value.trim() : null;
  }, []);

  return (
    <div className="min-h-dvh bg-[#f2f5f8] text-[#0f172a] lg:flex">
      {/* Desktop Left Instrument Sidebar */}
      <aside
        aria-label="Điều hướng chính"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-68 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[#cbd5e1] lg:bg-white"
      >
        <div className="p-4 space-y-5 overflow-y-auto">
          <Link href="/" className="flex items-center gap-3 rounded-md p-1.5 hover:bg-[#f8fafc]">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0072ce] font-bold text-white shadow-xs">
              HP
            </span>
            <div className="min-w-0">
              <div className="text-base font-bold text-[#0f172a]">TechOps Pro</div>
              <div className="text-xs font-medium text-[#475569]">{COMPANY.shortName} · Hiện trường v2</div>
            </div>
          </Link>

          <div
            role="status"
            aria-live="polite"
            className={`rounded-md border px-3 py-2.5 text-sm ${
              online
                ? "border-[#86efac] bg-[#f0fdf4] text-[#166534]"
                : "border-[#fcd34d] bg-[#fffbeb] text-[#92400e]"
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              <span aria-hidden="true">{online ? "●" : "◆"}</span>
              <span>{online ? "Sẵn sàng ngoại tuyến" : "Đang mất mạng"}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#334155]">
              {online
                ? "Dữ liệu lưu cục bộ (IndexedDB). Đủ mạng cho AI & Đồng bộ."
                : "Hiệu chỉnh, Danh mục & Tính mẫu chạy bình thường. AI & Đồng bộ: Cần mạng."}
            </p>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = isRouteActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`hp-touch flex items-center gap-3 rounded-md px-3 py-2.5 text-base font-semibold transition-colors ${
                    active
                      ? "bg-[#0072ce] text-white"
                      : "text-[#334155] hover:bg-[#eaf3fc] hover:text-[#00559b]"
                  }`}
                >
                  {item.icon(active)}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-[#cbd5e1] p-4 space-y-3 bg-[#f8fafc]">
          <div className="text-sm text-[#334155]">
            <span className="block text-xs text-[#475569]">Kỹ thuật viên thiết bị:</span>
            {technicianName ? (
              <span className="font-semibold text-[#0f172a]">{technicianName}</span>
            ) : (
              <Link href="/cai-dat" className="font-semibold text-[#0072ce] underline">
                Cài tên kỹ thuật viên
              </Link>
            )}
          </div>
          <a
            href={COMPANY.hotlineTel}
            className="hp-touch flex w-full items-center justify-center gap-2 rounded-md border border-[#0072ce] bg-white px-3 py-2.5 text-sm font-bold text-[#0072ce] hover:bg-[#eaf3fc]"
          >
            <span aria-hidden="true">☎</span>
            <span className="hp-num">Hotline: {COMPANY.hotline}</span>
          </a>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        {/* Mobile Top Instrument Bar */}
        <header className="sticky top-0 z-30 border-b border-[#cbd5e1] bg-white lg:hidden">
          <div className="flex min-h-14 items-center justify-between gap-2 px-3 py-1.5">
            <Link href="/" className="hp-touch flex shrink-0 items-center gap-2 py-1">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#0072ce] text-sm font-bold text-white">
                HP
              </span>
              <div>
                <span className="block whitespace-nowrap text-base font-bold leading-tight text-[#0f172a]">
                  TechOps Pro
                </span>
                <span className="block whitespace-nowrap text-xs font-medium text-[#475569]">{COMPANY.shortName}</span>
              </div>
            </Link>

            <div className="flex shrink-0 items-center gap-1.5">
              <span
                role="status"
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold whitespace-nowrap ${
                  online
                    ? "border-[#86efac] bg-[#f0fdf4] text-[#166534]"
                    : "border-[#fcd34d] bg-[#fffbeb] text-[#92400e]"
                }`}
              >
                <span aria-hidden="true">{online ? "●" : "◆"}</span>
                <span>{online ? "Sẵn sàng" : "Cần mạng"}</span>
              </span>
              <a
                href={COMPANY.hotlineTel}
                aria-label={`Gọi Hotline Hợp Phát ${COMPANY.hotline}`}
                className="hp-touch inline-flex items-center justify-center gap-1 rounded-md bg-[#0072ce] px-2.5 py-2 text-xs font-bold text-white whitespace-nowrap hover:bg-[#00559b]"
              >
                <span aria-hidden="true">☎</span>
                <span>Hotline</span>
              </a>
            </div>
          </div>

          {!online ? (
            <div className="border-t border-[#fcd34d] bg-[#fffbeb] px-3 py-1.5 text-sm font-medium text-[#92400e]">
              ◆ Đang mất mạng — Công cụ hiện trường vẫn chạy 100%; AI Copilot &amp; Đồng bộ: Cần mạng.
            </div>
          ) : null}
        </header>

        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-3 py-4 sm:px-5 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#cbd5e1] bg-white lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`hp-touch flex flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] font-semibold tracking-tight transition-colors ${
                    active ? "bg-[#eaf3fc] text-[#0072ce]" : "text-[#475569] hover:text-[#0f172a]"
                  }`}
                >
                  {item.icon(active)}
                  <span className="whitespace-nowrap leading-none">{item.shortLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
