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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 30),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-08T10:35:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Phát hành v2.13.0: Tích hợp trực tiếp Hộp thư Email Hợp Phát (dat.nguyen@hopphattech.com.vn · IMAP pro207.emailserver.vn:993 SSL/TLS, hỗ trợ Username & IMAP path prefix, chế độ chỉ đọc EXAMINE + BODY.PEEK): Plugin Android native HopphatImapPlugin kết nối thẳng TLS 993 trên APK + API /api/mail/imap cho Web/Vercel, tự phân loại @base.vn vs email công việc, lưu cache offline Dexie v8, tạo Bản tin sáng 07:00 ngay trong app, mật khẩu chỉ lưu cục bộ (PRIVATE_SETTING_KEYS).",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
