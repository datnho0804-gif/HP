# Hopphat TechOps Pro v2

Ứng dụng PWA cá nhân (Single-User, Offline-First, đóng gói Android APK bằng Capacitor) hỗ trợ kỹ sư dịch vụ **Công ty TNHH Thiết bị Công nghệ Hợp Phát** — hiệu chỉnh máy phân loại ngành điều (HMI Windows & Linux), tính mẫu chạy thử, 7 E-Form, vật tư trên xe, sao lưu JSON/QR ngoại tuyến, AI Copilot/Vision.

## Phát triển song song 2 AI

| Track | Vai trò | Công cụ | Nhánh | Luật |
|---|---|---|---|---|
| A — Backend / Data / Engine | Chỉ huy kiến trúc (Lead Architect) — review & merge PR vào `main` | Claude Code | `track-a/backend` | [`CLAUDE.md`](CLAUDE.md) |
| B — Frontend / UI | Đội trưởng Giao diện & Kiểm thử (Frontend & Visual QA Lead) | Antigravity | `track-b/frontend` | [`.antigravityrules`](.antigravityrules) |

Bảng phân quyền, cổng merge, checklist, hộp thư bàn giao: [`AGENT_BOARD.md`](AGENT_BOARD.md).

## Lệnh

```bash
npm ci
npm run dev            # http://localhost:3000
npx tsc --noEmit       # type-check
npm test               # unit test (vitest)
npm run build          # web: PWA + API
npm run build:mobile   # static export out/ cho Capacitor
npm run cap:sync       # build:mobile + cap sync android (sau khi đã `npx cap add android`)
```

Biến môi trường: [`.env.example`](.env.example) — bỏ trống vẫn chạy offline.

## Tài liệu

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — kiến trúc, build, API, Dexie, backup
- [`docs/DATA_REGISTER.md`](docs/DATA_REGISTER.md) — dữ liệu `PENDING` / `[DISCREPANCY]` cần Kỹ sư trưởng xác nhận
- [`docs/TRACK_B_INTEGRATION.md`](docs/TRACK_B_INTEGRATION.md) — hướng dẫn dùng lõi cho Track B
- [`supabase/schema.sql`](supabase/schema.sql) — backup tùy chọn
