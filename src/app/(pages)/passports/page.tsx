"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Tab "Passport & Vật tư" đã gỡ khỏi giao diện (29/11/2026). Giữ route để link / dấu trang cũ
 * tự chuyển sang "Biên bản & HRM". Bảng Dexie (passports, recipes, sparePart*) giữ nguyên.
 */
export default function PassportsRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/reports");
  }, [router]);
  return <p className="text-sm text-[var(--hp-muted)]">Đang chuyển sang Hồ sơ · Biên bản &amp; HRM…</p>;
}
