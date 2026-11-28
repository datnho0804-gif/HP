---
description: Quét toàn bộ workspace Hopphat TechOps Pro, đối chiếu các hạng mục Track A (Backend/Engines/Data) và Track B (5 Tab UI/Field Lab/PDF) đã hoàn tất vs còn thiếu.
---
// turbo-all

1. Kiểm tra trạng thái Git, nhánh hiện tại và danh sách file toàn dự án:
```bash
git status -s && git branch -a && find src public supabase .agent -maxdepth 4 | sort
```

2. Đối chiếu các module cốt lõi:
- **Contracts & Data Seeds:** `src/types/contracts.ts`, `src/data/machines.json`, `src/data/base-workflows.json`, `src/data/hp-sources-manifest.json`, `src/data/electrical-nodes.json`, `src/data/troubleshooting-tree.json`, cùng bộ dữ liệu TypeScript chuẩn trong `src/data/`.
- **Engines & Offline DB:** `src/lib/calibration-engine.ts`, `src/lib/infrastructure-calc.ts`, `src/lib/optical-validator.ts`, `src/lib/sample-calculator.ts`, `src/lib/offline-backup.ts`, `src/lib/spare-parts-log.ts`, `src/lib/offline-db.ts` (`db.ts`), `src/lib/drive-sync.ts`, `src/lib/supabase.ts`.
- **API Routes:** `/api/sync-knowledge`, `/api/ai/copilot`, `/api/ai/vision`, `/api/sync-backup`.
- **5 Tab UI & Field Lab:** `/dashboard` (`/`), `/settings/knowledge`, `/machines`, `/calculators`, `/ai-copilot`, `/field-lab`, `/passports`, `/reports`.

3. Chạy kiểm tra nhanh kiểu dữ liệu và bộ unit test:
```bash
npx tsc --noEmit && npm test
```

4. In bảng tổng hợp trạng thái (Hoàn tất / Đang thiếu / Cần sửa) cho từng module.
