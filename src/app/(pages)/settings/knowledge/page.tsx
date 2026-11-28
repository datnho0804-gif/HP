"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";
import {
  DEFAULT_HP_FOLDER_ID,
  HP_NOTEBOOK_URL,
  getManifestSources,
  syncHpKnowledge,
} from "@/lib/drive-sync";
import { formatDateVi } from "@/lib/text";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

export default function KnowledgeSyncPage() {
  const { role, isCustomer } = useUiPreferences();
  const [folderId, setFolderId] = useState(DEFAULT_HP_FOLDER_ID);
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const savedSync = useLiveQuery(() => getDb().knowledgeSync.get("hp-knowledge-primary"), []);

  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await getSetting<string>(getDb(), SETTING_KEYS.gdriveFolderId, DEFAULT_HP_FOLDER_ID);
      if (active && saved) setFolderId(saved);
    })();
    return () => {
      active = false;
    };
  }, []);

  const visibleSources = getManifestSources(role);
  const driveCount = visibleSources.filter((s) => s.kind === "gdrive").length;
  const webCount = visibleSources.filter((s) => s.kind === "web").length;

  async function handleRunSync(e: React.FormEvent) {
    e.preventDefault();
    setSyncing(true);
    setBanner(null);
    try {
      const db = getDb();
      await setSetting(db, SETTING_KEYS.gdriveFolderId, folderId.trim() || DEFAULT_HP_FOLDER_ID);
      const res = await syncHpKnowledge({ folderId });
      await db.knowledgeSync.put(res.status);
      setBanner(
        `✓ Đồng bộ thành công ${res.status.verifiedCount}/${res.status.totalSources} nguồn tri thức Sổ HP (${res.status.mode === "offline-manifest" ? "Manifest ngoại tuyến" : "Google Drive trực tiếp"}).`,
      );
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--hp-border)] pb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Kho tài liệu &amp; Sổ ghi chú HP</h1>
          <p className="mt-1 text-base text-[var(--hp-muted)]">
            Quản lý đồng bộ 12 tài liệu Google Drive nội bộ và 2 chuyên trang kỹ thuật hopphattech.vn.
          </p>
        </div>

        {!isCustomer ? (
          <a
            href={HP_NOTEBOOK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hp-touch inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0b4ea2] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#083a7a]"
          >
            <span>Mở Sổ ghi chú HP</span>
            <span aria-hidden="true">↗</span>
          </a>
        ) : null}
      </div>

      {isCustomer ? (
        <div className="rounded-md border border-[#f59e0b] bg-[#f59e0b]/15 p-4 text-sm font-semibold text-[#92400e] dark:text-[#fcd34d]">
          🔒 Đang ở vai trò <strong>Khách hàng</strong>: Hệ thống tự động ẩn toàn bộ tài liệu Quy chế nội bộ, Tài chính HSTT và Sổ tay kỹ thuật mật — chỉ hiển thị tài liệu sản phẩm công khai ({visibleSources.length} nguồn).
        </div>
      ) : (
        <form onSubmit={handleRunSync} className="hp-panel p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-8">
              <label htmlFor="gdrive-folder-id" className="mb-1 block text-sm font-bold">
                Google Drive Folder ID (Thư mục HP):
              </label>
              <input
                id="gdrive-folder-id"
                type="text"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="hp-touch hp-mono w-full rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div className="sm:col-span-4">
              <button
                type="submit"
                id="btn-sync-hp-knowledge"
                disabled={syncing}
                className="hp-touch w-full rounded-md bg-[#0b4ea2] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#083a7a] disabled:opacity-60"
              >
                {syncing ? "Đang đồng bộ…" : "Đồng bộ Kho tài liệu HP"}
              </button>
            </div>
          </div>

          <div className="hp-subpanel flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
            <span>
              Trạng thái gần nhất:{" "}
              <strong>
                {savedSync?.syncedAt ? `Đã đồng bộ ngày ${formatDateVi(savedSync.syncedAt)}` : "Sẵn sàng (Seed ngoại tuyến)"}
              </strong>
            </span>
            <span className="hp-num font-bold text-[#10b981]">
              {driveCount} Google Drive Files + {webCount} Web URLs
            </span>
          </div>

          {banner ? (
            <div role="status" className="rounded-md border border-[#10b981] bg-[#10b981]/10 px-3.5 py-2.5 text-sm font-semibold">
              {banner}
            </div>
          ) : null}
        </form>
      )}

      {/* Sources Table */}
      <section aria-labelledby="sources-list-heading" className="hp-panel p-4 sm:p-5 space-y-3">
        <h2 id="sources-list-heading" className="text-lg font-bold">
          Danh sách nguồn tri thức ({visibleSources.length} mục)
        </h2>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visibleSources.map((src, index) => (
            <article key={src.id} className="hp-subpanel flex flex-col justify-between gap-3 p-3.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="hp-mono text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                    #{String(index + 1).padStart(2, "0")} · {src.kind === "gdrive" ? "GOOGLE DRIVE" : "WEB URL"}
                  </span>
                  <span className="rounded bg-[#10b981]/15 px-2 py-0.5 text-xs font-bold text-[#047857] dark:text-[#34d399]">
                    ✓ Offline Seed
                  </span>
                </div>
                <h3 className="text-base font-bold">{src.title}</h3>
                {src.driveFileId ? (
                  <p className="hp-mono text-xs text-[var(--hp-muted)] break-all">File ID: {src.driveFileId}</p>
                ) : (
                  <p className="hp-mono text-xs text-[var(--hp-muted)] break-all">{src.url}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs font-medium text-[var(--hp-muted)]">
                  Phân nhóm: {src.category === "ky-thuat" ? "Kỹ thuật máy" : src.category === "quy-che" ? "Quy chế HPT" : "Sản phẩm Web"}
                </span>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hp-touch inline-flex items-center justify-center rounded-md border border-[var(--hp-border-strong)] px-3 py-1.5 text-xs font-bold hover:border-[#0b4ea2]"
                >
                  Mở nguồn ↗
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
