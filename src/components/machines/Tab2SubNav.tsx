"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/machines", label: "Danh mục thiết bị" },
  { href: "/calculators", label: "Tính hạ tầng xưởng" },
  { href: "/tinh-mau", label: "Tính mẫu (g → %)" },
];

export function Tab2SubNav() {
  const pathname = usePathname() || "";
  return (
    <nav
      aria-label="Phân mục Thiết bị và Tính toán"
      className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-1 shadow-xs"
    >
      <ul className="grid grid-cols-3 gap-1">
        {ITEMS.map((item) => {
          const active =
            pathname === item.href ||
            (item.href === "/machines" && pathname === "/may");
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[40px] items-center justify-center rounded-lg px-2.5 py-1.5 text-center text-xs font-semibold transition-all sm:text-sm ${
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
