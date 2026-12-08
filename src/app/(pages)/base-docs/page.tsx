"use client";

import { Suspense } from "react";
import { BaseDocsPage } from "@/components/base/BaseDocsPage";

export default function BaseDocsRoute() {
  return (
    <Suspense fallback={<div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang mở Hồ sơ &amp; Giấy tờ Base.vn…</div>}>
      <BaseDocsPage />
    </Suspense>
  );
}
