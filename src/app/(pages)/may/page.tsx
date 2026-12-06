"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Route /may đã gộp vào /machines (#028 T5).
 * Giữ chuyển hướng phía client (tương thích static export APK) và giữ lại query string tìm kiếm nếu có.
 */
export default function LegacyMachineCatalogRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    const qs = typeof window !== "undefined" ? window.location.search : "";
    router.replace(`/machines${qs}`);
  }, [router]);
  return <p className="text-sm text-[var(--hp-muted)]">Đang chuyển sang Danh mục thiết bị…</p>;
}
