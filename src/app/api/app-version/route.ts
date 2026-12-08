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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 31),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-08T15:30:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Phát hành v2.14.0 (versionCode 31): Nâng cấp giao diện Native Trang chủ (KPI Dexie, Tác vụ nhanh, Máy gần đây & Hồ sơ nội bộ), Chuông Thông Báo 2 tab Cần xử lý/Tất cả có tick hoàn thành, /base-docs 2 cột gọn trên Desktop, hỗ trợ mở thẳng ứng dụng Base 2.0 (vn.base.next) trên Android APK qua @capacitor/app-launcher, giữ nguyên Hộp thư IMAP Hợp Phát & 74 ảnh máy thật hopphattech.vn.",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
