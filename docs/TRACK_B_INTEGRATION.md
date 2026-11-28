# Hướng dẫn tích hợp cho Track B

| Document Control | |
|---|---|
| Mã tài liệu | HP-TOP2-INTEG-B |
| Phiên bản | 1.0 |
| Ngày | 28/11/2026 |
| Người soạn | Track A (Claude Code) |
| Áp dụng | `contracts.ts` v2.0.0 |

Mọi đoạn code dưới đây là ví dụ cho `src/components/` và `src/app/(pages)/` (vùng Track B). Không sửa file của Track A — cần gì ghi vào Hộp thư `AGENT_BOARD.md`.

## 1. Khởi đầu

```tsx
// src/app/layout.tsx (Track B tạo)
import "./globals.css"; // dòng đầu globals.css: @import "tailwindcss";
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
```

- Trang: `src/app/(pages)/page.tsx` (trang chủ), `src/app/(pages)/may/page.tsx`…
- Đuôi `.tsx`. Không Server Actions / `cookies()` / `headers()` (bản APK là static export).
- Thành phần dùng Dexie phải là Client Component (`"use client"`).

## 2. Đọc / ghi dữ liệu (Dexie)

```tsx
"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb, newId, nowIso } from "@/lib/db";
import type { MachinePassport } from "@/types/contracts";

export function PassportList() {
  const passports = useLiveQuery(() => getDb().passports.orderBy("updatedAt").reverse().toArray(), []);
  if (!passports) return <p>Đang tải…</p>;
  return <ul>{passports.map((p) => <li key={p.id}>{p.modelCode} — {p.customerName}</li>)}</ul>;
}

async function createPassport(input: Pick<MachinePassport, "modelCode" | "serial" | "customerName">) {
  const now = nowIso();
  const { inferHmiSystem, findMachine } = await import("@/data");
  await getDb().passports.add({
    ...input,
    id: newId(),
    family: findMachine(input.modelCode)?.family ?? null,
    hmiSystem: inferHmiSystem(input.modelCode),
    events: [],
    createdAt: now,
    updatedAt: now,
  });
}
```

Luôn cập nhật `updatedAt` khi sửa bản ghi — backup `merge` dựa vào trường này.

## 3. Dữ liệu chuẩn & cờ

```tsx
import { MACHINES, PENDING, FAMILY_LABELS } from "@/data";

// Hiển thị spec: value null ⇒ in PENDING; status "discrepancy" ⇒ in đủ alternatives + cờ
function SpecValue({ spec }: { spec: import("@/types/contracts").SpecEntry }) {
  if (spec.status === "discrepancy") return <span>[DISCREPANCY] {spec.alternatives?.join(" vs ")} {spec.unit}</span>;
  if (spec.value === null) return <span>{PENDING}</span>;
  return <span>{spec.value} {spec.unit}</span>;
}
```

Link Base.vn: `resolveBaseLinkUrl(link, prefix)` — `prefix` đọc từ setting `SETTING_KEYS.baseWorkflowUrlPrefix`; trả `null` ⇒ hiển thị slug + nút copy.

## 4. Wizard hiệu chỉnh (Dual-HMI)

```tsx
"use client";
import { useReducer } from "react";
import { createWizard, getStepControls, stepIssues, wizardReducer, getControlPath } from "@/lib/calibration-engine";

export function CalibrationWizard({ modelCode }: { modelCode: string }) {
  const [state, dispatch] = useReducer(wizardReducer, undefined, () => createWizard("windows", { modelCode }));
  const controls = getStepControls(state);
  return (
    <section>
      <h2>Bước {state.currentStep}/{state.totalSteps}</h2>
      {controls.map((c) => (
        <label key={c.id}>
          {getControlPath(state.system, c.id).join(" › ")}
          {/* number: dispatch({ type: "SET_VALUE", controlId: c.id, value: Number(v) }) */}
        </label>
      ))}
      {stepIssues(state).map((i, k) => <p key={k} data-level={i.level}>{i.message}</p>)}
      <button onClick={() => dispatch({ type: "XUAT_LUON" })}>Xuất luôn</button>
      <button onClick={() => dispatch({ type: "NEXT" })}>Tiếp</button>
      <button onClick={() => dispatch({ type: "FINISH" })}>Hoàn tất</button>
    </section>
  );
}
```

