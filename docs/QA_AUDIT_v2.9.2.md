# Kiểm tra toàn app · Hopphat TechOps Pro v2.9.2

| Mục | Nội dung |
|---|---|
| Phiên bản kiểm tra | `v2.9.2` (`versionCode 26`, `main` @ `cc2adac`) |
| Người kiểm tra | Claude Code · 06/12/2026 |
| Gói kiểm tra | Static export `out/` (`npm run build:mobile`) = tài nguyên web của APK, phục vụ qua `http.server` |
| Công cụ | Playwright Chromium, `390×844` (điện thoại) và `1280×800` (máy tính) |
| Người làm | Antigravity, theo Hộp thư `#028` ở `AGENT_BOARD.md` |

## 1. Phạm vi và cách kiểm tra

- **16 trang/tab:**
  - Trang chủ `/` và `/dashboard`
  - `/machines`, `/may`, `/calculators`, `/tinh-mau`
  - `/ai-copilot` (4 tab)
  - `/field-lab`, `/hieu-chinh`
  - `/reports`, `/passports`
  - `/cai-dat`, `/settings/knowledge`
- **Mỗi trang được kiểm ở 2 khổ màn hình:**
  - lỗi JS, lỗi console và request hỏng
  - tràn ngang
  - vùng chạm nhỏ hơn 44 px
  - ô nhập không có nhãn
  - thiếu `h1`
  - thời gian tải
- **Chạy thử các luồng:**
  - tính mẫu, tính hạ tầng xưởng
  - wizard Dual-HMI, Cẩm nang 2 bước
  - lưu biên bản và xuất PDF
  - tìm máy và mở chi tiết máy
  - sao lưu JSON
  - khôi phục bằng tệp đúng và tệp sai
  - watchdog cài đặt
  - khung chat (web, nội bộ, micro)

## 2. Kết quả: những gì đang tốt

- **Cả 16 trang ở cả 2 khổ:** 0 lỗi JS, 0 lỗi console, 0 request hỏng, 0 px tràn ngang. Tải trang khoảng 1,4 s.
- **Tính mẫu:** kiểm tra dữ liệu nhập đúng, không ra `NaN`.
- **Wizard Dual-HMI:** cảnh báo khi gặp mã máy lạ.
- **Biên bản:** lưu offline được; xuất PDF 66 KB trong khoảng 0,9 s.
- **Danh mục máy:** tìm kiếm, trạng thái rỗng, hộp chi tiết và phím ESC đều chạy. Video YouTube nằm trong hộp chi tiết; khi offline có ghi chú cần mạng.
- **Khôi phục:**
  - Tệp hỏng được báo lỗi rõ ràng (sai `format`, sai `schemaVersion`, thiếu `deviceId`).
  - Tệp đúng được gộp kèm số liệu mới / cập nhật / giữ nguyên.
- **`/cai-dat`:** watchdog đạt 4/4.
- **Hỏi đáp:** Tra cứu web, Nội bộ (offline) và micro đều chạy (xem `#026`, `#027`).

## 3. Lỗi tìm thấy

### P0. Bản sao lưu bỏ sót phần lớn dữ liệu người dùng (mất dữ liệu)

`src/lib/offline-backup.ts:26`: `ALL_COLLECTIONS` chỉ gồm 7 bảng của Dexie v1.

| Bảng / DB | Nội dung | Có trong bản sao lưu? |
|---|---|---|
| `passports`, `recipes`, `eforms`, `sparePartItems`, `sparePartMovements`, `calibrationSessions`, `settings` | Dữ liệu v1 | Có |
| `fieldReports` (Dexie v2) | **Biên bản hiện trường** | **Không** |
| `guidedPhotos` (v2) | Ảnh chụp theo hướng dẫn kèm biên bản (`dataUrl`) | **Không** |
| `hrmHsttRecords` (v4) | Biểu mẫu HRM / HSTT chính thức | **Không** |
| `handbookBookmarks` (v5) | Đánh dấu Cẩm nang | **Không** |
| `aiInteractions` (v3) | Phản hồi Đúng/Sai cho AI | **Không** |
| `knowledgeChunks`, `knowledgeSync` (v3) | Kho tri thức (phần lớn tải lại được) | Không (chấp nhận được) |
| `HopphatChatDB` (DB riêng) | Lịch sử Hỏi đáp | Không |
| `HopphatLearnedCasesDB` (DB riêng) | Sổ tay tự học (đã có nút xuất/nhập riêng ở `/cai-dat`) | Có (luồng riêng) |

