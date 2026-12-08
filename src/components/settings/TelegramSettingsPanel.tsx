"use client";

import { useEffect, useState } from "react";
import { SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";
import { sendTelegramReport } from "@/lib/telegram-client";
import { IconCheck, IconEye, IconEyeOff, IconLock, IconSend } from "@/components/ui/NativeIcons";

/**
 * Thẻ cài đặt "Gửi nhanh Telegram" trong /cai-dat.
 * Bot Token chỉ lưu cục bộ trong Dexie và KHÔNG bao giờ xuất vào tệp sao lưu công khai.
 */
export function TelegramSettingsPanel() {
  const [botToken, setBotToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const db = getDb();
      const [token, chat] = await Promise.all([
        getSetting<string>(db, SETTING_KEYS.telegramBotToken, ""),
        getSetting<string>(db, SETTING_KEYS.telegramChatId, ""),
      ]);
      if (!active) return;
      setBotToken(typeof token === "string" ? token : "");
      setChatId(typeof chat === "string" ? chat : "");
      setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const db = getDb();
      await Promise.all([
        setSetting(db, SETTING_KEYS.telegramBotToken, botToken.trim()),
        setSetting(db, SETTING_KEYS.telegramChatId, chatId.trim()),
      ]);
      setNotice({ kind: "ok", text: "Đã lưu cấu hình Telegram trên thiết bị." });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestSend() {
    setTesting(true);
    setNotice(null);
    try {
      const token = botToken.trim();
      const chat = chatId.trim();
      // Tự động lưu cấu hình hiện tại trước khi thử kết nối
      if (token || chat) {
        const db = getDb();
        await Promise.all([
          setSetting(db, SETTING_KEYS.telegramBotToken, token),
          setSetting(db, SETTING_KEYS.telegramChatId, chat),
        ]);
      }
      const stamp = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
      const res = await sendTelegramReport(
        `[Hopphat TechOps Pro] Kiểm tra kết nối Telegram thành công lúc ${stamp}.`,
        { botToken: token, chatId: chat, timeoutMs: 8_000 },
      );
      setNotice({ kind: res.ok ? "ok" : "error", text: res.message });
    } finally {
      setTesting(false);
    }
  }

  const configured = Boolean(botToken.trim() && chatId.trim());

  return (
    <section
      id="telegram-settings"
      aria-labelledby="telegram-settings-heading"
      className="hp-panel overflow-hidden scroll-mt-24"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--hp-border)] px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <IconSend size={18} className="text-[var(--hp-blue)]" />
            <h2 id="telegram-settings-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
              Gửi nhanh Telegram
            </h2>
          </div>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
            Gửi bản sao báo cáo hiện trường 1 chạm về Telegram cá nhân hoặc nhóm kỹ thuật.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
            configured
              ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
              : "bg-[var(--hp-subpanel)] text-[var(--hp-muted)]"
          }`}
        >
          {configured ? "Đã cấu hình" : "Chưa cài"}
        </span>
      </div>

      {!loaded ? (
        <div className="px-4 py-4 text-sm text-[var(--hp-muted)] sm:px-5">Đang đọc cấu hình Telegram…</div>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="divide-y divide-[var(--hp-border)]">
          <div className="space-y-3 px-4 py-4 sm:px-5">
            <div className="space-y-1">
              <label htmlFor="setting-telegram-token" className="block text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
                Bot Token
              </label>
              <div className="flex gap-2">
                <input
                  id="setting-telegram-token"
                  type={showToken ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  value={botToken}
                  onChange={(e) => {
                    setBotToken(e.target.value);
                    setNotice(null);
                  }}
                  placeholder="123456789:AAH..."
                  className="hp-mono min-h-[44px] flex-1 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)] focus:border-[var(--hp-blue)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  aria-label={showToken ? "Ẩn Bot Token" : "Hiện Bot Token"}
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)] transition-transform active:scale-[0.98]"
                >
                  {showToken ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="setting-telegram-chat-id" className="block text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
                Chat ID
              </label>
              <input
                id="setting-telegram-chat-id"
                type="text"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                value={chatId}
                onChange={(e) => {
                  setChatId(e.target.value);
                  setNotice(null);
                }}
                placeholder="Ví dụ: 512345678 hoặc -1001234567890"
                className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)] focus:border-[var(--hp-blue)] focus:outline-none"
              />
            </div>

            <div className="flex items-start gap-2 rounded-xl bg-[var(--hp-subpanel)] px-3 py-2 text-xs text-[var(--hp-muted)]">
              <IconLock size={15} className="mt-0.5 text-[var(--hp-blue)]" />
              <span>Bot Token chỉ lưu cục bộ trên máy này và không xuất vào tệp sao lưu JSON/QR.</span>
            </div>

            {notice ? (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                  notice.kind === "ok"
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                    : "border-red-500/35 bg-red-500/10 text-red-800 dark:text-red-200"
                }`}
              >
                {notice.kind === "ok" ? <IconCheck size={15} /> : null}
                <span>{notice.text}</span>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-[var(--hp-subpanel)]/60 px-4 py-3 sm:px-5">
            <button
              type="submit"
              id="btn-save-telegram"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-xs font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98] disabled:opacity-60"
            >
              {saving ? "Đang lưu…" : "Lưu cấu hình"}
            </button>
            <button
              type="button"
              id="btn-test-telegram"
              disabled={testing}
              onClick={() => void handleTestSend()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-4 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
            >
              <IconSend size={15} />
              <span>{testing ? "Đang gửi thử…" : "Gửi tin thử Telegram"}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
