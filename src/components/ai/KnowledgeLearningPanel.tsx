"use client";

import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { SETTING_KEYS, getDb, getSetting } from "@/lib/db";
import { runDailyLearning, type DailyLearningReport } from "@/lib/knowledge/daily";
import { createKnowledgePack, validateKnowledgePack } from "@/lib/knowledge/pack";
import { knowledgeStats, upsertChunks } from "@/lib/knowledge/store";
import { saveTextFile } from "@/lib/save-text-file";
import type { KnowledgeOrigin } from "@/types/contracts";

const ORIGIN_LABELS: Record<KnowledgeOrigin, string> = {
  "engineer-correction": "Kỹ sư sửa câu trả lời",
  "field-case": "Ca hiện trường (phiếu, biên bản)",
  calibration: "Công thức hiệu chỉnh đã lưu",
  "manual-import": "Nhập tay / danh mục máy",
  "web-harvest": "Tài liệu web (tham chiếu)",
};

const ORIGIN_ORDER: KnowledgeOrigin[] = ["engineer-correction", "field-case", "calibration", "manual-import", "web-harvest"];

function fmt(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("vi-VN") : "Chưa có";
}

/** Bảng Kho tri thức tự học: thống kê, học ngay, xuất / nhập gói tri thức (chia sẻ offline giữa kỹ sư). */
export function KnowledgeLearningPanel() {
  const [busy, setBusy] = useState<"learn" | "export" | "import" | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const data = useLiveQuery(async () => {
    const db = getDb();
    const [stats, lastRun, corrections, interactions] = await Promise.all([
      knowledgeStats(db),
      getSetting<string | null>(db, SETTING_KEYS.knowledgeLastDailyRunAt, null),
      db.aiInteractions.orderBy("updatedAt").reverse().filter((i) => Boolean(i.correction)).limit(5).toArray(),
      db.aiInteractions.count(),
    ]);
    return { stats, lastRun, corrections, interactions };
  }, []);

  async function learnNow() {
    setBusy("learn");
    setMessage(null);
    try {
      const r: DailyLearningReport = await runDailyLearning(getDb(), { force: true });
      const parts = [
        r.learning ? `${r.learning.cases} ca hiện trường, ${r.learning.calibrations} công thức → ${r.learning.chunks} đoạn tri thức` : null,
        r.pulled ? `tải về ${r.pulled.inserted} đoạn mới từ máy chủ` : null,
        typeof r.pushed === "number" ? `gửi lên ${r.pushed} đoạn` : null,
      ].filter(Boolean);
      setMessage({
        tone: r.errors.length ? "warn" : "ok",
        text: `${parts.length ? `Đã học: ${parts.join("; ")}.` : "Đã chạy học."}${r.errors.length ? ` Lưu ý: ${r.errors.join(" · ")}` : ""}`,
      });
    } catch (err) {
      setMessage({
        tone: "warn",
        text: `Không thể chạy học ngay: ${err instanceof Error ? err.message : "Lỗi không xác định."}`,
      });
    } finally {
      setBusy(null);
    }
  }

  async function exportPack() {
    setBusy("export");
    setMessage(null);
    try {
      const chunks = await getDb().knowledgeChunks.toArray();
      const pack = await createKnowledgePack(chunks);
      const saved = await saveTextFile(
        `kho-tri-thuc-hopphat-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(pack, null, 2),
      );
      setMessage({
        tone: "ok",
        text: `Đã xuất ${chunks.length} đoạn tri thức vào ${saved.displayPath}. Gửi tệp cho kỹ sư khác để nhập vào máy của họ.`,
      });
    } catch (err) {
      setMessage({
        tone: "warn",
        text: `Không thể xuất gói tri thức: ${err instanceof Error ? err.message : "Lỗi lưu tệp."}`,
      });
    } finally {
      setBusy(null);
    }
  }

  async function importPack(file: File | null) {
    if (!file) return;
    setBusy("import");
    setMessage(null);
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        setMessage({ tone: "warn", text: "Tệp không phải JSON hợp lệ." });
        return;
      }
      const v = await validateKnowledgePack(parsed);
      if (!v.ok) {
        setMessage({ tone: "warn", text: `Gói tri thức không hợp lệ: ${v.errors.slice(0, 3).join("; ")}` });
        return;
      }
      const r = await upsertChunks(getDb(), v.pack.chunks);
      setMessage({ tone: "ok", text: `Đã nhập: ${r.inserted} đoạn mới, ${r.updated} đoạn cập nhật, ${r.skipped} đoạn đã có.` });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const stats = data?.stats;
  return (
    <section aria-labelledby="kb-learning-title" className="hp-panel p-4 sm:p-6 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="hp-kicker">AI tự học</div>
          <h2 id="kb-learning-title" className="mt-1 text-lg font-bold">
            Kho tri thức tự học
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--hp-muted)]">
            AI Kỹ sư học từ ca hiện trường đã hoàn tất, công thức đã lưu và các câu trả lời kỹ sư sửa. Mỗi ngày tự học 1 lần khi dùng AI; bấm “Học ngay” để cập nhật tức thì.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center sm:min-w-[300px]">
          <div className="hp-subpanel px-2 py-2.5">
            <div className="hp-num text-xl font-bold">{stats?.total ?? 0}</div>
            <div className="text-[11.5px] text-[var(--hp-muted)]">đoạn tri thức</div>
          </div>
          <div className="hp-subpanel px-2 py-2.5">
            <div className="hp-num text-xl font-bold">{stats?.machines ?? 0}</div>
            <div className="text-[11.5px] text-[var(--hp-muted)]">model máy</div>
          </div>
          <div className="hp-subpanel px-2 py-2.5">
            <div className="hp-num text-xl font-bold">{data?.interactions ?? 0}</div>
            <div className="text-[11.5px] text-[var(--hp-muted)]">lượt hỏi đáp</div>
          </div>
        </div>
      </div>

      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ORIGIN_ORDER.map((o) => (
          <li key={o} className="hp-subpanel flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
            <span>{ORIGIN_LABELS[o]}</span>
            <span className="hp-num rounded-full bg-[var(--hp-blue-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--hp-blue)]">
              {stats?.byOrigin[o] ?? 0}
            </span>
          </li>
        ))}
      </ul>

      <p className="text-xs text-[var(--hp-muted)]">
        Mức tin cậy: <strong>{stats?.byTrust["field-verified"] ?? 0}</strong> thực tế hiện trường ·{" "}
        <strong>{stats?.byTrust.verified ?? 0}</strong> đã xác nhận · <strong>{stats?.byTrust.reference ?? 0}</strong> tham chiếu chưa xác minh.
        Lần học gần nhất: <span className="hp-num">{fmt(data?.lastRun ?? null)}</span>.
      </p>

      <div className="grid gap-2 sm:grid-cols-3">
        <button type="button" onClick={learnNow} disabled={busy !== null} className="hp-btn-primary">
          {busy === "learn" ? "Đang học…" : "Học ngay"}
        </button>
        <button type="button" onClick={exportPack} disabled={busy !== null || !stats?.total} className="hp-btn-ghost">
          {busy === "export" ? "Đang xuất…" : "Xuất gói tri thức"}
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy !== null} className="hp-btn-ghost">
          {busy === "import" ? "Đang nhập…" : "Nhập gói tri thức"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Chọn tệp gói tri thức"
          onChange={(e) => importPack(e.target.files?.[0] ?? null)}
        />
      </div>

      {message ? (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
            message.tone === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
              : "border-amber-400/60 bg-amber-500/10 text-amber-900 dark:text-amber-200"
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <div>
        <h3 className="text-sm font-bold">Câu trả lời kỹ sư đã sửa gần đây</h3>
        {data?.corrections.length ? (
          <ul className="mt-2 divide-y divide-[var(--hp-border)]">
            {data.corrections.map((c) => (
              <li key={c.id} className="py-2.5 text-sm">
                <div className="font-semibold">{c.question}</div>
                <div className="mt-0.5 text-[var(--hp-ink-secondary)]">{c.correction}</div>
                <div className="hp-num mt-0.5 text-xs text-[var(--hp-muted)]">
                  {c.machineCode ? `${c.machineCode} · ` : ""}
                  {fmt(c.updatedAt)}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-sm text-[var(--hp-muted)]">
            Chưa có. Trong AI Kỹ sư, bấm “👎 Sai / thiếu” dưới câu trả lời và ghi câu trả lời đúng — AI sẽ dùng lại lần sau.
          </p>
        )}
      </div>
    </section>
  );
}
