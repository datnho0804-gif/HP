import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Capacitor — đóng gói Android APK từ bản static export (`npm run build:mobile` → thư mục `out/`).
 * Owner: Track A. Native project `android/` sinh ở Giai đoạn 2 bằng `npx cap add android`.
 */
const config: CapacitorConfig = {
  appId: "vn.hopphattech.techops",
  appName: "Hopphat TechOps Pro",
  webDir: "out",
  server: {
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
