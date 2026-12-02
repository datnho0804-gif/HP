"use client";

import { useEffect, useState } from "react";
import { SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";
import { rateInteraction } from "@/lib/knowledge/learning";

type AiMode = "fast" | "deep";

/**
 * Tuỳ chọn khi hỏi AI Cloud: chế độ Nhanh / Suy luận kỹ và tra cứu web.
 * Lưu vào setting `ai.mode`, `ai.webSearch` — `askCopilot()` tự đọc khi gửi câu hỏi.
 */
export function CopilotCloudOptions({ layout = "inline" }: { layout?: "inline" | "rows" } = {}) {
  const [mode, setMode] = useState<AiMode>("fast");
  const [webSearch, setWebSearch] = useState(true);
  const [autoMemorize, setAutoMemorize] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const db = getDb();
      const [m, w, mem] = await Promise.all([
        getSetting<AiMode>(db, SETTING_KEYS.aiMode, "fast"),
        getSetting<boolean>(db, SETTING_KEYS.aiWebSearch, true),
        getSetting<boolean>(db, SETTING_KEYS.aiAutoMemorize, true),
      ]);
      if (alive) {
        setMode(m === "deep" ? "deep" : "fast");
        setWebSearch(w !== false);
        setAutoMemorize(mem !== false);
      }
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  function chooseMode(next: AiMode) {
    setMode(next);
    void setSetting(getDb(), SETTING_KEYS.aiMode, next).catch(() => undefined);
  }

  function toggleWeb(next: boolean) {
    setWebSearch(next);
    void setSetting(getDb(), SETTING_KEYS.aiWebSearch, next).catch(() => undefined);
  }

  function toggleAutoMem(next: boolean) {
    setAutoMemorize(next);
    void setSetting(getDb(), SETTING_KEYS.aiAutoMemorize, next).catch(() => undefined);
  }

  if (layout === "rows") {
    return (
      <>
        <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[13px] font-semibold text-[var(--hp-ink)]">Mức suy luận</span>
          <div className="hp-segment sm:max-w-xs" role="radiogroup" aria-label="Chế độ AI Cloud">
            {(
              [
                { id: "fast", label: "Nhanh" },
                { id: "deep", label: "Suy luận kỹ" },
              ] as const
            ).map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={mode === o.id}
                aria-selected={mode === o.id}
                onClick={() => chooseMode(o.id)}
                className="hp-segment-item"
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="py-1">          <label className="flex min-h-[48px] cursor-pointer items-center gap-2.5 text-xs sm:text-sm">
            <span className="relative inline-flex shrink-0">
              <input
                type="checkbox"
                checked={webSearch}
                onChange={(e) => toggleWeb(e.target.checked)}
                className="peer sr-only"
                aria-describedby="copilot-web-hint"
              />
              <span className="h-6 w-11 rounded-full bg-[var(--hp-border-strong)] transition-colors peer-checked:[background-image:var(--hp-gradient-brand)] peer-focus-visible:ring-4 peer-focus-visible:ring-[var(--hp-accent)]/30" />
              <span className="hp-keep-white absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
            </span>
            <span>
              <strong>Tra cứu web</strong>
              <span id="copilot-web-hint" className="block text-[11px] text-[var(--hp-muted)]">
                Tìm web trực tuyến &amp; trích nguồn
              </span>
            </span>
          </label>
        </div>
        <div className="py-1">

          <label className="flex min-h-[48px] cursor-pointer items-center gap-2.5 text-xs sm:text-sm">
            <span className="relative inline-flex shrink-0">
              <input
                type="checkbox"
                checked={autoMemorize}
                onChange={(e) => toggleAutoMem(e.target.checked)}
                className="peer sr-only"
                aria-describedby="copilot-mem-hint"
              />
              <span className="h-6 w-11 rounded-full bg-[var(--hp-border-strong)] transition-colors peer-checked:bg-emerald-600 peer-focus-visible:ring-4 peer-focus-visible:ring-emerald-500/30" />
              <span className="hp-keep-white absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
            </span>
            <span>
              <strong>Tự ghi nhớ</strong>
              <span id="copilot-mem-hint" className="block text-[11px] text-[var(--hp-muted)]">
                Lưu câu trả lời sâu vào bộ nhớ AI
              </span>
            </span>
          </label>
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="hp-segment sm:max-w-xs" role="radiogroup" aria-label="Chế độ AI Cloud">
        {(
          [
            { id: "fast", label: "Nhanh" },
            { id: "deep", label: "Suy luận kỹ" },
          ] as const
        ).map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mode === o.id}
            aria-selected={mode === o.id}
            onClick={() => chooseMode(o.id)}
            className="hp-segment-item"
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-xs sm:text-sm">
          <span className="relative inline-flex shrink-0">
            <input
              type="checkbox"
              checked={webSearch}
              onChange={(e) => toggleWeb(e.target.checked)}
              className="peer sr-only"
              aria-describedby="copilot-web-hint"
            />
            <span className="h-6 w-11 rounded-full bg-[var(--hp-border-strong)] transition-colors peer-checked:[background-image:var(--hp-gradient-brand)] peer-focus-visible:ring-4 peer-focus-visible:ring-[var(--hp-accent)]/30" />
            <span className="hp-keep-white absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </span>
          <span>
            <strong>Tra cứu web</strong>
            <span id="copilot-web-hint" className="block text-[11px] text-[var(--hp-muted)]">
              Tìm web trực tuyến &amp; trích nguồn
            </span>
          </span>
        </label>

        <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-xs sm:text-sm">
          <span className="relative inline-flex shrink-0">
            <input
              type="checkbox"
              checked={autoMemorize}
              onChange={(e) => toggleAutoMem(e.target.checked)}
              className="peer sr-only"
              aria-describedby="copilot-mem-hint"
            />
            <span className="h-6 w-11 rounded-full bg-[var(--hp-border-strong)] transition-colors peer-checked:bg-emerald-600 peer-focus-visible:ring-4 peer-focus-visible:ring-emerald-500/30" />
            <span className="hp-keep-white absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </span>
          <span>
            <strong>Tự ghi nhớ</strong>
            <span id="copilot-mem-hint" className="block text-[11px] text-[var(--hp-muted)]">
              Lưu câu trả lời sâu vào bộ nhớ AI
            </span>
          </span>
        </label>
      </div>
    </div>
  );
}

/**
 * Kỹ sư đánh giá câu trả lời. Sửa câu trả lời sai ⇒ lưu thành tri thức "Thực tế hiện trường",
 * lần sau hỏi câu tương tự AI (cả chế độ nội bộ) được đưa câu trả lời đúng này.
 */
export function AnswerFeedback({ interactionId }: { interactionId: string }) {
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const [editing, setEditing] = useState(false);
  const [correction, setCorrection] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function rateUp() {
    setBusy(true);
    try {
      await rateInteraction(getDb(), interactionId, "up");
      setRating("up");
      setEditing(false);
      setSaved("Cảm ơn — đã ghi nhận câu trả lời đúng.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCorrection(withText: boolean) {
    setBusy(true);
    try {
      const res = await rateInteraction(getDb(), interactionId, "down", withText ? correction : null);
      setRating("down");
      setEditing(false);
      setSaved(
        res?.chunks.length
          ? "Đã lưu câu trả lời đúng vào kho tri thức — lần sau AI sẽ dùng thông tin này."
          : "Đã ghi nhận câu trả lời chưa đúng.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 border-t border-[var(--hp-border)] pt-2.5">
      {saved && !editing ? (
        <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {saved}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[var(--hp-muted)]">Câu trả lời có đúng không?</span>
          <button
            type="button"
            disabled={busy}
            onClick={rateUp}
            aria-pressed={rating === "up"}
            className="hp-chip min-h-[36px] px-3 text-xs"
          >
            👍 Đúng
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setEditing(true);
              setRating("down");
            }}
            aria-pressed={rating === "down"}
            className="hp-chip min-h-[36px] px-3 text-xs"
          >
            👎 Sai / thiếu
          </button>
        </div>
      )}

      {editing ? (
        <div className="mt-2.5 space-y-2">
          <label htmlFor={`fix-${interactionId}`} className="block text-xs font-semibold">
            Câu trả lời đúng theo thực tế hiện trường
          </label>
          <textarea
            id={`fix-${interactionId}`}
            rows={3}
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
            placeholder="VD: Với LMS4 còn sót sâu 3%, giảm C.kim còn 14 và tăng Giữ mới 1 nấc, kiểm tra kính tầng 2…"
            className="hp-input py-2.5 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !correction.trim()} onClick={() => saveCorrection(true)} className="hp-btn-primary min-h-[40px] px-4 text-sm">
              Lưu câu trả lời đúng
            </button>
            <button type="button" disabled={busy} onClick={() => saveCorrection(false)} className="hp-btn-ghost min-h-[40px] px-4 text-sm">
              Chỉ báo sai
            </button>
            <button type="button" onClick={() => setEditing(false)} className="min-h-[40px] px-3 text-sm text-[var(--hp-muted)] underline-offset-2 hover:underline">
              Huỷ
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
