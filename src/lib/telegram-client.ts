/**
 * Gửi nhanh báo cáo sang Telegram Bot API từ thiết bị (chỉ dùng Bot Token + Chat ID lưu cục bộ trong Dexie).
 *
 * - Tự chia đoạn <= 3900 ký tự theo ranh giới dòng.
 * - Gửi văn bản thuần (KHÔNG truyền `parse_mode`) để tránh lỗi ký tự đặc biệt (_, *, [, `).
 * - Khi offline hoặc chưa cấu hình Bot Token: trả thông báo rõ ràng + hỗ trợ mở bảng chia sẻ hệ thống
 *   (`@capacitor/share` trên APK / `navigator.share` trên Web).
 */
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { SETTING_KEYS, getDb, getSetting } from "@/lib/db";

export const TELEGRAM_CHUNK_LIMIT = 3900;

export interface TelegramConfig {
  botToken: string;
  chatId: string;
}

export interface SendTelegramOptions extends TelegramConfig {
  fetchImpl?: typeof fetch;
  isOnline?: boolean;
  timeoutMs?: number;
}

export type TelegramFailReason = "empty" | "offline" | "unconfigured" | "api_error" | "network";

export type TelegramSendResult =
  | {
      ok: true;
      chunksSent: number;
      message: string;
    }
  | {
      ok: false;
      reason: TelegramFailReason;
      message: string;
      canShareFallback: boolean;
      statusCode?: number;
    };

/**
 * Chia văn bản thành các đoạn có độ dài <= `maxLen` ký tự, ưu tiên cắt tại ranh giới dòng (`\n`).
 */
export function splitTelegramText(text: string, maxLen: number = TELEGRAM_CHUNK_LIMIT): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const limit = Math.max(100, Math.floor(maxLen));
  if (normalized.length <= limit) return [normalized];

  const lines = normalized.split("\n");
  const chunks: string[] = [];
  let current = "";

  const pushCurrent = () => {
    const trimmed = current.trimEnd();
    if (trimmed) chunks.push(trimmed);
    current = "";
  };

  for (const line of lines) {
    // Nếu bản thân 1 dòng dài hơn limit, cắt nhỏ theo khoảng trắng hoặc cắt cứng.
    if (line.length > limit) {
      if (current) pushCurrent();
      let rest = line;
      while (rest.length > limit) {
        let cut = rest.lastIndexOf(" ", limit);
        if (cut < Math.floor(limit * 0.5)) cut = limit;
        chunks.push(rest.slice(0, cut).trimEnd());
        rest = rest.slice(cut).trimStart();
      }
      current = rest;
      continue;
    }

    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length <= limit) {
      current = candidate;
    } else {
      pushCurrent();
      current = line;
    }
  }

  if (current) pushCurrent();
  return chunks;
}

/**
 * Gửi báo cáo dạng văn bản thuần tới Telegram Bot API.
 */
export async function sendTelegramReport(
  text: string,
  options: SendTelegramOptions,
): Promise<TelegramSendResult> {
  const chunks = splitTelegramText(text, TELEGRAM_CHUNK_LIMIT);
  if (chunks.length === 0) {
    return {
      ok: false,
      reason: "empty",
      message: "Chưa có nội dung báo cáo để gửi.",
      canShareFallback: false,
    };
  }

  const botToken = (options.botToken ?? "").trim();
  const chatId = (options.chatId ?? "").trim();

  if (!botToken || !chatId) {
    return {
      ok: false,
      reason: "unconfigured",
      message: "Chưa cấu hình Telegram Bot Token hoặc Chat ID trong Cài đặt thiết bị.",
      canShareFallback: true,
    };
  }

  const online =
    typeof options.isOnline === "boolean"
      ? options.isOnline
      : typeof navigator !== "undefined"
        ? navigator.onLine
        : true;

  if (!online) {
    return {
      ok: false,
      reason: "offline",
      message: "Thiết bị đang ngoại tuyến — không thể gửi trực tiếp Telegram API.",
      canShareFallback: true,
    };
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== "function") {
    return {
      ok: false,
      reason: "network",
      message: "Trình duyệt không hỗ trợ gửi yêu cầu mạng.",
      canShareFallback: true,
    };
  }

  const safeToken = botToken.replace(/[\s/?#]+/g, "");
  const url = `https://api.telegram.org/bot${safeToken}/sendMessage`;
  const timeoutMs = options.timeoutMs ?? 12_000;

  let sent = 0;
  for (const chunk of chunks) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer =
      controller && timeoutMs > 0
        ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
        : null;

    try {
      const res = await fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Không gửi parse_mode để văn bản thuần không bao giờ lỗi ký tự đặc biệt
        body: JSON.stringify({
          chat_id: chatId,
          text: chunk,
        }),
        signal: controller?.signal,
      });

      if (!res.ok) {
        let description = `HTTP ${res.status}`;
        try {
          const errJson = (await res.json()) as { description?: string };
          if (errJson?.description) description = errJson.description;
        } catch {
          /* bỏ qua nếu không phải JSON */
        }
        return {
          ok: false,
          reason: "api_error",
          statusCode: res.status,
          message: `Telegram từ chối gửi (${description}). Kiểm tra lại Bot Token / Chat ID.`,
          canShareFallback: true,
        };
      }
      sent += 1;
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      return {
        ok: false,
        reason: "network",
        message: isAbort
          ? "Kết nối Telegram quá thời gian — kiểm tra sóng 4G/Wi-Fi."
          : `Không kết nối được Telegram (${err instanceof Error ? err.message : "lỗi mạng"}).`,
        canShareFallback: true,
      };
    } finally {
      if (timer !== null) globalThis.clearTimeout(timer);
    }
  }

  return {
    ok: true,
    chunksSent: sent,
    message: sent > 1 ? `Đã gửi sang Telegram (${sent} đoạn)` : "Đã gửi sang Telegram",
  };
}

