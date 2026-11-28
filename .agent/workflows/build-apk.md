---
description: Kiểm tra PWA manifest, icon, Service Worker, capacitor.config.ts và xuất gói tĩnh out/ sẵn sàng đóng gói Android APK.
---
// turbo-all

1. Kiểm tra `public/manifest.json`, bộ icon PWA (`192x192`, `512x512`, `maskable`) và `capacitor.config.ts`.
2. Build bản Web PWA để xác nhận sinh Service Worker hợp lệ:
```bash
npm run build
```
3. Dọn file Service Worker tạm và xuất gói tĩnh `out/` cho Capacitor Android APK:
```bash
npm run build:mobile && ls -la out
```
4. Nếu chưa có thư mục `android/` thì khởi tạo, đồng bộ tài nguyên và đóng gói file `.apk`:
```bash
if [ ! -d android ]; then npx cap add android; fi
npx cap sync android
cd android && ./gradlew assembleDebug --no-daemon
ls -lh app/build/outputs/apk/debug/app-debug.apk
```
