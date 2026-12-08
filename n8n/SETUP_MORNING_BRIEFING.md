# Hướng dẫn cấu hình Workflow n8n — "Morning Ops Briefing Agent" (07:00 sáng T2–T7)

Bộ tự động hóa gồm **2 workflow phối hợp chuẩn kiến trúc n8n** (chạy tốt trên cả **n8n Cloud** lẫn **n8n tự host**, **không cần `$env`** và **không hardcode bất kỳ khóa bí mật nào**):
1. **`n8n/imap-inbox-collector-workflow.json`** *(Workflow 1 — IMAP Trigger chạy nền)*: Vì node `n8n-nodes-base.emailReadImap` của n8n là **node Trigger gốc** (không nối sau Schedule Trigger được), Workflow 1 lắng nghe hộp thư Hợp Phát theo thời gian thực, gỡ HTML/chữ ký Outlook/spam, tách sẵn việc `@base.vn` vs email công việc và lưu gọn vào bảng hàng đợi `InboxQueue` (Google Sheets hoặc n8n Data Table).
2. **`n8n/morning-ops-briefing-workflow.json`** *(Workflow 2 — Lập kế hoạch 07:00 T2–T7)*: Đúng **07:00 sáng Thứ 2 – Thứ 7** (`Asia/Ho_Chi_Minh`), đọc hàng đợi 24h gần nhất từ Workflow 1, dùng **Google Gemini** tổng hợp bản tin hiện trường đúng **6 mục** cấm bịa đặt, cắt đoạn `<= 3900` ký tự gửi dạng văn bản thuần về **Telegram** (không `parse_mode` để không vỡ ký tự `_`/`*`), và tùy chọn đẩy Webhook về bản Web có máy chủ API.

---

## 1. Bảng Credentials & Tham số cần điền trong n8n

