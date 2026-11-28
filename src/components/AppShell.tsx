"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useOnline } from "./hooks";
import { Icon, type IconName } from "./icons";
import { cx } from "./ui";

interface NavItem {
  href: string;
  label: string;
  short?: string;
  icon: IconName;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Trang chủ", icon: "home" },
  { href: "/hieu-chinh", label: "Hiệu chỉnh", icon: "sliders" },
  { href: "/tinh-mau", label: "Tính mẫu", icon: "scale" },
  { href: "/e-form", label: "E-Form", icon: "doc" },
  { href: "/passport", label: "Passport máy", short: "Passport", icon: "id" },
  { href: "/vat-tu", label: "Vật tư trên xe", short: "Vật tư", icon: "box" },
  { href: "/may", label: "Danh mục máy", short: "Máy", icon: "machine" },
  { href: "/chan-doan", label: "Chẩn đoán", icon: "pulse" },
  { href: "/tro-ly", label: "Trợ lý AI", icon: "spark" },
  { href: "/sao-luu", label: "Sao lưu", icon: "cloud" },
  { href: "/cai-dat", label: "Cài đặt", icon: "gear" },
];

const MOBILE_PRIMARY = ["/", "/hieu-chinh", "/tinh-mau", "/e-form"];

function normalize(path: string | null): string {
  if (!path) return "/";
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

function isActive(current: string, href: string): boolean {
  return href === "/" ? current === "/" : current === href || current.startsWith(`${href}/`);
}

function OnlineBadge() {
  const online = useOnline();
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium",
        online ? "bg-white/15 text-white" : "bg-amber-400 text-slate-900",
      )}
      role="status"
      aria-live="polite"
    >
      <Icon name={online ? "wifi" : "wifiOff"} size={16} />
      {online ? "Online" : "Offline"}
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = normalize(usePathname());
  const [moreOpen, setMoreOpen] = useState(false);
  const current = NAV_ITEMS.find((n) => isActive(pathname, n.href) && n.href !== "/") ?? NAV_ITEMS[0]!;

  useEffect(() => setMoreOpen(false), [pathname]);

  const primary = NAV_ITEMS.filter((n) => MOBILE_PRIMARY.includes(n.href));
  const secondary = NAV_ITEMS.filter((n) => !MOBILE_PRIMARY.includes(n.href));
  const moreActive = secondary.some((n) => isActive(pathname, n.href));

  return (
    <div className="min-h-dvh lg:flex">
      <a href="#noi-dung" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
        Bỏ qua điều hướng
      </a>

      {/* Sidebar desktop */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="flex items-center gap-3 bg-brand px-4 py-4 text-white">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-white text-lg font-bold text-brand">HP</span>
          <div className="leading-tight">
            <p className="font-bold">TechOps Pro</p>
            <p className="text-sm text-white/85">Hợp Phát · v2</p>
          </div>
        </div>
        <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto p-2">
          <ul className="flex flex-col gap-1">
            {NAV_ITEMS.map((n) => {
              const active = isActive(pathname, n.href);
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 font-medium",
                      active ? "bg-brand-50 text-brand-dark" : "text-slate-700 hover:bg-slate-100",
                    )}
                  >
                    <Icon name={n.icon} />
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-slate-200 p-3">
          <div className="rounded-lg bg-brand px-3 py-2">
            <OnlineBadge />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header mobile */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-brand px-4 py-3 text-white shadow lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white font-bold text-brand">HP</span>
            <p className="truncate text-lg font-semibold">{pathname === "/" ? "TechOps Pro" : current.label}</p>
          </div>
          <OnlineBadge />
        </header>

        <main id="noi-dung" className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-4 lg:pb-10 lg:pt-6">
          {children}
        </main>
      </div>

      {/* Bottom nav mobile */}
      <nav aria-label="Điều hướng nhanh" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white lg:hidden">
        <ul className="grid grid-cols-5">
          {primary.map((n) => {
            const active = isActive(pathname, n.href);
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium",
                    active ? "text-brand" : "text-slate-600",
                  )}
                >
                  <Icon name={n.icon} size={22} />
                  {n.short ?? n.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              aria-controls="menu-them"
              className={cx(
                "flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium",
                moreActive || moreOpen ? "text-brand" : "text-slate-600",
              )}
            >
              <Icon name={moreOpen ? "close" : "menu"} size={22} />
              Thêm
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div
            id="menu-them"
            className="absolute inset-x-0 bottom-16 mx-2 rounded-xl bg-white p-2 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <ul className="grid grid-cols-2 gap-1">
              {secondary.map((n) => {
                const active = isActive(pathname, n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "flex min-h-12 items-center gap-2 rounded-lg px-3 py-2 font-medium",
                        active ? "bg-brand-50 text-brand-dark" : "text-slate-800 hover:bg-slate-100",
                      )}
                    >
                      <Icon name={n.icon} />
                      {n.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
