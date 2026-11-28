"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/machines", label: "Danh mục & Kênh HMI" },
  { href: "/calculators", label: "Tính hạ tầng nhà máy" },
  { href: "/tinh-mau", label: "Tính mẫu chạy thử (g → %)" },
];

export function Tab2SubNav() {
  const pathname = usePathname() || "";
  return (
    <nav aria-label="Phân mục Thiết bị và Tính toán" className="hp-panel p-2">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {ITEMS.map((item) => {
          const active =
            pathname === item.href ||
            (item.href === "/machines" && pathname === "/may");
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
