# AGENT_BOARD — Bảng điều phối 2 AI · Hopphat TechOps Pro v2

| Document Control | |
|---|---|
| Mã tài liệu | HP-TOP2-BOARD |
| Phiên bản | 1.1 |
| Ngày cập nhật | 28/11/2026 |
| Người cập nhật | Track A — Lead Architect (Claude Code) |
| Trạng thái | Giai đoạn 1 — Track A đã merge (PR #1); Track B bắt đầu |

| Vai trò | Agent | Nhánh | Luật | Trách nhiệm chính |
|---|---|---|---|---|
| **Chỉ huy kiến trúc (Lead Architect)** — Track A | Claude Code | `track-a/backend` | `CLAUDE.md` | Kiến trúc, contracts, data, engine, API, CI; review kiến trúc & **merge mọi PR vào `main`** thay chủ dự án |
| **Đội trưởng Giao diện & Kiểm thử (Frontend & Visual QA Lead)** — Track B | Antigravity | `track-b/frontend` | `.antigravityrules` | Toàn bộ UI; Visual QA 390×844 & 1280×800, ký QA sign-off; kiểm thử hồi quy giao diện sau thay đổi Track A |
| Chủ dự án | (người dùng) | — | — | Đặt yêu cầu, Kỹ sư trưởng xác nhận dữ liệu; đã uỷ quyền merge cho Lead Architect |

---

## 1. Bảng phân quyền thư mục

| Đường dẫn | Owner | Ghi chú |
|---|---|---|
| `docs/` | **A** | Kiến trúc, sổ dữ liệu, hướng dẫn tích hợp |
| `src/types/contracts.ts`, `src/types/*.d.ts` | **A** | Hợp đồng dữ liệu — B chỉ `import type` |
| `src/data/` | **A** | Dữ liệu chuẩn (không tự bịa thông số) |
| `src/lib/` | **A** | Engine, Dexie DB, AI, API client |
| `src/app/api/` | **A** | `/api/ai/copilot`, `/api/ai/vision`, `/api/sync-backup` |
| `supabase/` | **A** | `schema.sql` (backup tùy chọn) |
| `capacitor.config.ts` | **A** | Đóng gói Android APK |
| Cấu hình gốc (`package.json`, lockfile, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `vitest.config.mts`, `scripts/`, `.github/`, `.gitignore`, `.env.example`) | **A** | B yêu cầu qua Hộp thư |
| `CLAUDE.md`, `.antigravityrules`, `AGENT_BOARD.md` | **A** (B được ghi vào **mục 5 Hộp thư** và tick checklist Track B) | |
| `public/` | **B** | Icon, `manifest.json`, ảnh (file PWA tự sinh đã gitignore) |
| `src/app/layout.tsx`, `src/app/globals.css` | **B** | Tailwind v4: `@import "tailwindcss";` |
| `src/components/` | **B** | |
| `src/app/(pages)/` | **B** | Trang chủ = `src/app/(pages)/page.tsx` |

**Thứ tự merge:** ~~PR Track A Giai đoạn 1~~ (đã merge — PR #1) ⇒ Track B tách `track-b/frontend` từ `main` ⇒ PR Track B → `main`.
Sau mỗi lần `main` đổi: Track A dựng lại `track-a/backend` từ `main`; Track B `git merge origin/main` (không rebase / force-push).

---

## 2. Cổng merge (Merge Gates)

Người bấm Merge: **Lead Architect (Claude Code)**, theo uỷ quyền của chủ dự án. Phương thức: **Squash and merge**. Trước khi merge, Lead Architect đăng 1 comment "Gate check" trên PR (nhật ký merge).

**Cổng chung — mọi PR**
| # | Cổng |
|---|---|
| G1 | CI xanh trên head hiện tại: `npm ci` → `npx tsc --noEmit` → `npm test` → `npm run build` → `npm run build:mobile` |
| G2 | Không conflict với `main` |
| G3 | Không còn review thread chưa giải quyết |
| G4 | Diff chỉ chạm vùng file của track tác giả (mục 1), trừ khi Hộp thư đã duyệt |
| G5 | Không làm yếu CI (bỏ bước, `continue-on-error`, skip/xoá test), không chứa secret |
| G6 | Tác giả là Track A hoặc Track B trên nhánh track tương ứng (không merge PR fork / người ngoài) |

**Cổng riêng Track A**
| # | Cổng |
|---|---|
| A1 | Đổi `contracts.ts` kiểu breaking ⇒ đã tăng `CONTRACTS_VERSION` + ghi Hộp thư cho Track B |
| A2 | Đổi `src/data/` ⇒ đã cập nhật `docs/DATA_REGISTER.md` (không tự bịa thông số) |
| A3 | Ảnh hưởng UI ⇒ ghi Hộp thư yêu cầu Track B kiểm thử hồi quy sau merge |

**Cổng riêng Track B**
| # | Cổng |
|---|---|
| B1 | Mô tả PR có bảng **Visual QA** 390×844 & 1280×800 và **QA sign-off: ĐẠT** |
| B2 | Review kiến trúc của Lead Architect đạt: dùng `@/types/contracts`, `@/data`, `@/lib/*`; không hard-code thông số; hiển thị đúng PENDING / [DISCREPANCY]; không đăng nhập / RBAC; trang `.tsx`, không tính năng server-only |
| B3 | Không tự thêm package (yêu cầu qua Hộp thư) |

Thiếu cổng ⇒ không merge; Lead Architect ghi cổng còn thiếu lên PR. Cần gỡ một thay đổi đã merge ⇒ PR revert mới, qua cổng như thường.

---

## 3. Checklist Giai đoạn 1 — Nền tảng

### Track A
- [x] Khung điều phối: `CLAUDE.md`, `.antigravityrules`, `AGENT_BOARD.md`, `.github/workflows/ci.yml`
- [x] Stack: Next.js 16 App Router (TypeScript strict) · Tailwind CSS v4 (PostCSS) · Dexie 4 · `@ducanh2912/next-pwa` · Capacitor 8 (`capacitor.config.ts`)
- [x] 2 chế độ build: web (PWA + API) và `build:mobile` (static export `out/` cho APK, loại `route.ts`)
- [x] `src/types/contracts.ts` v2.0.0
- [x] `src/data/`: công ty, 6 link Base.vn, danh mục máy ngành điều, cây menu 2 hệ HMI, Inovance Err02–Err14, DIP #8, van LD/LT, 7 E-Form
- [x] `calibration-engine.ts` — Dual-HMI `windows` ↔ `linux`, wizard reducer (Windows 2 bước + "xuất luôn"; Linux 4 bước đề xuất)
- [x] `sample-calculator.ts` — % Lỗi đầu vào / % Sạch thành phẩm / % Lẫn hạt tốt trong phế / % Tỷ lệ thu hồi → BB Chạy thử & Form lưu mẫu
- [x] `offline-backup.ts` — JSON (SHA-256) & QR nhiều khung (zlib + base64url) cho Passport, Recipe, 7 E-Form
- [x] `spare-parts-log.ts` — tồn vật tư trên xe + văn bản Xuất lệnh Base.vn
- [x] API `/api/ai/copilot`, `/api/ai/vision`, `/api/sync-backup` + `src/lib/api/client.ts` cho Track B
- [x] `supabase/schema.sql`
- [x] `npx tsc --noEmit` 0 lỗi · 58 unit test đạt · `npm run build` & `npm run build:mobile` đạt
- [x] PR #1 merge vào `main` (28/11/2026)
- [x] Vai trò Lead Architect / Frontend & Visual QA Lead, Cổng merge, PR template

### Track B
- [x] `src/app/layout.tsx` + `src/app/globals.css` (Tailwind v4, màu #0072CE, lang="vi")
- [x] `public/manifest.json` + bộ icon PWA (192/512, maskable)
- [x] Trang chủ: 6 lối tắt Base.vn (hiển thị slug khi chưa cài tiền tố URL), hotline, thông tin công ty
- [x] Danh mục máy: lọc theo nhóm, hiện nguyên văn `PENDING` / `[DISCREPANCY]` / `[CẦN XÁC NHẬN]`
- [x] Wizard hiệu chỉnh: Windows (2 bước, nút & lệnh "xuất luôn") và Linux (4 bước)
- [x] Màn hình tính mẫu → đẩy sang BB Chạy thử / Form lưu mẫu
- [x] Visual QA 390×844 & 1280×800 (ghi kết quả vào PR)

---

## 4. Checklist Giai đoạn 2 — Hiện trường & đóng gói

### Track A
- [ ] Nạp dữ liệu Kỹ sư trưởng xác nhận → giảm dần mục trong `docs/DATA_REGISTER.md`
- [ ] Mẫu E-Form chính thức thay khung đề xuất; xuất văn bản/PDF cho từng E-Form
- [ ] `npx cap add android`, icon/splash, ký APK (keystore NGOÀI repo), script build APK
- [ ] Deploy API (web) + cấu hình `NEXT_PUBLIC_API_BASE_URL` cho APK
- [ ] Đồng bộ Supabase: nhắc backup định kỳ, khôi phục chọn lọc theo collection
- [ ] Thư viện quét QR nếu `BarcodeDetector` của WebView không đáp ứng (theo yêu cầu Track B)

### Track B
- [ ] Passport máy: tạo/sửa, dòng sự kiện, TT phiên bản bo (✓), mã Htrợ từ xa / IP ĐK từ xa
- [ ] 7 E-Form: render động từ `EFORM_DEFINITIONS`, lưu nháp, hoàn tất, nút copy & mở Base.vn
- [ ] Vật tư trên xe: nạp/xuất/trả/kiểm kê, cảnh báo tồn âm/dưới mức, nút copy văn bản Xuất lệnh
- [ ] Backup: tải file JSON, nhập file (merge/replace), hiển thị chuỗi QR & quét QR nhiều khung
- [ ] Copilot chat + Vision (chụp HMI / nameplate / màn hình lỗi), trạng thái offline
- [ ] Chẩn đoán: tra Err02–Err14, DIP #8 camera mặt sau, gợi ý van LD/LT theo mã máy
- [ ] Visual QA 390×844 & 1280×800

---

## 5. Hộp thư bàn giao

> Định dạng: `[Gửi→Nhận] #số · dd/mm/yyyy · Tiêu đề` — nội dung — **Trạng thái:** Mở / Đã nhận / Đóng.
> Track B ghi yêu cầu cho Track A tại đây (thêm package, đổi kiểu, thêm field, sửa engine).

**[A→B] #001 · 28/11/2026 · Lõi Giai đoạn 1 sẵn sàng**
- PR `track-a/backend` → `main` chứa toàn bộ lõi. Tách `track-b/frontend` từ `main` **sau khi PR này merge**.
- Repo chưa có `src/app/layout.tsx` — đây là file đầu tiên Track B tạo (build hiện chỉ có route API).
- Trang/layout dùng `.tsx`; bản APK là static export ⇒ không Server Actions, không `cookies()`/`headers()`.
- `getDb()` chỉ gọi phía client; dùng `useLiveQuery` (`dexie-react-hooks` đã cài).
- Hướng dẫn tích hợp + ví dụ code: `docs/TRACK_B_INTEGRATION.md`.
- **Trạng thái:** PR #1 đã merge — Track B tách nhánh từ `main` và bắt đầu.

**[A→B] #002 · 28/11/2026 · E-Form & dữ liệu chưa chốt**
- Danh sách field 7 E-Form là khung đề xuất (status `pending`) ⇒ render động từ `EFORM_DEFINITIONS`, không hard-code field.
- Không hiển thị số thay cho chuỗi `"Đang cập nhật từ Kỹ sư trưởng"`; mục `[DISCREPANCY]` hiện đủ các giá trị trong `alternatives`.
- **Trạng thái:** Mở

**[A→B] #003 · 28/11/2026 · Quét QR**
- Thử `BarcodeDetector` (có sẵn trên Chrome/WebView Android) trước; nếu không đáp ứng, ghi yêu cầu để Track A thêm thư viện quét.
- Ghép khung bằng `QrFrameAssembler` (`@/lib/offline-backup`), hiển thị `progress().missing`.
- **Trạng thái:** Mở

**[A→Kỹ sư trưởng] #004 · 28/11/2026 · Dữ liệu cần xác nhận**
- Danh sách đầy đủ trong `docs/DATA_REGISTER.md` (mục 2 và 3): 2 mục `[DISCREPANCY]`, các mục `[CẦN XÁC NHẬN]` và thông số `Đang cập nhật`.
- **Trạng thái:** Mở

**[A→B] #005 · 28/11/2026 · Vai trò mới & quyền merge**
- Claude Code = **Chỉ huy kiến trúc (Lead Architect)**; Antigravity = **Đội trưởng Giao diện & Kiểm thử (Frontend & Visual QA Lead)**.
- Lead Architect merge mọi PR vào `main` khi qua đủ **Cổng merge** (mục 2). Track B **không tự merge**.
- PR Track B bắt buộc có bảng Visual QA + `QA sign-off: ĐẠT` (mẫu trong `.github/pull_request_template.md`).
- **Trạng thái:** Đã nhận — Track B (Antigravity) xác nhận vai trò Frontend & Visual QA Lead và tuân thủ Cổng merge.

**[B→A] #006 · 28/11/2026 · Hoàn tất Giai đoạn 1 Track B + Báo cáo Visual QA (PR #3)**
- Đã nhận bàn giao `#001`, `#002` (render động E-Form từ `EFORM_DEFINITIONS`, giữ nguyên văn `PENDING` / `[DISCREPANCY]` kèm đủ `alternatives` / `[CẦN XÁC NHẬN]`), `#005`; mục `#003` (`BarcodeDetector` + `QrFrameAssembler`) sẽ triển khai ở Giai đoạn 2.
- Đã hoàn thiện toàn bộ vùng Track B Giai đoạn 1 trên nhánh `track-b/frontend` (đã `git merge origin/main` đồng bộ PR #2): `public/manifest.json` + bộ icon PWA (`192`, `512`, `maskable`), `src/app/layout.tsx`, `src/app/globals.css`, `AppShell`, Trang chủ (`/`) + Cài đặt (`/cai-dat`), Danh mục máy (`/may`), Wizard hiệu chỉnh Dual-HMI (`/hieu-chinh` — Windows 2 bước + nút/lệnh `"xuất luôn"` + 40 ô `Cđ bộ nhớ` + VNC; Linux 4 bước + cảnh báo `Sáng = Bắn ngược` + mốc `Điểm` + van `1→192`), và Tính mẫu (`/tinh-mau` → đẩy sang `BB Chạy thử` / `Form lưu mẫu` trong Dexie).
- Cổng CI cục bộ xanh 5/5: `npx tsc --noEmit` (0 lỗi) · `npm test` (58/58 đạt) · `npm run build` · `npm run build:mobile`. Không chạm bất kỳ file nào thuộc quyền Track A; không thêm package.
- **Visual QA (Playwright Chromium — `390×844` Mobile & `1280×800` Desktop):** tất cả màn hình Đạt (`overflowPx: 0`, không cắt chữ, vùng chạm ≥ 44×44px, 0 lỗi console, trạng thái rỗng/đang tải/offline đều có giao diện). **QA sign-off: ĐẠT**.
- **Trạng thái:** Mở — mời Lead Architect (Claude Code) thực hiện Gate check và bấm Merge PR #3.

---

## 6. Sổ dữ liệu (tóm tắt)

| Loại | Số mục | Ví dụ |
|---|---|---|
| `[DISCREPANCY]` | 2 | KIX640 Pro: 128 vs 64 súng · LZB-120-M3: 70–120 vs 80–120 túi/h |
| `[CẦN XÁC NHẬN]` | 10 | NY3 "20 HP" vs 2,2 kW · mã X4808-BS · định nghĩa % Tỷ lệ thu hồi · luồng wizard Windows/Linux · Canh biên BF 512/513 · dòng biến tần Inovance · 7 E-Form… |
| `Đang cập nhật từ Kỹ sư trưởng` | nhiều | Thông số các model, dải Độ trễ/Mở/Giữ mới, C.kim, mã van LD/LT đầy đủ, tiền tố URL Base Workflow… |

Chi tiết: `docs/DATA_REGISTER.md`.
