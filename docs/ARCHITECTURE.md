# Kiến trúc — Hopphat TechOps Pro v2

| Document Control | |
|---|---|
| Mã tài liệu | HP-TOP2-ARCH |
| Phiên bản | 1.0 |
| Ngày | 28/11/2026 |
| Người soạn | Track A (Claude Code) |
| Phạm vi | Lõi kỹ thuật Track A — Giai đoạn 1 |

## 1. Mục tiêu

Ứng dụng PWA **cá nhân** (Single-User) cho kỹ sư dịch vụ Công ty TNHH Thiết bị Công nghệ Hợp Phát: hiệu chỉnh máy phân loại ngành điều (2 hệ HMI), tính mẫu chạy thử, 7 E-Form, vật tư trên xe, sao lưu ngoại tuyến. Chạy **100% offline**; đóng gói Android APK bằng Capacitor.

Không có: đăng nhập, vai trò `customer`, RBAC, RLS policy, lớp bảo mật Điều 9.

## 2. Stack

| Thành phần | Phiên bản | Ghi chú |
|---|---|---|
| Next.js (App Router) | 16.4 | Build bằng **webpack** (`--webpack`) vì `@ducanh2912/next-pwa` là plugin webpack |
| TypeScript | 5.9 (strict) | Giữ 5.x để tương thích type-check của Next/Vitest |
| Tailwind CSS | 4.3 | Qua `@tailwindcss/postcss`; Track B import trong `globals.css` |
| Dexie | 4.4 | IndexedDB — nguồn dữ liệu chính; `dexie-react-hooks` cho UI |
| `@ducanh2912/next-pwa` | 10.2.9 | Service worker (tắt ở dev và bản APK) |
| Capacitor | 8.6 | `capacitor.config.ts`, `webDir: out` |
| `@anthropic-ai/sdk` | 1.14 | Copilot / Vision (server-side) |
| `@supabase/supabase-js` | 2.x | Backup tùy chọn (server-side, service role) |
| `fflate`, `qrcode` | | Nén & sinh mã QR ngoại tuyến |
| Vitest + fake-indexeddb | | Unit test engine & Dexie |

## 3. Cấu trúc

```
src/
├─ types/contracts.ts        # Hợp đồng A↔B (CONTRACTS_VERSION 2.0.0)
├─ data/                     # Dữ liệu chuẩn — PENDING / [DISCREPANCY]
│  ├─ company.ts · base-links.ts · machines.ts
│  ├─ hmi-profiles.ts        # Cây menu Windows & Linux (nhãn nguyên văn)
│  ├─ diagnostics.ts         # Inovance Err02–Err14, DIP #8, van LD/LT
│  └─ eforms.ts              # 7 E-Form
├─ lib/
│  ├─ db.ts                  # Dexie schema v1, settings, deviceId
│  ├─ calibration-engine.ts  # Dual-HMI + wizard reducer
│  ├─ sample-calculator.ts   # % chất lượng mẫu → E-Form
│  ├─ offline-backup.ts      # JSON + QR nhiều khung, checksum SHA-256
│  ├─ spare-parts-log.ts     # Vật tư trên xe + văn bản Xuất lệnh
│  ├─ ai/                    # knowledge base, prompts, Anthropic client, vision schema
│  └─ api/                   # http helpers (server), supabase-server, client (Track B)
└─ app/api/                  # ai/copilot · ai/vision · sync-backup
supabase/schema.sql
```

## 4. Hai chế độ build

| Lệnh | Đầu ra | Gồm |
|---|---|---|
| `npm run build` | `.next/` (server) | Trang + PWA service worker + Route Handlers `/api/*` |
| `npm run build:mobile` | `out/` (static) | Trang tĩnh cho Capacitor; **không** có `/api/*` |

Cơ chế: khi `BUILD_TARGET=capacitor`, `next.config.ts` đặt `output: "export"` và `pageExtensions: ["tsx","jsx"]` ⇒ mọi `route.ts` bị bỏ qua. Bản APK gọi API của bản web đã deploy qua `NEXT_PUBLIC_API_BASE_URL` (CORS cho `capacitor://localhost`, `http(s)://localhost[:port]` + `CORS_ALLOWED_ORIGINS`).
`scripts/clean-pwa.mjs` xoá file service worker tự sinh trong `public/` trước khi export.

## 5. Dữ liệu cục bộ (Dexie `hopphat-techops-v2`, version 1)

| Bảng | Khoá & index | Kiểu |
|---|---|---|
| `passports` | `id`, serial, modelCode, customerName, updatedAt | `MachinePassport` |
| `recipes` | `id`, passportId, hmiSystem, slot, name, updatedAt | `Recipe` (Windows ô 1–40 / Linux tên Cấu hình) |
| `eforms` | `id`, type, passportId, status, createdAt, updatedAt | `EFormRecord` |
| `sparePartItems` | `id`, `&code` (duy nhất), updatedAt | `SparePartItem` |
| `sparePartMovements` | `id`, itemId, kind, at, passportId, exportedToXuatLenhAt, updatedAt | `SparePartMovement` |
| `calibrationSessions` | `id`, passportId, system, startedAt, updatedAt | `CalibrationSession` |
| `settings` | `key` | `SettingEntry` (`device.id`, `user.technicianName`, `base.workflowUrlPrefix`, `api.baseUrl`, `api.token`) |

