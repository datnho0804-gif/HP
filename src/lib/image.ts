/** Thu nhỏ ảnh chụp trước khi gửi /api/ai/vision (giảm dung lượng 4G/3G ngoài hiện trường). Chỉ chạy phía trình duyệt. */
import type { VisionMediaType } from "@/types/contracts";
import { blobToBase64 } from "./api/client";

export const DEFAULT_MAX_SIDE = 1600;

export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function resizeImageForVision(
  file: Blob,
  opts: { maxSide?: number; quality?: number } = {},
): Promise<{ imageBase64: string; mediaType: VisionMediaType; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height, opts.maxSide ?? DEFAULT_MAX_SIDE);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ canvas 2D.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Không nén được ảnh."))), "image/jpeg", opts.quality ?? 0.85),
  );
  const { imageBase64 } = await blobToBase64(blob);
  return { imageBase64, mediaType: "image/jpeg", width, height };
}

/** Giới hạn ảnh của /api/ai/vision (sau giải mã base64). */
export const VISION_MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const VISION_RAW_TYPES: readonly VisionMediaType[] = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Số byte thật của chuỗi base64 (không tiền tố data:). */
export function base64ByteLength(b64: string): number {
  const clean = b64.replace(/\s+/g, "");
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - pad);
}

export interface PreparedVisionImage {
  imageBase64: string;
  mediaType: VisionMediaType;
  /** Dung lượng tệp gốc chụp từ điện thoại */
  originalBytes: number;
  /** Dung lượng gửi đi sau khi nén */
  bytes: number;
  width: number | null;
  height: number | null;
  resized: boolean;
}

/**
 * Chuẩn bị ảnh cho AI Vision: thu nhỏ cạnh dài ≤ 1600 px, nén JPEG (ảnh điện thoại 4–12 MB → vài trăm KB,
 * gửi nhanh qua 4G và không vượt giới hạn 5 MB). Trình duyệt không giải mã được (vd. HEIC) ⇒ gửi ảnh gốc
 * nếu đúng định dạng và đủ nhỏ, ngược lại báo lỗi dễ hiểu.
 */
export async function prepareVisionImage(file: Blob, opts: { maxSide?: number; quality?: number } = {}): Promise<PreparedVisionImage> {
  const originalBytes = file.size;
  try {
    const r = await resizeImageForVision(file, opts);
    return { ...r, originalBytes, bytes: base64ByteLength(r.imageBase64), resized: true };
  } catch {
    if (!VISION_RAW_TYPES.includes(file.type as VisionMediaType)) {
      throw new Error("Không đọc được định dạng ảnh này (có thể là HEIC). Hãy chụp lại hoặc chọn ảnh JPG / PNG.");
    }
    if (originalBytes > VISION_MAX_IMAGE_BYTES) {
      throw new Error("Ảnh vượt 5 MB và không nén được trên thiết bị này — hãy chụp lại ở độ phân giải thấp hơn.");
    }
    const raw = await blobToBase64(file);
    return { ...raw, originalBytes, bytes: base64ByteLength(raw.imageBase64), width: null, height: null, resized: false };
  }
}
