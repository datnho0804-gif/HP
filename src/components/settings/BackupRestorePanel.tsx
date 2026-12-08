"use client";

import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import {
  ALL_COLLECTIONS,
  BACKUP_COLLECTION_LABELS,
  PRIVATE_SETTING_KEYS,
  backupFileName,
  exportBackup,
  importBackup,
  parseBackupJson,
  serializeBundle,
} from "@/lib/offline-backup";
import { exportLearnedCasesJson, importLearnedCasesJson } from "@/lib/learned-cases-db";
import { saveTextFile } from "@/lib/save-text-file";
import type { BackupCollection } from "@/types/contracts";
import { IconDownload, IconUpload } from "@/components/ui/NativeIcons";

const DISPLAY_ORDER: readonly BackupCollection[] = [
  "fieldReports",
  "guidedPhotos",
  "hrmHsttRecords",
  "baseAdvanceTracking",
  "baseCopyHistory",
  "morningBriefings",
  "handbookBookmarks",
  "aiInteractions",
  "passports",
  "recipes",
  "eforms",
  "sparePartItems",
  "sparePartMovements",
  "calibrationSessions",
  "settings",
];

function sum(rec: Partial<Record<string, number>>): number {
  return Object.values(rec).reduce<number>((a, b) => a + (b ?? 0), 0);
}

function formatGroupBreakdown(counts: Partial<Record<BackupCollection, number>>): string {
  const parts: string[] = [];
  for (const key of DISPLAY_ORDER) {
    const n = counts[key] ?? 0;
    if (n > 0) parts.push(`${BACKUP_COLLECTION_LABELS[key]}: ${n}`);
  }
  return parts.join(" · ");
}

/**
 * Sao lưu & khôi phục toàn bộ dữ liệu trên máy (tệp JSON có checksum SHA-256) và Sổ tay tự học của DeepSeek.
 * Bắt buộc dùng trước khi gỡ / cài lại app (vd. lần đầu cài APK ký khoá mới). Thông tin riêng (API token…) không đi theo bản sao lưu.
 */
