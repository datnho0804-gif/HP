"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import { computeAdvanceStatuses, nextHsttCutoff, formatDateVn } from "@/lib/base-integration";

/** Thẻ Trang chủ: lối vào "Hồ sơ & Giấy tờ Base.vn" + Check-in nhanh + nhắc hạn hoàn ứng / chốt HSTT. */
export function BaseDocsHomeCard() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const records = useLiveQuery(() => getDb().hrmHsttRecords.where("category").equals("hstt").toArray(), []);
  const urgent = records && now ? computeAdvanceStatuses(records, now).filter((a) => a.level === "warn" || a.level === "overdue") : [];
  const cutoff = now ? nextHsttCutoff(now).cutoff : null;

  return (
    <section id="base-docs-home-card" aria-labelledby="base-docs-home-heading" className="hp-panel space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="base-docs-home-heading" className="text-[15px] font-bold">
            Hồ sơ &amp; Giấy tờ Base.vn
          </h2>
          <p className="mt-0.5 text-xs text-[var(--hp-muted)]">
            Báo cáo sang 5 luồng Workflow · Đơn từ HRM · Hồ sơ thanh toán · Theo dõi hoàn ứng
            {cutoff ? ` · Chốt HSTT kế tiếp: 12h00 ${formatDateVn(cutoff)}` : ""}
          </p>
        </div>
        {urgent.length > 0 ? (
          <Link
            href="/base-docs?tab=theo-doi"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-amber-300 bg-amber-50 px-3 text-[12.5px] font-bold text-amber-900"
          >
            ⚠ {urgent.length} khoản tạm ứng sắp / quá hạn hoàn ứng
          </Link>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Link
          href="/base-docs"
          id="btn-home-open-base-docs"
          className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-[13.5px] font-semibold text-white hover:bg-[#004494]"
        >
          Mở Hồ sơ Base.vn
        </Link>
        <Link
          href="/base-docs?tab=don-tu#checkin"
          id="btn-home-checkin"
          className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-white px-4 text-[13.5px] font-semibold text-[var(--hp-ink)] hover:border-[#0056b3]"
        >
          Check-in Ngoài Văn Phòng
        </Link>
        <Link
          href="/base-docs?tab=hstt"
          className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-white px-4 text-[13.5px] font-semibold text-[var(--hp-ink)] hover:border-[#0056b3]"
        >
          Hồ sơ thanh toán
        </Link>
      </div>
    </section>
  );
}
