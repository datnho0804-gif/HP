import withPWAInit from "@ducanh2912/next-pwa";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

/**
 * 3 chế độ build:
 *  - web (mặc định, `npm run build`): PWA + Route Handlers `/api/*` (AI, sync-backup).
 *  - capacitor (`npm run build:mobile`, BUILD_TARGET=capacitor): static export `out/` cho APK.
 *    `pageExtensions` chỉ nhận .tsx/.jsx ⇒ mọi `route.ts` bị loại khỏi bản export;
 *    APK gọi API qua NEXT_PUBLIC_API_BASE_URL. QUY ƯỚC: page/layout dùng .tsx, route handler dùng .ts.
 *  - pages (BUILD_TARGET=pages, NEXT_PUBLIC_BASE_PATH=/HP): static export cho GitHub Pages — bản dùng trên
 *    máy tính, CÓ service worker để cài như ứng dụng (Edge/Chrome "Cài đặt ứng dụng") và chạy khi mất mạng.
 */
const isCapacitor = process.env.BUILD_TARGET === "capacitor";
const isStaticPages = process.env.BUILD_TARGET === "pages";
const isStaticExport = isCapacitor || isStaticPages;
const basePath = isStaticPages ? (process.env.NEXT_PUBLIC_BASE_PATH ?? "/HP") : "";

/** Mọi route tĩnh trong `src/app/(pages)` (bỏ route động `[x]`, thư mục `_x`, nhóm `(x)` không thêm đoạn URL). */
function staticRoutes(dir = join("src", "app", "(pages)"), prefix = ""): string[] {
  const routes: string[] = existsSync(join(dir, "page.tsx")) ? [`${prefix}/`] : [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || /^[[_]/.test(entry.name)) continue;
    const segment = /^\(.*\)$/.test(entry.name) ? "" : `/${entry.name}`;
    routes.push(...staticRoutes(join(dir, entry.name), `${prefix}${segment}`));
  }
  return [...new Set(routes)];
}

/** Tệp trong `public/` (ảnh máy, icon, font…) — giống danh sách next-pwa tự lưu sẵn, trừ tệp service worker sinh ra. */
function publicFiles(dir = "public"): { url: string; revision: string }[] {
  const generated = /(^|\/)(sw\.js|(workbox|fallback|swe-worker|worker)-[^/]*\.js)(\.map)?$/;
  return (readdirSync(dir, { recursive: true }) as string[])
    .map((rel) => rel.split("\\").join("/"))
    .filter((rel) => !generated.test(rel) && statSync(join(dir, rel)).isFile())
    .map((rel) => ({
      url: `${basePath}/${rel}`,
      revision: createHash("md5").update(readFileSync(join(dir, rel))).digest("hex"),
    }));
}

/**
 * Bản Pages: lưu sẵn HTML mọi trang + tệp `public/` khi cài service worker ⇒ mở bất kỳ trang nào khi mất mạng
 * (kể cả `?tab=` / `?model=` — HTML static export không phụ thuộc tham số URL).
 * Khai báo `additionalManifestEntries` thì next-pwa KHÔNG tự thêm tệp `public/` nữa ⇒ phải tự ghép cả hai.
 */
const pagesPrecache = isStaticPages
  ? {
      additionalManifestEntries: [
        ...staticRoutes().map((route) => ({
          url: `${basePath}${route}`,
          revision: process.env.GITHUB_SHA ?? String(Date.now()),
        })),
        ...publicFiles(),
      ],
      ignoreURLParametersMatching: [/.*/],
    }
  : {};

const withPWA = withPWAInit({
  dest: "public",
  // APK (Capacitor) không dùng service worker; bản Pages cần để cài & chạy offline trên máy tính.
  disable: process.env.NODE_ENV === "development" || isCapacitor,
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  // KHÔNG tự tải lại trang khi có mạng trở lại: Wi-Fi hiện trường chập chờn sẽ xoá biên bản / form đang nhập dở
  // và huỷ lượt chuyển trang đang chạy.
  reloadOnOnline: false,
  workboxOptions: {
    disableDevLogs: true,
    ...pagesPrecache,
  },
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(basePath ? { basePath, assetPrefix: `${basePath}/` } : {}),
  env: {
    NEXT_PUBLIC_BUILD_TARGET: isCapacitor ? "capacitor" : isStaticPages ? "pages" : "web",
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  ...(isStaticExport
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
