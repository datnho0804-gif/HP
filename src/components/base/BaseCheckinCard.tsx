"use client";

import { useState } from "react";
import { getBaseLink } from "@/data";
import { CHECKIN_METHODS, buildCheckinNote } from "@/lib/base-integration";
import { copyAndOpenBase } from "./base-actions";

/** Check-in "Làm việc ngoài văn phòng": soạn ghi chú nội dung & địa điểm → sao chép → mở Base HRM. */
export function BaseCheckinCard() {
  const [content, setContent] = useState("");
  const [location, setLocation] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const hrm = getBaseLink("hrm");
  const note = buildCheckinNote({ content, location });

  return (
    <section id="checkin" aria-labelledby="checkin-heading" className="hp-panel scroll-mt-24 space-y-3 p-4">
      <div>
        <h2 id="checkin-heading" className="text-[16px] font-bold">
          Check-in Ngoài Văn Phòng
        </h2>
        <p className="mt-0.5 text-[13px] text-[var(--hp-muted)]">
          Đi nhà máy: chọn hình thức <strong>{CHECKIN_METHODS[0]?.label}</strong> trên Base Checkin, ghi rõ nội dung &amp; địa điểm.
        </p>
      </div>

      <ul className="grid grid-cols-1 gap-1.5 text-[12.5px] sm:grid-cols-3">
        {CHECKIN_METHODS.map((m) => (
          <li key={m.key} className="rounded-lg border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2.5 py-2">
            <span className="block font-semibold text-[var(--hp-ink)]">{m.label}</span>
            <span className="text-[var(--hp-muted)]">{m.note}</span>
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="checkin-content" className="mb-1 block text-[12.5px] font-semibold text-[var(--hp-ink-secondary)]">
            Nội dung công việc
          </label>
          <input
            id="checkin-content"
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setNotice(null);
            }}
            placeholder="VD: Bảo dưỡng máy RC7"
            className="min-h-[48px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-white px-3 text-[15px]"
          />
        </div>
        <div>
          <label htmlFor="checkin-location" className="mb-1 block text-[12.5px] font-semibold text-[var(--hp-ink-secondary)]">
            Địa điểm
          </label>
          <input
            id="checkin-location"
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setNotice(null);
            }}
            placeholder="VD: Nhà máy điều A, Bình Phước"
            className="min-h-[48px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-white px-3 text-[15px]"
          />
        </div>
      </div>

      <pre className="hp-mono whitespace-pre-wrap break-words rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 text-[12.5px]">
        {note}
      </pre>

      <button
        type="button"
        id="btn-base-checkin"
        onClick={async () => {
          const res = await copyAndOpenBase({
            link: hrm,
            url: hrm.url,
            text: note,
            source: "checkin",
            title: location.trim() ? `Check-in · ${location.trim()}` : "Check-in ngoài văn phòng",
          });
          setNotice(res.copied ? "Đã sao chép ghi chú — dán vào ô ghi chú khi Check-in trên Base." : "Trình duyệt chặn sao chép — chọn và sao chép tay ô trên.");
        }}
        className="inline-flex min-h-[52px] w-full items-center justify-center rounded-xl bg-[#0056b3] px-4 text-[15px] font-bold text-white hover:bg-[#004494] sm:w-auto"
      >
        Sao chép ghi chú &amp; Mở Base HRM ↗
      </button>
      {notice ? (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[13px] font-semibold text-emerald-900">
          {notice}
        </div>
      ) : null}
    </section>
  );
}
