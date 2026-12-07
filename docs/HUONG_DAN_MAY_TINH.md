# Dùng Hopphat TechOps Pro trên máy tính (Windows / macOS / Linux)

| Mục | Nội dung |
|---|---|
| Địa chỉ | **https://datnho0804-gif.github.io/HP/** (bản web GitHub Pages) |
| Trình duyệt | Microsoft Edge hoặc Google Chrome (bản mới) |
| Cài như ứng dụng | Có: cửa sổ riêng, biểu tượng ở Start menu / taskbar |
| Chạy khi mất mạng | Có: sau lần mở đầu tiên khi có mạng |
| Cập nhật | Tự động: mở app khi có mạng là tải bản mới |

## 1. Trang web (đã bật, tự phát hành)

- Trang chạy từ 07/12/2026.
- Mỗi khi nhánh `main` có commit mới, quy trình **Deploy Web Online (GitHub Pages)** tự build và phát hành lại, mất khoảng 3–5 phút. Không cần bấm tay.
- Trang không mở được:
  1. Tab **Actions** → xem lần chạy mới nhất của quy trình trên.
  2. Báo đỏ: ghi Hộp thư cho Antigravity, hoặc bấm **Run workflow** (nhánh `main`) để chạy lại.

> Repo đang ở chế độ công khai, nên ai có link cũng mở được trang. Dữ liệu (biên bản, ảnh, cài đặt, API key) **chỉ lưu trong trình duyệt của từng máy**, không đưa lên trang web.

## 2. Cài thành ứng dụng trên máy tính

**Microsoft Edge:**
1. Mở địa chỉ trên.
2. Chọn **⋯ → Ứng dụng → Cài đặt trang này dưới dạng ứng dụng**, hoặc bấm biểu tượng cài ở thanh địa chỉ.
3. Đặt tên "TechOps Pro" → **Cài đặt**.

**Google Chrome:**
1. Mở địa chỉ trên.
2. Bấm biểu tượng **Cài đặt** ở cuối thanh địa chỉ, hoặc chọn **⋮ → Truyền, lưu và chia sẻ → Cài đặt trang dưới dạng ứng dụng**.

Sau khi cài:
- App mở trong cửa sổ riêng và có ở Start menu.
- Có thể **Ghim vào thanh tác vụ** cho tiện.

## 3. Dùng khi không có mạng

- Lần đầu mở app khi có mạng, app tự lưu sẵn mọi trang, ảnh máy và font. Sau đó mất mạng vẫn mở và chuyển giữa các mục bình thường.
- **Chạy được khi không có mạng:**
  - Danh mục máy, Tính hạ tầng, Tính mẫu
  - Canh chỉnh & Lỗi, Wizard Dual-HMI
  - Biên bản (lưu, ký, xuất PDF)
  - Sao lưu / Khôi phục, Hỏi đáp chế độ *Nội bộ (offline)*
- **Cần mạng:**
  - Hỏi đáp *Tra cứu web* / *Chuyên sâu*, AI Vision (gọi thẳng OpenRouter / DeepSeek bằng API key nhập ở *Cài đặt thiết bị*)
  - Đồng bộ Supabase
- Mạng chập chờn **không** làm trang tự tải lại, nên không mất biên bản đang nhập dở.

## 4. Chuyển dữ liệu giữa điện thoại và máy tính

Dữ liệu của mỗi máy độc lập: điện thoại (APK) và máy tính không tự đồng bộ với nhau.

1. Trên máy có dữ liệu: **Cài đặt thiết bị → ⬇ Tải tệp sao lưu**. Tệp JSON chứa biên bản, ảnh, biểu mẫu HRM, đánh dấu Cẩm nang, phản hồi AI…
2. Chuyển tệp sang máy kia (Zalo, Google Drive, cáp USB…).
3. Trên máy nhận: **Cài đặt thiết bị → ⬆ Khôi phục từ tệp**. App gộp vào dữ liệu hiện có, không xoá dữ liệu sẵn có.

API key AI **không** nằm trong tệp sao lưu: nhập lại ở *Cài đặt thiết bị* trên máy tính.

## 5. Gỡ hoặc làm mới

- **Gỡ app:** Edge `edge://apps` hoặc Chrome `chrome://apps` → chuột phải app → *Gỡ cài đặt*.
- **Lỗi hiển thị sau khi cập nhật:** đóng hết cửa sổ app rồi mở lại khi có mạng.
- Muốn xoá toàn bộ dữ liệu trên máy: *Cài đặt trang* → *Xoá dữ liệu*. **Hãy tải tệp sao lưu trước.**
