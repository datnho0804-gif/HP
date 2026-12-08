"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import { SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";
import { saveMorningBriefingOffline, type MorningBriefingRecord } from "@/lib/base-integration";
import {
  DEFAULT_HOPPHAT_MAIL_CONFIG,
  buildLocalBriefingFromEmails,
  parseRawImapMessage,
  resolveImapUsername,
  type HopphatMailConfig,
  type ParsedImapEmail,
  type RawImapMessage,
} from "@/lib/imap-parser";

export type MailTransportMode = "native-android" | "web-api" | "static-web";

interface HopphatImapNativePlugin {
  testConnection(opts: {
    host: string;
    port: number;
    email: string;
    username?: string;
    password: string;
    mailbox?: string;
    imapPathPrefix?: string;
  }): Promise<{
    ok: boolean;
    host: string;
    port: number;
    mailbox: string;
    totalMessages: number;
    unseenCount: number;
    serverBanner: string;
  }>;
  fetchInbox(opts: {
    host: string;
    port: number;
    email: string;
    username?: string;
    password: string;
    mailbox?: string;
    imapPathPrefix?: string;
    unseenOnly?: boolean;
    limit?: number;
  }): Promise<{
    ok: boolean;
    host: string;
    port: number;
    mailbox: string;
    totalMessages: number;
    unseenCount: number;
    messages: RawImapMessage[];
  }>;
}

const HopphatImapNative = registerPlugin<HopphatImapNativePlugin>("HopphatImap");

const LOCAL_MAIL_CONFIG_KEY = "hp_mail_imap_config_v1";

export function loadLocalMailConfigSync(): HopphatMailConfig {
  if (typeof window === "undefined") return { ...DEFAULT_HOPPHAT_MAIL_CONFIG };
  try {
    const raw = window.localStorage.getItem(LOCAL_MAIL_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_HOPPHAT_MAIL_CONFIG };
    const p = JSON.parse(raw) as Partial<HopphatMailConfig>;
    const email = typeof p.email === "string" && p.email.trim() ? p.email.trim() : DEFAULT_HOPPHAT_MAIL_CONFIG.email;
    return {
      email,
      username: typeof p.username === "string" && p.username.trim() ? p.username.trim() : email,
      imapHost: typeof p.imapHost === "string" && p.imapHost.trim() ? p.imapHost.trim() : DEFAULT_HOPPHAT_MAIL_CONFIG.imapHost,
      imapPort: Number(p.imapPort) || DEFAULT_HOPPHAT_MAIL_CONFIG.imapPort,
      imapTls: p.imapTls ?? true,
      imapPathPrefix: typeof p.imapPathPrefix === "string" ? p.imapPathPrefix.trim() : "",
      smtpHost: typeof p.smtpHost === "string" && p.smtpHost.trim() ? p.smtpHost.trim() : DEFAULT_HOPPHAT_MAIL_CONFIG.smtpHost,
      smtpPort: Number(p.smtpPort) || DEFAULT_HOPPHAT_MAIL_CONFIG.smtpPort,
      smtpTls: p.smtpTls ?? true,
      mailbox: typeof p.mailbox === "string" && p.mailbox.trim() ? p.mailbox.trim() : "INBOX",
      webmailUrl:
        typeof p.webmailUrl === "string" && p.webmailUrl.trim() ? p.webmailUrl.trim() : DEFAULT_HOPPHAT_MAIL_CONFIG.webmailUrl,
    };
  } catch {
    return { ...DEFAULT_HOPPHAT_MAIL_CONFIG };
  }
}

export async function loadMailConfigAndPassword(): Promise<{ config: HopphatMailConfig; password: string }> {
  let config = loadLocalMailConfigSync();
  let password = "";
  if (typeof indexedDB !== "undefined") {
    try {
      const db = getDb();
      const [savedCfg, savedPass] = await Promise.all([
        getSetting<Partial<HopphatMailConfig> | null>(db, SETTING_KEYS.mailImapConfig, null),
        getSetting<string>(db, SETTING_KEYS.mailImapPassword, ""),
      ]);
      if (savedCfg && typeof savedCfg === "object") {
        const email = (savedCfg.email || config.email || DEFAULT_HOPPHAT_MAIL_CONFIG.email).trim();
        config = {
          ...config,
          ...savedCfg,
          email,
          username: (savedCfg.username || config.username || email).trim(),
          imapHost: (savedCfg.imapHost || config.imapHost || DEFAULT_HOPPHAT_MAIL_CONFIG.imapHost).trim(),
          imapPort: Number(savedCfg.imapPort) || DEFAULT_HOPPHAT_MAIL_CONFIG.imapPort,
          imapPathPrefix: typeof savedCfg.imapPathPrefix === "string" ? savedCfg.imapPathPrefix.trim() : (config.imapPathPrefix || ""),
          smtpHost: (savedCfg.smtpHost || config.smtpHost || DEFAULT_HOPPHAT_MAIL_CONFIG.smtpHost).trim(),
          smtpPort: Number(savedCfg.smtpPort) || DEFAULT_HOPPHAT_MAIL_CONFIG.smtpPort,
          mailbox: (savedCfg.mailbox || config.mailbox || "INBOX").trim(),
        };
      }
      if (typeof savedPass === "string") password = savedPass;
    } catch {
      // ignore IndexedDB errors
    }
  }
  return { config, password };
}

