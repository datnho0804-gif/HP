"use client";

/**
 * Thao tác "Sao chép & Mở Base" (#030): sao chép văn bản → mở trang Base → lưu vào lịch sử Gần đây.
 * Không cần mạng để sao chép & lưu; chỉ bước mở trang Base cần mạng (trình duyệt tự báo nếu offline).
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { getDb, newId } from "@/lib/db";
import { BASE_COPY_HISTORY_LIMIT } from "@/lib/base-integration";
import type { BaseCopySource, BaseLink } from "@/types/contracts";

/** Sao chép vào clipboard; trình duyệt chặn Clipboard API ⇒ dùng ô ẩn + execCommand. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // rơi xuống cách dự phòng
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface BrowserPlugin {
  open(options: { url: string }): Promise<void>;
}
let browserPlugin: BrowserPlugin | null = null;

/**
 * Mở trang Base. APK có plugin `@capacitor/browser` (Antigravity cài ở bản APK kế) ⇒ Chrome Custom Tab, giữ đăng nhập.
 * Chưa có plugin / bản web ⇒ `window.open` (Capacitor chuyển link ngoài sang trình duyệt hệ thống).
 */
export async function openBaseUrl(url: string): Promise<void> {
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Browser")) {
    browserPlugin ??= registerPlugin<BrowserPlugin>("Browser");
    try {
      await browserPlugin.open({ url });
      return;
    } catch {
      // rơi xuống window.open
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Lưu 1 bản sao chép, chỉ giữ `BASE_COPY_HISTORY_LIMIT` bản mới nhất. */
export async function saveBaseCopy(entry: {
  link: Pick<BaseLink, "key" | "label">;
  source: BaseCopySource;
  title: string;
  text: string;
}): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.baseCopies.put({
    id: newId(),
    linkKey: entry.link.key,
    linkLabel: entry.link.label,
    source: entry.source,
    title: entry.title.trim() || entry.link.label,
    text: entry.text,
    createdAt: now,
    updatedAt: now,
  });
  const extra = await db.baseCopies.orderBy("createdAt").reverse().offset(BASE_COPY_HISTORY_LIMIT).primaryKeys();
  if (extra.length) await db.baseCopies.bulkDelete(extra);
}

export interface CopyAndOpenResult {
  copied: boolean;
  /** null ⇒ luồng chưa có URL (chưa cài tiền tố) nên chỉ sao chép */
  openedUrl: string | null;
}

/** Sao chép văn bản, lưu lịch sử, rồi mở Base nếu đã có URL. */
export async function copyAndOpenBase(params: {
  link: Pick<BaseLink, "key" | "label">;
  url: string | null;
  text: string;
  source: BaseCopySource;
  title: string;
}): Promise<CopyAndOpenResult> {
  const copied = await copyText(params.text);
  try {
    await saveBaseCopy({ link: params.link, source: params.source, title: params.title, text: params.text });
  } catch {
    // Lịch sử là tiện ích phụ — lỗi lưu không chặn việc mở Base
  }
  if (params.url) await openBaseUrl(params.url);
  return { copied, openedUrl: params.url };
}