/** Đọc cấu hình Telegram cục bộ từ Dexie settings. */
export async function loadTelegramConfig(): Promise<TelegramConfig> {
  const db = getDb();
  const [botToken, chatId] = await Promise.all([
    getSetting<string>(db, SETTING_KEYS.telegramBotToken, ""),
    getSetting<string>(db, SETTING_KEYS.telegramChatId, ""),
  ]);
  return {
    botToken: typeof botToken === "string" ? botToken.trim() : "",
    chatId: typeof chatId === "string" ? chatId.trim() : "",
  };
}

export interface ShareFallbackResult {
  ok: boolean;
  method: "capacitor-share" | "web-share" | "clipboard" | "none";
  message: string;
}

/**
 * Phương án dự phòng khi offline hoặc chưa cấu hình Bot Token:
 * mở bảng chia sẻ hệ thống (`@capacitor/share` trên APK / `navigator.share` trên Web) để chọn Telegram/Zalo.
 */
export async function shareReportViaSystem(text: string, title = "Báo cáo Hopphat TechOps"): Promise<ShareFallbackResult> {
  const cleaned = text.trim();
  if (!cleaned) {
    return { ok: false, method: "none", message: "Chưa có nội dung để chia sẻ." };
  }

  if (typeof window !== "undefined") {
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({
          title,
          text: cleaned,
          dialogTitle: "Chia sẻ sang Telegram / Zalo",
        });
        return { ok: true, method: "capacitor-share", message: "Đã mở bảng chia sẻ hệ thống." };
      }
    } catch {
      /* tiếp tục thử web share / clipboard */
    }

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: cleaned });
        return { ok: true, method: "web-share", message: "Đã mở bảng chia sẻ trình duyệt." };
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return { ok: false, method: "web-share", message: "Đã huỷ chia sẻ." };
        }
      }
    }

    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(cleaned);
        return {
          ok: true,
          method: "clipboard",
          message: "Đã sao chép nội dung — dán trực tiếp vào Telegram/Zalo.",
        };
      } catch {
        /* fallback cuối */
      }
    }
  }

  return { ok: false, method: "none", message: "Không thể mở bảng chia sẻ trên thiết bị này." };
}

/**
 * Luồng 1 chạm cho các nút "Gửi Telegram":
 * 1) Nếu có Bot Token + Chat ID và đang online -> gửi thẳng qua Telegram Bot API.
 * 2) Nếu offline hoặc chưa cấu hình -> mở bảng chia sẻ hệ thống làm phương án dự phòng.
 */
export async function sendQuickTelegramOrShare(
  text: string,
  title = "Báo cáo kỹ thuật Hợp Phát",
): Promise<{ ok: boolean; via: "telegram" | "share" | "none"; message: string }> {
  const cfg = await loadTelegramConfig();
  const res = await sendTelegramReport(text, cfg);
  if (res.ok) {
    return { ok: true, via: "telegram", message: res.message };
  }

  if (res.reason === "unconfigured" || res.reason === "offline") {
    const shared = await shareReportViaSystem(text, title);
    if (shared.ok) {
      return {
        ok: true,
        via: "share",
        message: `${res.reason === "offline" ? "Đang ngoại tuyến" : "Chưa cài Bot Token"} — ${shared.message}`,
      };
    }
  }

  return { ok: false, via: "none", message: res.message };
}
