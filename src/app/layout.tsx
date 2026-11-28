import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: { default: "Hopphat TechOps Pro", template: "%s · TechOps Pro" },
  description: "Ứng dụng cá nhân hỗ trợ kỹ sư dịch vụ Hợp Phát: hiệu chỉnh máy phân loại, tính mẫu, E-Form, vật tư, sao lưu ngoại tuyến.",
  applicationName: "Hopphat TechOps Pro",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "TechOps Pro", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }],
    apple: "/icons/apple-touch-icon.png",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0072CE",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
