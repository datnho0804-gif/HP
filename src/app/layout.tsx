import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { ContinuousAiProvider } from "@/components/providers/ContinuousAiProvider";
import { UiPreferencesProvider } from "@/components/providers/UiPreferencesContext";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Hopphat TechOps Pro — Kỹ thuật hiện trường Hợp Phát",
    template: "%s | Hopphat TechOps Pro",
  },
  description:
    "Ứng dụng PWA Offline-First & Android APK cho kỹ sư dịch vụ Công ty TNHH Thiết bị Công nghệ Hợp Phát — danh mục thiết bị kèm thông số kỹ thuật, hiệu chỉnh máy bắn màu, sơ đồ điện & sóng quang học và biên bản PDF ký tay.",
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
    <html lang="vi" className={`${beVietnamPro.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body>
        <UiPreferencesProvider>
          <ContinuousAiProvider>
            <AppShell>{children}</AppShell>
          </ContinuousAiProvider>
        </UiPreferencesProvider>
      </body>
    </html>
  );
}
