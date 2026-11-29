"use client";

import { usePathname } from "next/navigation";
import { SegmentedNav } from "@/components/ui/SegmentedNav";

const ITEMS = [
  { id: "machines", href: "/machines", label: "Danh mục thiết bị", shortLabel: "Danh mục" },
  { id: "calculators", href: "/calculators", label: "Tính hạ tầng xưởng", shortLabel: "Hạ tầng" },
  { id: "tinh-mau", href: "/tinh-mau", label: "Tính mẫu (g → %)", shortLabel: "Tính mẫu" },
] as const;

export function Tab2SubNav() {
  const pathname = usePathname() || "";
  const active =
    ITEMS.find((item) => pathname === item.href || pathname === `${item.href}/`)?.id ??
    (pathname.startsWith("/may") ? "machines" : null);
  return <SegmentedNav ariaLabel="Phân mục Thiết bị và Tính toán" items={ITEMS} activeId={active} />;
}
