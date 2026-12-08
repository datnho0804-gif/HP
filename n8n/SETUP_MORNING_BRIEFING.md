# Hướng dẫn cấu hình Workflow n8n — "Morning Ops Briefing Agent" (07:00 sáng T2–T7)

Workflow `n8n/morning-ops-briefing-workflow.json` tự động kiểm tra hộp thư Hợp Phát & thông báo giao việc Base.vn lúc **07:00 sáng Thứ 2 – Thứ 7** (`Asia/Ho_Chi_Minh`), tổng hợp kế hoạch hiện trường 6 mục bằng **Google Gemini**, gửi gọn về **Telegram** (tự cắt đoạn `<= 3900` ký tự) và tùy chọn đẩy bản tin hiển thị ngay trên Trang chủ **Hopphat TechOps Pro**.

---

## 1. Bảng Credentials & Biến môi trường cần điền trong n8n

| Nhóm | Tên biến / Credential | Giá trị cấu hình chuẩn Hợp Phát | Bắt buộc |
|---|---|---|---|
| **Email IMAP (Hợp Phát)** | Credential `IMAP` trong node *Đọc Email IMAP Hợp Phát* | Host: **`pro207.emailserver.vn`** · Port: **`993`** · **SSL/TLS: Bật** · User: email đầy đủ `@hopphattech.vn` hoặc `@hopphattech.com.vn` · Password: mật khẩu hộp thư | Có |
| **SMTP dự phòng** *(khi cần gửi mail)* | Credential `SMTP` | Host: **`pro207.emailserver.vn`** · Port: **`465`** · **SSL/TLS: Bật** | Tuỳ chọn |
| **Google Gemini API** | Biến môi trường `GEMINI_API_KEY` | Khóa API tạo tại [Google AI Studio](https://aistudio.google.com/apikey) *(tuyệt đối không dán cứng vào file JSON)* | Có |
| **Model Gemini** | Biến môi trường `GEMINI_MODEL` | Mặc định **`gemini-4-hydrogen`** *(có thể đổi model Gemini khác bất cứ lúc nào mà không cần sửa workflow)* | Tuỳ chọn |
| **Telegram Bot** | Credential `Telegram API` | Bot Token tạo từ `@BotFather` trên Telegram | Có |
| **Telegram đích** | Biến môi trường `TELEGRAM_CHAT_ID` | ID chat cá nhân hoặc nhóm kỹ thuật nhận bản tin sáng (lấy nhanh qua `@userinfobot`) | Có |
| **Webhook về App** | `BRIEFING_WEBHOOK_URL` | VD: `https://<ten-mien-vercel-cua-ban>/api/webhooks/morning-briefing` *(chỉ cần khi bật nhánh Webhook)* | Tuỳ chọn |
| **Khóa bảo mật Webhook** | `BRIEFING_WEBHOOK_SECRET` | Chuỗi bí mật ngẫu nhiên khớp với biến `BRIEFING_WEBHOOK_SECRET` đặt trên Vercel / máy chủ Web của app | Tuỳ chọn |
| **Base API mở rộng** *(chỉ dùng nếu có quyền Admin Base)* | `BASE_API_URL`, `BASE_ACCESS_TOKEN` | Chỉ dùng khi bật node *Kéo thẻ Job Base.vn (API mở rộng)* đang tắt mặc định | Tuỳ chọn |

---

## 2. Hướng dẫn cài đặt 5 bước (chạy được trong 10 phút)

### Bước 1: Import file workflow vào n8n
1. Mở giao diện n8n → bấm **Add workflow** → menu **`⋮`** góc phải → **Import from File**.
2. Chọn file **`n8n/morning-ops-briefing-workflow.json`** (hoặc tải trực tiếp từ app trong mục **Hồ sơ Base.vn → Tab 4: Theo dõi & Gần đây**).

### Bước 2: Khai báo Credentials & Biến môi trường (Env)
1. Trong n8n → **Settings → Variables / Environment**, khai báo `GEMINI_API_KEY`, `TELEGRAM_CHAT_ID` (và tùy chọn `GEMINI_MODEL=gemini-4-hydrogen`, `BRIEFING_WEBHOOK_URL`, `BRIEFING_WEBHOOK_SECRET`).
2. Mở node **Đọc Email IMAP Hợp Phát** → tạo Credential IMAP với Host `pro207.emailserver.vn`, Port `993`, SSL/TLS, User & Password email Hợp Phát của bạn.
3. Mở node **Gửi Telegram Bản Tin Sáng** → gắn Credential Telegram Bot Token.

### Bước 3: Bật thông báo Email từ Base.vn & gộp mail cũ (không cần quyền Admin Base)
1. Đăng nhập `https://hopphat.base.vn/me` → **Cài đặt thông báo** → bật gửi email khi được giao thẻ Workflow (`momayhp-996`, `giaochaythunghiemthumaymoihp-818`, `amkiemtramaybaoduongmayhp-886`, `amkhacphucsucohp-940`, `xuatlenhcotbdphp-6107`) và duyệt phiếu Base Request. Workflow tự nhận diện mọi email từ `@base.vn` để tách riêng mảng `base_jobs[]`.
2. Nếu bạn vẫn còn nhận thư khách hàng ở các hộp thư cũ của công ty, thiết lập **Forward (Chuyển tiếp tự động)** về hộp thư chính `pro207.emailserver.vn`:
   - Email `@hopphatme.vn`: đăng nhập Webmail **`https://pro50.emailserver.vn:2096`** → Forwarders → chuyển tiếp về email `@hopphattech.vn`.
   - Email `@ssort.vn`: đăng nhập Webmail **`https://pro23.emailserver.vn:2096`** → Forwarders → chuyển tiếp về email `@hopphattech.vn`.

### Bước 4: Chạy thử lần đầu bằng `Manual Trigger`
1. Bấm nút **Test workflow** (kích hoạt node `Manual Trigger`) để kiểm tra toàn tuyến IMAP → Làm sạch → Gemini → Cắt đoạn `<= 3900` ký tự → Telegram.
2. Kiểm tra tin nhắn nhận được trên Telegram có đủ **6 mục** (Tổng quan 30 giây, Danh sách việc Base, Email quan trọng, Khung giờ 07:30–17:30, Checklist đồ nghề & HRM/HSTT, Nháp phản hồi nhanh) và không bị cắt ngang câu.
3. *(Tuỳ chọn hiển thị trên Trang chủ App):* Bật node **Đẩy Bản Tin Về App TechOps Pro (Webhook)** (`disabled: false`), điền `BRIEFING_WEBHOOK_URL` + `BRIEFING_WEBHOOK_SECRET` và bấm Test lại → mở Trang chủ app bấm **Cập nhật** ở thẻ **Bản tin sáng 07:00**.

### Bước 5: Bật công tắc `Active`
Gạt công tắc **Active** ở góc trên bên phải n8n sang màu xanh. Từ đó trở đi, đúng **07:00 sáng Thứ 2 – Thứ 7** (`Asia/Ho_Chi_Minh`), trợ lý tự động gửi kế hoạch vận hành ngày mới cho bạn trước khi ra công trường.
