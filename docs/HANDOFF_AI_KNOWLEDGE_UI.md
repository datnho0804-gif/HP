# Bàn giao giao diện — Copilot tự học & Kho tri thức (Track A → Track B)

| Document Control | |
|---|---|
| Mã tài liệu | HP-TOP2-HANDOFF-AIKB |
| Phiên bản | 1.0 |
| Ngày | 28/11/2026 |
| Người soạn | Track A — Lead Architect (Claude Code) |
| Người thực hiện | Track B — Antigravity |
| Hợp đồng | `contracts.ts` v2.1.0 (chỉ bổ sung, không phá kiểu cũ) |

Track A đã làm xong phần lõi (`src/lib/knowledge/*`, `src/lib/ai/*`, `/api/ai/copilot`, `/api/knowledge/*`). Phần giao diện dưới đây thuộc vùng Track B nên Track A **không tự sửa**. Mã component bên dưới đã type-check với lõi hiện tại — Track B có thể dùng nguyên văn hoặc chỉnh theo hệ thiết kế.

## 1. Những gì đã chạy KHÔNG cần sửa giao diện

- `askCopilot()` (`@/lib/api/client`) tự truy xuất tri thức trên máy, gửi kèm câu hỏi (RAG), ghi nhật ký hỏi đáp, chạy học hằng ngày (tối đa 1 lần/ngày) và trả thêm `sources`, `interactionId`.
- Câu trả lời đã có sẵn mục **"Nguồn tham khảo"** ở cuối — giao diện cũ hiển thị được ngay.
- Mặc định: tra cứu web **bật**, chế độ **Nhanh** (đọc từ setting `ai.webSearch`, `ai.mode`).
- Offline / chưa cài AI: câu trả lời nội bộ kèm trích đoạn tài liệu liên quan trong máy.

## 2. Việc Track B cần làm

1. Tạo `src/components/ai/CopilotLearning.tsx` (mã ở mục 3).
2. Tạo `src/components/ai/KnowledgeBasePanel.tsx` (mã ở mục 4).
3. `src/app/(pages)/ai-copilot/page.tsx`:
   - `import { AnswerFeedback, CopilotOptionsBar } from "@/components/ai/CopilotLearning";`
   - state `const [interactionIds, setInteractionIds] = useState<Record<number, string>>({});`
   - sau `setHistory([...nextHistory, { role: "assistant", content: res.answer }])`: nếu `res.interactionId` thì `setInteractionIds((m) => ({ ...m, [nextHistory.length]: res.interactionId! }))`
   - trong khối hiển thị lượt assistant: `{interactionIds[idx] ? <AnswerFeedback interactionId={interactionIds[idx]} /> : null}`
   - đặt `<CopilotOptionsBar />` ngay trên form hỏi.
4. `src/app/(pages)/settings/knowledge/page.tsx`:
   - chèn `<KnowledgeBasePanel />` sau phần tiêu đề (ẩn với vai trò khách hàng nếu còn dùng vai trò).
   - **Sửa thông báo gây hiểu nhầm**: hiện báo "✓ Đồng bộ thành công 14/14 nguồn" trong khi `syncHpKnowledge` chỉ nạp DANH MỤC manifest, không tải nội dung file Drive. Đề xuất: "Đã nạp danh mục N nguồn Sổ HP. Nội dung tài liệu Drive chưa được tải — AI dùng Kho tri thức tự học." Track A sẽ đổi `verifiedCount`/`synced` trong `src/lib/drive-sync.ts` cùng lúc khi Track B nhận việc (ghi `[B→A]`), để hai bên khớp nhau.
5. Visual QA 390×844 & 1280×800 cho 2 màn trên, ghi bảng + `QA sign-off` trong PR.

## 3. `src/components/ai/CopilotLearning.tsx`

