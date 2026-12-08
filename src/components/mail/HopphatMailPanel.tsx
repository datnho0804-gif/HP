"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  clearCachedEmails,
  clearStoredMailPassword,
  generateAndSaveMorningBriefingFromEmails,
  loadCachedEmails,
  loadLocalMailConfigSync,
  loadMailConfigAndPassword,
  resolveMailTransport,
  saveMailConfigAndPassword,
  syncHopphatInbox,
  testHopphatImap,
  type MailTransportMode,
} from "@/lib/hopphat-mail-client";
import {
  DEFAULT_HOPPHAT_MAIL_CONFIG,
  formatImapConfigSummary,
  type HopphatMailConfig,
  type ParsedImapEmail,
} from "@/lib/imap-parser";
import { copyTextToClipboard, openExternalBaseUrl } from "@/lib/base-integration";
import { BaseHubSheet } from "@/components/base/BaseHubSheet";
import { VoiceQuickReportSheet } from "@/components/base/VoiceQuickReportSheet";
import { parseEmailToJobDraft, type EmailJobDraft } from "@/lib/ai/phase2-field-automation";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

type MailFilter = "all" | "base_job" | "work_email" | "unread";

export interface HopphatMailPanelProps {
  /** Chế độ gọn dùng trong trang Cài đặt (/cai-dat): tập trung cấu hình IMAP & kiểm tra kết nối, kèm link mở hộp thư đầy đủ. */
  compact?: boolean;
}

