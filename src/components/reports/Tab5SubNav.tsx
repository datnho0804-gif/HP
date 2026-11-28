"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/passports", label: "QR Passport · 40 Ô nhớ Recipe · Vật tư xe" },
  { href: "/reports", label: "7 Biên bản Ký tay PDF · 6 Ảnh dự án · HRM/HSTT" },
];

export function Tab5SubNav() {
  const pathname = usePathname() || "";
  return (
    <nav aria-label="Phân mục Hồ sơ và Biên bản" className="hp-panel p-2">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`hp-touch flex items-center justify-center rounded-md px-3 py-2 text-center text-sm font-bold transition-colors ${
                  active
                    ? "bg-[#0b4ea2] text-white"
                    : "bg-[var(--hp-subpanel)] text-[var(--hp-ink)] hover:border-[#0b4ea2]"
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
