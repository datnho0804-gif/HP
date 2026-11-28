/**
 * Quét QR bằng camera qua BarcodeDetector (có sẵn trên Chrome / WebView Android).
 * Không hỗ trợ ⇒ UI cho dán chuỗi khung thủ công (fallback).
 */

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

function getCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector ?? null;
}

export function isQrScanSupported(): boolean {
  return getCtor() !== null && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

export function createQrDetector(): BarcodeDetectorLike | null {
  const Ctor = getCtor();
  return Ctor ? new Ctor({ formats: ["qr_code"] }) : null;
}

/** Tách nhiều khung dán tay (mỗi dòng một khung). */
export function splitPastedFrames(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("HPQR1|"));
}
