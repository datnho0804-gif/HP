"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BASE_LINKS, COMPANY, PENDING, resolveBaseLinkUrl } from "@/data";
import baseWorkflows from "@/data/base-workflows.json";
import machinesSeed from "@/data/machines.json";
import { SETTING_KEYS, getDb, setSetting } from "@/lib/db";
import { assetPath } from "@/lib/asset-path";
import { QrFrameAssembler, importBackup } from "@/lib/offline-backup";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

const FEATURED_CODES = ["P-LQL5", "LMS4", "KIX640 Pro", "CS-AP3/S"] as const;

export function DashboardWorkbench() {
  const { isCustomer } = useUiPreferences();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showPrefixEditor, setShowPrefixEditor] = useState(false);
  const [prefixDraft, setPrefixDraft] = useState("");
  const [prefixSavedMsg, setPrefixSavedMsg] = useState<string | null>(null);

  // QR Passport Scanner Drawer state
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [qrInputText, setQrInputText] = useState("");
  const [qrFeedback, setQrFeedback] = useState<string | null>(null);
  const [assembler] = useState(() => new QrFrameAssembler());

  const localStats = useLiveQuery(async () => {
    const db = getDb();
    const [passports, recipeCount, reportCount, eformCount, prefixRow] = await Promise.all([
      db.passports.orderBy("updatedAt").reverse().toArray(),
      db.recipes.count(),
      db.fieldReports.count(),
      db.eforms.count(),
      db.settings.get(SETTING_KEYS.baseWorkflowUrlPrefix),
    ]);
    return {
      passports,
      recipeCount,
      totalReports: reportCount + eformCount,
      workflowPrefix: typeof prefixRow?.value === "string" ? prefixRow.value : "",
    };
  }, []);

  const workflowPrefix = localStats?.workflowPrefix ?? "";
  const maintenanceAlerts = (localStats?.passports ?? []).filter((p) => {
    const hrs = p.operatingHours ?? 0;
    const target = p.nextMaintenanceHours ?? 1500;
    return hrs > 0 && hrs >= target * 0.85;
  });

  const featuredMachines = FEATURED_CODES.map((code) =>
    machinesSeed.cashewCatalog.find((m) => m.code === code),
  ).filter((m): m is (typeof machinesSeed.cashewCatalog)[number] => Boolean(m));

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      setCopiedKey(null);
    }
  }

  async function savePrefix(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = prefixDraft.trim();
    await setSetting(getDb(), SETTING_KEYS.baseWorkflowUrlPrefix, cleaned);
    setPrefixSavedMsg(cleaned ? "Đã lưu tiền tố URL Base Workflow." : "Đã xoá tiền tố — hiển thị mã slug gốc.");
    setShowPrefixEditor(false);
  }

  async function handleProcessQrText(e: React.FormEvent) {
    e.preventDefault();
    const raw = qrInputText.trim();
    if (!raw) return;

    if (raw.startsWith("HPQR1|")) {
      let progress;
      try {
        progress = assembler.add(raw);
      } catch (err) {
        setQrFeedback(`Lỗi khung QR: ${err instanceof Error ? err.message : String(err)}`);
        return;
      }
      if (!progress.complete) {
        setQrFeedback(
          `Đã nhận ${progress.received}/${progress.total} khung QR. Còn thiếu khung: ${progress.missing.join(", ")}.`,
        );
        setQrInputText("");
        return;
      }
      const assembled = await assembler.assemble();
      if (!assembled.ok) {
        setQrFeedback(`Ghép QR thất bại: ${assembled.errors.join("; ")}`);
        return;
      }
      const report = await importBackup(getDb(), assembled.bundle, "merge");
      assembler.reset();
      setQrInputText("");
      setQrFeedback(
        `Đã nhập Passport/Công thức từ mã QR (${report.inserted.passports ?? 0} mới, ${report.updated.passports ?? 0} cập nhật).`,
      );
      return;
    }

    const matched = (localStats?.passports ?? []).find(
      (p) => p.serial.toLowerCase() === raw.toLowerCase() || p.modelCode.toLowerCase() === raw.toLowerCase(),
    );
    if (matched) {
      setQrFeedback(`Tìm thấy hồ sơ máy: ${matched.modelCode} · S/N ${matched.serial} — ${matched.customerName}`);
    } else {
      setQrFeedback(`Chưa có S/N "${raw}" trong máy — mở tab Hồ sơ & Biên bản để tạo Passport mới.`);
    }
  }

  return (
    <div className="space-y-5">
      {/* Brand hero */}
      <section aria-labelledby="dashboard-hero-title" className="hp-hero px-5 py-6 sm:px-7 sm:py-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-white ring-1 ring-white/25">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              Hợp Phát · Kỹ thuật hiện trường
            </div>
            <h1 id="dashboard-hero-title" className="mt-3 text-[26px] font-bold leading-tight sm:text-[32px]">
              Bàn điều hành kỹ thuật
            </h1>
            <p className="hp-hero-muted mt-1.5 text-[15px]">
              {isCustomer
                ? "Tra cứu thông số thiết bị, tính hạ tầng nhà xưởng và xem biên bản nghiệm thu."
                : "Tra cứu thiết bị, hiệu chỉnh máy bắn màu, chẩn đoán mạch/sóng và xuất biên bản PDF — chạy cả khi mất mạng."}
            </p>
          </div>

          <button
            type="button"
            id="btn-open-qr-scanner"
            onClick={() => {
              setQrFeedback(null);
              setShowQrScanner((v) => !v);
            }}
            aria-expanded={showQrScanner}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 text-[15px] font-bold text-[#0b4ea2] shadow-lg shadow-black/10 transition-transform hover:-translate-y-0.5"
          >
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2" strokeLinecap="round" />
            </svg>
            <span>Quét QR Passport</span>
          </button>
        </div>
      </section>

      {/* Collapsible QR Scanner Drawer */}
      {showQrScanner ? (
        <section aria-label="Quét mã QR Passport máy" className="hp-panel border-[var(--hp-blue)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">Quét / Tra nhanh QR Machine Passport</h2>
            <button
              type="button"
              onClick={() => setShowQrScanner(false)}
              className="rounded-lg border border-[var(--hp-border)] px-3 py-1 text-xs font-semibold text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
            >
              Đóng
            </button>
          </div>
          <p className="text-xs text-[var(--hp-muted)]">
            Dán chuỗi khung mã QR ngoại tuyến (<code className="hp-mono">HPQR1|...</code>) hoặc nhập số Serial máy:
          </p>
          <form onSubmit={handleProcessQrText} className="flex flex-col gap-2 sm:flex-row">
            <input
              id="qr-passport-input"
              type="text"
              value={qrInputText}
              onChange={(e) => setQrInputText(e.target.value)}
              placeholder="Dán HPQR1|... hoặc nhập S/N (VD: HP-NY3-202601)"
              className="hp-mono h-10 flex-1 rounded-xl border border-[var(--hp-border-strong)] px-3 text-sm"
            />
            <button
              type="submit"
              id="btn-submit-qr"
              className="h-10 rounded-xl bg-[#0b4ea2] px-4 text-sm font-semibold text-white hover:bg-[#083b7c]"
            >
              Đọc mã / Tra S/N
            </button>
          </form>
          {qrFeedback ? (
            <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              {qrFeedback}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Sleek Live Status & Maintenance Alert Strip */}
      <section aria-labelledby="maint-alerts-heading" className="hp-panel p-3.5 sm:px-4">
        <h2 id="maint-alerts-heading" className="sr-only">
          Trạng thái bảo dưỡng định kỳ theo Giờ hoạt động
        </h2>
        {maintenanceAlerts.length > 0 ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                Cảnh báo bảo dưỡng định kỳ ({maintenanceAlerts.length} máy)
              </span>
              <Link href="/passports" className="text-xs font-semibold text-[var(--hp-blue)] hover:underline">
                Mở Passport →
              </Link>
            </div>
            <ul className="space-y-1.5">
              {maintenanceAlerts.map((p) => {
                const hrs = p.operatingHours ?? 0;
                const limit = p.nextMaintenanceHours ?? 1500;
                const overdue = hrs >= limit;
                return (
                  <li
                    key={p.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      overdue
                        ? "border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300"
                        : "border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                    }`}
                  >
                    <span>
                      {overdue ? "Quá hạn bảo trì:" : "Sắp đến hạn:"} <strong>{p.modelCode}</strong> (S/N {p.serial}) —{" "}
                      {p.customerName}
                    </span>
                    <span className="hp-mono font-bold">
                      {hrs.toLocaleString("vi-VN")} / {limit.toLocaleString("vi-VN")} h
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="text-[var(--hp-ink-secondary)]">
                Bảo dưỡng ổn định (mốc chuẩn <strong className="hp-num text-[var(--hp-ink)]">1.500 h</strong> kiểm tra lọc 1 µm, van khí &amp; gạt kính).
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-3 hp-num font-semibold text-[var(--hp-ink)]">
                <span>
                  {localStats?.passports.length ?? 0} <span className="font-normal text-[var(--hp-muted)]">Passport</span>
                </span>
                <span className="text-[var(--hp-border-strong)]">·</span>
                <span>
                  {localStats?.recipeCount ?? 0} <span className="font-normal text-[var(--hp-muted)]">Recipe</span>
                </span>
                <span className="text-[var(--hp-border-strong)]">·</span>
                <span>
                  {localStats?.totalReports ?? 0} <span className="font-normal text-[var(--hp-muted)]">Biên bản</span>
                </span>
              </div>
              <Link
                href="/passports"
                className="rounded-lg bg-[var(--hp-blue-soft)] px-2.5 py-1 font-semibold text-[var(--hp-blue)] hover:underline"
              >
                Quản lý →
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* 4 Core Field Modules — Clean Minimal Grid */}
      <section aria-labelledby="modules-grid-heading" className="space-y-2.5">
        <h2 id="modules-grid-heading" className="text-sm font-bold text-[var(--hp-muted)]">
          Phân hệ kỹ thuật
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/machines" className="hp-panel hp-panel-interactive flex flex-col gap-2.5 p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <rect x="3" y="4" width="18" height="6" rx="1.5" />
                <rect x="3" y="14" width="18" height="6" rx="1.5" />
                <circle cx="7" cy="7" r="1" fill="currentColor" />
                <circle cx="7" cy="17" r="1" fill="currentColor" />
              </svg>
            </span>
            <div>
              <h3 className="text-[15px] font-bold">Thiết bị &amp; Hạ tầng</h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--hp-muted)]">
                23 model kèm ảnh thực tế, thông số chuẩn, tính máy nén 10–60 HP &amp; gàu tải.
              </p>
            </div>
          </Link>

          <Link href="/ai-copilot" className="hp-panel hp-panel-interactive flex flex-col gap-2.5 p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <path d="M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2L12 3z" strokeLinejoin="round" />
                <path d="M19 16v4M17 18h4" strokeLinecap="round" />
              </svg>
            </span>
            <div>
              <h3 className="text-[15px] font-bold">AI Kỹ sư &amp; HMI</h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--hp-muted)]">
                Hiệu chỉnh 2 bước, chọn kênh Xanh lam, AI Vision phân tích mẫu &amp; giọng nói.
              </p>
            </div>
          </Link>

          <Link href="/field-lab" className="hp-panel hp-panel-interactive flex flex-col gap-2.5 p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <path d="M2 12h4l2.5-6 4 12 3-8 2.5 2H22" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <div>
              <h3 className="text-[15px] font-bold">Canh chỉnh &amp; Lỗi</h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--hp-muted)]">
                Sóng quang RGB 64–192, Pixel W, sơ đồ súng 1–8{!isCustomer ? " & sơ đồ tủ điện" : ""}.
              </p>
            </div>
          </Link>

          <Link href="/reports" className="hp-panel hp-panel-interactive flex flex-col gap-2.5 p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="2" />
                <path d="M8 8h8M8 12h8M8 16h5" strokeLinecap="round" />
              </svg>
            </span>
            <div>
              <h3 className="text-[15px] font-bold">Hồ sơ &amp; Biên bản PDF</h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--hp-muted)]">
                7 biên bản ký tay, ảnh dự án{!isCustomer ? ", biểu mẫu HRM & HSTT chuẩn" : ""}.
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* Featured Machines Visual Showcase Strip */}
      <section aria-labelledby="featured-machines-heading" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="featured-machines-heading" className="text-sm font-bold text-[var(--hp-muted)]">
            Thiết bị chủ lực Hợp Phát
          </h2>
          <Link href="/machines" className="text-xs font-semibold text-[var(--hp-blue)] hover:underline">
            Xem đủ {machinesSeed.cashewCatalog.length} dòng máy →
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {featuredMachines.map((m) => (
            <Link
              key={m.code}
              href={`/machines?model=${encodeURIComponent(m.code)}`}
              className="group hp-panel hp-panel-interactive overflow-hidden flex flex-col"
            >
              <div className="hp-photo-stage flex aspect-[4/3] w-full items-center justify-center border-b border-[var(--hp-border)] p-3">
                <img
                  src={assetPath(m.image)}
                  alt={`${m.code} — ${m.displayName}`}
                  loading="lazy"
                  className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-[1.05]"
                />
              </div>
              <div className="p-3">
                <div className="hp-mono text-sm font-bold text-[var(--hp-ink)]">{m.code}</div>
                <div className="mt-0.5 truncate text-[11px] text-[var(--hp-muted)]">{m.groupLabel}</div>
                <div className="hp-num mt-1.5 text-xs font-semibold text-[var(--hp-blue)]">{m.capacity}</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Internal Section: Sổ ghi chú HP + Compact Base.vn Shortcuts (HIDDEN FOR CUSTOMER ROLE!) */}
      {!isCustomer ? (
        <div className="space-y-4">
          {/* Compact Sổ ghi chú HP Strip */}
          <section
            id="so-ghi-chu-hp-card"
            aria-labelledby="notebook-hp-heading"
            className="hp-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="notebook-hp-heading" className="text-[15px] font-bold">
                  {baseWorkflows.soGhiChuHp.title}
                </h2>
                <span className="rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hp-blue)]">
                  Nội bộ
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--hp-muted)]">
                Danh mục 12 tài liệu Google Drive + 2 trang sản phẩm Hợp Phát; AI Kỹ sư học thêm từ ca hiện trường mỗi ngày.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              <a
                href={baseWorkflows.soGhiChuHp.url}
                target="_blank"
                rel="noopener noreferrer"
                id="btn-open-so-hp"
                className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-[#0b4ea2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#083b7c]"
              >
                <span>Mở Sổ HP</span>
                <span aria-hidden="true">↗</span>
              </a>
              <Link
                href="/settings/knowledge"
                id="btn-goto-knowledge-sync"
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3.5 py-1.5 text-xs font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
              >
                Kho tri thức
              </Link>
            </div>
          </section>

          {/* Compact Base.vn Quick Hub */}
          <section id="base-vn-hub" aria-labelledby="base-links-heading" className="hp-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="base-links-heading" className="text-[15px] font-bold">
                  Lối tắt Base.vn nội bộ
                </h2>
                <p className="text-xs text-[var(--hp-muted)]">
                  {workflowPrefix ? (
                    <>
                      Tiền tố URL: <code className="hp-mono font-semibold text-[var(--hp-ink)]">{workflowPrefix}</code>
                    </>
                  ) : (
                    <>
                      Chưa cài tiền tố Workflow ({PENDING}) — sao chép nhanh mã <code className="hp-mono">slug</code> 1 chạm.
                    </>
                  )}
                </p>
              </div>

              <button
                type="button"
                id="btn-toggle-prefix-editor"
                onClick={() => {
                  setPrefixDraft(workflowPrefix);
                  setPrefixSavedMsg(null);
                  setShowPrefixEditor((v) => !v);
                }}
                className="rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 py-1.5 text-xs font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
              >
                {workflowPrefix ? "Đổi tiền tố URL" : "Cài tiền tố URL"}
              </button>
            </div>

            {prefixSavedMsg ? (
              <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                {prefixSavedMsg}
              </div>
            ) : null}

            {showPrefixEditor ? (
              <form onSubmit={savePrefix} className="hp-subpanel p-3 space-y-2">
                <label htmlFor="input-workflow-prefix" className="block text-xs font-semibold">
                  Tiền tố URL Base Workflow:
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="input-workflow-prefix"
                    type="url"
                    value={prefixDraft}
                    onChange={(e) => setPrefixDraft(e.target.value)}
                    placeholder="https://workflow.base.vn/..."
                    className="hp-mono h-10 flex-1 rounded-xl border border-[var(--hp-border-strong)] px-3 text-sm"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-xl bg-[#0b4ea2] px-4 text-xs font-semibold text-white"
                  >
                    Lưu tiền tố
                  </button>
                </div>
              </form>
            ) : null}

            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {BASE_LINKS.map((link) => {
                const resolvedUrl = resolveBaseLinkUrl(link, workflowPrefix);
                const copyTarget = resolvedUrl ?? link.slug;
                const isCopied = copiedKey === link.key;

                return (
                  <div
                    key={link.key}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-[var(--hp-ink)] sm:text-[13px]">{link.label}</span>
                        <span className="shrink-0 rounded bg-[var(--hp-panel)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--hp-muted)]">
                          {link.kind === "hrm" ? "HRM" : "WF"}
                        </span>
                      </div>
                      <code className="hp-mono mt-0.5 block truncate text-[11px] text-[var(--hp-blue)]">
                        {resolvedUrl ?? link.slug}
                      </code>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {resolvedUrl ? (
                        <a
                          href={resolvedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-[#0b4ea2] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#083b7c]"
                        >
                          Mở ↗
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleCopy(link.key, copyTarget)}
                        className="rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
                      >
                        {isCopied ? "Đã chép" : "Sao chép"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}

      {/* Minimal Corporate Footer */}
      <footer
        aria-labelledby="company-info-heading"
        className="flex flex-col gap-2 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)]/70 px-4 py-3 text-xs text-[var(--hp-muted)] sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h2 id="company-info-heading" className="font-semibold text-[var(--hp-ink)]">
            {COMPANY.legalName}
          </h2>
          <p className="mt-0.5">
            {baseWorkflows.company.address} · MST <span className="hp-mono font-semibold">{COMPANY.taxCode}</span> ·{" "}
            <a href={`mailto:${baseWorkflows.company.email}`} className="underline hover:text-[var(--hp-ink)]">
              {baseWorkflows.company.email}
            </a>
          </p>
        </div>
        <a
          href={COMPANY.websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 font-semibold text-[var(--hp-blue)] hover:underline"
        >
          {COMPANY.website} ↗
        </a>
      </footer>
    </div>
  );
}