export async function saveMailConfigAndPassword(config: HopphatMailConfig, password: string): Promise<void> {
  const email = config.email.trim() || DEFAULT_HOPPHAT_MAIL_CONFIG.email;
  const clean: HopphatMailConfig = {
    ...DEFAULT_HOPPHAT_MAIL_CONFIG,
    ...config,
    email,
    username: resolveImapUsername({ email, username: config.username }),
    imapHost: config.imapHost.trim() || DEFAULT_HOPPHAT_MAIL_CONFIG.imapHost,
    imapPort: Number(config.imapPort) || 993,
    imapPathPrefix: (config.imapPathPrefix || "").trim(),
    smtpHost: config.smtpHost.trim() || DEFAULT_HOPPHAT_MAIL_CONFIG.smtpHost,
    smtpPort: Number(config.smtpPort) || 465,
    mailbox: config.mailbox.trim() || "INBOX",
    webmailUrl: config.webmailUrl.trim() || DEFAULT_HOPPHAT_MAIL_CONFIG.webmailUrl,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LOCAL_MAIL_CONFIG_KEY, JSON.stringify(clean));
    } catch {
      // ignore
    }
  }
  if (typeof indexedDB !== "undefined") {
    const db = getDb();
    await Promise.all([
      setSetting(db, SETTING_KEYS.mailImapConfig, clean),
      setSetting(db, SETTING_KEYS.mailImapPassword, password),
    ]);
  }
}

export async function clearStoredMailPassword(): Promise<void> {
  if (typeof indexedDB !== "undefined") {
    await setSetting(getDb(), SETTING_KEYS.mailImapPassword, "");
  }
}

export async function resolveMailTransport(): Promise<{ mode: MailTransportMode; apiEndpoint: string }> {
  if (Capacitor.isNativePlatform()) {
    return { mode: "native-android", apiEndpoint: "" };
  }
  let apiBaseUrl = "";
  if (typeof indexedDB !== "undefined") {
    try {
      const val = await getSetting<string>(getDb(), SETTING_KEYS.apiBaseUrl, "");
      if (typeof val === "string") apiBaseUrl = val.trim().replace(/\/+$/, "");
    } catch {
      // ignore
    }
  }
  const isStaticPages =
    process.env.NEXT_PUBLIC_BUILD_TARGET === "pages" || process.env.NEXT_PUBLIC_BUILD_TARGET === "capacitor";
  if (apiBaseUrl) {
    return { mode: "web-api", apiEndpoint: `${apiBaseUrl}/api/mail/imap` };
  }
  if (!isStaticPages) {
    return { mode: "web-api", apiEndpoint: "/api/mail/imap" };
  }
  return { mode: "static-web", apiEndpoint: "" };
}

export interface MailTestResponse {
  ok: boolean;
  totalMessages?: number;
  unseenCount?: number;
  serverBanner?: string;
  mode: MailTransportMode;
  error?: string;
}

