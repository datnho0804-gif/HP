---
description: Hoàn thiện mọi engine/data/API còn thiếu và kết nối đầu-cuối toàn bộ 5 Tab UI, Field Lab SVG, PDF E-Forms không dùng mock.
---
// turbo-all

1. Rà soát toàn bộ `src/types/contracts.ts`, `src/data/*.json`, `src/lib/*.ts` và `src/app/api/**/route.ts`, bảo toàn toàn bộ code và test đã đạt.
2. Hoàn thiện đầy đủ 5 phân hệ giao diện hiện trường:
   - Tab 1: `/dashboard` (`/`) + `/settings/knowledge` (QR Passport scanner, cảnh báo bảo trì theo Giờ hđ, 6 link Base.vn + Sổ HP ẩn với `customer`, SOS `0832 093 093`).
   - Tab 2: `/machines` + `/calculators` + `/tinh-mau` (Danh mục máy + kênh HMI BS/BF/RC, video demo, cờ `[DISCREPANCY]` & `Đang cập nhật từ Kỹ sư trưởng`, tính hạ tầng nén khí/ổn áp/gàu tải/quạt hút/tiếp địa).
   - Tab 3: `/ai-copilot` + `/hieu-chinh` (Wizard hiệu chỉnh 2 bước + `"Xuất luôn"` + Dual-HMI Windows/Linux, AI Vision 3 preset, Voice `vi-VN`).
   - Tab 4: `/field-lab` (Sơ đồ điện SVG tương tác, Oscilloscope sóng RGB & Pixel W, Sơ đồ súng hơi 1–8, Cây xử lý sự cố Yes/No, VNC 4 số cuối).
   - Tab 5: `/passports` + `/reports` (QR Passport, 40 ô nhớ Recipe, 7 E-Forms + ký tay HTML5 Canvas 2 bên + xuất PDF `@react-pdf/renderer` offline, 6 khung chụp ảnh dự án, trợ lý Base HRM & HSTT).
3. Kiểm tra tự động toàn bộ cổng build:
```bash
npx tsc --noEmit && npm test && npm run build && npm run build:mobile
```
