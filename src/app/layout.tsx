import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: {
    default: "Hopphat TechOps Pro — Kỹ thuật hiện trường Hợp Phát",
    template: "%s | Hopphat TechOps Pro",
  },
  description:
    "Ứng dụng kỹ thuật hiện trường cá nhân (Single-User, Offline-First) hỗ trợ kỹ sư dịch vụ Công ty TNHH Thiết bị Công nghệ Hợp Phát — hiệu chỉnh HMI Windows & Linux, tính mẫu chạy thử ngành điều, E-Form Base.vn.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "TechOps Pro",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0072CE",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
