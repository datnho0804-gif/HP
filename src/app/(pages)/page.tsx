"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BASE_LINKS, COMPANY, MACHINES, PENDING, resolveBaseLinkUrl } from "@/data";
import { SETTING_KEYS, getDb, setSetting } from "@/lib/db";

export default function HomePage() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showPrefixEditor, setShowPrefixEditor] = useState(false);
  const [prefixDraft, setPrefixDraft] = useState("");
  const [prefixSavedMsg, setPrefixSavedMsg] = useState<string | null>(null);

  const localStats = useLiveQuery(async () => {
    const db = getDb();
    const [recipeCount, eformCount, sessionCount, prefixRow, techRow] = await Promise.all([
      db.recipes.count(),
      db.eforms.count(),
      db.calibrationSessions.count(),
      db.settings.get(SETTING_KEYS.baseWorkflowUrlPrefix),
      db.settings.get(SETTING_KEYS.technicianName),
    ]);
    return {
      recipeCount,
      eformCount,
      sessionCount,
      workflowPrefix: typeof prefixRow?.value === "string" ? prefixRow.value : "",
      technicianName: typeof techRow?.value === "string" ? techRow.value : "",
    };
  }, []);

  const workflowPrefix = localStats?.workflowPrefix ?? "";

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      setCopiedKey(null);
    }
  }

  function openPrefixConfig() {
    setPrefixDraft(workflowPrefix);
    setPrefixSavedMsg(null);
    setShowPrefixEditor(true);
  }

  async function savePrefix(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = prefixDraft.trim();
    await setSetting(getDb(), SETTING_KEYS.baseWorkflowUrlPrefix, cleaned);
    setPrefixSavedMsg(cleaned ? "Đã lưu tiền tố URL Base Workflow." : "Đã xoá tiền tố — quay về hiển thị mã slug gốc.");
    setShowPrefixEditor(false);
  }

  return (
    <div className="space-y-6">
      {/* Page Title & Technician Strip */}
      <div className="flex flex-col gap-3 border-b border-[#cbd5e1] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0f172a] sm:text-3xl">Bàn điều hành hiện trường</h1>
          <p className="mt-1 text-base text-[#475569]">
             Sổ tay kỹ thuật ngoại tuyến ngành điều — hiệu chỉnh Dual-HMI, tính mẫu chạy thử và biểu mẫu Base.vn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={COMPANY.hotlineTel}
            id="home-hotline-cta"
            className="hp-touch inline-flex items-center justify-center gap-2 rounded-md bg-[#0072ce] px-4 py-2.5 text-base font-bold text-white hover:bg-[#00559b]"
          >
            <span aria-hidden="true">☎</span>
            <span className="hp-num">Hotline: {COMPANY.hotline}</span>
          </a>
          <Link
            href="/cai-dat"
            id="home-settings-link"
            className="hp-touch inline-flex items-center justify-center rounded-md border border-[#cbd5e1] bg-white px-3.5 py-2.5 text-base font-semibold text-[#0f172a] hover:bg-[#eaf3fc]"
          >
            Cài đặt thiết bị
          </Link>
        </div>
      </div>

      {/* Primary Field Workbenches */}
      <section aria-labelledby="workbench-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="workbench-heading" className="text-lg font-bold text-[#0f172a]">
            Nghiệp vụ hiện trường (Chạy 100% không cần mạng)
          </h2>
          {localStats === undefined ? (
            <span className="text-sm font-medium text-[#475569]">Đang đọc dữ liệu cục bộ…</span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Link
            href="/hieu-chinh"
            id="card-goto-wizard"
            className="hp-panel group flex flex-col justify-between p-4 transition-colors hover:border-[#0072ce] hover:bg-[#f8fbff]"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold text-[#0072ce] group-hover:underline">Wizard hiệu chỉnh HMI</span>
                <span className="hp-mono rounded bg-[#eaf3fc] px-2 py-0.5 text-xs font-bold text-[#00559b]">
                  WIN 2B · LINUX 4B
                </span>
              </div>
              <p className="text-base text-[#334155]">
                Hướng dẫn từng bước HMI Windows (lệnh &ldquo;xuất luôn&rdquo;, 40 ô Cđ bộ nhớ) và HMI Linux (AMD NY3).
              </p>
            </div>
            <div className="mt-4 border-t border-[#e2e8f0] pt-2.5 text-sm font-medium text-[#475569] hp-num">
              {localStats === undefined
                ? "Đang tải bộ nhớ công thức…"
                : localStats.recipeCount > 0
                  ? `Đã lưu ${localStats.recipeCount} công thức · ${localStats.sessionCount} phiên hiệu chỉnh`
                  : "Chưa lưu công thức nào — bấm để bắt đầu hiệu chỉnh"}
            </div>
          </Link>

          <Link
            href="/tinh-mau"
            id="card-goto-sample"
            className="hp-panel group flex flex-col justify-between p-4 transition-colors hover:border-[#0072ce] hover:bg-[#f8fbff]"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold text-[#0072ce] group-hover:underline">Tính mẫu chạy thử</span>
                <span className="hp-mono rounded bg-[#eaf3fc] px-2 py-0.5 text-xs font-bold text-[#00559b]">
                  g → % E-FORM
                </span>
              </div>
              <p className="text-base text-[#334155]">
                Tính % Sạch thành phẩm, % Lẫn hạt tốt trong phế, % Lỗi đầu vào, % Thu hồi và đẩy sang BB Chạy thử / Lưu mẫu.
              </p>
            </div>
            <div className="mt-4 border-t border-[#e2e8f0] pt-2.5 text-sm font-medium text-[#475569] hp-num">
              {localStats === undefined
                ? "Đang tải biểu mẫu…"
                : localStats.eformCount > 0
                  ? `Đang có ${localStats.eformCount} phiếu BB Chạy thử / Lưu mẫu trên máy`
                  : "Chưa có phiếu mẫu nào — bấm để cân & tính mẫu"}
            </div>
          </Link>

          <Link
            href="/may"
            id="card-goto-machines"
            className="hp-panel group flex flex-col justify-between p-4 transition-colors hover:border-[#0072ce] hover:bg-[#f8fbff]"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold text-[#0072ce] group-hover:underline">Danh mục máy ngành điều</span>
                <span className="hp-mono rounded bg-[#eaf3fc] px-2 py-0.5 text-xs font-bold text-[#00559b]">
                  {MACHINES.length} MODEL
                </span>
              </div>
              <p className="text-base text-[#334155]">
                Tra cứu 6 nhóm máy, hệ HMI Windows/Linux, dòng van LD/LT và các điểm [DISCREPANCY] / chờ xác nhận.
              </p>
            </div>
            <div className="mt-4 border-t border-[#e2e8f0] pt-2.5 text-sm font-medium text-[#475569]">
              Gồm RC1–RC12, NY3, BS/BF, LQ/LM, X-Ray, Cân chân không, ACOMP
            </div>
          </Link>
        </div>
      </section>

      {/* 6 Base.vn Workflow & HRM Shortcuts */}
      <section aria-labelledby="base-links-heading" className="hp-panel p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h2 id="base-links-heading" className="text-xl font-bold text-[#0f172a]">
              6 lối tắt quy trình Base.vn
            </h2>
            <p className="text-sm text-[#475569]">
              {workflowPrefix ? (
                <>
                  Đang ghép tiền tố URL: <code className="hp-mono rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[#0f172a]">{workflowPrefix}</code>
                </>
              ) : (
                <>
                  Tiền tố URL Base Workflow: <strong className="font-semibold text-[#334155]">{PENDING}</strong> — hiển thị nguyên văn mã{" "}
                  <code className="hp-mono">slug</code> để sao chép hoặc cài tiền tố khi có.
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            id="btn-toggle-prefix-editor"
            onClick={() => (showPrefixEditor ? setShowPrefixEditor(false) : openPrefixConfig())}
            className="hp-touch shrink-0 rounded-md border border-[#cbd5e1] bg-[#f8fafc] px-3.5 py-2 text-sm font-semibold text-[#0f172a] hover:bg-[#eaf3fc]"
          >
            {workflowPrefix ? "Đổi tiền tố URL" : "Cài tiền tố URL"}
          </button>
        </div>

        {prefixSavedMsg ? (
          <div role="status" className="rounded-md border border-[#86efac] bg-[#f0fdf4] px-3 py-2 text-sm font-medium text-[#166534]">
            ✓ {prefixSavedMsg}
          </div>
        ) : null}

        {showPrefixEditor ? (
          <form onSubmit={savePrefix} className="rounded-md border border-[#8ec2f2] bg-[#eaf3fc] p-3.5 space-y-3">
            <label htmlFor="input-workflow-prefix" className="block text-sm font-bold text-[#0f172a]">
              Tiền tố URL Base Workflow (ví dụ: https://workflow.base.vn/...)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="input-workflow-prefix"
                type="url"
                value={prefixDraft}
                onChange={(e) => setPrefixDraft(e.target.value)}
                placeholder="Bỏ trống nếu chưa có tiền tố chính thức"
                className="hp-touch hp-mono flex-1 rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="hp-touch rounded-md bg-[#0072ce] px-4 py-2 text-sm font-bold text-white hover:bg-[#00559b]"
                >
                  Lưu tiền tố
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrefixEditor(false)}
                  className="hp-touch rounded-md border border-[#cbd5e1] bg-white px-3.5 py-2 text-sm font-semibold text-[#334155] hover:bg-[#f1f5f9]"
                >
                  Đóng
                </button>
              </div>
            </div>
          </form>
        ) : null}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {BASE_LINKS.map((link) => {
            const resolvedUrl = resolveBaseLinkUrl(link, workflowPrefix);
            const copyTarget = resolvedUrl ?? link.slug;
            const isCopied = copiedKey === link.key;

            return (
              <div
                key={link.key}
                className="flex flex-col justify-between gap-3 rounded-md border border-[#cbd5e1] bg-[#f8fafc] p-3.5"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-base font-bold text-[#0f172a]">{link.label}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-semibold ${
                        link.kind === "hrm"
                          ? "border border-[#86efac] bg-[#f0fdf4] text-[#166534]"
                          : "border border-[#cbd5e1] bg-white text-[#334155]"
                      }`}
                    >
                      {link.kind === "hrm" ? "Base HRM" : "Base Workflow"}
                    </span>
                  </div>

                  <div className="rounded border border-[#e2e8f0] bg-white px-2.5 py-1.5">
                    <span className="block text-xs font-medium text-[#475569]">
                      {resolvedUrl ? "Địa chỉ mở trực tiếp:" : "Mã quy trình (slug nguyên văn):"}
                    </span>
                    <code className="hp-mono block break-all text-sm font-semibold text-[#0f172a]">
                      {resolvedUrl ?? link.slug}
                    </code>
                  </div>

                  {!resolvedUrl && link.note ? (
                    <p className="text-xs leading-relaxed text-[#475569]">{link.note}</p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {resolvedUrl ? (
                    <a
                      href={resolvedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      id={`open-base-${link.key}`}
                      className="hp-touch inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#0072ce] px-3 py-2 text-sm font-bold text-white hover:bg-[#00559b]"
                    >
                      <span>Mở trên Base.vn</span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  ) : null}

                  <button
                    type="button"
                    id={`copy-base-${link.key}`}
                    onClick={() => handleCopy(link.key, copyTarget)}
                    className={`hp-touch inline-flex items-center justify-center rounded-md border px-3 py-2 text-sm font-semibold transition-colors ${
                      resolvedUrl ? "" : "flex-1"
                    } ${
                      isCopied
                        ? "border-[#166534] bg-[#f0fdf4] text-[#166534]"
                        : "border-[#94a3b8] bg-white text-[#0f172a] hover:bg-[#eaf3fc]"
                    }`}
                  >
                    {isCopied ? "✓ Đã sao chép" : resolvedUrl ? "Sao chép link" : "Sao chép slug"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Company Information Card */}
      <section aria-labelledby="company-info-heading" className="hp-panel p-4 sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <h2 id="company-info-heading" className="text-lg font-bold text-[#0f172a]">
              {COMPANY.legalName}
            </h2>
            <dl className="space-y-1 text-base text-[#334155]">
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold text-[#0f172a]">Địa chỉ:</dt>
                <dd>{COMPANY.address}</dd>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <div className="flex gap-x-1.5">
                  <dt className="font-semibold text-[#0f172a]">Mã số thuế:</dt>
                  <dd className="hp-mono">{COMPANY.taxCode}</dd>
                </div>
                <div className="flex gap-x-1.5">
                  <dt className="font-semibold text-[#0f172a]">Website:</dt>
                  <dd>
                    <a
                      href={COMPANY.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#0072ce] underline"
                    >
                      {COMPANY.website}
                    </a>
                  </dd>
                </div>
              </div>
            </dl>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            <a
              href={COMPANY.hotlineTel}
              className="hp-touch inline-flex items-center justify-center gap-2 rounded-md border-2 border-[#0072ce] bg-[#eaf3fc] px-4 py-2.5 text-base font-bold text-[#00559b] hover:bg-[#0072ce] hover:text-white"
            >
              <span aria-hidden="true">☎</span>
              <span className="hp-num">Gọi {COMPANY.hotline}</span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
