"use client";

import { Suspense } from "react";
import { BaseDocsPage } from "@/components/base/BaseDocsPage";

export default function BaseDocsRoutePage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-[#d8dfe9] bg-white p-6 text-sm text-[#475569]">
          Đang mở phân hệ Hồ sơ &amp; Giấy tờ Base.vn…
        </div>
      }
    >
      <BaseDocsPage />
    </Suspense>
  );
}