export function HopphatMailPanel({ compact = false }: HopphatMailPanelProps) {
  const { isCustomer } = useUiPreferences();
  const [config, setConfig] = useState<HopphatMailConfig>(() => loadLocalMailConfigSync());
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [transportMode, setTransportMode] = useState<MailTransportMode>("static-web");

  const [busyAction, setBusyAction] = useState<"test" | "sync" | "briefing" | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ tone: "ok" | "warn" | "info"; text: string } | null>(null);
  const [mailboxStats, setMailboxStats] = useState<{ total: number; unseen: number } | null>(null);
  const [emails, setEmails] = useState<ParsedImapEmail[]>([]);
  const [filter, setFilter] = useState<MailFilter>("all");
  const [unseenOnlySync, setUnseenOnlySync] = useState(false);
  const [expandedEmailId, setExpandedEmailId] = useState<string | null>(null);
  const [sheetEmail, setSheetEmail] = useState<ParsedImapEmail | null>(null);
  const [aiJobDraft, setAiJobDraft] = useState<EmailJobDraft | null>(null);

  useEffect(() => {
    if (isCustomer) return;
    let active = true;
    (async () => {
      const [{ config: loadedCfg, password: loadedPass }, transport, cached] = await Promise.all([
        loadMailConfigAndPassword(),
        resolveMailTransport(),
        loadCachedEmails(),
      ]);
      if (!active) return;
      setConfig(loadedCfg);
      setPassword(loadedPass);
      setTransportMode(transport.mode);
      setEmails(cached);
    })();
    return () => {
      active = false;
    };
  }, [isCustomer]);

  const filteredEmails = useMemo(() => {
    return emails.filter((mail) => {
      if (filter === "base_job") return mail.category === "base_job";
      if (filter === "work_email") return mail.category === "work_email" && !mail.isPromotional;
      if (filter === "unread") return mail.unread;
      return !mail.isPromotional;
    });
  }, [emails, filter]);

  const counts = useMemo(() => {
    const clean = emails.filter((m) => !m.isPromotional);
    return {
      all: clean.length,
      base_job: clean.filter((m) => m.category === "base_job").length,
      work_email: clean.filter((m) => m.category === "work_email").length,
      unread: clean.filter((m) => m.unread).length,
    };
  }, [emails]);

  if (isCustomer) return null;

  async function handleSaveConfig(e?: React.FormEvent) {
    if (e) e.preventDefault();
    await saveMailConfigAndPassword(config, password);
    setStatusBanner({
      tone: "ok",
      text: `Đã lưu cấu hình IMAP cho ${config.email} (mật khẩu chỉ lưu cục bộ trên máy này, KHÔNG đưa vào tệp sao lưu).`,
    });
  }

  async function handleTestConnection() {
    setBusyAction("test");
    setStatusBanner(null);
    try {
      await saveMailConfigAndPassword(config, password);
      const res = await testHopphatImap(config, password);
      if (res.ok) {
        setMailboxStats({ total: res.totalMessages ?? 0, unseen: res.unseenCount ?? 0 });
        setStatusBanner({
          tone: "ok",
          text: `Kết nối IMAP thành công (${config.imapHost}:${config.imapPort} SSL/TLS) — INBOX có ${res.totalMessages ?? 0} thư (${res.unseenCount ?? 0} chưa đọc).`,
        });
      } else {
        setStatusBanner({ tone: "warn", text: res.error || "Không kết nối được máy chủ IMAP." });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSyncInbox() {
    setBusyAction("sync");
    setStatusBanner(null);
    try {
      await saveMailConfigAndPassword(config, password);
      const res = await syncHopphatInbox(config, password, { unseenOnly: unseenOnlySync, limit: 25 });
      if (res.ok) {
        setMailboxStats({ total: res.totalMessages ?? res.emails.length, unseen: res.unseenCount ?? 0 });
        const latestCached = await loadCachedEmails(config.email);
        setEmails(latestCached.length > 0 ? latestCached : res.emails);
        setStatusBanner({
          tone: "ok",
          text: `Đã tải ${res.emails.length} thư mới nhất từ ${config.email} về bộ nhớ offline (INBOX: ${res.totalMessages ?? 0} thư · ${res.unseenCount ?? 0} chưa đọc).`,
        });
      } else {
        setStatusBanner({ tone: "warn", text: res.error || "Không thể tải hộp thư IMAP." });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleBuildMorningBriefing() {
    setBusyAction("briefing");
    try {
      const briefing = await generateAndSaveMorningBriefingFromEmails(emails);
      setStatusBanner({
        tone: "ok",
        text: `Đã tạo Bản tin sáng 07:00 ngày ${briefing.date} (${briefing.counts.p0} P0 · ${briefing.counts.p1} P1 · ${briefing.counts.emails} email) và cập nhật ngay lên Trang chủ!`,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyImapSpec() {
    const ok = await copyTextToClipboard(formatImapConfigSummary(config));
    setStatusBanner({
      tone: ok ? "ok" : "info",
      text: ok
        ? "Đã copy thông số IMAP/SMTP Hợp Phát (pro207.emailserver.vn:993/465 SSL/TLS) vào Clipboard!"
        : "Không thể copy tự động — vui lòng xem thông số trực tiếp trên màn hình.",
    });
  }

  async function handleClearPassword() {
    setPassword("");
    await clearStoredMailPassword();
    setStatusBanner({ tone: "info", text: "Đã xoá mật khẩu IMAP khỏi bộ nhớ thiết bị này." });
  }

  async function handleClearCache() {
    await clearCachedEmails();
    setEmails([]);
    setStatusBanner({ tone: "info", text: "Đã xoá toàn bộ thư lưu offline trên máy (không ảnh hưởng hộp thư gốc trên máy chủ)." });
  }

  const modeBadge =
    transportMode === "native-android"
      ? { label: "Android Native TLS 993 (Kết nối trực tiếp)", tone: "bg-emerald-50 text-emerald-800 border-emerald-200" }
      : transportMode === "web-api"
        ? { label: "Máy chủ Web API (/api/mail/imap · TLS 993)", tone: "bg-sky-50 text-sky-900 border-sky-200" }
        : { label: "Bản Web tĩnh (Mở Webmail hoặc dùng Android APK để tải IMAP trực tiếp)", tone: "bg-amber-50 text-amber-900 border-amber-200" };

  return (
    <div id="hopphat-mail-imap-panel" className="space-y-4">
      {/* Configuration Card */}
      <section
        aria-labelledby="mail-imap-config-heading"
        className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#0056b3]">
              Email công ty Hợp Phát · Chuẩn IMAP / SMTP SSL/TLS
            </div>
            <h2 id="mail-imap-config-heading" className="mt-0.5 text-base font-bold text-[#0f172a] sm:text-lg">
              Tích hợp Hộp thư IMAP ({config.email})
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Đọc thư chế độ chỉ đọc (<code className="hp-mono">EXAMINE + BODY.PEEK</code> — không làm mất dấu Chưa đọc), tự tách việc <code className="hp-mono">@base.vn</code> &amp; email khách hàng, đọc offline ngoài xưởng.
            </p>
          </div>
          <span className={`inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-[11px] font-bold ${modeBadge.tone}`}>
            {modeBadge.label}
          </span>
        </div>

        {/* Fixed Official Hopphat IMAP/SMTP Summary Strip */}
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#e2e8f0] bg-[#f4f6f9] p-3 text-xs sm:grid-cols-3">
          <div>
            <div className="font-semibold text-[#475569]">Tài khoản Email</div>
            <div id="mail-summary-address" className="hp-mono mt-0.5 break-all font-bold text-[#0f172a]">
              {config.email}
            </div>
          </div>
          <div>
            <div className="font-semibold text-[#475569]">Máy chủ nhận (IMAP)</div>
            <div className="hp-mono mt-0.5 font-bold text-[#0056b3]">
              {config.imapHost}:{config.imapPort} (SSL/TLS)
            </div>
          </div>
          <div>
            <div className="font-semibold text-[#475569]">Máy chủ gửi (SMTP)</div>
            <div className="hp-mono mt-0.5 font-bold text-[#0f172a]">
              {config.smtpHost}:{config.smtpPort} (SSL/TLS)
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="mail-imap-email" className="mb-1 block text-xs font-bold text-[#0f172a]">
                Địa chỉ Email / Tên đăng nhập IMAP
              </label>
              <input
                id="mail-imap-email"
                type="email"
                value={config.email}
                onChange={(e) => setConfig((prev) => ({ ...prev, email: e.target.value }))}
                placeholder={DEFAULT_HOPPHAT_MAIL_CONFIG.email}
                className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f8fafc] px-3 text-sm text-[#0f172a]"
              />
            </div>

            <div>
              <label htmlFor="mail-imap-password" className="mb-1 block text-xs font-bold text-[#0f172a]">
                Mật khẩu hộp thư (chỉ lưu cục bộ trên máy này)
              </label>
              <div className="flex gap-2">
                <input
                  id="mail-imap-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu email Hợp Phát…"
                  className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] px-3 text-sm text-[#0f172a]"
                />
                <button
                  type="button"
                  id="btn-toggle-mail-pass"
                  onClick={() => setShowPassword((v) => !v)}
                  className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-3 text-xs font-bold text-[#334155] hover:bg-[#f4f6f9]"
                >
                  {showPassword ? "Ẩn" : "Hiện"}
                </button>
              </div>
            </div>
          </div>

          {/* Toggle Advanced IMAP/SMTP Host Settings */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              id="btn-toggle-mail-advanced"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex min-h-[44px] items-center rounded-lg px-2 font-bold text-[#0056b3] hover:bg-[#eaf3fc]"
            >
              {showAdvanced ? "▲ Ẩn thông số máy chủ IMAP/SMTP" : "▼ Chỉnh thông số máy chủ IMAP/SMTP (mặc định chuẩn Hợp Phát)"}
            </button>
            {password ? (
              <button
                type="button"
                onClick={() => void handleClearPassword()}
                className="inline-flex min-h-[44px] items-center rounded-lg px-2 font-semibold text-red-700 hover:bg-red-50"
              >
                Xoá mật khẩu khỏi máy
              </button>
            ) : null}
          </div>

          {showAdvanced ? (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="mail-imap-username" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Tên đăng nhập (Username)
                </label>
                <input
                  id="mail-imap-username"
                  type="text"
                  value={config.username ?? config.email}
                  onChange={(e) => setConfig((prev) => ({ ...prev, username: e.target.value }))}
                  placeholder={config.email || DEFAULT_HOPPHAT_MAIL_CONFIG.email}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
                />
              </div>
              <div>
                <label htmlFor="mail-imap-host" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Máy chủ IMAP
                </label>
                <input
                  id="mail-imap-host"
                  type="text"
                  value={config.imapHost}
                  onChange={(e) => setConfig((prev) => ({ ...prev, imapHost: e.target.value }))}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
                />
              </div>
              <div>
                <label htmlFor="mail-imap-port" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Cổng IMAP (SSL/TLS)
                </label>
                <input
                  id="mail-imap-port"
                  type="number"
                  value={config.imapPort}
                  onChange={(e) => setConfig((prev) => ({ ...prev, imapPort: Number(e.target.value) || 993 }))}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
                />
              </div>
              <div>
                <label htmlFor="mail-imap-mailbox" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Thư mục đọc
                </label>
                <input
                  id="mail-imap-mailbox"
                  type="text"
                  value={config.mailbox}
                  onChange={(e) => setConfig((prev) => ({ ...prev, mailbox: e.target.value }))}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="mail-imap-prefix" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Tiền tố đường dẫn IMAP (IMAP path prefix · tùy chọn)
                </label>
                <input
                  id="mail-imap-prefix"
                  type="text"
                  value={config.imapPathPrefix ?? ""}
                  onChange={(e) => setConfig((prev) => ({ ...prev, imapPathPrefix: e.target.value }))}
                  placeholder="Để trống nếu dùng INBOX mặc định"
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
                />
              </div>
            </div>
          ) : null}

          <p className="text-[11px] leading-relaxed text-[#475569]">
            🔒 <strong>An toàn tuyệt đối:</strong> Mật khẩu chỉ lưu cục bộ trong thiết bị này, tự động loại khỏi tệp sao lưu JSON/QR/Supabase. Trên Android APK, app kết nối thẳng SSL/TLS tới <code className="hp-mono">pro207.emailserver.vn:993</code> không qua máy chủ trung gian.
          </p>

          {/* Action Buttons (min-h-[48px]) */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              id="btn-mail-sync-inbox"
              disabled={busyAction !== null}
              onClick={() => void handleSyncInbox()}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white hover:bg-[#004494] disabled:opacity-60"
            >
              {busyAction === "sync" ? "Đang tải hộp thư…" : "⬇ Tải hộp thư INBOX"}
            </button>
            <button
              type="button"
              id="btn-mail-test-imap"
              disabled={busyAction !== null}
              onClick={() => void handleTestConnection()}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#0056b3] bg-white px-4 text-sm font-bold text-[#0056b3] hover:bg-[#eaf3fc] disabled:opacity-60"
            >
              {busyAction === "test" ? "Đang kiểm tra…" : "Kiểm tra kết nối IMAP"}
            </button>
            <button
              type="button"
              id="btn-mail-open-webmail"
              onClick={() => void openExternalBaseUrl(config.webmailUrl)}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-4 text-sm font-bold text-[#0f172a] hover:bg-[#f4f6f9]"
            >
              Mở Webmail Hợp Phát ↗
            </button>
            <button
              type="button"
              id="btn-mail-copy-spec"
              onClick={() => void handleCopyImapSpec()}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-4 text-sm font-bold text-[#334155] hover:bg-[#f4f6f9]"
            >
              Copy cấu hình IMAP
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label htmlFor="chk-mail-unseen-only" className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[#334155]">
              <input
                id="chk-mail-unseen-only"
                type="checkbox"
                checked={unseenOnlySync}
                onChange={(e) => setUnseenOnlySync(e.target.checked)}
                className="h-5 w-5 rounded border-[#cbd5e1] accent-[#0056b3]"
              />
              <span>Chỉ tải thư Chưa đọc (UNSEEN)</span>
            </label>
            <button
              type="submit"
              id="btn-mail-save-config"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-4 text-xs font-bold text-[#0f172a] hover:bg-[#e2e8f0]"
            >
              Lưu thông số trên máy
            </button>
          </div>
        </form>

        {statusBanner ? (
          <div
            id="mail-imap-status"
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-relaxed ${
              statusBanner.tone === "ok"
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : statusBanner.tone === "warn"
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : "border-[#bfdbfe] bg-[#eff6ff] text-[#1e40af]"
            }`}
          >
            {statusBanner.text}
          </div>
        ) : null}

        {compact ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e8f0] pt-3">
            <span className="text-xs text-[#475569]">
              Đang lưu offline <strong>{counts.all}</strong> thư ({counts.base_job} Base.vn · {counts.unread} chưa đọc).
            </span>
            <Link
              href="/base-docs?tab=mail"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white hover:bg-[#004494]"
            >
              Mở Hộp thư đầy đủ trong Hồ sơ Base.vn →
            </Link>
          </div>
        ) : null}
      </section>

      {/* Full Offline Inbox + Briefing Builder (shown in /base-docs?tab=mail) */}
      {!compact ? (
        <section
          aria-labelledby="mail-inbox-list-heading"
          className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 id="mail-inbox-list-heading" className="text-base font-bold text-[#0f172a]">
                Hộp thư đã đồng bộ (Đọc offline ngoài xưởng)
              </h3>
              <p className="text-xs text-[#475569]">
                {mailboxStats
                  ? `Máy chủ INBOX: ${mailboxStats.total} thư (${mailboxStats.unseen} chưa đọc) · `
                  : ""}
                Đang lưu trên máy: {counts.all} thư công việc &amp; Base.vn.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                id="btn-mail-generate-briefing"
                disabled={busyAction !== null || emails.length === 0}
                onClick={() => void handleBuildMorningBriefing()}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {busyAction === "briefing" ? "Đang tạo bản tin…" : "☀ Tạo Bản tin sáng 07:00 từ Hộp thư"}
              </button>
              {emails.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleClearCache()}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-3 text-xs font-bold text-[#475569] hover:bg-red-50 hover:text-red-700"
                >
                  Xoá bộ nhớ đệm thư
                </button>
              ) : null}
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "all", label: `Tất cả (${counts.all})` },
                { id: "base_job", label: `Việc Base.vn (${counts.base_job})` },
                { id: "work_email", label: `Email công việc (${counts.work_email})` },
                { id: "unread", label: `Chưa đọc (${counts.unread})` },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  id={`btn-mail-filter-${f.id}`}
                  onClick={() => setFilter(f.id)}
                  className={`inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                    active
                      ? "border-[#0056b3] bg-[#0056b3] text-white"
                      : "border-[#cbd5e1] bg-[#f4f6f9] text-[#334155] hover:bg-white"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Email List */}
          {filteredEmails.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#cbd5e1] bg-[#f4f6f9] p-5 text-center text-xs leading-relaxed text-[#475569] space-y-2">
              <p className="font-semibold text-[#0f172a]">
                Chưa có email nào trong mục này.
              </p>
              <p>
                Nhập mật khẩu hộp thư <code className="hp-mono font-bold text-[#0056b3]">{config.email}</code> ở khung trên rồi bấm <strong>⬇ Tải hộp thư INBOX</strong> để đồng bộ thư mới về máy.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredEmails.map((mail) => {
                const isOpen = expandedEmailId === mail.id;
                const timeStr = new Date(mail.receivedAt).toLocaleString("vi-VN", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <article
                    key={mail.id}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      mail.unread
                        ? "border-[#93c5fd] bg-[#f8fbff]"
                        : "border-[#e2e8f0] bg-white"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedEmailId(isOpen ? null : mail.id)}
                      className="flex min-h-[48px] w-full flex-col items-start text-left"
                    >
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              mail.category === "base_job"
                                ? "bg-[#0056b3] text-white"
                                : "bg-slate-200 text-slate-800"
                            }`}
                          >
                            {mail.category === "base_job" ? "Base.vn" : "Công việc"}
                          </span>
                          {mail.unread ? (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              Chưa đọc
                            </span>
                          ) : null}
                          <span className="text-xs font-bold text-[#334155]">{mail.fromName}</span>
                        </div>
                        <span className="hp-mono text-[11px] text-[#64748b]">{timeStr}</span>
                      </div>
                      <div className="mt-1 text-sm font-bold text-[#0f172a]">{mail.subject}</div>
                      {!isOpen ? (
                        <p className="mt-1 line-clamp-2 text-xs text-[#475569]">{mail.snippet}</p>
                      ) : null}
                    </button>

                    <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const draft = parseEmailToJobDraft({
                            from: mail.fromEmail || mail.fromName,
                            subject: mail.subject,
                            body: mail.body || mail.snippet,
                            date: mail.receivedAt,
                          });
                          setAiJobDraft(draft);
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0056b3] px-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#004494] active:scale-[0.98]"
                      >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                          <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>AI Lập việc</span>
                      </button>
                    </div>

                    {isOpen ? (
                      <div className="mt-3 space-y-3 border-t border-[#e2e8f0] pt-3">
                        <div className="text-[11px] text-[#475569]">
                          <div>
                            <strong>Từ:</strong> {mail.fromName} {mail.fromEmail ? `<${mail.fromEmail}>` : ""}
                          </div>
                          {mail.to ? (
                            <div>
                              <strong>Đến:</strong> {mail.to}
                            </div>
                          ) : null}
                        </div>
                        <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 text-xs leading-relaxed text-[#0f172a]">
                          {mail.body}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={() => setSheetEmail(mail)}
                            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-xs font-bold text-white hover:bg-[#004494]"
                          >
                            Gửi việc này sang Base.vn ↗
                          </button>
                          {mail.fromEmail ? (
                            <a
                              href={`mailto:${encodeURIComponent(mail.fromEmail)}?subject=${encodeURIComponent(`Re: ${mail.subject}`)}`}
                              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-4 text-xs font-bold text-[#0f172a] hover:bg-[#f4f6f9]"
                            >
                              Trả lời qua Email ↗
                            </a>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {sheetEmail ? (
        <BaseHubSheet
          open={Boolean(sheetEmail)}
          onClose={() => setSheetEmail(null)}
          defaultWorkflow="khac_phuc_su_co"
          contextSource="mail-imap"
          prefill={{
            customerName: sheetEmail.fromName,
            issueSummary: sheetEmail.subject,
            workDone: sheetEmail.snippet,
          }}
        />
      ) : null}

      <VoiceQuickReportSheet
        isOpen={Boolean(aiJobDraft)}
        onClose={() => setAiJobDraft(null)}
        initialDraft={aiJobDraft}
        sourceNote={
          aiJobDraft
            ? `Email-to-Job (${aiJobDraft.isFromBase ? "Base.vn" : aiJobDraft.sourceFrom}) · Gợi ý nhắc: ${aiJobDraft.suggestedReminderDate}`
            : undefined
        }
        onSavedLearnedCase={() =>
          setStatusBanner({
            tone: "ok",
            text: "Đã lưu ca thực chiến từ email vào Trí nhớ Kỹ sư Trưởng!",
          })
        }
      />
    </div>
  );
}
