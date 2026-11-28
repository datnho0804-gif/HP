"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/passports", label: "Passport · 40 Recipe · Vật tư xe" },
  { href: "/reports", label: "7 Biên bản PDF · Ảnh dự án · HRM/HSTT" },
];

export function Tab5SubNav() {
  const pathname = usePathname() || "";
  return (
    <nav
      aria-label="Phân mục Hồ sơ và Biên bản"
      className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-1 shadow-xs"
    >
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[40px] items-center justify-center rounded-lg px-3 py-1.5 text-center text-xs font-semibold transition-all sm:text-sm ${
                  active
                    ? "bg-[#0b4ea2] text-white shadow-xs"
                    : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
