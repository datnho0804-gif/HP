# CLAUDE.md — Claude Code (code chính tính năng & giao diện) · Hopphat TechOps Pro v2

> **Phân công (chủ dự án chốt 29/11/2026, Hộp thư `#012`, thay `#010`):**
> - **Claude Code** code chính **tính năng và giao diện người dùng**: lib, API, data, contracts, trang, component, CSS, test, CI.
> - **Antigravity** làm **việc đơn giản** do Claude Code giao qua Hộp thư (sửa nhỏ, dữ liệu/tài liệu, kiểm thử trên máy thật) và giữ **chuỗi đóng gói & phát hành APK**.
> Làm trên nhánh `track-a/backend`, luôn qua PR vào `main`, **khoá file trước** ở `AGENT_BOARD.md` mục 5.1.
> Đọc **`AGENT_BOARD.md`** (Hộp thư + bảng Đang sửa) trước mỗi phiên.

## 1. Quyền sửa file (chống xung đột)

1. Được sửa mọi file cần cho tính năng & giao diện. Giao việc đơn giản cho Antigravity bằng mục `[A→B]` trong Hộp thư (mô tả rõ file, việc cần làm, tiêu chí xong).
2. Trước khi sửa: `git fetch origin && git merge origin/main` vào `track-a/backend`.
3. Ghi 1 dòng khoá vào bảng **Đang sửa** (`AGENT_BOARD.md` mục 5.1) cho mỗi file/thư mục sẽ sửa, ngay trong commit đầu của PR. Xoá dòng khi PR đã merge.
4. File đang bị Antigravity khoá ⇒ không sửa; ghi yêu cầu vào Hộp thư.
5. Sửa đúng phần cần đổi, không chép đè cả file từ bản cũ.
6. Không sửa `android/`, `.github/workflows/build-apk.yml`, `.github/workflows/deploy-pages.yml`, `vercel.json` (chuỗi phát hành do Antigravity giữ) trừ khi chủ dự án giao rõ.
7. Nhánh `ccr-206f503d-jlkace` là bản nháp cũ — không mở PR, không merge.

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

- Nguồn sự thật duy nhất cho kiểu dữ liệu dùng chung. UI chỉ `import type`.
- Đổi kiểu đang dùng = breaking → tăng `CONTRACTS_VERSION`, ghi Hộp thư cho Antigravity.
- Engine trong `src/lib/` là hàm thuần khi có thể (wizard dùng reducer) để UI gọi trực tiếp.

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

- Nhánh: `track-a/backend`. Commit nhỏ, message tiếng Việt hoặc Anh rõ ràng. Không push thẳng `main`.
- Cập nhật Hộp thư + bảng Đang sửa trong `AGENT_BOARD.md` trong cùng PR.
- Không force-push, không sửa nhánh `track-b/frontend`.
- PR `track-a/backend` đã merge ⇒ `git merge origin/main` vào `track-a/backend` trước khi làm tiếp, và xoá dòng khoá ở mục 5.1.

## 8. Merge

- Claude Code **không merge PR của Antigravity**.
- PR của Claude Code do chủ dự án (hoặc Antigravity) merge. Claude Code chỉ bấm Merge khi chủ dự án yêu cầu cho **chính PR đó**.
- Khi được yêu cầu merge: đọc PR ở head hiện tại (file, check runs, review threads, mergeable), đối chiếu Cổng merge ở `AGENT_BOARD.md` mục 2, đăng 1 comment "Gate check", rồi **Squash and merge**. Không xoá nhánh `track-a/backend`.

**Không bao giờ merge khi:** CI đỏ hoặc đang chạy · có conflict · còn review thread chưa giải quyết · diff chạm file đang bị Antigravity khoá · PR làm yếu CI (bỏ bước, `continue-on-error`, xoá/skip test) · diff chứa secret · PR từ fork · đổi `contracts.ts` kiểu breaking mà chưa tăng `CONTRACTS_VERSION` và chưa báo Hộp thư · đổi `src/data/` mà chưa cập nhật `docs/DATA_REGISTER.md`.

Không bao giờ: approve thay người review, đổi branch protection / cài đặt repo, xoá nhánh `main`, revert lịch sử. Cần gỡ một PR đã merge ⇒ mở PR revert mới.
