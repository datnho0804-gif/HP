import withPWAInit from "@ducanh2912/next-pwa";
import type { NextConfig } from "next";

/**
 * 2 chế độ build:
 *  - web (mặc định, `npm run build`): PWA + Route Handlers `/api/*` (AI, sync-backup).
 *  - capacitor (`npm run build:mobile`, BUILD_TARGET=capacitor): static export `out/` cho APK.
 *    `pageExtensions` chỉ nhận .tsx/.jsx ⇒ mọi `route.ts` bị loại khỏi bản export;
 *    APK gọi API qua NEXT_PUBLIC_API_BASE_URL. QUY ƯỚC: page/layout dùng .tsx, route handler dùng .ts.
 */
const isCapacitor = process.env.BUILD_TARGET === "capacitor";

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development" || isCapacitor,
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: true,
  workboxOptions: {
    disableDevLogs: true,
  },
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_BUILD_TARGET: isCapacitor ? "capacitor" : "web",
  },
  ...(isCapacitor
    ? {
        output: "export",
        trailingSlash: true,
        images: { unoptimized: true },
        pageExtensions: ["tsx", "jsx"],
      }
    : {
        pageExtensions: ["tsx", "ts", "jsx", "js"],
      }),
};

export default withPWA(nextConfig);
