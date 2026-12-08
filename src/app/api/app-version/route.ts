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
    versionCode: Number(process.env.NEXT_PUBLIC_LATEST_VERSION_CODE || 28),
    publishedAt: process.env.NEXT_PUBLIC_BUILD_DATE || "2026-12-08T05:50:00Z",
    releaseNotes:
      process.env.NEXT_PUBLIC_RELEASE_NOTES ||
      "Phát hành v2.11.0 (#029 + #030): (1) Phân hệ riêng 'Hồ sơ & Giấy tờ Base.vn' (/base-docs) với 7 cổng Base chính thức, 1 chạm Copy & Mở Chrome Custom Tab (@capacitor/browser + @capacitor/clipboard), Base HRM 2026 (3 chế độ check-in, 12 loại đơn), HSTT HPT-TCKT-QTTT001 & Quy chế 003/TCKT (máy tính công tác phí 460k/300k/5tr, xuất PDF offline PL04/PL05/PL07, đếm ngược 30 ngày hoàn ứng); (2) Nút 'Gửi báo cáo sang Base.vn' tại Trang chủ, Thực địa & Biên bản; (3) Bộ 2 workflow n8n 'Morning Ops Briefing Agent' 07:00 T2–T7 (IMAP Trigger + Scheduler, không cần $env) & thẻ Bản tin sáng 07:00; (4) Nâng Dexie v6 phủ đủ 15 bảng trong sao lưu JSON và bản Web máy tính cài đặt PWA offline.",
    apkFileName: `Hopphat-TechOps-Pro-v${process.env.NEXT_PUBLIC_LATEST_VERSION || APP_VERSION}.apk`,
    apkUrl: process.env.NEXT_PUBLIC_LATEST_APK_URL || "",
    releaseUrl:
      process.env.NEXT_PUBLIC_RELEASE_URL ||
      "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL",
    mandatory: false,
  };

  return NextResponse.json(payload, { headers: CORS_HEADERS });
}
