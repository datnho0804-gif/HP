---
description: Kiểm tra và đồng bộ cấu hình 12 file Google Drive + 2 trang web từ Sổ ghi chú HP qua hp-sources-manifest.json, drive-sync.ts và /settings/knowledge.
---
// turbo-all

1. Kiểm tra tính toàn vẹn của `src/data/hp-sources-manifest.json` (đủ 12 Google Drive File IDs + 2 Web URLs + Folder ID mặc định).
2. Kiểm tra module `src/lib/drive-sync.ts` và API `/api/sync-knowledge` (`src/app/api/sync-knowledge/route.ts`).
3. Nếu CLI `gdrive` đã đăng nhập trong môi trường, đối chiếu danh sách tệp trong thư mục HP:
```bash
gdrive readonly ls 1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL --max 50 || true
```
4. Chạy unit test xác nhận luồng đồng bộ và kiểm tra trang `/settings/knowledge`:
```bash
npx tsc --noEmit && npm test
```