- **Cách tái hiện:**
  1. Lưu 3 biên bản ở `/reports`.
  2. Bấm Sao lưu JSON ở `/cai-dat`.
- **Kết quả:** tệp nặng 1 088 B, mọi `counts` bằng 0 trừ `settings = 2`. Đổi máy, cài lại app hoặc xoá dữ liệu trình duyệt thì **mất hết biên bản và ảnh**.

### P1. Lỗi kiểm tra dữ liệu nhập

1. **Tính hạ tầng xưởng nhận số lượng vượt giới hạn.**
   - Ở `src/app/(pages)/calculators/page.tsx:124`, ô `infra-qty-*` có `max={20}`, nhưng `onChange` chỉ chặn giá trị dưới 1.
   - Nhập `999` thì app tính ra **29 990 HP**.
2. **Biên bản trống vẫn lưu được.** App lưu thành "Bản nháp", điều này hợp lệ. Nhưng chỉ cần đủ 2 chữ ký là biên bản chuyển sang `hoan-tat` (`src/app/(pages)/reports/page.tsx:143`) **dù chưa có kết quả đo**, nên vẫn xuất PDF biên bản "hoàn tất" rỗng được.

### P2. Bố cục / điều hướng (IA)

1. **Hai trang mồ côi.**
   - `/may` (danh mục máy dạng thông số: hệ HMI, dòng van, cờ `[DISCREPANCY]`) không có link nào trỏ tới.
   - `/hieu-chinh` (Wizard Dual-HMI 40 ô nhớ + VNC) chỉ được link từ `/may`.
   - Hậu quả: người dùng **không mở được wizard hiệu chỉnh** từ menu.
   - `AppShell.tsx:49` còn xếp `/hieu-chinh` vào nhóm *AI Kỹ sư*, trong khi đây là việc canh chỉnh.
2. **Hiệu chỉnh nằm ở 3 nơi:**
   - *AI Kỹ sư → Hiệu chuẩn* (`IterativeCalibrationWorkbench`)
   - *Canh chỉnh & Lỗi → Hiệu chỉnh 2 bước* (`HandbookTwoStepWizard`)
   - `/hieu-chinh` (bị ẩn)
3. **Hai danh mục máy:** `/machines` (thẻ ảnh + hộp chi tiết) và `/may` (bảng thông số).
4. **`ContinuousResearchPanel` hiện ở 2 nơi:** *AI Kỹ sư → Bộ nhớ AI* và `/settings/knowledge`.
5. **Cấu hình nhà cung cấp AI ở 2 nơi:** `/cai-dat` và *AI Kỹ sư → Vision & API*.
6. **Trang chủ trùng route:** `/` và `/dashboard` cùng render `DashboardWorkbench`. Menu *Trang chủ* trỏ `/dashboard`, còn APK mở `/`. Trang chủ không có `h1`.
7. **`h1` trang AI** ("Hỏi đáp, Hiệu chuẩn & AI Vision") chỉ lặp lại tên các tab.

### P3. Giao diện điện thoại, vùng chạm, trợ năng

1. **Tab bị cắt ở 390 px:**
   - Tab thứ 4 của *AI Kỹ sư* ("Bộ nhớ AI") bị che.
   - 4 tab *Canh chỉnh & Lỗi* bị cắt chữ.
   - Nguyên nhân: `.hp-segment` không cuộn ngang được.
2. **Vùng chạm nhỏ hơn 44 px** (chuẩn nội bộ là `hp-touch` 44 px; WCAG 2.2 mục 2.5.8 yêu cầu tối thiểu 24 px):
   - Nút biểu tượng khung chat 35×35 (Lịch sử, Cuộc trò chuyện mới, +, 🎤) — `HopphatChat.tsx`.
   - Checkbox 16×16: 13 cái ở `/reports` (`HptHrmHsttWorkbench.tsx`), cùng với `IterativeCalibrationWorkbench.tsx`, `HandbookTwoStepWizard.tsx`, `DynamicEFormEditor.tsx`, `CopilotLearning.tsx`, `AppUpdatePanel.tsx`.
   - Link cao 15–16 px: "hopphattech.vn ↗" ở trang chủ, các URL nguồn ở `/settings/knowledge` (24 phần tử), và link "AI Kỹ sư → Vision & API".
   - Ô số rất hẹp: `/calculators` (13×19), `/field-lab` (14×19), `/cai-dat` (13×16).
