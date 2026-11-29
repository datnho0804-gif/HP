"use client";

/**
 * Lưu tệp văn bản (JSON sao lưu, Sổ tay tự học…) cho cả 2 đích:
 * - APK Android (Capacitor): WebView chặn tải `blob:` ⇒ ghi thẳng vào Documents/HopPhatTechOps/<tên tệp>
 *   rồi mở hộp thoại Chia sẻ (gửi Zalo, Google Drive, email…).
 * - Trình duyệt / PWA: tải xuống thư mục Tải xuống (Downloads) của trình duyệt.
 */
import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { HOPPHAT_PDF_FOLDER } from "@/lib/native-pdf-export";

export interface SavedTextFile {
  mode: "native" | "web";
  fileName: string;
  /** Nơi lưu, hiển thị cho kỹ sư */
  displayPath: string;
  shared: boolean;
}

export async function saveTextFile(fileName: string, text: string, mime = "application/json"): Promise<SavedTextFile> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await Filesystem.checkPermissions();
      if (perm.publicStorage !== "granted") await Filesystem.requestPermissions();
    } catch {
      // Android 11+ ghi thư mục riêng trong Documents không cần quyền
    }
    const written = await Filesystem.writeFile({
      path: `${HOPPHAT_PDF_FOLDER}/${fileName}`,
      data: text,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    let shared = false;
    try {
      await Share.share({ title: fileName, files: [written.uri], dialogTitle: "Gửi tệp sao lưu (Zalo, Drive, email…)" });
      shared = true;
    } catch {
      shared = false;
    }
    return { mode: "native", fileName, displayPath: `Documents/${HOPPHAT_PDF_FOLDER}/${fileName}`, shared };
  }

  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { mode: "web", fileName, displayPath: `thư mục Tải xuống (Downloads) của trình duyệt — ${fileName}`, shared: false };
}
