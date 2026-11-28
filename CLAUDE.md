# CLAUDE.md — Track A (Claude Code) · Hopphat TechOps Pro v2

> Bạn là **Track A — Backend / Data / Engine**. Làm việc trên nhánh `track-a/backend`, mở PR vào `main`.
> Track B (Antigravity) làm UI trên nhánh `track-b/frontend` theo `.antigravityrules`.
> Bảng phân quyền, checklist và hộp thư bàn giao: **`AGENT_BOARD.md`** — đọc trước mỗi phiên.

## 1. Quyền sở hữu (KHOÁ)

| Track A ĐƯỢC sửa | Track A KHÔNG được sửa (của Track B) |
|---|---|
| `docs/` | `src/components/` |
| `src/types/contracts.ts` (+ `src/types/*.d.ts`) | `src/app/(pages)/` |
| `src/data/` | `public/` (trừ file PWA tự sinh đã gitignore) |
| `src/lib/` | `src/app/layout.tsx`, `src/app/globals.css` |
| `src/app/api/` | |
| `supabase/` | |
| `capacitor.config.ts` | |
| Cấu hình gốc: `package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `vitest.config.mts`, `scripts/`, `.github/`, `.gitignore`, `.env.example`, `CLAUDE.md`, `.antigravityrules`, `AGENT_BOARD.md` | |

Cần thay đổi ở vùng của Track B → ghi vào **Hộp thư** trong `AGENT_BOARD.md`, không tự sửa.

## 2. Nguyên tắc sản phẩm

- **Single-User, Offline-First.** KHÔNG màn hình đăng nhập, KHÔNG vai trò `customer`, KHÔNG RBAC, KHÔNG RLS policy chặn dữ liệu, KHÔNG thêm lớp bảo mật Điều 9.
- Dữ liệu chính: **IndexedDB qua Dexie** (`src/lib/db.ts`). Supabase chỉ là backup tùy chọn (`/api/sync-backup`).
- Mọi luồng hiện trường (hiệu chỉnh, tính mẫu, E-Form, vật tư, backup JSON/QR) phải chạy **không cần mạng**. Chỉ AI Copilot/Vision và đồng bộ Supabase cần mạng.
- Bản APK = static export (`npm run build:mobile`, `BUILD_TARGET=capacitor`): `route.ts` bị loại qua `pageExtensions`; APK gọi API qua `NEXT_PUBLIC_API_BASE_URL`.
  **Quy ước:** page/layout dùng `.tsx`, route handler dùng `.ts`.

## 3. Quy tắc dữ liệu (`src/data/`) — KHÔNG tự bịa thông số

- Thiếu nguồn → `value: null`, `status: "pending"`, ghi đúng chuỗi **`"Đang cập nhật từ Kỹ sư trưởng"`** (hằng `PENDING`).
- Nguồn mâu thuẫn → `status: "discrepancy"`, giữ mọi giá trị trong `alternatives`, cờ bắt đầu bằng **`[DISCREPANCY]`** (`discrepancyFlag()`). Không chọn hộ.
- Điểm cần xác nhận (không phải mâu thuẫn) → `verifyFlag()` → `[CẦN XÁC NHẬN]`.
- Tham chiếu tài liệu hãng (vd. manual Inovance) → `status: "reference"`.
- Nhãn HMI (`label`) giữ **nguyên văn** trên màn hình máy. Slug Base.vn giữ nguyên văn.
- Mọi thay đổi dữ liệu phải cập nhật `docs/DATA_REGISTER.md`.
- Đơn vị theo SI / TCVN 7870 (IEC 80000): `kW`, `s`, `g`, `%`; nhãn HMI giữ nguyên cách ghi trên máy.

## 4. Hợp đồng `src/types/contracts.ts`

- Nguồn sự thật duy nhất cho kiểu dữ liệu dùng chung. Track B chỉ `import type`.
- Đổi kiểu đang dùng = breaking → tăng `CONTRACTS_VERSION`, ghi Hộp thư cho Track B.
- Engine trong `src/lib/` là hàm thuần khi có thể (wizard dùng reducer) để Track B gọi trực tiếp.

## 5. AI (`/api/ai/*`)

- SDK `@anthropic-ai/sdk`, model mặc định `claude-opus-5-5` (ghi đè `ANTHROPIC_MODEL`), `output_config.effort: "medium"`, server-side fallback `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`).
- System prompt + cơ sở tri thức tất định (`src/lib/ai/knowledge.ts`) để prompt caching hoạt động — không đưa timestamp/ID vào system.
- Vision dùng structured outputs (`betaZodOutputFormat`) và làm giàu kết quả bằng `src/data`.

## 6. Lệnh kiểm tra (bắt buộc trước khi push)

```bash
npm ci
npx tsc --noEmit        # 0 lỗi
npm test                # vitest
npm run build           # web + PWA + API
npm run build:mobile    # static export cho Capacitor
```

CI (`.github/workflows/ci.yml`) chạy các bước trên cho mọi PR vào `main`.

## 7. Quy trình Git

- Nhánh: `track-a/backend`. Commit nhỏ, message tiếng Việt hoặc Anh rõ ràng.
- Cập nhật checklist + Hộp thư trong `AGENT_BOARD.md` trong cùng PR.
- Không force-push lên `main`, không sửa nhánh `track-b/frontend`.
