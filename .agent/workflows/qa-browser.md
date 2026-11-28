---
description: Khởi chạy server và kiểm thử giao diện thực tế ở khổ Mobile (390×844) & Desktop (1280×800) cho cả 5 Tab, Dark Mode, Offline badge, SVG Field Lab và Role Switcher.
---
// turbo-all

1. Đảm bảo bản build mới nhất không có lỗi kiểu dữ liệu:
```bash
npx tsc --noEmit && npm run build:mobile
```

2. Mở trình duyệt kiểm thử tự động (Playwright Chromium / Browser Preview) ở 2 kích thước bắt buộc:
   - Mobile: `390 × 844`
   - Desktop: `1280 × 800`

3. Xác minh đầy đủ các tiêu chí:
   - Cả 5 Tab điều hướng hoạt động mượt, không tràn ngang (`scrollWidth <= innerWidth`), vùng chạm đạt chuẩn.
   - Chuyển đổi **Factory Dark Mode** đổi giao diện tức thì, độ tương phản rõ nét.
   - Chuyển **Role Switcher** sang `Khách hàng (customer)` ẩn hoàn toàn: Sơ đồ điện nội bộ, mật khẩu VNC nâng cao, link Base.vn nội bộ, Sổ ghi chú HP và trợ lý HRM/công tác phí.
   - Tương tác click khối SVG trên `/field-lab`, kéo thanh trượt sóng RGB/Pixel, ký tay trên `/reports` và kiểm tra trạng thái mất mạng Offline (`0` lỗi console).
