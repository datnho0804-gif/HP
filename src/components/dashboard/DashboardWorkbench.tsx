"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BASE_LINKS, COMPANY, PENDING, resolveBaseLinkUrl } from "@/data";
import baseWorkflows from "@/data/base-workflows.json";
import machinesSeed from "@/data/machines.json";
import { SETTING_KEYS, getDb, setSetting } from "@/lib/db";
import { assetPath } from "@/lib/asset-path";
import { openBaseWorkflowWithPrefill } from "@/lib/base-integration";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { BaseReportActionButton } from "@/components/base/BaseHubSheet";
import { MorningBriefingCard } from "@/components/base/MorningBriefingCard";

const FEATURED_CODES = ["P-LQL5", "LMS4", "KIX640 Pro", "CS-AP3/S"] as const;

export function DashboardWorkbench() {
  const { isCustomer } = useUiPreferences();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [baseToast, setBaseToast] = useState<string | null>(null);
  const [showPrefixEditor, setShowPrefixEditor] = useState(false);
  const [prefixDraft, setPrefixDraft] = useState("");
  const [prefixSavedMsg, setPrefixSavedMsg] = useState<string | null>(null);

  const localStats = useLiveQuery(async () => {
    const prefixRow = await getDb().settings.get(SETTING_KEYS.baseWorkflowUrlPrefix);
    return { workflowPrefix: typeof prefixRow?.value === "string" ? prefixRow.value : "" };
  }, []);

  const workflowPrefix = localStats?.workflowPrefix ?? "";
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

  return (
    <div className="space-y-5">
      <h1 className="sr-only">Trang chủ</h1>

      {/* Prominent Internal Base.vn Hub + Quick Field Check-in + Morning Ops Briefing 07:00 (HIDDEN FOR CUSTOMER ROLE!) */}
      {!isCustomer ? (
        <div className="space-y-3.5">
          <section
            id="dashboard-base-docs-banner"
            aria-labelledby="dashboard-base-docs-heading"
            className="rounded-2xl border border-[#bfdbfe] bg-white p-4 space-y-3"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#0056b3]">
                  Hành chính &amp; Điều phối hiện trường · Base.vn
                </div>
                <h2 id="dashboard-base-docs-heading" className="mt-0.5 text-base font-bold text-[#0f172a]">
                  Hồ sơ &amp; Giấy tờ Base.vn
                </h2>
                <p className="text-xs text-[#475569]">
                  7 cổng Base chính thức, Check-in GPS ngoài văn phòng, 12 đơn HRM, dự toán công tác phí 003/TCKT &amp; xuất PDF PL04/PL05/PL07.
                </p>
              </div>
              <Link
                id="btn-dashboard-open-base-docs"
                href="/base-docs"
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white hover:bg-[#004494]"
              >
                Mở Hồ sơ Base.vn →
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                id="btn-dashboard-checkin-field"
                onClick={() =>
                  void openBaseWorkflowWithPrefill(
                    "cham_cong",
                    { locationNote: "" },
                    {
                      contextSource: "dashboard-checkin",
                      onToast: (msg) => {
                        setBaseToast(msg);
                        window.setTimeout(() => setBaseToast((prev) => (prev === msg ? null : prev)), 4000);
                      },
                    },
                  )
                }
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#0056b3]/40 bg-[#eaf3fc] px-4 text-sm font-bold text-[#0056b3] hover:bg-[#dcebfa]"
              >
                <span>Check-in Ngoài Văn Phòng ↗</span>
              </button>
              <Link
                id="btn-dashboard-open-mail-imap"
                href="/base-docs?tab=mail"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#cbd5e1] bg-white px-4 text-sm font-bold text-[#0f172a] hover:bg-[#f4f6f9]"
              >
                <span>Hộp thư IMAP →</span>
              </Link>
              <BaseReportActionButton
                id="btn-dashboard-send-base"
                contextSource="dashboard"
                className="w-full"
              />
            </div>

            {baseToast ? (
              <div role="status" className="rounded-xl border border-emerald-400/50 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
                ✓ {baseToast}
              </div>
            ) : null}
          </section>

          <MorningBriefingCard />
        </div>
      ) : null}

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
                Hiệu chỉnh 2 bước, chọn kênh Xanh lam, AI Vision phân tích ảnh mẫu.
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
          <h2 id="featured-machines-heading" className="text-[15px] font-bold text-[var(--hp-ink)]">
            Thiết bị chủ lực Hợp Phát
          </h2>
          <Link href="/machines" className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-[#0056b3] hover:underline">
            Xem {machinesSeed.cashewCatalog.length} dòng máy
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {featuredMachines.map((m) => (
            <Link
              key={m.code}
              href={`/machines?model=${encodeURIComponent(m.code)}`}
              className="flex flex-col rounded-[14px] border border-[#e5e9f0] bg-white p-2.5 transition-colors hover:border-[var(--hp-blue-border)]"
            >
              <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[12px] bg-[#f8fafc] p-2">
                <img
                  src={assetPath(m.image)}
                  alt={`${m.code} — ${m.displayName}`}
                  loading="lazy"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="px-0.5 pb-0.5 pt-2.5">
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

            <div className="flex gap-2 shrink-0">
              <a
                href={baseWorkflows.soGhiChuHp.url}
                target="_blank"
                rel="noopener noreferrer"
                id="btn-open-so-hp"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#0056b3] px-4 text-[13px] font-semibold text-white sm:flex-none"
              >
                Mở Sổ HP
              </a>
              <Link
                href="/settings/knowledge"
                id="btn-goto-knowledge-sync"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[#d8dfe9] bg-white px-4 text-[13px] font-semibold text-[var(--hp-ink)] hover:border-[#0056b3] sm:flex-none"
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
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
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
                    className="hp-mono min-h-[44px] flex-1 rounded-xl border border-[var(--hp-border-strong)] px-3 text-sm"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-xl bg-[#0056b3] px-4 text-xs font-semibold text-white hover:bg-[#004494]"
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
                          className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0056b3] px-3 text-[12px] font-semibold text-white"
                        >
                          Mở ↗
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleCopy(link.key, copyTarget)}
                        className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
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
            <a href={`mailto:${baseWorkflows.company.email}`} className="inline-flex min-h-[28px] items-center underline hover:text-[var(--hp-ink)]">
              {baseWorkflows.company.email}
            </a>
          </p>
        </div>
        <a
          href={COMPANY.websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] shrink-0 items-center font-semibold text-[var(--hp-blue)] hover:underline"
        >
          {COMPANY.website} ↗
        </a>
      </footer>
    </div>
  );
}
