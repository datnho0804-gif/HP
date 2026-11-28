import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { UiPreferencesProvider } from "@/components/providers/UiPreferencesContext";

export const metadata: Metadata = {
  title: {
    default: "Hopphat TechOps Pro — Kỹ thuật hiện trường Hợp Phát",
    template: "%s | Hopphat TechOps Pro",
  },
  description:
    "Ứng dụng PWA Offline-First & Android APK cho kỹ sư dịch vụ Công ty TNHH Thiết bị Công nghệ Hợp Phát — hiệu chỉnh máy bắn màu, sơ đồ điện & sóng quang học, tính hạ tầng và biên bản PDF ký tay.",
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
  themeColor: "#0B4EA2",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>
        <UiPreferencesProvider>
          <AppShell>{children}</AppShell>
        </UiPreferencesProvider>
      </body>
    </html>
  );
}
