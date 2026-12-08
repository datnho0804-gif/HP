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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 33),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-08T20:45:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Phát hành v2.16.0 (versionCode 33) — Giai đoạn 1: Dọn nợ kỹ thuật (gỡ HptHrmHsttWorkbench.tsx, giữ 7 Biên bản PDF + thẻ dẫn /base-docs trên /reports), lõi AI Agent Tool-Calling (AgentKernel hỗ trợ OpenRouter deepseek/deepseek-v4.1-flash-1017 & Gemini API, tự fallback local-rule-engine khi offline) với 6 công cụ Dexie/Base/Telegram đi qua xác nhận 2 chạm BaseActionConfirmProvider và Thẻ Hành động (Action Card) trên AI Kỹ sư (/ai-copilot).",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
