"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  fetchLatestMorningBriefing,
  formatVnDate,
  loadCachedMorningBriefingSync,
  saveMorningBriefingOffline,
  type MorningBriefingRecord,
} from "@/lib/base-integration";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

/**
 * Thẻ "Bản tin sáng 07:00" hiển thị kế hoạch vận hành mới nhất nhận từ n8n Webhook
 * (lưu ngoại tuyến trong IndexedDB + localStorage). Ẩn hoàn toàn khi isCustomer === true.
 */
export function MorningBriefingCard() {
  const { isCustomer } = useUiPreferences();
  const [briefing, setBriefing] = useState<MorningBriefingRecord | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [importDraft, setImportDraft] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    if (isCustomer) return;
    const cached = loadCachedMorningBriefingSync();
    if (cached) setBriefing(cached);
    let active = true;
    void fetchLatestMorningBriefing().then((res) => {
      if (!active) return;
      if (res.briefing) setBriefing(res.briefing);
    });
    return () => {
      active = false;
    };
  }, [isCustomer]);

  if (isCustomer) return null;

  async function handleSyncNow() {
    setSyncing(true);
    setStatusNote(null);
    try {
      const res = await fetchLatestMorningBriefing();
      if (res.briefing) {
        setBriefing(res.briefing);
        setStatusNote(
          res.fromNetwork
            ? "Đã đồng bộ bản tin sáng mới nhất từ Webhook."
            : "Đang hiển thị bản tin đã lưu ngoại tuyến trên thiết bị.",
        );
      } else {
        setStatusNote(
          res.error
            ? `Chưa đồng bộ được (${res.error}).`
            : "Chưa có bản tin sáng nào trên máy chủ — bật nhánh Webhook trong n8n hoặc dán JSON bên dưới.",
        );
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleImportJson(e: React.FormEvent) {
    e.preventDefault();
    setImportError(null);
    try {
      const parsed = JSON.parse(importDraft) as Partial<MorningBriefingRecord>;
      const fullText = typeof parsed.fullText === "string" ? parsed.fullText.trim() : "";
      if (!fullText) {
        setImportError("JSON cần có trường fullText (nội dung bản tin sáng).");
        return;
      }
      const record: MorningBriefingRecord = {
        id: `briefing-${parsed.date || new Date().toISOString().slice(0, 10)}`,
        date: typeof parsed.date === "string" && parsed.date.trim() ? parsed.date.trim() : formatVnDate(new Date()),
        summary:
          typeof parsed.summary === "string" && parsed.summary.trim()
            ? parsed.summary.trim()
            : fullText.split("\n").find((l) => l.trim())?.slice(0, 180) || "Bản tin kế hoạch sáng 07:00",
        fullText,
        counts: {
          p0: Number(parsed.counts?.p0) || 0,
          p1: Number(parsed.counts?.p1) || 0,
          p2: Number(parsed.counts?.p2) || 0,
          emails: Number(parsed.counts?.emails) || 0,
        },
        source: "manual-json",
        receivedAt: new Date().toISOString(),
      };
      const saved = await saveMorningBriefingOffline(record);
      setBriefing(saved);
      setExpanded(true);
      setShowImport(false);
      setImportDraft("");
      setStatusNote("Đã lưu bản tin sáng vào bộ nhớ offline.");
    } catch {
      setImportError("Chuỗi JSON không hợp lệ — kiểm tra lại cú pháp { date, summary, fullText, counts }.");
    }
  }

  return (
    <section
      id="morning-briefing-card"
      aria-labelledby="morning-briefing-heading"
      className="rounded-2xl border border-[#d8dfe9] bg-white p-4 space-y-3"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[#eaf3fc] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#0056b3]">
              n8n Agent · 07:00 T2–T7
            </span>
            {briefing ? (
              <span className="hp-num rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                Ngày {briefing.date}
              </span>
            ) : null}
          </div>
          <h2 id="morning-briefing-heading" className="mt-1 text-base font-bold text-[#0f172a]">
            Bản tin sáng 07:00 (Morning Ops Briefing)
          </h2>
          <p className="mt-0.5 text-xs text-[#475569]">
            Tổng hợp việc Base.vn, Email công việc, khung giờ hiện trường &amp; nhắc thủ tục HRM/HSTT — tự lưu offline.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            id="btn-sync-morning-briefing"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3.5 text-xs font-bold text-[#0f172a] hover:border-[#0056b3] hover:text-[#0056b3] disabled:opacity-60"
          >
            {syncing ? "Đang cập nhật…" : "Cập nhật"}
          </button>
          <button
            type="button"
            id="btn-toggle-import-briefing"
            onClick={() => {
              setShowImport((v) => !v);
              setImportError(null);
            }}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-3.5 text-xs font-bold text-[#334155] hover:border-[#0056b3]"
          >
            {showImport ? "Ẩn nhập JSON" : "Nạp JSON"}
          </button>
        </div>
      </div>

      {statusNote ? (
        <div role="status" className="rounded-xl border border-[#bfdbfe] bg-[#eff6ff] px-3 py-2 text-xs font-semibold text-[#1e40af]">
          {statusNote}
        </div>
      ) : null}

      {briefing ? (
        <div className="space-y-3">
          {/* KPI Pills */}
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded-xl border border-red-200 bg-red-50 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-red-700">P0 Khẩn</div>
              <div className="hp-num text-base font-extrabold text-red-800">{briefing.counts.p0}</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-amber-800">P1 Hôm nay</div>
              <div className="hp-num text-base font-extrabold text-amber-900">{briefing.counts.p1}</div>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-sky-800">P2 Theo dõi</div>
              <div className="hp-num text-base font-extrabold text-sky-900">{briefing.counts.p2}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-[#f4f6f9] px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-slate-600">Email</div>
              <div className="hp-num text-base font-extrabold text-slate-900">{briefing.counts.emails}</div>
            </div>
          </div>

          <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3">
            <div className="text-xs font-bold text-[#0056b3]">Tổng quan 30 giây</div>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#0f172a]">{briefing.summary}</p>
          </div>

          <button
            type="button"
            id="btn-expand-morning-briefing"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-4 text-sm font-bold text-[#0056b3] hover:bg-[#eaf3fc]"
          >
            {expanded ? "Thu gọn bản tin đầy đủ ▲" : "Xem đầy đủ kế hoạch 6 mục ▼"}
          </button>

          {expanded ? (
            <div className="max-h-96 overflow-y-auto rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-[#0f172a]">
              {briefing.fullText}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#cbd5e1] bg-[#f4f6f9] p-3.5 text-xs leading-relaxed text-[#475569] space-y-2">
          <p>
            Chưa có bản tin sáng 07:00 nào lưu trên máy. Lấy file{" "}
            <code className="hp-mono font-semibold text-[#0f172a]">n8n/morning-ops-briefing-workflow.json</code> trong thư mục{" "}
            <code className="hp-mono font-semibold text-[#0f172a]">n8n/</code> của repo để nhập vào n8n và bật nhánh Webhook{" "}
            <code className="hp-mono font-semibold text-[#0f172a]">POST /api/webhooks/morning-briefing</code> để nhận bản tin tự động mỗi sáng.
          </p>
          <Link
            href="/base-docs?tab=tracking"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-xs font-bold text-white hover:bg-[#004494]"
          >
            Xem hướng dẫn n8n tại Hồ sơ Base.vn →
          </Link>
        </div>
      )}

      {showImport ? (
        <form onSubmit={(e) => void handleImportJson(e)} className="space-y-2.5 rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] p-3">
          <label htmlFor="textarea-briefing-json" className="block text-xs font-bold text-[#0f172a]">
            Dán JSON bản tin từ n8n (<code>{`{ date, summary, fullText, counts }`}</code>):
          </label>
          <textarea
            id="textarea-briefing-json"
            rows={4}
            value={importDraft}
            onChange={(e) => setImportDraft(e.target.value)}
            placeholder='{"date":"08/12/2026","summary":"...","fullText":"...","counts":{"p0":1,"p1":2,"p2":1,"emails":3}}'
            className="hp-mono w-full rounded-xl border border-[#cbd5e1] bg-white p-2.5 text-xs text-[#0f172a]"
          />
          {importError ? <p className="text-xs font-semibold text-red-700">{importError}</p> : null}
          <button
            type="submit"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-xs font-bold text-white hover:bg-[#004494]"
          >
            Lưu bản tin vào thiết bị
          </button>
        </form>
      ) : null}
    </section>
  );
}
