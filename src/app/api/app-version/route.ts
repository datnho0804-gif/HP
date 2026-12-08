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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 29),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-08T07:30:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Phát hành v2.12.0 (#031 + #032): (1) Hồ sơ Base.vn chốt định mức 003/TCKT theo cấp bậc (NV 150k/460k, Trưởng nhóm 200k/520k, Phó phòng 250k/580k, Trưởng phòng 300k/630k; không hoá đơn lưu trú tối đa 300k/đêm), đi cùng chuyên gia 150k/ngày + ăn uống tối đa 450k/ngày gồm VAT, tiêu đề đơn HRM 1 định dạng gọn; (2) Workflow n8n 07:00 gộp Hàng đợi Email & Base.vn bằng node Merge để 1 lần chạy chỉ gọi Gemini (mặc định gemini-2.5-flash) 1 lần và gửi 1 đợt Telegram, lọc item pass-through; gỡ bản sao public/n8n khỏi APK/Pages (lấy workflow từ thư mục n8n/ trong repo); (3) Thông báo nhắc việc bảo trì trên Android bằng @capacitor/local-notifications (POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED, SCHEDULE_EXACT_ALARM, icon thông báo ic_stat_notify).",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
