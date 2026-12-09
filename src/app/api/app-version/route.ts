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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 35),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-09T02:15:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Phát hành lớn v3.0.0 (versionCode 35) — Giai đoạn 3 (Chấm mẫu hạt điều AFI 100% offline, OCR chẩn đoán HMI/Inovance, Mô phỏng HMI Linux AMD 安美达 10 màn hình tại /field-lab) & Giai đoạn 4 (Cloudflare Worker Hybrid Cloud 0 đồng + Đồng bộ Vault 2 chiều optimistic lock 409 tại /cai-dat).",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