Đổi schema ⇒ thêm `this.version(2).stores(...).upgrade(...)`, không sửa version 1.

## 6. Sao lưu ngoại tuyến

- **BackupBundle** (`format: "hopphat-techops-backup"`, `schemaVersion: 1`): `data` gồm các collection + `checksum` = SHA-256 của canonical JSON (key sắp xếp) phần `data`.
- Nhập: `merge` (last-write-wins theo `updatedAt`) hoặc `replace` (xoá collection có trong bundle). `device.id` máy đích không bị ghi đè; `api.token` không bao giờ được xuất.
- **QR nhiều khung:** `HPQR1|<transferId>|<i>/<n>|<payload>`; payload = base64url(zlib(JSON)), mặc định 800 ký tự/khung, mức sửa lỗi M. Ghép bằng `QrFrameAssembler` (thứ tự bất kỳ, bỏ trùng, từ chối khung khác lượt).

## 7. API

Mọi phản hồi: `{ ok: true, ... }` hoặc `ApiError { ok: false, error, message }`. Kiểu đầy đủ trong `contracts.ts` mục 11.

| Endpoint | Method | Body / Query | Thành công | Lỗi chính |
|---|---|---|---|---|
| `/api/ai/copilot` | POST | `CopilotRequest` (≤ 256 KB) | `CopilotResponse` | 400, 401, 422 REFUSED, 429, 502, 503 AI_NOT_CONFIGURED |
| `/api/ai/vision` | POST | `VisionRequest` (ảnh ≤ 5 MB) | `VisionResponse` (structured output + enrichment) | 400, 401, 413, 422, 429, 502, 503 |
| `/api/sync-backup` | POST | `BackupBundle` (≤ 20 MB) | 201 `SyncBackupPostResponse` (trùng checksum ⇒ 200, `deduplicated`) | 400, 401, 422 CHECKSUM_MISMATCH, 502, 503 SUPABASE_NOT_CONFIGURED |
| `/api/sync-backup` | GET | `?deviceId=&limit=` | `SyncBackupListResponse` | 502, 503 |
| `/api/sync-backup` | GET | `?id=<uuid>` | `SyncBackupGetResponse` (kiểm lại checksum) | 400, 404, 422 |

**AI:** model `claude-opus-5-5` (ghi đè `ANTHROPIC_MODEL`), `effort: "medium"`, server-side fallback `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) — khi model từ chối vì chính sách, API tự chạy lại trên model dự phòng. Kiến thức nền dựng tất định từ `src/data` và đặt `cache_control` để prompt caching. Vision dùng structured outputs (`betaZodOutputFormat`), sau đó tra mã ErrXX, model máy và dải thông số từ `src/data`.

## 8. Biến môi trường

Xem `.env.example`. Bỏ trống toàn bộ ⇒ app vẫn chạy offline; AI/Sync trả 503 có thông báo rõ.

| Biến | Phạm vi | Mục đích |
|---|---|---|
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | server | Copilot / Vision |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | server | Backup tùy chọn |
| `TECHOPS_API_TOKEN` | server | **Tùy chọn, mặc định tắt.** Khi đặt, API yêu cầu `Authorization: Bearer` — dùng nếu deploy công khai để người lạ không dùng hạn mức AI / ghi đè backup |
| `CORS_ALLOWED_ORIGINS` | server | Origin bổ sung |
| `NEXT_PUBLIC_API_BASE_URL` | client | Base URL API cho bản APK |

## 9. Supabase

`supabase/schema.sql`: bảng `backup_snapshots` (unique `device_id + checksum`), hàm `prune_backup_snapshots(keep)`. Không RLS policy. Quyền mặc định của `anon`/`authenticated` bị thu hồi (GRANT Postgres) vì app chỉ truy cập qua service role phía server — không ảnh hưởng luồng Single-User.

## 10. Quyết định kỹ thuật

| # | Quyết định | Lý do |
|---|---|---|
| K1 | Next 16 + `--webpack` | `@ducanh2912/next-pwa` (theo yêu cầu) chỉ hỗ trợ webpack; Turbopack là mặc định từ Next 16 |
| K2 | `pageExtensions` để loại `route.ts` khi export | Static export không hỗ trợ Route Handler POST; giữ API trong cùng repo |
| K3 | TypeScript 5.9 | TypeScript 7 (bản native) chưa chắc tương thích API type-check của Next/Vitest |
| K4 | Engine thuần + reducer | Track B dùng trực tiếp với `useReducer`, test không cần DOM |
| K5 | Checksum SHA-256 canonical JSON | Phát hiện file/QR hỏng hoặc bị sửa; khử trùng snapshot trên Supabase |
