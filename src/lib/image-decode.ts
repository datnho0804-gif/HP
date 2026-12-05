/**
 * Giải mã ảnh mọi định dạng cho các tính năng phân tích ảnh (AI Vision, đính kèm ảnh DeepSeek).
 * Chỉ chạy phía trình duyệt, KHÔNG cần mạng (bản APK offline vẫn đọc được).
 *
 * Thứ tự thử:
 *  1. `createImageBitmap` — JPEG, PNG, WebP, GIF, BMP, ICO, AVIF (theo trình duyệt).
 *  2. Thẻ `<img>` — SVG, và HEIC/HEIF trên Safari/iOS.
 *  3. HEIC/HEIF (ảnh iPhone, Samsung "Ảnh hiệu suất cao") — giải mã bằng libheif WebAssembly (`heic-to`, tải lười).
 *  4. TIFF (máy scan, camera công nghiệp) — `utif2` (tải lười).
 */

export type SniffedImageFormat =
  | "jpeg"
  | "png"
  | "gif"
  | "webp"
  | "bmp"
  | "ico"
  | "avif"
  | "heic"
  | "tiff"
  | "svg"
  | "unknown";

/** Đuôi tệp ảnh được nhận (để chọn tệp có MIME trống / application/octet-stream trên Android). */
export const IMAGE_FILE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".jfif",
  ".png",
  ".gif",
  ".webp",
  ".bmp",
  ".ico",
  ".avif",
  ".heic",
  ".heif",
  ".hif",
  ".tif",
  ".tiff",
  ".svg",
] as const;

/** Giá trị `accept` cho `<input type="file">` của mọi ô chọn ảnh phân tích. */
export const IMAGE_INPUT_ACCEPT = [
  "image/*",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
  "image/avif",
  "image/tiff",
  ...IMAGE_FILE_EXTENSIONS,
].join(",");

const HEIF_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "hevm", "hevs", "mif1", "msf1", "mif2"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

function ascii(bytes: Uint8Array, start: number, len: number): string {
  let s = "";
  for (let i = start; i < start + len && i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]!);
  return s;
}

/** Nhận diện định dạng theo chữ ký byte đầu tệp (không tin MIME/đuôi tệp). */
export function sniffImageFormat(bytes: Uint8Array): SniffedImageFormat {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 3) === "PNG") return "png";
  if (ascii(b, 0, 4) === "GIF8") return "gif";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  if (ascii(b, 0, 2) === "BM") return "bmp";
  if (b.length >= 4 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return "ico";
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a)) {
    return "tiff";
  }
  if (ascii(b, 4, 4) === "ftyp") {
    const boxSize = ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
    const brands: string[] = [ascii(b, 8, 4)];
    for (let off = 16; off + 4 <= Math.min(boxSize, b.length); off += 4) brands.push(ascii(b, off, 4));
    if (brands.some((x) => AVIF_BRANDS.has(x))) return "avif";
    if (brands.some((x) => HEIF_BRANDS.has(x))) return "heic";
  }
  const head = ascii(b, 0, Math.min(b.length, 256)).trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "svg";
  return "unknown";
}

/** Tệp có phải ảnh không (MIME `image/*`, hoặc MIME trống / octet-stream nhưng đuôi là ảnh). */
export function isLikelyImageFile(file: { type: string; name?: string }): boolean {
  if (file.type.startsWith("image/")) return true;
  const name = (file.name ?? "").toLowerCase();
  const extOk = IMAGE_FILE_EXTENSIONS.some((ext) => name.endsWith(ext));
  if (extOk) return true;
  return file.type === "" || file.type === "application/octet-stream";
}

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  format: SniffedImageFormat;
  close: () => void;
}

async function readHead(blob: Blob, n = 512): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(0, n).arrayBuffer());
}

async function tryBitmap(blob: Blob, format: SniffedImageFormat): Promise<DecodedImage | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
    return { source: bmp, width: bmp.width, height: bmp.height, format, close: () => bmp.close() };
  } catch {
    return null;
  }
}

async function tryImgElement(blob: Blob, format: SniffedImageFormat): Promise<DecodedImage | null> {
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") return null;
  const url = URL.createObjectURL(format === "svg" && !blob.type ? new Blob([blob], { type: "image/svg+xml" }) : blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = "async";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("img decode failed"));
      el.src = url;
    });
    const width = img.naturalWidth || (format === "svg" ? 1024 : 0);
    const height = img.naturalHeight || (format === "svg" ? 768 : 0);
    if (!width || !height) {
      URL.revokeObjectURL(url);
      return null;
    }
    return { source: img, width, height, format, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

async function decodeHeic(blob: Blob): Promise<DecodedImage> {
  const { heicTo } = await import("heic-to/next");
  const bmp = await heicTo({ blob, type: "bitmap" });
  return { source: bmp, width: bmp.width, height: bmp.height, format: "heic", close: () => bmp.close() };
}

async function decodeTiff(blob: Blob): Promise<DecodedImage> {
  const mod = await import("utif2");
  const UTIF = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
  const buf = await blob.arrayBuffer();
  const ifds = UTIF.decode(buf);
  if (ifds.length === 0) throw new Error("TIFF rỗng.");
  // Chọn trang có diện tích lớn nhất (bỏ qua ảnh thumbnail nhúng).
  let best = ifds[0]!;
  let bestArea = 0;
  for (const ifd of ifds) {
    const w = Number((ifd.t256 as number[] | undefined)?.[0] ?? 0);
    const h = Number((ifd.t257 as number[] | undefined)?.[0] ?? 0);
    if (w * h > bestArea) {
      best = ifd;
      bestArea = w * h;
    }
  }
  UTIF.decodeImage(buf, best);
  const rgba = UTIF.toRGBA8(best);
  const canvas = document.createElement("canvas");
  canvas.width = best.width;
  canvas.height = best.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ canvas 2D.");
  ctx.putImageData(new ImageData(Uint8ClampedArray.from(rgba), best.width, best.height), 0, 0);
  return { source: canvas, width: best.width, height: best.height, format: "tiff", close: () => undefined };
}

export const UNSUPPORTED_IMAGE_MESSAGE =
  "Không đọc được tệp ảnh này. Hỗ trợ: JPG, PNG, WebP, GIF, BMP, AVIF, HEIC/HEIF (iPhone, Samsung), TIFF, SVG.";

/** Giải mã ảnh bất kỳ định dạng thành nguồn vẽ được lên canvas. Gọi `close()` sau khi dùng xong. */
export async function decodeImageBlob(blob: Blob): Promise<DecodedImage> {
  const format = sniffImageFormat(await readHead(blob));

  if (format === "heic") {
    // Safari/iOS tự giải mã HEIC — nhanh hơn WebAssembly.
    const native = (await tryBitmap(blob, format)) ?? (await tryImgElement(blob, format));
    if (native) return native;
    try {
      return await decodeHeic(blob);
    } catch {
      throw new Error("Không giải mã được ảnh HEIC/HEIF này (tệp có thể bị hỏng). Hãy thử chọn lại ảnh.");
    }
  }
  if (format === "tiff") {
    try {
      return await decodeTiff(blob);
    } catch {
      throw new Error("Không giải mã được ảnh TIFF này (kiểu nén chưa hỗ trợ). Hãy xuất lại sang JPG / PNG.");
    }
  }
  const decoded = (format === "svg" ? null : await tryBitmap(blob, format)) ?? (await tryImgElement(blob, format));
  if (decoded) return decoded;
  throw new Error(UNSUPPORTED_IMAGE_MESSAGE);
}
