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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 10),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-11-28T23:45:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Hopphat AI Agent siêu tốc 8 công cụ, hiệu chuẩn suy luận vòng lặp đủ 30 model, Cẩm nang Canh chỉnh Hợp Phát (C.kim, 14 chế độ màu HSV, nước bắn 1-2 tầng, Deep Learning P-LQS4), tự động tìm tài liệu máy và Watchdog nâng cấp.",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
