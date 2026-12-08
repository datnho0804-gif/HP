"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BASE_LINKS, resolveBaseLinkUrl } from "@/data";
import { getDb } from "@/lib/db";
import { ADVANCE_WARN_DAYS, computeAdvanceStatuses, formatDateVn, type AdvanceLevel } from "@/lib/base-integration";
import type { BaseCopyRecord } from "@/types/contracts";
import { copyAndOpenBase } from "./base-actions";

const LEVEL_STYLE: Record<AdvanceLevel, { label: (d: number) => string; cls: string }> = {
  overdue: { label: (d) => `Quá hạn ${-d} ngày`, cls: "border-red-300 bg-red-50 text-red-800" },
  warn: { label: (d) => (d === 0 ? "Hết hạn hôm nay" : `Còn ${d} ngày`), cls: "border-amber-300 bg-amber-50 text-amber-900" },
  ok: { label: (d) => `Còn ${d} ngày`, cls: "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)]" },
  settled: { label: () => "Đã hoàn ứng", cls: "border-emerald-300 bg-emerald-50 text-emerald-800" },
};

/** Tab "Theo dõi & Gần đây": hạn hoàn ứng 30 ngày + 15 bản sao chép gần nhất (Copy lại 1 chạm). */
export function BaseTrackTab({ workflowPrefix }: { workflowPrefix: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const records = useLiveQuery(() => getDb().hrmHsttRecords.where("category").equals("hstt").toArray(), []);
  const copies = useLiveQuery(() => getDb().baseCopies.orderBy("createdAt").reverse().toArray(), []);
  const [notice, setNotice] = useState<string | null>(null);

  const advances = records && now ? computeAdvanceStatuses(records, now) : [];

  async function recopy(c: BaseCopyRecord) {
    const link = BASE_LINKS.find((l) => l.key === c.linkKey);
    if (!link) return;
    const url = resolveBaseLinkUrl(link, workflowPrefix);
    const res = await copyAndOpenBase({ link, url, text: c.text, source: c.source, title: c.title });
    setNotice(
      !res.copied
        ? "Trình duyệt chặn sao chép."
        : url
          ? "Đã sao chép lại — chỉ cần Dán vào Base!"
          : `Đã sao chép lại. Chưa cài tiền tố URL — mã luồng: ${link.slug}.`,
    );
  }

  return (
    <div className="space-y-4">
      <section aria-labelledby="advance-heading" className="hp-panel space-y-3 p-4">
        <div>
          <h2 id="advance-heading" className="text-[16px] font-bold">
            Hạn hoàn ứng 30 ngày
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--hp-muted)]">
            Đếm từ ngày lập đơn tạm ứng PL02 / PL04 đã lưu trên máy (ngày nhận tiền thực tế có thể muộn hơn). Cảnh báo khi còn ≤{" "}
            {ADVANCE_WARN_DAYS} ngày. Đơn được tính là đã hoàn ứng khi đơn PL03 / PL05 ghi đúng &ldquo;Số chứng từ tạm ứng&rdquo;.
          </p>
        </div>
        {records === undefined || !now ? (
          <p className="text-[13px] text-[var(--hp-muted)]">Đang đọc dữ liệu trên máy…</p>
        ) : advances.length === 0 ? (
          <p className="rounded-xl bg-[var(--hp-subpanel)] px-3 py-3 text-[13px] text-[var(--hp-muted)]">
            Chưa có đơn tạm ứng nào. Lập đơn <strong>PL04 ĐNTU-CTP</strong> hoặc <strong>PL02 ĐNTU-OH</strong> ở tab{" "}
            <Link href="/base-docs?tab=hstt" className="font-semibold text-[var(--hp-blue)] underline">
              Hồ sơ HSTT
            </Link>{" "}
            rồi bấm Lưu.
          </p>
        ) : (
          <ul className="space-y-2">
            {advances.map((a) => {
              const st = LEVEL_STYLE[a.level];
              return (
                <li key={a.record.id} className={`rounded-xl border px-3 py-2.5 text-[13px] ${st.cls}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="hp-mono break-all font-semibold">{a.record.documentCode || a.record.officialTitle}</span>
                    <span className="rounded-md bg-white/70 px-2 py-0.5 text-[12px] font-bold">{st.label(a.daysLeft)}</span>
                  </div>
                  <div className="mt-1 opacity-90">
                    {a.record.advanceAmountVnd > 0 ? `${a.record.advanceAmountVnd.toLocaleString("vi-VN")} VNĐ · ` : ""}
                    Lập {formatDateVn(a.startDate)} · Hạn {formatDateVn(a.dueDate)}
                    {a.settledBy ? ` · Hoàn ứng bằng ${a.settledBy}` : ""}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="recent-heading" className="hp-panel space-y-3 p-4">
        <div>
          <h2 id="recent-heading" className="text-[16px] font-bold">
            Đã sao chép gần đây
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--hp-muted)]">15 bản mới nhất, lưu trên máy và có trong tệp sao lưu.</p>
        </div>
        {notice ? (
          <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[13px] font-semibold text-emerald-900">
            {notice}
          </div>
        ) : null}
        {copies === undefined ? (
          <p className="text-[13px] text-[var(--hp-muted)]">Đang đọc dữ liệu trên máy…</p>
        ) : copies.length === 0 ? (
          <p className="rounded-xl bg-[var(--hp-subpanel)] px-3 py-3 text-[13px] text-[var(--hp-muted)]">
            Chưa có bản sao chép nào. Mỗi lần bấm &ldquo;Sao chép &amp; Mở Base&rdquo; sẽ được lưu ở đây.
          </p>
        ) : (
          <ul className="space-y-2">
            {copies.map((c) => (
              <li key={c.id} className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold">{c.title}</div>
                    <div className="text-[12px] text-[var(--hp-muted)]">
                      {c.linkLabel} · {new Date(c.createdAt).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void recopy(c)}
                      className="inline-flex min-h-[48px] items-center rounded-lg bg-[#0056b3] px-3 text-[13px] font-semibold text-white hover:bg-[#004494]"
                    >
                      Copy lại &amp; Mở Base
                    </button>
                    <button
                      type="button"
                      aria-label={`Xoá bản sao chép ${c.title}`}
                      onClick={() => void getDb().baseCopies.delete(c.id)}
                      className="inline-flex min-h-[48px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-[13px] font-semibold text-[var(--hp-ink)]"
                    >
                      Xoá
                    </button>
                  </div>
                </div>
                <details className="mt-1.5">
                  <summary className="cursor-pointer text-[12px] font-semibold text-[var(--hp-blue)]">Xem nội dung</summary>
                  <pre className="hp-mono mt-1 whitespace-pre-wrap break-words text-[12px]">{c.text}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
