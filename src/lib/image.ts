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
