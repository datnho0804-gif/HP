"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Route /dashboard đã gộp về Trang chủ "/" (#028 T4).
 * Giữ chuyển hướng phía client (tương thích static export APK) để link/dấu trang cũ vẫn hoạt động.
 */
export default function DashboardRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/");
  }, [router]);
  return <p className="text-sm text-[var(--hp-muted)]">Đang chuyển về Trang chủ…</p>;
}
