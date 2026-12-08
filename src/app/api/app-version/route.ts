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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 32),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-08T19:00:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Phát hành v2.15.0 (versionCode 32): Tích hợp Field Lab — Canh chỉnh Chuyên sâu (Sóng chữ W/Pixel RC/BS vs BF nối optical-validator.ts, Bản đồ Súng hơi 1–8 Thẳng/Chữ U nối spare-parts-log.ts & Xuất lệnh Base.vn, Sơ đồ khối tủ điện tương tác), Android Edge-to-Edge tràn viền và lớp khóa xác nhận 2 chạm BaseActionConfirmProvider cho 100% thao tác Base.vn/Telegram/PDF; giữ nguyên 74 ảnh thật hopphattech.vn & Hộp thư IMAP Hợp Phát.",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
