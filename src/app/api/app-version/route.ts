import { NextResponse } from "next/server";
import { APP_VERSION } from "@/lib/db";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store, max-age=0",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  const payload = {
    version: process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION,
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 27),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-06T09:05:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Toàn bộ cải tiến kiểm toán #028: Sao lưu JSON v2 đủ 12 bảng Dexie (kèm biên bản & ảnh dẫn hướng), chuẩn hoá điều hướng (Trang chủ '/', Thiết bị + Wizard Dual-HMI, gom 3 công cụ Canh chỉnh, tinh gọn AI Kỹ sư 3 tab và cấu hình AI duy nhất ở Cài đặt), tab cuộn ngang 390px và vùng chạm ≥44px toàn app.",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