export function BackupRestorePanel() {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const backupRef = useRef<HTMLInputElement>(null);
  const casesRef = useRef<HTMLInputElement>(null);

  const liveCounts = useLiveQuery(async () => {
    const db = getDb();
    const [
      passports,
      recipes,
      eforms,
      sparePartItems,
      sparePartMovements,
      calibrationSessions,
      allSettings,
      fieldReports,
      guidedPhotos,
      hrmHsttRecords,
      handbookBookmarks,
      aiInteractions,
      baseCopyHistory,
      baseAdvanceTracking,
      morningBriefings,
      maintenanceReminders,
    ] = await Promise.all([
      db.passports.count(),
      db.recipes.count(),
      db.eforms.count(),
      db.sparePartItems.count(),
      db.sparePartMovements.count(),
      db.calibrationSessions.count(),
      db.settings.toArray(),
      db.fieldReports.count(),
      db.guidedPhotos.count(),
      db.hrmHsttRecords.count(),
      db.handbookBookmarks.count(),
      db.aiInteractions.count(),
      db.baseCopyHistory.count(),
      db.baseAdvanceTracking.count(),
      db.morningBriefings.count(),
      db.maintenanceReminders.count(),
    ]);
    const settings = allSettings.filter((s) => !PRIVATE_SETTING_KEYS.has(s.key)).length;
    const counts: Record<BackupCollection, number> = {
      passports,
      recipes,
      eforms,
      sparePartItems,
      sparePartMovements,
      calibrationSessions,
      settings,
      fieldReports,
      guidedPhotos,
      hrmHsttRecords,
      handbookBookmarks,
      aiInteractions,
      baseCopyHistory,
      baseAdvanceTracking,
      morningBriefings,
      maintenanceReminders,
    };
    return counts;
  }, []);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
    } catch (err) {
      setMsg({ tone: "warn", text: err instanceof Error ? err.message : "Có lỗi xảy ra." });
    } finally {
      setBusy(null);
    }
  }

  const exportAll = () =>
    run("export", async () => {
      const bundle = await exportBackup(getDb());
      const saved = await saveTextFile(backupFileName(bundle), serializeBundle(bundle));
      const detail = formatGroupBreakdown(bundle.counts);
      setMsg({
        tone: "ok",
        text: `Đã lưu tệp sao lưu (${sum(bundle.counts)} bản ghi${detail ? ` — ${detail}` : ""}) vào ${saved.displayPath}. Nên gửi thêm một bản sang Zalo / Google Drive phòng khi mất máy.`,
      });
    });

  const importAll = (file: File | undefined) =>
    file &&
    run("import", async () => {
      const parsed = await parseBackupJson(await file.text());
      if (!parsed.ok) {
        setMsg({ tone: "warn", text: `Tệp sao lưu không hợp lệ: ${parsed.errors.slice(0, 3).join("; ")}` });
        return;
      }
      const rep = await importBackup(getDb(), parsed.bundle, "merge");
      const mergedCounts: Partial<Record<BackupCollection, number>> = {};
      for (const key of ALL_COLLECTIONS) {
        const changed = (rep.inserted[key] ?? 0) + (rep.updated[key] ?? 0);
        if (changed > 0) mergedCounts[key] = changed;
      }
      const detail = formatGroupBreakdown(mergedCounts);
      setMsg({
        tone: rep.errors.length ? "warn" : "ok",
        text: `Đã khôi phục (gộp): ${sum(rep.inserted)} bản ghi mới, ${sum(rep.updated)} cập nhật, ${sum(rep.skipped)} giữ nguyên${detail ? ` (${detail})` : ""}.${rep.errors.length ? ` Lỗi: ${rep.errors.slice(0, 2).join("; ")}` : ""}`,
      });
    });

  const exportCases = () =>
    run("cases-export", async () => {
      const saved = await saveTextFile(`hopphat-so-tay-tu-hoc-${new Date().toISOString().slice(0, 10)}.json`, await exportLearnedCasesJson());
      setMsg({ tone: "ok", text: `Đã lưu Sổ tay tự học vào ${saved.displayPath}.` });
    });

  const importCases = (file: File | undefined) =>
    file &&
    run("cases-import", async () => {
      const n = await importLearnedCasesJson(await file.text());
      setMsg({ tone: "ok", text: `Đã nhập ${n} ca vào Sổ tay tự học.` });
    });

  const totalLive = liveCounts ? sum(liveCounts) : null;

  return (
    <section id="sao-luu" aria-labelledby="backup-heading" className="hp-panel scroll-mt-24 space-y-4 p-4 sm:p-6">
      <div>
        <div className="hp-kicker">Dữ liệu trên máy</div>
        <h2 id="backup-heading" className="mt-1 text-lg font-bold">
          Sao lưu &amp; khôi phục
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-[var(--hp-muted)]">
          Toàn bộ biên bản, ảnh hiện trường, biểu mẫu HRM/HSTT, đánh dấu cẩm nang, phản hồi AI, công thức, hồ sơ máy, vật tư và cài đặt lưu trong máy này. <strong>Trước khi gỡ hoặc cài lại app, hãy tải tệp sao lưu</strong> rồi nhập lại sau khi cài. Chạy không cần mạng. Trên APK, tệp lưu ở <strong>Documents/HopPhatTechOps</strong>; trên trình duyệt, ở thư mục Tải xuống.
        </p>
      </div>

      {liveCounts ? (
        <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3" aria-label="Thống kê dữ liệu sẽ sao lưu">
          <div className="mb-2 flex items-center justify-between text-xs font-bold text-[var(--hp-ink-secondary)]">
            <span>Dữ liệu hiện có trong gói sao lưu</span>
            <span className="hp-num text-[var(--hp-accent)]">{totalLive} bản ghi</span>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs sm:grid-cols-3">
            {DISPLAY_ORDER.map((key) => (
              <div key={key} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--hp-panel)] px-2.5 py-1.5">
                <dt className="truncate text-[var(--hp-muted)]">{BACKUP_COLLECTION_LABELS[key]}</dt>
                <dd className="hp-num font-bold text-[var(--hp-ink)]">{liveCounts[key]}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={exportAll} disabled={busy !== null} className="hp-btn-primary">
          <IconDownload size={17} />
          <span>{busy === "export" ? "Đang tạo tệp…" : "Tải tệp sao lưu"}</span>
        </button>
        <button type="button" onClick={() => backupRef.current?.click()} disabled={busy !== null} className="hp-btn-ghost">
          <IconUpload size={17} />
          <span>{busy === "import" ? "Đang khôi phục…" : "Khôi phục từ tệp"}</span>
        </button>
      </div>

      <div className="space-y-2 border-t border-[var(--hp-border)] pt-3">
        <p className="text-sm text-[var(--hp-ink-secondary)]">
          <strong>Sổ tay tự học (DeepSeek)</strong> lưu riêng — sao lưu thêm tệp này.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={exportCases} disabled={busy !== null} className="hp-btn-ghost">
            Tải Sổ tay tự học
          </button>
          <button type="button" onClick={() => casesRef.current?.click()} disabled={busy !== null} className="hp-btn-ghost">
            Nhập Sổ tay tự học
          </button>
        </div>
      </div>

      <input
        ref={backupRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        aria-label="Chọn tệp sao lưu"
        onChange={(e) => {
          void importAll(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={casesRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        aria-label="Chọn tệp Sổ tay tự học"
        onChange={(e) => {
          void importCases(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {msg ? (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
            msg.tone === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
              : "border-amber-400/60 bg-amber-500/10 text-amber-900 dark:text-amber-200"
          }`}
        >
          {msg.text}
        </div>
      ) : null}
    </section>
  );
}