| Nhóm | Nơi khai báo trong n8n | Giá trị cấu hình chuẩn Hợp Phát | Bắt buộc |
|---|---|---|---|
| **Email IMAP (Hợp Phát)** | Credential `IMAP` trong Workflow 1 | Host: **`pro207.emailserver.vn`** · Port: **`993`** · **SSL/TLS: Bật** · User: email đầy đủ `@hopphattech.vn` hoặc `@hopphattech.com.vn` · Password: mật khẩu hộp thư | Có |
| **SMTP dự phòng** *(khi cần gửi mail)* | Credential `SMTP` | Host: **`pro207.emailserver.vn`** · Port: **`465`** · **SSL/TLS: Bật** | Tuỳ chọn |
| **Hàng đợi trung gian (`InboxQueue`)** | Credential `Google Sheets OAuth2` + trường `queueSheetId` trong node *Cấu hình Tham số* | Tạo 1 Google Sheet có sheet tên `InboxQueue` (cột: `category`, `source`, `subject`, `from`, `receivedAt`, `snippet`, `processed`) và dán Sheet ID vào cả 2 workflow *(hoặc thay bằng n8n Data Table)* | Có |
| **Google Gemini API** | Credential `Header Auth` trong node *Gemini AI Lập Kế Hoạch 07:00* | Header Name: **`x-goog-api-key`** · Value: API Key từ [Google AI Studio](https://aistudio.google.com/apikey) *(tuyệt đối không dán cứng vào JSON; **khuyến nghị dùng gói trả phí Paid Tier** để nội dung email khách hàng không bị dùng huấn luyện mô hình)* | Có |
| **Model Gemini** | Trường `geminiModel` trong node *Cấu hình Tham số* | Mặc định **`gemini-2.5-flash`** *(model GA chuẩn trên Google AI Studio; có thể đổi sang model khác đang mở trong AI Studio — đổi trực tiếp 1 dòng tại node Cấu hình Tham số mà không cần sửa code)* | Có |
| **Telegram Bot & Chat ID** | Credential `Telegram API` + trường `telegramChatId` trong node *Cấu hình Tham số* | Bot Token từ `@BotFather`; lấy `telegramChatId` cá nhân/nhóm qua `@userinfobot` | Có |
| **Webhook về App (Tuỳ chọn)** | Trường `briefingWebhookUrl` + Credential `Header Auth` (`x-briefing-secret`) | Chỉ bật khi dùng bản Web có server API (VD: Vercel `https://<domain>/api/webhooks/morning-briefing`). Bản APK/GitHub Pages tĩnh dùng kênh Telegram chính (hoặc dán JSON thủ công vào thẻ *Bản tin sáng 07:00*) | Tuỳ chọn |
| **Base API mở rộng (Tuỳ chọn)** | Node *Kéo thẻ Job Base.vn* (`disabled: true`) + `Header Auth` | Chỉ bật khi được cấp quyền Admin/API Base.vn cho 5 luồng Workflow & Base Request | Tuỳ chọn |

---

## 2. Hướng dẫn cài đặt 5 bước (chạy được trong 10 phút)

### Bước 1: Import cả 2 file workflow vào n8n
1. Trong n8n → **Add workflow** → menu **`⋮`** → **Import from File**, lần lượt import:
   - **`n8n/imap-inbox-collector-workflow.json`** (Workflow 1 — Thu thập Email).
   - **`n8n/morning-ops-briefing-workflow.json`** (Workflow 2 — Bản tin sáng 07:00).
2. *(App không còn phát hành file qua đường dẫn `/n8n/...`; luôn lấy bản mới nhất từ thư mục **`n8n/`** trong repo — Tab 4 của **Hồ sơ Base.vn** chỉ hiển thị ghi chú hướng dẫn.)*

### Bước 2: Khai báo Credentials & điền 1 node Cấu hình Tham số
1. **Workflow 1:** Gắn Credential `IMAP` (`pro207.emailserver.vn`, Port `993`, SSL/TLS) và Credential `Google Sheets` + điền `queueSheetId` của bảng `InboxQueue`.
2. **Workflow 2:** Mở node **Cấu hình Tham số (Không cần $env)** → điền `geminiModel`, `telegramChatId`, `queueSheetId` (và `briefingWebhookUrl` nếu dùng bản Web API). Gắn Credential `Header Auth` (`x-goog-api-key`) cho node Gemini và Credential `Telegram API` cho node Telegram.

### Bước 3: Bật thông báo Email từ Base.vn & forward mail cũ (không cần quyền Admin Base)
1. Đăng nhập `https://hopphat.base.vn/me` → **Cài đặt thông báo** → bật gửi email khi được giao thẻ Workflow (`momayhp-996`, `giaochaythunghiemthumaymoihp-818`, `amkiemtramaybaoduongmayhp-886`, `amkhacphucsucohp-940`, `xuatlenhcotbdphp-6107`) và duyệt phiếu Base Request. Workflow 1 tự nhận diện mọi email từ `@base.vn` để gắn nhãn `base_job`.
2. Nếu còn nhận thư khách hàng tại các hộp thư cũ của công ty, thiết lập **Forward (Chuyển tiếp tự động)** về hộp thư chính `pro207.emailserver.vn`:
   - Email `@hopphatme.vn`: đăng nhập Webmail **`https://pro50.emailserver.vn:2096`** → Forwarders → chuyển tiếp về email `@hopphattech.vn`.
   - Email `@ssort.vn`: đăng nhập Webmail **`https://pro23.emailserver.vn:2096`** → Forwarders → chuyển tiếp về email `@hopphattech.vn`.

### Bước 4: Chạy thử lần đầu bằng `Manual Trigger`
1. Bật **Active** cho **Workflow 1** trước (hoặc thử gửi 1 email mẫu vào hộp thư) để kiểm tra dòng sạch ghi vào `InboxQueue`.
2. Mở **Workflow 2** → bấm **Test workflow** (`Manual Trigger`) để kiểm tra tuyến Đọc hàng đợi + Base API → **Gộp (Merge append)** → Tổng hợp → Gemini (đúng 1 lần gọi) → Cắt đoạn `<= 3900` ký tự → Telegram.
3. Kiểm tra tin nhắn Telegram nhận được có đủ **6 mục** (Tổng quan 30 giây, Danh sách việc Base, Email quan trọng, Khung giờ 07:30–17:30, Checklist đồ nghề & HRM/HSTT, Nháp phản hồi nhanh) và không bị vỡ định dạng hay cắt ngang câu.

### Bước 5: Bật công tắc `Active` cho cả 2 Workflow
Gạt công tắc **Active** sang xanh cho cả **Workflow 1** (thu thập mail trong ngày) và **Workflow 2** (`07:00 sáng Thứ 2 – Thứ 7`, `Asia/Ho_Chi_Minh`). Từ đó trở đi, mỗi sáng 07:00 trợ lý sẽ gửi bản tin vận hành gọn sạch thẳng về Telegram trước giờ ra xưởng.
