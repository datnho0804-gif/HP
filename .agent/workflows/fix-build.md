---
description: Tự động chạy type-check, unit test, build Web PWA & Capacitor static export và sửa triệt để mọi lỗi đến khi xanh 100%.
---
// turbo-all

1. Kiểm tra TypeScript strict toàn dự án:
```bash
npx tsc --noEmit
```

2. Chạy toàn bộ bộ kiểm thử Vitest:
```bash
npm test
```

3. Chạy build Web PWA + API routes:
```bash
npm run build
```

4. Chạy build Static Export (`out/`) cho Android APK Capacitor:
```bash
npm run build:mobile
```

5. Nếu bất kỳ bước nào khác mã thoát `0`, đọc log lỗi, sửa đúng nguyên nhân gốc (không dùng `any` hoặc `@ts-ignore`) và lặp lại từ Bước 1 cho tới khi cả 4 bước đều đạt `0`.
