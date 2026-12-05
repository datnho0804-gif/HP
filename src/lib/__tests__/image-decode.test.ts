import { describe, expect, it } from "vitest";
import { IMAGE_INPUT_ACCEPT, isLikelyImageFile, sniffImageFormat } from "@/lib/image-decode";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

/** Hộp `ftyp` ISO-BMFF: size(4) "ftyp" major(4) minor(4) compatible… */
const ftyp = (major: string, ...compat: string[]) => {
  const size = 16 + compat.length * 4;
  return bytes([0, 0, 0, size], "ftyp", major, [0, 0, 0, 0], ...compat);
};

describe("Nhận diện định dạng ảnh theo chữ ký byte", () => {
  it("HEIC iPhone / Samsung (heic, mif1+heic, hevc) và AVIF", () => {
    expect(sniffImageFormat(ftyp("heic", "mif1", "heic"))).toBe("heic");
    expect(sniffImageFormat(ftyp("mif1", "mif1", "heic", "miaf"))).toBe("heic");
    expect(sniffImageFormat(ftyp("hevc", "mif1", "msf1"))).toBe("heic");
    expect(sniffImageFormat(ftyp("avif", "mif1", "miaf"))).toBe("avif");
    expect(sniffImageFormat(ftyp("mif1", "avif", "mif1"))).toBe("avif");
    expect(sniffImageFormat(ftyp("isom", "mp41"))).toBe("unknown");
  });

  it("JPEG, PNG, GIF, WebP, BMP, ICO, TIFF (II/MM), SVG", () => {
    expect(sniffImageFormat(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(sniffImageFormat(bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(sniffImageFormat(bytes("GIF89a"))).toBe("gif");
    expect(sniffImageFormat(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "))).toBe("webp");
    expect(sniffImageFormat(bytes("BM", [0, 0, 0, 0]))).toBe("bmp");
    expect(sniffImageFormat(bytes([0, 0, 1, 0, 1, 0]))).toBe("ico");
    expect(sniffImageFormat(bytes([0x49, 0x49, 0x2a, 0]))).toBe("tiff");
    expect(sniffImageFormat(bytes([0x4d, 0x4d, 0, 0x2a]))).toBe("tiff");
    expect(sniffImageFormat(bytes('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg">'))).toBe("svg");
    expect(sniffImageFormat(bytes("hello"))).toBe("unknown");
  });
});

describe("Nhận tệp ảnh có MIME trống / octet-stream (HEIC trên Android)", () => {
  it("chấp nhận theo MIME image/* hoặc đuôi tệp; từ chối PDF/JSON", () => {
    expect(isLikelyImageFile({ type: "image/heic", name: "IMG_0001.HEIC" })).toBe(true);
    expect(isLikelyImageFile({ type: "application/octet-stream", name: "IMG_0001.HEIC" })).toBe(true);
    expect(isLikelyImageFile({ type: "", name: "scan.tif" })).toBe(true);
    expect(isLikelyImageFile({ type: "application/pdf", name: "manual.pdf" })).toBe(false);
    expect(isLikelyImageFile({ type: "application/json", name: "backup.json" })).toBe(false);
  });

  it("accept của ô chọn ảnh liệt kê HEIC/HEIF/TIFF/AVIF", () => {
    for (const t of ["image/*", "image/heic", "image/heif", ".heic", ".heif", ".tif", ".tiff", ".avif"]) {
      expect(IMAGE_INPUT_ACCEPT.split(",")).toContain(t);
    }
  });
});
