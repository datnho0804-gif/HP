"use client";

import { useEffect, useState } from "react";
import {
  fetchLatestMorningBriefing,
  formatVnDate,
  loadCachedMorningBriefingSync,
  saveMorningBriefingOffline,
  type MorningBriefingRecord,
} from "@/lib/base-integration";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { IconChevronDown, IconChevronUp } from "@/components/ui/NativeIcons";

export interface MorningBriefingCardProps {
  /** Mặc định ẩn thẻ trên Trang chủ khi chưa có bản tin lưu cục bộ. */
  hideWhenEmpty?: boolean;
}

/**
 * Thẻ "Bản tin sáng 07:00" hiển thị kế hoạch vận hành mới nhất lưu ngoại tuyến trên thiết bị.
 * Ẩn hoàn toàn khi `isCustomer === true` hoặc khi chưa có bản tin (nếu `hideWhenEmpty = true`).
 */
export function MorningBriefingCard({ hideWhenEmpty = true }: MorningBriefingCardProps) {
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
  if (hideWhenEmpty && !briefing) return null;

  async function handleSyncNow() {
    setSyncing(true);
    setStatusNote(null);
    try {
      const res = await fetchLatestMorningBriefing();
      if (res.briefing) {
        setBriefing(res.briefing);
        setStatusNote(
          res.fromNetwork
            ? "Đã đồng bộ bản tin sáng mới nhất."
            : "Đang hiển thị bản tin đã lưu ngoại tuyến trên thiết bị.",
        );
      } else {
        setStatusNote(
          res.error
            ? `Chưa đồng bộ được (${res.error}).`
            : "Chưa có bản tin sáng mới — bạn có thể nạp bản tin thủ công bên dưới.",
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
        setImportError("Dữ liệu cần có trường fullText (nội dung bản tin sáng).");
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
      setStatusNote("Đã lưu bản tin sáng vào bộ nhớ ngoại tuyến.");
    } catch {
      setImportError("Chuỗi JSON không hợp lệ — kiểm tra lại cấu trúc dữ liệu.");
    }
  }

  return (
    <section
      id="morning-briefing-card"
      aria-labelledby="morning-briefing-heading"
      className="hp-panel p-4 space-y-3"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--hp-blue)]">
              Bản tin sáng · 07:00
            </span>
            {briefing ? (
              <span className="hp-num rounded-md bg-emerald-500/12 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                {briefing.date}
              </span>
            ) : null}
          </div>
          <h2 id="morning-briefing-heading" className="mt-1 text-[15.5px] font-bold text-[var(--hp-ink)]">
            Kế hoạch vận hành trong ngày
          </h2>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
            Tổng hợp việc ưu tiên Base.vn, lịch hiện trường và thủ tục HRM/HSTT.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            id="btn-sync-morning-briefing"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3.5 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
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
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3.5 text-xs font-bold text-[var(--hp-ink-secondary)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            {showImport ? "Ẩn nhập" : "Nạp JSON"}
          </button>
        </div>
      </div>

      {statusNote ? (
        <div
          role="status"
          className="rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3 py-2 text-xs font-semibold text-[var(--hp-blue)]"
        >
          {statusNote}
        </div>
      ) : null}

      {briefing ? (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-red-700 dark:text-red-300">P0 Khẩn</div>
              <div className="hp-num text-base font-extrabold text-red-700 dark:text-red-200">{briefing.counts.p0}</div>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">P1 Hôm nay</div>
              <div className="hp-num text-base font-extrabold text-amber-800 dark:text-amber-200">{briefing.counts.p1}</div>
            </div>
            <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-sky-800 dark:text-sky-300">P2 Theo dõi</div>
              <div className="hp-num text-base font-extrabold text-sky-800 dark:text-sky-200">{briefing.counts.p2}</div>
            </div>
            <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-[var(--hp-muted)]">Email</div>
              <div className="hp-num text-base font-extrabold text-[var(--hp-ink)]">{briefing.counts.emails}</div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3">
            <div className="text-xs font-bold text-[var(--hp-blue)]">Tổng quan nhanh</div>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[var(--hp-ink)]">{briefing.summary}</p>
          </div>

          <button
            type="button"
            id="btn-expand-morning-briefing"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            <span>{expanded ? "Thu gọn bản tin đầy đủ" : "Xem chi tiết kế hoạch"}</span>
            {expanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
          </button>

          {expanded ? (
            <div className="max-h-96 overflow-y-auto rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-[var(--hp-ink)]">
              {briefing.fullText}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] p-3.5 text-xs leading-relaxed text-[var(--hp-muted)]">
          Chưa có bản tin sáng lưu trên thiết bị. Nhấn <strong>Cập nhật</strong> khi có mạng hoặc dùng <strong>Nạp JSON</strong> để lưu bản tin ngoại tuyến.
        </div>
      )}

      {showImport ? (
        <form onSubmit={(e) => void handleImportJson(e)} className="space-y-2.5 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3">
          <label htmlFor="textarea-briefing-json" className="block text-xs font-bold text-[var(--hp-ink)]">
            Dán dữ liệu JSON bản tin sáng:
          </label>
          <textarea
            id="textarea-briefing-json"
            rows={4}
            value={importDraft}
            onChange={(e) => setImportDraft(e.target.value)}
            placeholder='{"date":"08/12/2026","summary":"...","fullText":"...","counts":{"p0":1,"p1":2,"p2":1,"emails":3}}'
            className="hp-mono w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] p-2.5 text-xs text-[var(--hp-ink)]"
          />
          {importError ? <p className="text-xs font-semibold text-red-600 dark:text-red-400">{importError}</p> : null}
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-xs font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
          >
            Lưu bản tin vào thiết bị
          </button>
        </form>
      ) : null}
    </section>
  );
}