3. **Ô nhập không có nhãn:**

   | Ô | File |
   |---|---|
   | `#input-custom-research-topic` | `src/components/ai/ContinuousResearchPanel.tsx` |
   | `input[type=search]` "Lọc trong bộ nhớ AI…" | `src/components/ai/ContinuousResearchPanel.tsx` |
   | `#input-vnc-raw` | `src/components/calibration/HmiSideTools.tsx` |
   | `#hstt-cost-center` | `src/components/reports/HptHrmHsttWorkbench.tsx` |

4. **Nhãn "▶ Video" trên thẻ máy** trông như nút bấm, nhưng thực ra chỉ là nhãn: bấm vào sẽ mở hộp chi tiết.

### P4. Tối ưu kích thước

- `out/` nặng 12 MB, trong đó `_next/static/chunks` chiếm 8,6 MB.
- Mọi chunk lớn đều **tải lười**:

  | Chunk | Thư viện | Kích thước |
  |---|---|---|
  | `82a481f2…` | `libheif` (giải mã HEIC) | 3,2 MB |
  | `46d45e22…` + `3294…` | `@react-pdf/renderer` (hyphen, fontkit, brotli) | 1,2 MB + 0,76 MB |
  | `51fb665c…` | `pdfjs-dist` | 0,5 MB |

- Các chunk này không làm chậm lúc mở trang, nhưng làm APK nặng hơn.
- Chưa đo kích thước JS tải ban đầu của từng route.

### P5. Đề xuất nâng cấp (cần chủ dự án duyệt trước khi làm)

1. Nhắc sao lưu định kỳ, ví dụ sau 7 ngày chưa sao lưu, có nút "Chia sẻ tệp" lên Drive/Zalo qua Android Share.
2. Tuỳ chọn đưa lịch sử Hỏi đáp (`HopphatChatDB`) vào bản sao lưu.
3. Chế độ tối hiện trường: hiện đang khoá sáng ở `UiPreferencesContext.tsx`. Bảng màu tối đã quét tương phản ở PR dark mode trước đó.
4. Cập nhật danh sách model gợi ý OpenAI ở `src/lib/ai/providers.ts:73-74` (đang là `gpt-4o-mini`, `gpt-4o`, `gpt-4.1-mini`, `o4-mini`). Lấy theo trang Models chính thức của hãng tại thời điểm làm, không tự đặt tên model.

## 4. Bố cục đề xuất (mục tiêu của T5–T7)

```
Thanh điều hướng (giữ 5 mục)
├─ Trang chủ ............ "/"   (/dashboard → chuyển về "/")
├─ Thiết bị & Hạ tầng ... /machines · /calculators · /tinh-mau   (/may → chuyển về /machines)
├─ AI Kỹ sư ............. Hỏi đáp · Vision · Bộ nhớ AI           (3 tab, vừa 390 px)
├─ Canh chỉnh & Lỗi ..... Hiệu chỉnh 2 bước · Wizard Dual-HMI · Hiệu chỉnh lặp (AI) · Cẩm nang · Sóng & Súng · Sự cố
└─ Hồ sơ & Biên bản ..... /reports
Menu ⋯: Kho tài liệu HP (/settings/knowledge) · Cài đặt thiết bị (/cai-dat — nơi DUY NHẤT cấu hình AI)
```

Link cũ phải tiếp tục chạy:
- `?tab=calibration` của `/ai-copilot` chuyển sang tab *Hiệu chỉnh lặp (AI)* của `/field-lab`.
- `/hieu-chinh?model=…` giữ nguyên.
- `/may` chuyển về `/machines`.
- `/dashboard` chuyển về `/`.

Dùng cách chuyển trang phía client như `passports/page.tsx` vì bản APK là static export.

## 5. Tệp bằng chứng

Kịch bản và ảnh chụp nằm ở thư mục nháp của phiên Claude Code, không commit. Bạn có thể tái hiện lại bằng Playwright theo mục 1. Chỉ số của từng việc được kiểm lại ở tiêu chí "Đạt" trong `#028`.
