# Sổ dữ liệu — PENDING / DISCREPANCY / CẦN XÁC NHẬN

| Document Control | |
|---|---|
| Mã tài liệu | HP-TOP2-DATA-REG |
| Phiên bản | 1.0 |
| Ngày | 28/11/2026 |
| Người soạn | Track A (Claude Code) |
| Người duyệt | Kỹ sư trưởng — *chưa duyệt* |
| Trạng thái | Chờ Kỹ sư trưởng xác nhận |

Nguồn duy nhất của dữ liệu là `src/data/`. Tài liệu này liệt kê mọi điểm chưa chốt để Kỹ sư trưởng trả lời. Khi có câu trả lời: sửa `src/data/`, chạy `npm test`, cập nhật bảng dưới.

## 1. Quy ước

| Cờ | Ý nghĩa | Trong code |
|---|---|---|
| `Đang cập nhật từ Kỹ sư trưởng` | Chưa có nguồn — giá trị `null`, không bịa | `PENDING`, `status: "pending"` |
| `[DISCREPANCY]` | Các nguồn mâu thuẫn — giữ mọi giá trị, không chọn hộ | `discrepancyFlag()`, `status: "discrepancy"`, `alternatives` |
| `[CẦN XÁC NHẬN]` | Có giá trị nhưng ngữ cảnh/cách hiểu cần xác nhận | `verifyFlag()` |
| tham chiếu hãng | Lấy từ tài liệu hãng, phải đối chiếu đúng model thiết bị | `status: "reference"` |

## 2. `[DISCREPANCY]` — nguồn mâu thuẫn

| # | Model | Thông số | Giá trị mâu thuẫn | File |
|---|---|---|---|---|
| D1 | KIX640 Pro (X-Ray) | Số súng | **128** vs **64** | `src/data/machines.ts` |
| D2 | LZB-120-M3 (Cân chân không) | Năng suất | **70–120** vs **80–120** túi/h | `src/data/machines.ts` |

## 3. `[CẦN XÁC NHẬN]` — cách hiểu cần chốt

