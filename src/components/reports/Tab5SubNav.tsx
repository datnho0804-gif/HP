"use client";

import { usePathname } from "next/navigation";
import { SegmentedNav } from "@/components/ui/SegmentedNav";

const ITEMS = [
  { id: "passports", href: "/passports", label: "Passport · 40 Recipe · Vật tư xe", shortLabel: "Passport & Vật tư" },
  { id: "reports", href: "/reports", label: "7 Biên bản PDF · Ảnh dự án · HRM/HSTT", shortLabel: "Biên bản & HRM" },
] as const;

export function Tab5SubNav() {
  const pathname = usePathname() || "";
  const active = ITEMS.find((item) => pathname === item.href || pathname === `${item.href}/`)?.id ?? null;
  return <SegmentedNav ariaLabel="Phân mục Hồ sơ và Biên bản" items={ITEMS} activeId={active} />;
}