```tsx
"use client";

/**
 * Thành phần giao diện cho Copilot tự học:
 *  - CopilotOptionsBar: bật/tắt tra cứu web, chọn chế độ Nhanh / Suy luận kỹ (lưu trong Cài đặt).
 *  - AnswerFeedback: kỹ sư đánh giá Đúng/Sai và sửa câu trả lời ⇒ thành tri thức "thực tế hiện trường".
 */
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { SETTING_KEYS, getDb, setSetting } from "@/lib/db";
import { rateInteraction } from "@/lib/knowledge/learning";

function useBoolSetting(key: string, fallback: boolean): [boolean, (v: boolean) => void] {
  const row = useLiveQuery(() => (typeof indexedDB === "undefined" ? undefined : getDb().settings.get(key)), [key]);
  const value = row ? Boolean(row.value) : fallback;
  return [value, (v) => void setSetting(getDb(), key, v)];
}

export function CopilotOptionsBar() {
  const [webSearch, setWebSearch] = useBoolSetting(SETTING_KEYS.aiWebSearch, true);
  const modeRow = useLiveQuery(() => (typeof indexedDB === "undefined" ? undefined : getDb().settings.get(SETTING_KEYS.aiMode)), []);
  const mode = modeRow?.value === "deep" ? "deep" : "fast";
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="hp-touch inline-flex cursor-pointer items-center gap-2 font-semibold">
        <input type="checkbox" className="h-5 w-5" checked={webSearch} onChange={(e) => setWebSearch(e.target.checked)} />
        Tra cứu web khi cần
      </label>
      <div role="radiogroup" aria-label="Chế độ trả lời" className="inline-flex overflow-hidden rounded-md border border-[var(--hp-border-strong)]">
        {(
          [
            { v: "fast", label: "Nhanh" },
            { v: "deep", label: "Suy luận kỹ" },
          ] as const
        ).map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={mode === o.v}
            onClick={() => void setSetting(getDb(), SETTING_KEYS.aiMode, o.v)}
            className={`hp-touch px-3 py-1.5 font-semibold ${mode === o.v ? "bg-[#0b4ea2] text-white" : "bg-[var(--hp-panel)]"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AnswerFeedback({ interactionId }: { interactionId: string }) {
  const [state, setState] = useState<"idle" | "editing" | "saved">("idle");
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const [correction, setCorrection] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(r: "up" | "down", text?: string) {
    setBusy(true);
    await rateInteraction(getDb(), interactionId, r, text);
    setRating(r);
    setBusy(false);
    setState("saved");
  }

  if (state === "saved") {
    return (
      <p className="mt-2 text-xs font-semibold text-[var(--hp-muted)]" role="status">
        {rating === "up" ? "✓ Đã ghi nhận câu trả lời đúng." : "✓ Đã lưu câu trả lời đúng — lần sau AI sẽ dùng thông tin này."}
      </p>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2 text-xs">
        <button type="button" disabled={busy} onClick={() => save("up")} className="hp-touch rounded border border-[var(--hp-border-strong)] px-2.5 py-1 font-semibold">
          👍 Đúng
        </button>
        <button type="button" disabled={busy} onClick={() => setState("editing")} className="hp-touch rounded border border-[var(--hp-border-strong)] px-2.5 py-1 font-semibold">
          👎 Sai / Sửa lại
        </button>
      </div>
      {state === "editing" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save("down", correction);
          }}
        >
          <label htmlFor={`fix-${interactionId}`} className="block text-xs font-semibold">
            Câu trả lời đúng (theo thực tế hiện trường)
          </label>
          <textarea
            id={`fix-${interactionId}`}
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
            rows={3}
            className="w-full rounded-md border border-[var(--hp-border-strong)] px-2 py-1.5 text-sm"
          />
          <button type="submit" disabled={busy} className="hp-touch rounded-md bg-[#0b4ea2] px-3 py-1.5 text-xs font-bold text-white">
            Lưu để AI học
          </button>
        </form>
      )}
    </div>
  );
}
```

## 4. `src/components/ai/KnowledgeBasePanel.tsx`

```tsx
"use client";

/** Bảng "Kho tri thức tự học": số liệu thật trong máy, chạy học ngay, xuất/nhập gói tri thức. */
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { SETTING_KEYS, getDb } from "@/lib/db";
import { runDailyLearning } from "@/lib/knowledge/daily";
import { createKnowledgePack, validateKnowledgePack } from "@/lib/knowledge/pack";
import { knowledgeStats, upsertChunks } from "@/lib/knowledge/store";
import { formatDateVi } from "@/lib/text";