export async function testHopphatImap(config: HopphatMailConfig, password: string): Promise<MailTestResponse> {
  const { mode, apiEndpoint } = await resolveMailTransport();
  if (!password.trim()) {
    return { ok: false, mode, error: "Vui lòng nhập mật khẩu hộp thư của bạn trước khi kiểm tra." };
  }

  const loginUser = resolveImapUsername(config);
  const imapPathPrefix = (config.imapPathPrefix || "").trim();

  if (mode === "native-android") {
    try {
      const res = await HopphatImapNative.testConnection({
        host: config.imapHost,
        port: config.imapPort,
        email: config.email,
        username: loginUser,
        password,
        mailbox: config.mailbox,
        imapPathPrefix,
      });
      return {
        ok: true,
        mode,
        totalMessages: res.totalMessages,
        unseenCount: res.unseenCount,
        serverBanner: res.serverBanner,
      };
    } catch (err) {
      return {
        ok: false,
        mode,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (mode === "web-api" && apiEndpoint) {
    try {
      const resp = await fetch(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test",
          host: config.imapHost,
          port: config.imapPort,
          email: config.email,
          username: loginUser,
          password,
          mailbox: config.mailbox,
          imapPathPrefix,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        totalMessages?: number;
        unseenCount?: number;
        serverBanner?: string;
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        return { ok: false, mode, error: json.error || `Lỗi máy chủ (${resp.status}).` };
      }
      return {
        ok: true,
        mode,
        totalMessages: json.totalMessages,
        unseenCount: json.unseenCount,
        serverBanner: json.serverBanner,
      };
    } catch (err) {
      return {
        ok: false,
        mode,
        error: err instanceof Error ? err.message : "Không thể kết nối tới API kiểm tra IMAP.",
      };
    }
  }

  return {
    ok: false,
    mode,
    error:
      "Bản Web tĩnh trên GitHub Pages không thể mở trực tiếp cổng TCP 993 từ trình duyệt. Hãy dùng bản Android APK (kết nối IMAP trực tiếp không qua máy chủ trung gian), cấu hình API Base URL (Vercel) trong Cài đặt, hoặc mở Webmail Hợp Phát bên dưới.",
  };
}

export interface MailSyncResponse {
  ok: boolean;
  emails: ParsedImapEmail[];
  totalMessages?: number;
  unseenCount?: number;
  syncedAt?: string;
  mode: MailTransportMode;
  error?: string;
}

export async function syncHopphatInbox(
  config: HopphatMailConfig,
  password: string,
  options?: { unseenOnly?: boolean; limit?: number },
): Promise<MailSyncResponse> {
  const { mode, apiEndpoint } = await resolveMailTransport();
  if (!password.trim()) {
    return { ok: false, emails: [], mode, error: "Vui lòng nhập mật khẩu hộp thư IMAP trước khi tải thư." };
  }

  const limit = Math.min(50, Math.max(1, options?.limit ?? 25));
  const unseenOnly = Boolean(options?.unseenOnly);
  const loginUser = resolveImapUsername(config);
  const imapPathPrefix = (config.imapPathPrefix || "").trim();

  if (mode === "native-android") {
    try {
      const res = await HopphatImapNative.fetchInbox({
        host: config.imapHost,
        port: config.imapPort,
        email: config.email,
        username: loginUser,
        password,
        mailbox: config.mailbox,
        imapPathPrefix,
        unseenOnly,
        limit,
      });
      const syncedAt = new Date().toISOString();
      const parsed = (res.messages || []).map((raw) => parseRawImapMessage(raw, config.email, res.mailbox || config.mailbox, syncedAt));
      await saveCachedEmails(parsed);
      return {
        ok: true,
        mode,
        emails: parsed,
        totalMessages: res.totalMessages,
        unseenCount: res.unseenCount,
        syncedAt,
      };
    } catch (err) {
      return {
        ok: false,
        emails: [],
        mode,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (mode === "web-api" && apiEndpoint) {
    try {
      const resp = await fetch(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "fetch",
          host: config.imapHost,
          port: config.imapPort,
          email: config.email,
          username: loginUser,
          password,
          mailbox: config.mailbox,
          imapPathPrefix,
          unseenOnly,
          limit,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        emails?: ParsedImapEmail[];
        totalMessages?: number;
        unseenCount?: number;
        syncedAt?: string;
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        return { ok: false, emails: [], mode, error: json.error || `Lỗi tải hộp thư (${resp.status}).` };
      }
      const list = json.emails || [];
      await saveCachedEmails(list);
      return {
        ok: true,
        mode,
        emails: list,
        totalMessages: json.totalMessages,
        unseenCount: json.unseenCount,
        syncedAt: json.syncedAt || new Date().toISOString(),
      };
    } catch (err) {
      return {
        ok: false,
        emails: [],
        mode,
        error: err instanceof Error ? err.message : "Không thể kết nối API đồng bộ IMAP.",
      };
    }
  }

  return {
    ok: false,
    emails: [],
    mode,
    error:
      "Trình duyệt trên GitHub Pages không thể mở trực tiếp socket IMAP 993. Vui lòng dùng Android APK để đồng bộ IMAP trực tiếp từ điện thoại, hoặc mở Webmail Hợp Phát 1 chạm bên dưới.",
  };
}

export async function saveCachedEmails(emails: ParsedImapEmail[]): Promise<void> {
  if (typeof indexedDB === "undefined" || emails.length === 0) return;
  try {
    await getDb().cachedEmails.bulkPut(emails);
  } catch {
    // ignore
  }
}

export async function loadCachedEmails(accountEmail?: string): Promise<ParsedImapEmail[]> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const all = await getDb().cachedEmails.orderBy("receivedAt").reverse().limit(60).toArray();
    if (accountEmail) {
      const target = accountEmail.trim().toLowerCase();
      return all.filter((e) => e.accountEmail === target);
    }
    return all;
  } catch {
    return [];
  }
}

export async function clearCachedEmails(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    await getDb().cachedEmails.clear();
  } catch {
    // ignore
  }
}

export async function generateAndSaveMorningBriefingFromEmails(
  emails: readonly ParsedImapEmail[],
): Promise<MorningBriefingRecord> {
  const briefing = buildLocalBriefingFromEmails(emails, new Date());
  await saveMorningBriefingOffline(briefing);
  return briefing;
}
