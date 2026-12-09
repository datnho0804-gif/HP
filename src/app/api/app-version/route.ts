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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 36),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-09T21:55:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Phát hành v3.1.0 (versionCode 36) — Tích hợp Mô phỏng 3D 6 dòng máy tách màu AMD + HMI đồng bộ + Web Audio khí nén tại /field-lab?tab=sorter-3d, tối ưu tạm dừng 3D khi ẩn app Android và mở rộng fallback Vision Cloud trực tiếp khi lỗi mạng/máy chủ trên APK.",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
