"use client";

/**
 * Xuất file PDF tương thích hoàn hảo cả Android APK (Capacitor) lẫn trình duyệt Web:
 * - Trên Android APK (Capacitor native):
 *     1) KHÔNG dùng blob: URL download (vì WebView Android chặn tải blob:).
 *     2) Chuyển PDF Blob → base64 thuần và ghi trực tiếp vào Directory.Documents
 *        theo đường dẫn: "HopPhatTechOps/<ma_may>_<ngay_gio>.pdf".
 *     3) Gọi callback `onSaved` để hiện Toast ghi rõ đường dẫn file vừa lưu, rồi
 *        tự động mở hộp thoại chia sẻ Android (@capacitor/share) để gửi Zalo hoặc mở xem PDF.
 * - Trên trình duyệt Web / Desktop PWA:
 *     Tải xuống trực tiếp bằng tên file `<ma_may>_<ngay_gio>.pdf`.
 */
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

export const HOPPHAT_PDF_FOLDER = "HopPhatTechOps";

export interface PdfExportOptions {
  modelCode: string;
  title: string;
  subtitle?: string;
  now?: Date;
  /** Callback chạy ngay sau khi ghi xong file trên máy (trước khi mở hộp thoại Chia sẻ) để hiện Toast. */
  onSaved?: (info: PdfExportResult) => void;
}

export interface PdfExportResult {
  mode: "native" | "web";
  fileName: string;
  /** Đường dẫn tương đối trong Directory.Documents, vd: "HopPhatTechOps/LQ4_20261128_210530.pdf" */
  relativePath: string;
  /** Đường dẫn hiển thị thân thiện cho kỹ sư, vd: "Documents/HopPhatTechOps/LQ4_20261128_210530.pdf" */
  displayPath: string;
  /** URI gốc trên Android (file://...) dùng để mở lại hộp thoại Chia sẻ */
  uri: string | null;
  sizeKb: number;
  shared: boolean;
  shareWarning?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Chuẩn hoá mã máy để làm tên file an toàn trên Android/Windows/macOS. */
export function sanitizeMachineCodeForFile(modelCode: string): string {
  const normalized = modelCode
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "MAY";
}

/** Định dạng ngày_giờ chuẩn YYYYMMDD_HHmmss để không trùng file khi xuất nhiều biên bản cùng ngày. */
export function formatDateTimeStamp(date: Date = new Date()): string {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}_${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
}

/** Tạo đúng đường dẫn: "HopPhatTechOps/<ma_may>_<ngay_gio>.pdf". */
export function buildHopphatPdfRelativePath(modelCode: string, now: Date = new Date()): {
  fileName: string;
  relativePath: string;
  displayPath: string;
} {
  const safeCode = sanitizeMachineCodeForFile(modelCode);
  const stamp = formatDateTimeStamp(now);
  const fileName = `${safeCode}_${stamp}.pdf`;
  const relativePath = `${HOPPHAT_PDF_FOLDER}/${fileName}`;
  const displayPath = `Documents/${relativePath}`;
  return { fileName, relativePath, displayPath };
}

/** Chuyển Blob (nhị phân PDF) sang chuỗi base64 thuần (không kèm tiền tố data:application/pdf;base64,). */
export async function blobToPureBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const chunks: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < buf.length; i += step) {
    chunks.push(String.fromCharCode(...buf.subarray(i, i + step)));
  }
  return btoa(chunks.join(""));
}

export async function reshareSavedPdf(uri: string, title: string, text?: string): Promise<{ ok: boolean; warning?: string }> {
  try {
    await Share.share({
      title,
      text: text || title,
      files: [uri],
      dialogTitle: "Chia sẻ qua Zalo hoặc mở xem PDF",
    });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/cancel/i.test(msg)) {
      return { ok: false };
    }
    return { ok: false, warning: msg };
  }
}

export async function exportPdfFile(blob: Blob, options: PdfExportOptions): Promise<PdfExportResult> {
  const { fileName, relativePath, displayPath } = buildHopphatPdfRelativePath(options.modelCode, options.now);
  const sizeKb = Math.max(1, Math.round(blob.size / 1024));

  // 1. ANDROID / iOS NATIVE (Capacitor APK): Ghi file thật vào Documents & mở Share Sheet
  if (Capacitor.isNativePlatform()) {
    const base64Data = await blobToPureBase64(blob);

    // Kiểm tra quyền bộ nhớ trên Android 7–10 (Android 11+ tự cho phép ghi thư mục riêng trong Documents)
    try {
      const perm = await Filesystem.checkPermissions();
      if (perm.publicStorage !== "granted") {
        await Filesystem.requestPermissions();
      }
    } catch {
      // Android 11+ không bắt buộc cấp quyền publicStorage khi tạo file mới trong Directory.Documents
    }

    const written = await Filesystem.writeFile({
      path: relativePath,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });

    const savedInfo: PdfExportResult = {
      mode: "native",
      fileName,
      relativePath,
      displayPath,
      uri: written.uri,
      sizeKb,
      shared: false,
    };

    // Hiển thị Toast đường dẫn file ngay trước khi mở hộp thoại Chia sẻ Android
    options.onSaved?.(savedInfo);

    const shareText = options.subtitle
      ? `${options.title} — ${options.subtitle}\nĐã lưu tại: ${displayPath}`
      : `${options.title}\nĐã lưu tại: ${displayPath}`;

    const shareOutcome = await reshareSavedPdf(written.uri, fileName, shareText);
    return {
      ...savedInfo,
      shared: shareOutcome.ok,
      shareWarning: shareOutcome.warning,
    };
  }

  // 2. WEB BROWSER / DESKTOP PWA: Tải file trực tiếp
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  const webInfo: PdfExportResult = {
    mode: "web",
    fileName,
    relativePath,
    displayPath: fileName,
    uri: null,
    sizeKb,
    shared: false,
  };
  options.onSaved?.(webInfo);
  return webInfo;
}
