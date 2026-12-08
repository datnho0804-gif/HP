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
  plugins: {
    // #032 — icon trạng thái nền trong suốt (res/drawable/ic_stat_notify.xml), màu nhấn Hợp Phát.
    LocalNotifications: {
      smallIcon: "ic_stat_notify",
      iconColor: "#0056B3",
    },
  },
};

export default config;
