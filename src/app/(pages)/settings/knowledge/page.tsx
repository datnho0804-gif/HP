"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import machinesSeed from "@/data/machines.json";
import { SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";
import {
  DEFAULT_HP_FOLDER_ID,
  HP_NOTEBOOK_URL,
  getManifestSources,
  syncHpKnowledge,
} from "@/lib/drive-sync";
import {
  discoverAllMachineDocs,
  discoverMachineDocs,
  type AutoDiscoverResult,
} from "@/lib/knowledge/auto-discover-client";
import { knowledgeStats } from "@/lib/knowledge/store";
import { KnowledgeLearningPanel } from "@/components/ai/KnowledgeLearningPanel";
import { formatDateVi } from "@/lib/text";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

export default function KnowledgeSyncPage() {
  const { role, isCustomer } = useUiPreferences();
  const [folderId, setFolderId] = useState(DEFAULT_HP_FOLDER_ID);
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  // Live Auto-Discovery state
  const [selectedModel, setSelectedModel] = useState<string>("P-LQL5");
  const [discoveringOne, setDiscoveringOne] = useState(false);
  const [discoveringAll, setDiscoveringAll] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ cur: number; total: number; model: string } | null>(null);
  const [discoverReport, setDiscoverReport] = useState<AutoDiscoverResult | null>(null);
  const [batchSummary, setBatchSummary] = useState<string | null>(null);

  const savedSync = useLiveQuery(() => getDb().knowledgeSync.get("hp-knowledge-primary"), []);
  const liveKnowledge = useLiveQuery(async () => {
    const db = getDb();
    const [stats, recent] = await Promise.all([
      knowledgeStats(db),
      db.knowledgeChunks.orderBy("updatedAt").reverse().limit(12).toArray(),
    ]);
    return { stats, recent };
  }, []);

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
        res.status.mode === "offline-manifest"
          ? `Đã nạp danh mục ${res.status.totalSources} nguồn Sổ HP (ID tệp Google Drive & URL). Nội dung tệp chưa được tải — cần cấu hình Google Drive API trên máy chủ để AI đọc được; hiện AI dùng Kho tri thức tự học bên dưới.`
          : `Đã tải ${res.status.verifiedCount}/${res.status.totalSources} nguồn Sổ HP từ Google Drive.`,
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleDiscoverOne() {
    setDiscoveringOne(true);
    setDiscoverReport(null);
    setBatchSummary(null);
    try {
      const res = await discoverMachineDocs(selectedModel);
      setDiscoverReport(res);
    } finally {
      setDiscoveringOne(false);
    }
  }

  async function handleDiscoverAll() {
    setDiscoveringAll(true);
    setDiscoverReport(null);
    setBatchSummary(null);
    try {
      const res = await discoverAllMachineDocs((cur, total, model) => {
        setBatchProgress({ cur, total, model });
      });
      setBatchSummary(
        `Hoàn tất quét ${res.totalModels} dòng máy (${res.webModels} máy lấy trực tiếp từ web chính thức): thêm ${res.inserted} đoạn mới, cập nhật ${res.updated}, giữ nguyên ${res.skipped} đoạn đã có.`,
      );
    } finally {
      setDiscoveringAll(false);
      setBatchProgress(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hp-page-kicker">Hệ thống nội bộ</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
            Kho tài liệu tự tìm kiếm &amp; Sổ ghi chú HP
          </h1>
          <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
            Tự động tìm kiếm &amp; lập chỉ mục tài liệu kỹ thuật từ hopphattech.vn / AMD vào IndexedDB để Hopphat AI Agent tra cứu siêu nhanh kể cả khi mất mạng.
          </p>
        </div>

        {!isCustomer ? (
          <a
            href={HP_NOTEBOOK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0056b3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004494] sm:text-sm"
          >
            <span>Mở Sổ ghi chú HP</span>
            <span aria-hidden="true">↗</span>
          </a>
        ) : null}
      </div>

      {!isCustomer ? <KnowledgeLearningPanel /> : null}
      {!isCustomer ? (
        <section
          id="link-ai-research-card"
          aria-labelledby="link-ai-research-heading"
          className="hp-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div className="space-y-1">
            <div className="hp-kicker">Nghiên cứu AI tự động &amp; Bộ nhớ</div>
            <h2 id="link-ai-research-heading" className="text-base font-bold text-[var(--hp-ink)]">
              Trung tâm Nghiên cứu AI liên tục đã gom về AI Kỹ sư
            </h2>
            <p className="text-xs leading-relaxed text-[var(--hp-muted)]">
              Quản lý lịch chạy nền, thêm chủ đề nghiên cứu và lọc các đoạn bộ nhớ AI trực tiếp tại mục <strong>AI Kỹ sư → Bộ nhớ AI</strong>.
            </p>
          </div>
          <Link
            id="btn-open-ai-research"
            href="/ai-copilot?tab=research"
            className="hp-btn-primary inline-flex min-h-[44px] shrink-0 items-center justify-center px-4 text-xs font-semibold sm:text-sm"
          >
            Mở Bộ nhớ AI →
          </Link>
        </section>
      ) : null}

      {/* AUTO-DISCOVER MACHINE DOCUMENTATION ENGINE (Available for all roles on public product pages!) */}
      <section
        id="auto-discover-docs-section"
        aria-labelledby="auto-discover-heading"
        className="hp-panel p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="auto-discover-heading" className="text-base font-bold sm:text-lg">
              App tự động tìm kiếm tài liệu kỹ thuật theo mã máy
            </h2>
            <p className="text-xs text-[var(--hp-muted)]">
              Trích xuất bảng thông số &amp; mô tả kỹ thuật chính thức từ <code>hopphattech.vn</code> / <code>amdcolorsorter.com</code>, tự khử trùng SHA-256 và lưu ngoại tuyến.
            </p>
          </div>
          <div className="hp-num flex items-center gap-2 text-xs font-bold text-[var(--hp-blue)]">
            <span className="rounded-lg bg-[var(--hp-blue-soft)] px-2.5 py-1">
              {liveKnowledge?.stats.total ?? 0} đoạn tri thức
            </span>
            <span className="rounded-lg bg-[var(--hp-subpanel)] px-2.5 py-1 text-[var(--hp-ink)]">
              {liveKnowledge?.stats.machines ?? 0} model đã nạp
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <label htmlFor="discover-model-select" className="mb-1 block text-xs font-bold">
              Chọn dòng máy cần tự tìm tài liệu:
            </label>
            <select
              id="discover-model-select"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 text-sm font-bold"
            >
              {machinesSeed.cashewCatalog.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.code} — {m.displayName}
                </option>
              ))}
              <option value="PA10-GV">PA10-GV — Máy tách màu nhựa tái sinh</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <button
              type="button"
              id="btn-auto-discover-one"
              disabled={discoveringOne || discoveringAll}
              onClick={handleDiscoverOne}
              className="min-h-[44px] w-full rounded-xl bg-[#0056b3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004494] disabled:opacity-60 sm:text-sm"
            >
              {discoveringOne ? "Đang tìm tài liệu..." : "Tìm tài liệu máy này"}
            </button>
          </div>

          <div className="sm:col-span-4">
            <button
              type="button"
              id="btn-auto-discover-all"
              disabled={discoveringOne || discoveringAll}
              onClick={handleDiscoverAll}
              className="min-h-[44px] w-full rounded-xl border border-[var(--hp-blue)] bg-[var(--hp-blue-soft)] px-4 py-2 text-xs font-semibold text-[var(--hp-blue)] hover:bg-[#0056b3] hover:text-white disabled:opacity-60 sm:text-sm"
            >
              {discoveringAll && batchProgress
                ? `Đang quét ${batchProgress.cur}/${batchProgress.total}: ${batchProgress.model}`
                : "Quét tự động đủ 24 dòng máy"}
            </button>
          </div>
        </div>

        {discoverReport ? (
          <div
            id="discover-result-banner"
            role="status"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs space-y-1 text-emerald-900 dark:text-emerald-200"
          >
            <div className="font-bold">
              ✓ Hoàn tất tìm tài liệu cho {discoverReport.modelCode} ({discoverReport.mode === "live-web" ? "Trực tuyến từ web chính thức" : "Chuẩn nội bộ"}):{" "}
              {discoverReport.totalChunks} đoạn ({discoverReport.inserted} mới · {discoverReport.updated} cập nhật · {discoverReport.skipped} đã có).
            </div>
            {discoverReport.fetchedUrls.length > 0 ? (
              <div className="hp-mono break-all opacity-90">URL đã đọc: {discoverReport.fetchedUrls.join(" · ")}</div>
            ) : null}
            {discoverReport.warnings.length > 0 ? (
              <div className="opacity-85">Ghi chú: {discoverReport.warnings.join(" | ")}</div>
            ) : null}
          </div>
        ) : null}

        {batchSummary ? (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs font-bold text-emerald-900 dark:text-emerald-200"
          >
            ✓ {batchSummary}
          </div>
        ) : null}

        {/* Harvested Chunks Preview */}
        {liveKnowledge && liveKnowledge.recent.length > 0 ? (
          <div className="space-y-2">
            <div className="text-xs font-bold text-[var(--hp-muted)]">
              Tài liệu đã tự động lưu trong máy gần nhất ({liveKnowledge.recent.length} mục mới nhất):
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {liveKnowledge.recent.map((c) => (
                <article key={c.id} className="hp-subpanel p-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--hp-ink)] line-clamp-1">{c.title}</span>
                    <span className="hp-mono shrink-0 rounded bg-[var(--hp-panel)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--hp-blue)]">
                      {c.origin === "web-harvest" ? "WEB LIVE" : c.origin === "calibration" ? "HIỆU CHUẨN" : "CHUẨN HP"}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-[var(--hp-ink-secondary)]">{c.content}</p>
                  {c.sourceUrl ? (
                    <a
                      href={c.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hp-mono inline-flex min-h-[44px] max-w-full items-center text-[11px] text-[var(--hp-blue)] hover:underline"
                    >
                      <span className="truncate">{c.sourceUrl}</span>
                    </a>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {isCustomer ? (
        <div className="rounded-xl border border-amber-400/60 bg-amber-500/12 p-4 text-sm font-semibold text-amber-900 dark:text-amber-200">
          Đang ở vai trò <strong>Khách hàng</strong>: Hệ thống tự động ẩn toàn bộ tài liệu Quy chế nội bộ, Tài chính HSTT và Sổ tay kỹ thuật mật — chỉ hiển thị tài liệu sản phẩm công khai ({visibleSources.length} nguồn).
        </div>
      ) : (
        <form onSubmit={handleRunSync} className="hp-panel p-4 sm:p-5 space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-8">
              <label htmlFor="gdrive-folder-id" className="mb-1 block text-xs font-bold">
                Google Drive Folder ID (Thư mục HP):
              </label>
              <input
                id="gdrive-folder-id"
                type="text"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div className="sm:col-span-4">
              <button
                type="submit"
                id="btn-sync-hp-knowledge"
                disabled={syncing}
                className="min-h-[44px] w-full rounded-xl bg-[#0056b3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004494] disabled:opacity-60 sm:text-sm"
              >
                {syncing ? "Đang nạp…" : `Nạp danh mục ${visibleSources.length} nguồn Sổ HP`}
              </button>
            </div>
          </div>

          <div className="hp-subpanel flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
            <span>
              Trạng thái gần nhất:{" "}
              <strong>
                {savedSync?.syncedAt
                  ? savedSync.mode === "offline-manifest"
                    ? `Đã nạp danh mục ngày ${formatDateVi(savedSync.syncedAt)} (chưa tải nội dung)`
                    : `Đã tải nội dung ngày ${formatDateVi(savedSync.syncedAt)}`
                  : "Chưa nạp — đang dùng danh mục có sẵn trong app"}
              </strong>
            </span>
            <span className="hp-num font-bold text-emerald-700 dark:text-emerald-400">
              {driveCount} Google Drive Files + {webCount} Web URLs
            </span>
          </div>

          {banner ? (
            <div role="status" className="rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--hp-ink)]">
              {banner}
            </div>
          ) : null}
        </form>
      )}

      {/* Sources Table */}
      <section aria-labelledby="sources-list-heading" className="hp-panel p-4 sm:p-5 space-y-3">
        <h2 id="sources-list-heading" className="text-base font-bold">
          Danh sách nguồn tri thức gốc ({visibleSources.length} mục)
        </h2>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {visibleSources.map((src, index) => (
            <article key={src.id} className="hp-subpanel flex flex-col justify-between gap-2.5 p-3.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="hp-mono text-[11px] font-bold text-[var(--hp-blue)]">
                    #{String(index + 1).padStart(2, "0")} · {src.kind === "gdrive" ? "GOOGLE DRIVE" : "WEB URL"}
                  </span>
                  <span className="rounded bg-[var(--hp-subpanel)] px-2 py-0.5 text-[10px] font-bold text-[var(--hp-muted)] ring-1 ring-[var(--hp-border)]">
                    {src.kind === "gdrive" ? "Đã ghim ID" : "Liên kết web"}
                  </span>
                </div>
                <h3 className="text-sm font-bold">{src.title}</h3>
                <p className="hp-mono text-[11px] text-[var(--hp-muted)] break-all">
                  {src.driveFileId ? `File ID: ${src.driveFileId}` : src.url}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <span className="text-[var(--hp-muted)]">
                  {src.category === "ky-thuat" ? "Kỹ thuật máy" : src.category === "quy-che" ? "Quy chế HPT" : "Sản phẩm Web"}
                </span>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-1 font-semibold hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)]"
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