- `createWizardForModel(code)` tự chọn `windows`/`linux`; trả `null` ⇒ hỏi người dùng chọn hệ HMI.
- Lệnh gõ/nói tự do: `dispatch({ type: "COMMAND", text })` (nhận "xuất luôn", "tiếp", "quay lại", "bước 2"…).
- Render control theo `kind`: `number` (ô số + `range`/`unit`/`references`), `enum` (`options`), `toggle`, `text`/`list`, `action` (nút hướng dẫn), `info`.
- Lưu công thức: `recipeFromWizard(state, { passportId })` → kiểm `validateRecipe()` → `getDb().recipes.put(...)`.
- Windows: `buildWindowsMemoryMap(recipes, passportId)` cho lưới 40 ô "Cđ bộ nhớ". Linux: `linuxModelNames()` cho danh sách "Cấu hình".
- Linux: `quickTestSequence()` (1→192), `describePoint(diem)`, `isReverseEject(values)`, `getLanRemoteDefaults()`.
- Windows: `extractVncCode(raw)` → 4 số cuối "Htrợ từ xa".

## 5. Tính mẫu → E-Form

```ts
import { calculateSample, toBBChayThuFields, formatPct } from "@/lib/sample-calculator";
const out = calculateSample({ feed, accept, reject, batch, product });
if (out.ok) {
  const values = toBBChayThuFields(input, out.result); // id field theo EFORM_DEFINITIONS["bb-chay-thu"]
  // out.result.warnings: hiển thị cảnh báo cân bằng khối lượng / thiếu dữ liệu
} else {
  // out.issues: lỗi theo field ("accept.sampleG"…)
}
```

## 6. E-Form

Render động từ `EFORM_DEFINITIONS[type].fields` (`type`, `unit`, `options`, `required`, `source`). Lưu `EFormRecord` vào `getDb().eforms`. Nút "Mở Base.vn" dùng `getBaseLink(def.baseLinkKey)`.

## 7. Vật tư trên xe

```ts
import { recordMovement, computeVehicleStock, pendingXuatLenhMovements, buildXuatLenhText, markExportedToXuatLenh } from "@/lib/spare-parts-log";
const res = await recordMovement(getDb(), { itemId, kind: "xuat-dung", qty: 2, customerName });
if (!res.ok) showIssues(res.issues); // warning tồn âm ⇒ hỏi lại rồi gọi với { allowWarnings: true }
const text = buildXuatLenhText({ movements: await pendingXuatLenhMovements(getDb()), items, technicianName });
await navigator.clipboard.writeText(text);
await markExportedToXuatLenh(getDb(), movements.map((m) => m.id));
```

## 8. Sao lưu

```ts
import { exportBackup, serializeBundle, backupFileName, parseBackupJson, importBackup,
         encodeBundleToQrFrames, renderQrDataUrls, QrFrameAssembler, FIELD_SHARE_COLLECTIONS } from "@/lib/offline-backup";

// JSON
const bundle = await exportBackup(getDb());
download(backupFileName(bundle), serializeBundle(bundle));
const parsed = await parseBackupJson(await file.text());
if (parsed.ok) await importBackup(getDb(), parsed.bundle, "merge");

// QR (chia sẻ Passport/Recipe/E-Form giữa 2 máy)
const share = await exportBackup(getDb(), { collections: FIELD_SHARE_COLLECTIONS, passportIds: [id] });
const images = await renderQrDataUrls(encodeBundleToQrFrames(share)); // trình chiếu lần lượt
const asm = new QrFrameAssembler(); // mỗi lần quét: asm.add(text) → progress; complete ⇒ await asm.assemble()
```

## 9. AI & đồng bộ

```ts
import { askCopilot, analyzeImage, blobToBase64, pushBackup, isApiError } from "@/lib/api/client";
const res = await askCopilot({ question, context: { modelCode, hmiSystem } }, { baseUrl, token });
if (isApiError(res)) showError(res.message); // AI_NOT_CONFIGURED / offline ⇒ "Cần mạng"
const img = await blobToBase64(photo); // nên thu nhỏ ảnh ≤ 1600 px trước
const vis = await analyzeImage({ ...img, task: "hmi-screen", hint: { modelCode } });
```

`baseUrl` / `token` đọc từ setting `api.baseUrl` / `api.token` (bỏ trống cho bản web).
