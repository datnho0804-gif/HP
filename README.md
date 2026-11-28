# Hopphat TechOps Pro

Ứng dụng PWA **Offline-First** & đóng gói **Android APK (Capacitor)** dành cho kỹ sư dịch vụ hiện trường **Công ty TNHH Thiết bị Công nghệ Hợp Phát** (`163 Nguyễn Thị Thập, KĐT Him Lam, P. Tân Hưng, TP. HCM` · MST `0314484873`).

## 5 Phân hệ nghiệp vụ chính

1. **Tab 1 — Trang chủ (`/dashboard`, `/`) & Kho tri thức HP (`/settings/knowledge`):**
   - Quét QR Machine Passport ngoại tuyến, cảnh báo bảo dưỡng theo `Giờ hđ`, 6 lối tắt Base.vn 1 chạm, nút mở **Sổ ghi chú HP** (ẩn tự động khi xem ở vai trò `customer`), và đồng bộ 12 tệp Google Drive + 2 Web URLs.
2. **Tab 2 — Thiết bị (`/machines`) & Hạ tầng (`/calculators`, `/tinh-mau`):**
   - Danh mục máy ngành điều & đa ngành (Cà phê, Lúa gạo, Nhựa `PA10-GV`, Hạt, Khoáng sản), bảng kênh HMI nội bộ `BS / BF / RC*64X`, video demo thực tế, gắn nhãn nguyên văn `[DISCREPANCY]` & `"Đang cập nhật từ Kỹ sư trưởng"`.
   - Công cụ tính hạ tầng đa máy (máy nén trục vít `10–60 HP`, áp `0,6–0,8 MPa`, ổn áp `kVA`, gàu tải `200–400 mm` vs băng tải `500–700 mm`, quạt hút bụi `5 HP 2 túi` / `10 HP 4 túi`, cảnh báo tiếp địa `< 4 Ω`) & tính mẫu chạy thử (`g → %`).
3. **Tab 3 — AI Kỹ sư (`/ai-copilot`, `/hieu-chinh`):**
   - **Gắn API AI mọi hãng (BYOK):** Nhận trực tiếp API Key của **Google Gemini, OpenAI (ChatGPT), Anthropic Claude, OpenRouter (300+ model), DeepSeek, Groq, xAI Grok, Mistral, Perplexity, Ollama/LM Studio (LAN)** và mọi API chuẩn OpenAI khác — tự nhận diện hãng theo key, có nút kiểm tra kết nối trực tiếp, lưu cục bộ bảo mật trên máy.
   - Wizard hiệu chỉnh 2 bước nghiêm ngặt (lệnh tắt `"Xuất luôn"`, kênh `Xanh lam` bắt buộc khi bắn kích cỡ, hướng dẫn 5 bước đúng tên nút HMI tiếng Việt) + bảng thông số Dual-HMI (`HMI Windows` 40 ô `Cđ bộ nhớ` & `HMI Linux` AMD NY3).
   - Chẩn đoán ảnh AI Vision 3 chế độ (`Màn hình HMI`, `Tủ điện / Bo mạch`, `Khay hạt lỗi`) & điều khiển giọng nói tiếng Việt `vi-VN` (tự động chuyển sang Local Rule Engine khi mất mạng hoặc chưa gắn key).
4. **Tab 4 — Phòng Lab Canh chỉnh & Lỗi (`/field-lab`):**
   - Sơ đồ nguyên lý tủ điện SVG tương tác 13 khối (ẩn với `customer`), Oscilloscope mô phỏng sóng Đỏ/Lục/Lam `64–192` & sóng biên chữ `W` (`25–35` / `989–999`, `BF: 512/513`), sơ đồ ống hơi súng `1–8` (Trực tiếp vs chữ U `4 mm`), 8 cây xử lý sự cố Yes/No và máy tính mật khẩu kỹ thuật VNC (`6010-0784-1291-0301 → 0411`).
5. **Tab 5 — Hồ sơ & Biên bản (`/passports`, `/reports`):**
   - Quản lý QR Machine Passport, đám mây 40 ô nhớ Recipe, nhật ký vật tư xe & Xuất lệnh Base.vn.
   - **7 Biên bản hiện trường Hợp Phát** ký tay cảm ứng HTML5 Canvas 2 bên + xuất file **PDF tiếng Việt ngoại tuyến** (`@react-pdf/renderer`), 6 khung chụp ảnh dự án nén tự động `[MaDuAn]_[HangMuc]_[YYYYMMDD].jpg`, và trợ lý mã HSTT 2026 / Công tác phí Base HRM.

## Lệnh Slash Workflows (`.agent/workflows/`)

- `/audit-claude` — Quét workspace, đối chiếu toàn bộ hạng mục Backend/Data/Engines & 5 Tab UI.
- `/finish-all` — Hoàn thiện và kết nối đầu-cuối mọi phân hệ không dùng mock.
- `/fix-build` — Chạy `tsc --noEmit`, `npm test`, `npm run build`, `npm run build:mobile` và tự sửa lỗi đến khi xanh 100%.
- `/qa-browser` — Kiểm thử giao diện ở khổ Mobile (`390×844`) & Desktop (`1280×800`), Dark Mode, Offline badge, SVG clicks và Role Switcher.
- `/sync-hp` — Kiểm tra và đồng bộ 12 tệp Google Drive + 2 Web URLs từ Sổ ghi chú HP.
- `/build-apk` — Kiểm tra PWA, Service Worker và đóng gói static export `out/` cho Capacitor Android APK.

## Lệnh phát triển & Đóng gói

```bash
npm install
npm run dev            # http://localhost:3000
npx tsc --noEmit       # Kiểm tra TypeScript strict
npm test               # Chạy bộ kiểm thử Vitest
npm run build          # Build Web PWA + API routes
npm run build:mobile   # Xuất gói tĩnh out/ cho Capacitor Android APK
npm run cap:sync       # Đồng bộ gói out/ sang dự án Android Capacitor
cd android && ./gradlew assembleDebug --no-daemon  # Xuất file .apk cài đặt Android
```

## Tải & Cài đặt App Android (`.apk`)

- Tải file `Hopphat-TechOps-Pro-v2.0.0.apk` trực tiếp tại mục **GitHub Releases** của kho mã nguồn (`https://github.com/datnho0804-gif/HP/releases`) hoặc thư mục Google Drive **HP/**.
- Trên điện thoại Android, mở tệp `.apk` vừa tải → bật **"Cho phép cài đặt ứng dụng không rõ nguồn gốc"** (Install unknown apps) → nhấn **Cài đặt**.
- Ứng dụng hoạt động **100% Offline** ngoài nhà xưởng sau khi cài đặt.