| # | Mục | Vấn đề (grill-me) | Giả định hiện tại trong code |
|---|---|---|---|
| V1 | NY3 — "2.2 kW, 20 HP" | 20 HP ≈ 14,9 kW ≠ 2,2 kW ⇒ không thể cùng là công suất điện của máy. 20 HP thuộc thiết bị nào (máy nén khí cấp khí?) | 2,2 kW = công suất máy (verified); 20 HP lưu riêng, `status: pending` |
| V2 | Mã X-Ray `X4808-BS` | Thiếu tiền tố "F" so với `FX4805-BS`, `FX4850-BS` — lỗi chép hay mã thật? | Giữ nguyên văn `X4808-BS` |
| V3 | % Tỷ lệ thu hồi | Định nghĩa chuẩn Hợp Phát? | = hạt tốt ở thành phẩm / tổng hạt tốt (thành phẩm + phế), cần khối lượng toàn mẻ |
| V4 | Ngưỡng cảnh báo tính mẫu | Sai lệch cân bằng khối lượng & chênh % lỗi cho phép bao nhiêu? | Tham số app `tolerancePct = 2` điểm % (chỉnh được) |
| V5 | Wizard Windows | Nội dung từng bước | Bước 1 = Cài đặt thông số (Chế độ bắn, Kích cỡ: 16, C.kim, Độ trễ/Mở/Giữ mới); Bước 2 = Phân tích thông minh, Sóng nền, Canh biên, lưu Cđ bộ nhớ; "xuất luôn" bỏ qua Bước 1 |
| V6 | Wizard Linux | Quy trình chuẩn NY3 | 4 bước đề xuất theo thứ tự menu: Độ nhạy → Tốc độ & Súng hơi → Thổi bụi → Cấu hình |
| V7 | Canh biên BF 512/513 | 512/513 là cặp (đầu/cuối) hay mép ghép giữa 2 nửa cảm biến? | Máy BF: "Canh biên (đầu)" tham chiếu 512, "(cuối)" 513, chỉ báo mức info |
| V8 | Bảng Inovance Err02–Err14 | Máy dùng dòng biến tần nào (MD290 / MD380 / MD500…)? | Nội dung theo manual dòng MD, `status: reference`; Err08 để `pending` (khác nhau giữa các dòng) |
| V9 | 7 E-Form | Danh sách & trường chính thức | Mở máy · BB Chạy thử · BB Giao–Nghiệm thu · Form lưu mẫu · Kiểm tra/Bảo dưỡng · Khắc phục sự cố · Xuất lệnh vật tư (khung đề xuất) |
| V10 | Slug Base.vn | `amkiemtramaybaoduongmayhp-886`, `amkhacphucsucohp-940` bắt đầu bằng "am" | Giữ nguyên văn |
| V11 | Gốc URL Base Workflow | `https://workflow.base.vn/` + slug (yêu cầu #030) chưa mở thử được — chủ dự án chưa có tài khoản Base (08/12/2026) | `base-policies.ts` dùng làm mặc định, có cờ `BASE_WORKFLOW_URL_FLAG`. Người dùng nhập tiền tố ở *Cài đặt thiết bị* (key `base.workflowUrlPrefix`) ⇒ cả `/base-docs` mở theo tiền tố đó (`resolveBasePortalUrl`) |

## 4. `Đang cập nhật từ Kỹ sư trưởng` — còn thiếu

### 4.1 Danh mục máy (`src/data/machines.ts`)
| Nhóm | Model | Thiếu |
|---|---|---|
| Băng tải nhân trắng | P-LQL5, P-LQS4, LQ4, LMS4 | Toàn bộ thông số; hệ HMI |
| Nhân sống | LM1, LM2, LM4 | Toàn bộ thông số; hệ HMI |
| Máng trượt | RC1–RC12 | Thông số kỹ thuật (đã có: HMI Windows, van LT) |
| Máng trượt | NY3 | Dòng van/phụ tùng súng hơi; V1 |
| HMI BS/BF | BS300DY-FX … BF1200CJ-2FX | Danh sách mã đầy đủ giữa 2 đầu dải |
| X-Ray | FX4805-BS, X4808-BS, FX4850-BS, KIX640 Pro | Thông số kỹ thuật (KIX640 Pro: D1) |
| Cân chân không | LZB-120-M3, LZB-150-M3/S, CS-AP3/S | Thông số (LZB-120-M3: D2) |
| Máy nén khí | ACOMP | Model & thông số |

### 4.2 HMI (`src/data/hmi-profiles.ts`)
| Hệ | Control | Thiếu |
|---|---|---|
| Windows | Chế độ bắn | Danh sách chế độ |
| Windows | C.kim | Ý nghĩa, dải giá trị |
| Windows | Độ trễ mới / Mở mới / Giữ mới | Dải & đơn vị |
| Linux | Điểm | Dải min/max (đã có mốc 100 ≈ hạt tiêu, 240 ≈ hạt điều) |
| Linux | Cắt cạnh | Dải giá trị |
| Linux | Thời gian trễ / TG thổi | Dải & đơn vị |
| Linux | Nặng | Kiểu giá trị & ý nghĩa |
| Linux | Trạng thái → Khí áp | Ngưỡng khí áp vận hành, đơn vị |
| Linux | Cài cảnh báo | Danh mục cảnh báo |

### 4.3 Chẩn đoán & phụ tùng (`src/data/diagnostics.ts`)
- DIP #8 cho **camera mặt trước** (bo TDB64-02A) — không suy luận OFF.
- Mã phụ tùng van **LD** (BS/BF) và **LT** (RC) đầy đủ.
- Err08 — tên lỗi theo đúng dòng biến tần; quy trình xử lý nội bộ cho Err02–Err14.

### 4.4 Khác
- Tiền tố URL Base Workflow (hiện app chỉ có slug; người dùng cài `base.workflowUrlPrefix`).
- Mẫu E-Form chính thức; đơn vị "Khí áp" trên form.

## 5. Đã xác nhận (theo dữ liệu Kỹ sư trưởng cung cấp)

- Công ty: Công ty TNHH Thiết bị Công nghệ Hợp Phát — 163 Nguyễn Thị Thập, Him Lam, P. Tân Hưng, TP.HCM — MST 0314484873 — Hotline 0832 093 093 — hopphattech.vn.
- 6 link Base.vn (slug nguyên văn) và Base HRM `hopphat.base.vn/me`.
- NY3: 3 máng, 192 van, 2,2 kW; HMI Linux.
- Windows: Kích cỡ: 16 · Cđ bộ nhớ 40 ô · Sóng nền 64–192 · Canh biên 25–35 / 989–999 (BF: 512/513) · Htrợ từ xa VNC 4 số cuối · "xuất luôn" bỏ qua Bước 1.
- Linux: Kích thước: 16 · Điểm 100 ≈ hạt tiêu, 240 ≈ hạt điều · Sáng = bắn ngược · Tốc độ Theo số lần / Độc lập · Chu kỳ thổi 15 s · Thời gian cách 8 phút · Kiểm tra nhanh 1→192 · Lây nhiễm 0–16 · ĐK từ xa 192.168.1.100 / 0000.
- DIP Switch #8 = ON cho camera mặt sau (TDB64-02A).
- Van LD cho máy BS/BF, van LT cho máy RC.

## 6. Bộ JSON Offline Seeds bổ sung (`src/data/*.json` — 28/11/2026)

- `src/data/machines.json`: Bổ sung thông số catalog từ 12 tài liệu Google Drive Sổ HP & `hopphattech.vn` (`LQ4`, `LMS4`, `LM4`, `RC1–RC12`, `NY3`, bảng kênh nội bộ `BS300DY-FX`..`BF1200CJ-2FX`, độ nhạy X-Ray `< 0,5 µSv/h`, các tab mở rộng Cà phê / Lúa gạo / Nhựa `PA10-GV` / Đậu hạt / Khoáng sản). Thông số các model `P-LQL5`, `P-LQS4`, `CS-AP3/S` lấy từ trang sản phẩm `hopphattech.vn` (tham chiếu web) và **chờ Kỹ sư trưởng xác nhận** (các trường chưa có nguồn vẫn giữ nguyên `"Đang cập nhật từ Kỹ sư trưởng"`); `KIX640 Pro` (128 vs 64 van) và `LZB-120-M3` (70–120 vs 80–120 túi/h) giữ nguyên cờ `[DISCREPANCY]`.
- `src/data/base-workflows.json`: Bổ sung liên kết Sổ ghi chú HP, quy tắc mã HSTT 2026 (`ĐNTT`, `ĐNTU-CTP`, `ĐNTTTU-CTP`, `ĐNTU-OH`, `ĐNTTTU-OH` `/HPT/[MaNV]/26mmdd`), 7 mẫu biên bản PDF hiện trường và 6 khung chụp ảnh dẫn hướng.
- `src/data/hp-sources-manifest.json`: Danh mục 12 Google Drive File IDs + 2 URL `hopphattech.vn` thuộc thư mục `1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL`.
- `src/data/electrical-nodes.json` & `src/data/troubleshooting-tree.json`: 13 khối sơ đồ nguyên lý tủ điện và 8 cây chẩn đoán sự cố tương tác.
- Chuẩn hoá đơn vị công suất (29/11/2026 — `#013`): sửa trường `power` của `P-LQS4` (`6,4 kWh` → `6,4 kW`) và `LQ4` (`3,5 kWh` → `3,5 kW`) trong `src/data/machines.json` theo TCVN 7870 / IEC 80000.

## 7. Tri thức thu thập tự động (v2.1 — 28/11/2026)

- Tài liệu web do `/api/knowledge/harvest` thu thập luôn gắn `trust: "reference"` (tham chiếu, **chưa xác minh**), lưu ở kho tri thức (`knowledge_chunks`), **không bao giờ ghi vào `src/data`**.
- AI được hướng dẫn: dữ liệu chuẩn `src/data` > thực tế hiện trường > tham chiếu web. Khi tham chiếu web khác dữ liệu chuẩn, AI theo dữ liệu chuẩn và nêu chỗ khác.
- Muốn đưa một thông số từ tài liệu web vào dữ liệu chuẩn: Kỹ sư trưởng xác nhận → Track A sửa `src/data` + cập nhật sổ này.
- Bộ trả lời Vision nội bộ (offline) đã bỏ các "số đọc" cố định trước đây (Sóng nền 128, Canh biên 30/994, Err04, nameplate 220V/380V…) vì chúng không được đọc từ ảnh; bỏ cụm "Giới hạn độ sáng dưới = 10–20" vì không có nguồn trong dữ liệu.


## 8. Cẩm nang hiệu chỉnh 2 bước (v2.2 — 29/11/2026)

- Tệp mới `src/data/handbook-two-step.ts`: câu chữ hướng dẫn HMI, gợi ý nhanh (thành phẩm / lỗi), quy tắc nhận biết phân size & lỗi cần AI, 3 câu hỏi xác nhận. **Không thêm thông số máy mới.**
- Nguồn: tài liệu "Chuyển đổi Code Hopphat-TechOps-Pro" do chủ dự án cung cấp (11/2026), viết lại từ Tài liệu Đào tạo Kỹ sư 09/2021. Các mốc số dùng trong hướng dẫn (Kích cỡ 16, Giới hạn độ sáng dưới 10–20, Lần Đnhạy 4–6, Tỷ lệ màu 100, Ngưỡng màu 20, áp 0,6–0,8 / 0,25–0,4 MPa, năng suất 600–750 / 500–650 kg/h/máng) **trùng** với `src/data/calibration-handbook.ts` hiện có — mục 7 ở trên ghi "Giới hạn độ sáng dưới 10–20" chưa có nguồn; nay đã có nguồn là Cẩm nang Hợp Phát.
- Mọi trị số trong hướng dẫn là **mốc khởi điểm để dò tại xưởng**, có câu cảnh báo cố định ở cuối hướng dẫn. Không đưa Độ trễ mới / Mở mới / Giữ mới thành con số (dải vẫn `Đang cập nhật từ Kỹ sư trưởng`, mục 4.2).
- Engine `src/lib/handbook-calibration.ts` chỉ đọc cấu hình máy từ danh mục (`machines.ts`, `machines.json`, bảng kênh nội bộ). Mã máy không có trong danh mục ⇒ không tự gán số máng / số tầng, kèm cảnh báo. Model ghi cả bản 1 tầng và 2 tầng (vd. `P-LQS4`) ⇒ cảnh báo xác nhận cấu hình thực tế.
- Sai khác có chủ đích so với tài liệu gốc: tài liệu bật phân size khi thành phẩm là mã cấp hạt (vd. W320); engine chỉ bật khi **lỗi cần loại** có cỡ hạt / vỡ, hoặc thành phẩm ghi rõ "size/cỡ" — tránh ép nền Xanh lam sai. Không đặt cứng số nước bắn (6 hay 8 nước) vì `calibration-handbook.ts` liệt kê 8 nước cho cả máy 1 và 2 tầng.
- Phần **không tích hợp** từ tài liệu (trái nguyên tắc dự án hoặc trùng tính năng): vai trò `customer` / RBAC, CSDL Dexie riêng `HopphatTechOpsProDB`, đổi AI sang Gemini (`gemini-4-*`), đổi `next.config` / `capacitor.config` / `appId`, plugin native mới (ML Kit, speech-recognition).
- **29/11/2026:** đoạn "Mốc khởi điểm hiệu chuẩn" do chức năng tự tìm tài liệu sinh ra (`auto-cal:*`, từ bộ gợi ý hiệu chuẩn) hạ từ `verified` xuống **`reference`** và ghi rõ "CHƯA được Kỹ sư trưởng xác nhận" — các trị số Độ trễ mới / Mở mới / Giữ mới trong đó không có nguồn (mục 4.2 vẫn `Đang cập nhật từ Kỹ sư trưởng`).
- **29/11/2026:** "Nạp danh mục Sổ HP" (`src/lib/drive-sync.ts`) chỉ nạp ID tệp / URL từ manifest, **không tải nội dung** ⇒ trạng thái nay báo `verifiedCount: 0`, `synced: false` thay vì "đã đồng bộ 14/14". Nội dung tệp Drive chỉ vào kho tri thức khi máy chủ có Google Drive API.

## 9. Tri thức lõi DeepSeek Agent (v2.3 contracts — 29/11/2026)

- Tệp mới `src/data/deepseek-core-kb.ts` (`CORE_HOPPHAT_KB`, 6 mục) — dùng trong RAG nội bộ `src/lib/local-rag.ts` của tab **DeepSeek** (`/ai-copilot`), chạy offline.
- Nguồn: tệp đặc tả "Prompt trọn bộ mã nguồn DeepSeek V4.1-Flash AI Agent" do chủ dự án cung cấp ngày 29/11/2026 (nhãn nguồn ghi trong `sourceLabel`: Tài liệu đào tạo / Sơ đồ điện / Cẩm nang lắp đặt / Sổ tay kỹ thuật Hợp Phát).
- Đối chiếu với dữ liệu sẵn có:
  - **Trùng:** sóng nền 64–192 (`hmi-profiles.ts`); DIP #8 = ON bo TDB64-02A (`diagnostics.ts`); áp khí 0,6–0,8 / 0,25–0,4 MPa, ngưỡng 0,4 MPa (`calibration-handbook.ts`); máy nén RC1 10 HP … RC12 60 HP (`lib/infrastructure-calc.ts`); mã lỗi Err02–Err14 (`diagnostics.ts`, `status: "reference"`).
  - **Mới, gắn `[CẦN XÁC NHẬN]`:** sơ đồ nguồn PS01-15VDC / PS02-24VDC / PS03-12VDC / PS06-48VDC / PS07-48VDC, CB tổng 20 A / 32 A, relay K1 (KM3, Fuse 4) / K2 (KM2, Fuse 2); máy nén ~22 kW (30 HP) cho LQ4 / LM4 (4 máng, 256 súng) — chưa có trong `machines.ts`.
  - **Giữ PENDING:** ý nghĩa vị trí Canh biên BF 512 / 513; DIP #8 camera mặt trước; Err08 giữa các dòng MD.
- Ca trong **Sổ tay tự học** (IndexedDB riêng `HopphatLearnedCasesDB`) do kỹ sư duyệt từng ca trước khi lưu; mỗi ca được chép sang Kho tri thức với `origin: "field-case"`, `trust: "field-verified"`, id `learned-case:<id>:<n>`. Sổ tay **không** nằm trong bản sao lưu JSON chính — dùng nút "Xuất JSON" của Sổ tay trước khi gỡ / cài lại app.

## 10. Kho lỗi & cỡ hạt điều v2 (29/11/2026)

- Tệp `src/data/cashew-defect-kb.json` (chủ dự án cung cấp): 19 nhóm lỗi nhân điều (lụa kim/lưng/bụng/lớn, sâu SK1–SK10, nám, teo, đen hư, mốc, sâu đục lỗ, ôi dầu, trầy/chém dao, dầu vỏ CNSL, vàng/cháy sém, lỗ rỗ, non, dị vật, bó cứng), 6 cỡ W180–W500, cấp vỡ W/B/WS/LP/SP/B-B, cấp màu AFI, luật phân biệt lỗi dễ nhầm, hướng dẫn chụp khay.
- Nguồn ghi trong tệp: Tài liệu Đào tạo Kỹ sư Hợp Phát (2021), AFI Specifications 2016, VINACAS / TCVN 4850:2010 (kèm URL tham chiếu).
- Nạp qua `src/lib/knowledge/cashew-kb-seed.ts` thành tri thức `trust: "reference"` (id `cashew-kb:*`): IndexedDB, ngữ cảnh AI Kỹ sư / DeepSeek và bảng tra cho AI Vision (chế độ Khay hạt). **Không** ghi vào bảng thông số máy (`machines.ts`). Ngưỡng dung sai AFI là tham chiếu; hợp đồng khách hàng có thể chặt hơn.

## 11. Bổ sung danh mục máy (29/11/2026)

- `machines.json` › P-LQS4 › `valves`: từ `Đang cập nhật từ Kỹ sư trưởng` ⇒ **512 súng hơi (64 súng/máng)**. Nguồn: hopphattech.vn (trang sản phẩm P-LQS4), đã ghi trong Kho tri thức KB v1 (`src/data/hopphat-kb-v1.json`). Chủ dự án đồng ý điền 29/11/2026.
- Còn thiếu (giữ PENDING, chờ chủ dự án cung cấp): FX4805-BS & FX4850-BS (trọng lượng, kích thước); LZB-120-M3, LZB-150-M3/S, CS-AP3/S (trọng lượng).

## 12. Giao diện Bản 1 — Tinh gọn Nguyên bản (29/11/2026)

- `src/data/handbook-two-step.ts`: thêm chip lỗi **"Dầu"** (chủ dự án yêu cầu) và `HANDBOOK_DEFECT_ROWS` (bố cục 3 hàng chip). Chỉ là nhãn chọn nhanh — engine `handbook-calibration.ts` **không** có luật riêng cho "dầu" (không tự đặt chế độ bắn); kết quả theo luật chung. Cần Kỹ sư trưởng xác nhận chế độ bắn cho hạt dầu trước khi thêm luật.
- Logo đầu trang: `public/hopphat-logo.png` (nén tối ưu `512×253` từ ảnh gốc `2048×1013` do chủ dự án gửi, nền trắng, giảm 88,7% dung lượng cho APK).

## 13. Knowledge Base máy tách màu Linux đời mới — Dòng ZL_LS / AMD RC7 Linux (05/12/2026)

- Tệp mới `src/data/linux-color-sorter-zl-ls.json` + bộ nạp `src/lib/knowledge/linux-zl-ls-seed.ts` (`linux-zl-ls:*`, `trust: "field-verified"`) và 2 mục lõi bổ sung trong `src/data/deepseek-core-kb.ts` (`kb-linux-zl-ls-ui-menu`, `kb-linux-zl-ls-ban-caphe-tuoi`).
- Nguồn: dữ liệu giao diện & thông số máy thực tế do chủ dự án / kỹ sư hiện trường cung cấp ngày 05/12/2026 (mã máy `ZL_LS`, 7 cửa / 64 van/cửa, camera `X 7 - 64`, cấu trúc 6 menu tiếng Việt `Độ nhạy` / `Tốc độ` / `Thổi bụi` / `Súng hơi` / `Cấu hình` / `Cài đặt`, thuật toán `Màu khác A` / `XANH` / `Xám A` / `HSV-A` / `SVMB`, mục `Cài đặt → Cao cấp` gồm `TT máy ảnh` / `Chia pixel` / `Nguồn CCS`, và bộ thông số tham chiếu phương án `BAN CAPHE TUOI`).
- Tự động nạp vào IndexedDB qua `ContinuousAiProvider`, nhúng trực tiếp vào `runHopphatAgent`, `buildAgentGroundingContext` và RAG nội bộ DeepSeek (`CORE_HOPPHAT_KB`). Không thay đổi thông số catalog máy ngành điều trong `machines.json` hay cờ `PENDING` / `[DISCREPANCY]` sẵn có.

## 14. Dữ liệu nội bộ Base.vn, HRM 2026 & HSTT / Quy chế Tài chính (08/12/2026)

- Tệp mới `src/data/base-policies.ts` phục vụ phân hệ `/base-docs` ("Hồ sơ & Giấy tờ Base.vn").
- Nguồn: đặc tả chính thức do chủ dự án cung cấp ngày 08/12/2026 gồm 7 cổng Base.vn chính thức của Hợp Phát (`https://workflow.base.vn/momayhp-996`, `giaochaythunghiemthumaymoihp-818`, `amkiemtramaybaoduongmayhp-886`, `amkhacphucsucohp-940`, `xuatlenhcotbdphp-6107`, `https://request.base.vn/`, `https://hopphat.base.vn/me`), Quy định Base HRM 2026 (3 chế độ chấm công, 12 loại đơn / 4 nhóm, quy tắc báo trước & tiêu đề đơn), Quy định HSTT `HPT-TCKT-QTTT001` (hiệu lực `01/07/2026`: 5 mẫu mã chứng từ, 7 phụ lục, 4 cảnh báo bắt buộc) và Quy chế Tài chính `003/TCKT` (hiệu lực `01/07/2026`: phụ cấp công tác phí, trần lưu trú theo cấp bậc/hóa đơn, phụ cấp điện thoại, thẩm quyền duyệt & ngưỡng chuyển khoản `>= 5.000.000 VNĐ`). Không thay đổi thông số catalog máy hay cờ `PENDING` / `[DISCREPANCY]`.

### 14.1 Gia cố dữ liệu Base.vn (#031 — 08/12/2026, Claude Code)

- Đối chiếu `base-policies.ts` với `hpt-official-forms.json`: trần lưu trú 460.000 / 520.000 / 580.000 / 630.000 VNĐ khớp `jobLevels`; công tác phí và cú pháp tiêu đề đơn mâu thuẫn ⇒ ghi D3, D4 (không chọn hộ).
- URL Base Workflow chưa kiểm ⇒ V11; phụ cấp đi cùng chuyên gia ⇒ V12.
- 3 bảng Dexie v6 (`baseCopyHistory`, `baseAdvanceTracking`, `morningBriefings`) nay có trong tệp sao lưu / khôi phục.

### 14.2 Chủ dự án chốt D3, D4, V12 (08/12/2026 — đối chiếu trực tiếp PDF gốc)

Nguồn: `2. HPT_Quy che tai chinh.pdf` (003/TCKT) và `4. HPT_Quy dinh cham cong va huong dan su dung Base HRM.pdf`. Đã gỡ cờ khỏi mục 2 và 3.

- **D3 → đã xác nhận — công tác phí THEO CẤP** (Điều 5 Chương I 003/TCKT), mặc định cấp *Nhân viên*. Trùng khớp `hpt-official-forms.json` `jobLevels`:

  | Cấp | Phụ cấp / ngày | Lưu trú có hoá đơn / đêm | Nước ngoài (`jobLevels`) |
  |---|---|---|---|
  | Nhân viên / Kỹ sư | 150.000 VNĐ | 460.000 VNĐ | 15 USD |
  | Trưởng nhóm | 200.000 VNĐ | 520.000 VNĐ | 25 USD |
  | Phó phòng | 250.000 VNĐ | 580.000 VNĐ | 30 USD |
  | Trưởng phòng | 300.000 VNĐ | 630.000 VNĐ | 35 USD |

  Không có hoá đơn lưu trú: tối đa 300.000 VNĐ/đêm (mọi cấp). Code: `FINANCE_POLICY_003.ranks[].perDiemDomesticVnd`, `perDiemInternationalUsd`.
- **D4 → đã xác nhận — tiêu đề đơn HRM 1 định dạng:** OT `Họ và tên - Phòng - dd/mm/yyyy`; đơn khác `Họ và tên - [Tên loại đơn] - dd/mm/yyyy` (tên loại đơn nguyên văn Base HRM, không thêm "xin"). `/base-docs` chỉ hiện 1 tiêu đề.
- **V12 → đã xác nhận** (Điều 9 mục 2 003/TCKT): đi cùng chuyên gia 150.000 VNĐ/ngày; ăn uống tối đa 450.000 VNĐ/ngày (gồm VAT). Code: `perDiemWithExpertVnd`, `mealCapWithExpertVnd`.
- **V11 giữ nguyên:** URL Workflow theo tiền tố ở *Cài đặt thiết bị* cho đến khi có tài khoản Base.