const ORIGIN_LABELS = {
  "web-harvest": "Tài liệu web thu thập (tham chiếu)",
  "field-case": "Ca hiện trường đã hoàn tất",
  calibration: "Công thức hiệu chỉnh",
  "engineer-correction": "Kỹ sư sửa câu trả lời AI",
  "manual-import": "Nhập tay",
} as const;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function KnowledgeBasePanel() {
  const stats = useLiveQuery(() => (typeof indexedDB === "undefined" ? undefined : knowledgeStats(getDb())), []);
  const lastRun = useLiveQuery(() => (typeof indexedDB === "undefined" ? undefined : getDb().settings.get(SETTING_KEYS.knowledgeLastDailyRunAt)), []);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function learnNow() {
    setBusy(true);
    setMsg(null);
    const r = await runDailyLearning(getDb(), { force: true });
    const parts = [
      r.learning ? `${r.learning.cases} ca hiện trường, ${r.learning.calibrations} công thức` : null,
      r.pulled ? `tải về ${r.pulled.inserted + r.pulled.updated} đoạn mới` : null,
      r.pushed !== null ? `gửi lên ${r.pushed} đoạn` : null,
    ].filter(Boolean);
    setMsg(`Đã học: ${parts.join(" · ") || "không có dữ liệu mới"}.${r.errors.length ? ` Lưu ý: ${r.errors.join(" ")}` : ""}`);
    setBusy(false);
  }

  return (
    <section aria-labelledby="kb-heading" className="hp-panel space-y-4 p-4 sm:p-5">
      <div>
        <h2 id="kb-heading" className="text-lg font-bold">
          Kho tri thức tự học (AI dùng để trả lời)
        </h2>
        <p className="mt-1 text-sm text-[var(--hp-muted)]">
          Lớn dần mỗi ngày từ ca sự cố đã xử lý, công thức đã lưu, phần kỹ sư sửa câu trả lời và tài liệu web về các máy Hợp Phát phân phối (thu thập hằng đêm trên máy chủ). Tài liệu web chỉ là tham chiếu, không thay dữ liệu chuẩn.
        </p>
      </div>

      {stats ? (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="hp-subpanel p-3">
            <dt className="text-xs text-[var(--hp-muted)]">Tổng số đoạn tri thức</dt>
            <dd className="hp-num text-2xl font-bold">{stats.total}</dd>
          </div>
          <div className="hp-subpanel p-3">
            <dt className="text-xs text-[var(--hp-muted)]">Số mã máy có tri thức riêng</dt>
            <dd className="hp-num text-2xl font-bold">{stats.machines}</dd>
          </div>
          {(Object.keys(ORIGIN_LABELS) as (keyof typeof ORIGIN_LABELS)[]).map((k) => (
            <div key={k} className="hp-subpanel flex items-center justify-between p-3">
              <dt className="text-sm">{ORIGIN_LABELS[k]}</dt>
              <dd className="hp-num font-bold">{stats.byOrigin[k]}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-[var(--hp-muted)]">Đang đọc kho tri thức…</p>
      )}

      <p className="text-sm text-[var(--hp-muted)]">
        Lần học gần nhất: {lastRun?.value ? formatDateVi(String(lastRun.value)) : "chưa chạy"}
      </p>

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={learnNow} className="hp-touch rounded-md bg-[#0b4ea2] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
          {busy ? "Đang học…" : "Học ngay từ dữ liệu hiện trường"}
        </button>
        <button
          type="button"
          onClick={async () => {
            const pack = await createKnowledgePack(await getDb().knowledgeChunks.toArray());
            download(`hopphat-knowledge-${pack.generatedAt.slice(0, 10)}.json`, JSON.stringify(pack));
          }}
          className="hp-touch rounded-md border border-[var(--hp-border-strong)] px-4 py-2 text-sm font-bold"
        >
          Xuất gói tri thức
        </button>
        <label className="hp-touch inline-flex cursor-pointer items-center rounded-md border border-[var(--hp-border-strong)] px-4 py-2 text-sm font-bold">
          Nhập gói tri thức
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              let parsed: unknown;
              try {
                parsed = JSON.parse(await f.text());
              } catch {
                setMsg("File không phải JSON hợp lệ.");
                return;
              }
              const v = await validateKnowledgePack(parsed);
              if (!v.ok) {
                setMsg(`Gói không hợp lệ: ${v.errors.join(" ")}`);
                return;
              }
              const r = await upsertChunks(getDb(), v.pack.chunks);
              setMsg(`Đã nhập: ${r.inserted} mới, ${r.updated} cập nhật, ${r.skipped} trùng.`);
            }}
          />
        </label>
      </div>
      {msg && (
        <p className="text-sm font-semibold" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
```
