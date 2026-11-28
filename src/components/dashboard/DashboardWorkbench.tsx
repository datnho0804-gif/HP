"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BASE_LINKS, COMPANY, MACHINES, PENDING, resolveBaseLinkUrl } from "@/data";
import baseWorkflows from "@/data/base-workflows.json";
import { SETTING_KEYS, getDb, setSetting } from "@/lib/db";
import { QrFrameAssembler, importBackup } from "@/lib/offline-backup";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

export function DashboardWorkbench() {
  const { isCustomer } = useUiPreferences();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showPrefixEditor, setShowPrefixEditor] = useState(false);
  const [prefixDraft, setPrefixDraft] = useState("");
  const [prefixSavedMsg, setPrefixSavedMsg] = useState<string | null>(null);

  // QR Passport Scanner Modal state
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
        setQrFeedback(`[!] Lỗi khung QR: ${err instanceof Error ? err.message : String(err)}`);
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
        setQrFeedback(`[!] Ghép QR thất bại: ${assembled.errors.join("; ")}`);
        return;
      }
      const report = await importBackup(getDb(), assembled.bundle, "merge");
      assembler.reset();
      setQrInputText("");
      setQrFeedback(
        `✓ Đã nhập Passport/Công thức từ mã QR (${report.inserted.passports ?? 0} mới, ${report.updated.passports ?? 0} cập nhật).`,
      );
      return;
    }

    // Match by Serial in local passports
    const matched = (localStats?.passports ?? []).find(
      (p) => p.serial.toLowerCase() === raw.toLowerCase() || p.modelCode.toLowerCase() === raw.toLowerCase(),
    );
    if (matched) {
      setQrFeedback(`✓ Tìm thấy hồ sơ máy: ${matched.modelCode} · S/N ${matched.serial} — ${matched.customerName}`);
    } else {
      setQrFeedback(`Chưa có S/N "${raw}" trong máy — mở tab Hồ sơ & Biên bản để tạo Passport mới.`);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-col gap-3 border-b border-[var(--hp-border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Bàn điều hành kỹ thuật Hợp Phát</h1>
          <p className="mt-1 text-base text-[var(--hp-muted)]">
            {isCustomer
              ? "Cổng thông tin thiết bị, tính toán hạ tầng nhà xưởng và biên bản nghiệm thu."
              : "Sổ tay hiện trường Offline-First — hiệu chỉnh máy bắn màu, chẩn đoán mạch/sóng và biên bản ký số PDF."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-open-qr-scanner"
            onClick={() => {
              setQrFeedback(null);
              setShowQrScanner((v) => !v);
            }}
            className="hp-touch inline-flex items-center justify-center gap-2 rounded-md bg-[#0b4ea2] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#083a7a]"
          >
            <span aria-hidden="true">⊞</span>
            <span>Quét QR Passport máy</span>
          </button>

          <a
            href={COMPANY.hotlineTel}
            id="dashboard-sos-link"
            className="hp-touch inline-flex items-center justify-center gap-1.5 rounded-md bg-[#ef4444] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#dc2626]"
          >
            <span aria-hidden="true">☎</span>
            <span className="hp-num">SOS {COMPANY.hotline}</span>
          </a>
        </div>
      </div>

      {/* QR Passport Scanner Drawer */}
      {showQrScanner ? (
        <section aria-label="Quét mã QR Passport máy" className="hp-panel border-2 border-[#0b4ea2] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Quét / Tra nhanh QR Machine Passport</h2>
            <button
              type="button"
              onClick={() => setShowQrScanner(false)}
              className="hp-touch rounded-md border border-[var(--hp-border)] px-3 py-1.5 text-xs font-bold"
            >
              Đóng
            </button>
          </div>
          <p className="text-sm text-[var(--hp-muted)]">
            Dán chuỗi khung mã QR ngoại tuyến (<code className="hp-mono">HPQR1|...</code>) hoặc nhập số Serial máy để tra cứu tức thì không cần mạng:
          </p>
          <form onSubmit={handleProcessQrText} className="flex flex-col gap-2 sm:flex-row">
            <input
              id="qr-passport-input"
              type="text"
              value={qrInputText}
              onChange={(e) => setQrInputText(e.target.value)}
              placeholder="Dán chuỗi HPQR1|... hoặc nhập S/N máy (VD: HP-NY3-202601)"
              className="hp-touch hp-mono flex-1 rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              id="btn-submit-qr"
              className="hp-touch rounded-md bg-[#0b4ea2] px-4 py-2 text-sm font-bold text-white hover:bg-[#083a7a]"
            >
              Đọc mã / Tra S/N
            </button>
          </form>
          {qrFeedback ? (
            <div role="status" className="rounded-md border border-[#10b981] bg-[#10b981]/10 px-3 py-2 text-sm font-semibold">
              {qrFeedback}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Maintenance Alerts by Giờ hđ */}
      <section aria-labelledby="maint-alerts-heading" className="hp-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="maint-alerts-heading" className="text-lg font-bold">
            Cảnh báo bảo dưỡng định kỳ theo &ldquo;Giờ hđ&rdquo;
          </h2>
          <Link
            href="/passports"
            className="hp-touch inline-flex items-center rounded-md border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
          >
            Quản lý Passport máy →
          </Link>
        </div>

        {maintenanceAlerts.length > 0 ? (
          <ul className="space-y-2">
            {maintenanceAlerts.map((p) => {
              const hrs = p.operatingHours ?? 0;
              const limit = p.nextMaintenanceHours ?? 1500;
              const overdue = hrs >= limit;
              return (
                <li
                  key={p.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-sm font-semibold ${
                    overdue
                      ? "border-[#ef4444] bg-[#ef4444]/10 text-[#b91c1c] dark:text-[#fca5a5]"
                      : "border-[#f59e0b] bg-[#f59e0b]/15 text-[#92400e] dark:text-[#fcd34d]"
                  }`}
                >
                  <span>
                    {overdue ? "[!] QUÁ HẠN BẢO TRÌ:" : "[▲] SẮP ĐẾN HẠN:"} <strong>{p.modelCode}</strong> (S/N {p.serial}) —{" "}
                    {p.customerName}
                  </span>
                  <span className="hp-mono font-bold">
                    Giờ hđ: {hrs.toLocaleString("vi-VN")} / {limit.toLocaleString("vi-VN")} h
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="hp-subpanel flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm text-[var(--hp-muted)]">
            <span>
              ✓ Chưa có máy nào vượt ngưỡng cảnh báo <strong>Giờ hđ</strong> (mốc chuẩn 1.500 h kiểm tra lọc 1 µm, van khí &amp; gạt kính).
            </span>
            <span className="hp-num font-semibold text-[var(--hp-ink)]">
              {(localStats?.passports.length ?? 0)} Passport · {(localStats?.recipeCount ?? 0)} Công thức · {(localStats?.totalReports ?? 0)} Biên bản
            </span>
          </div>
        )}
      </section>

      {/* 4 Core Field Modules Grid */}
      <section aria-labelledby="modules-grid-heading" className="space-y-3">
        <h2 id="modules-grid-heading" className="text-lg font-bold">
          Phân hệ kỹ thuật hiện trường
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/machines" className="hp-panel flex flex-col justify-between p-4 hover:border-[#0b4ea2]">
            <div>
              <span className="hp-mono text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">TAB 2 · {MACHINES.length} MODEL</span>
              <h3 className="mt-1 text-lg font-bold">Thiết bị &amp; Hạ tầng</h3>
              <p className="mt-1 text-sm text-[var(--hp-muted)]">
                Danh mục máy, bảng kênh BS/BF/RC, tính máy nén 10–60 HP, ổn áp, gàu tải &amp; mẫu thử.
              </p>
            </div>
            <span className="mt-3 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">Mở danh mục &amp; Tính hạ tầng →</span>
          </Link>

          <Link href="/ai-copilot" className="hp-panel flex flex-col justify-between p-4 hover:border-[#0b4ea2]">
            <div>
              <span className="hp-mono text-xs font-bold text-[#10b981]">TAB 3 · WIZARD 2 BƯỚC</span>
              <h3 className="mt-1 text-lg font-bold">AI Kỹ sư &amp; HMI</h3>
              <p className="mt-1 text-sm text-[var(--hp-muted)]">
                Đề xuất Nước bắn / Xanh lam, lệnh &ldquo;Xuất luôn&rdquo;, AI Vision 3 chế độ &amp; giọng nói vi-VN.
              </p>
            </div>
            <span className="mt-3 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">Mở AI Kỹ sư →</span>
          </Link>

          <Link href="/field-lab" className="hp-panel flex flex-col justify-between p-4 hover:border-[#0b4ea2]">
            <div>
              <span className="hp-mono text-xs font-bold text-[#f59e0b]">TAB 4 · FIELD LAB SVG</span>
              <h3 className="mt-1 text-lg font-bold">Canh chỉnh &amp; Xử lý lỗi</h3>
              <p className="mt-1 text-sm text-[var(--hp-muted)]">
                Oscilloscope sóng RGB 64–192 &amp; Pixel W, sơ đồ súng 1–8, cây sự cố Yes/No{!isCustomer ? " & sơ đồ tủ điện" : ""}.
              </p>
            </div>
            <span className="mt-3 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">Mở phòng Lab hiện trường →</span>
          </Link>

          <Link href="/reports" className="hp-panel flex flex-col justify-between p-4 hover:border-[#0b4ea2]">
            <div>
              <span className="hp-mono text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">TAB 5 · 7 BIÊN BẢN PDF</span>
              <h3 className="mt-1 text-lg font-bold">Hồ sơ &amp; Biên bản ký số</h3>
              <p className="mt-1 text-sm text-[var(--hp-muted)]">
                7 biên bản Hợp Phát ký tay 2 bên xuất PDF offline, 40 ô nhớ Recipe &amp; 6 khung ảnh dự án.
              </p>
            </div>
            <span className="mt-3 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">Mở Biên bản &amp; Xuất PDF →</span>
          </Link>
        </div>
      </section>

      {/* Internal Section: Sổ ghi chú HP + 6 Base.vn Shortcuts (HIDDEN FOR CUSTOMER ROLE!) */}
      {!isCustomer ? (
        <>
          {/* Sổ ghi chú HP & Kho tài liệu */}
          <section
            id="so-ghi-chu-hp-card"
            aria-labelledby="notebook-hp-heading"
            className="hp-panel border-l-4 border-l-[#0b4ea2] p-4 sm:p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="notebook-hp-heading" className="text-lg font-bold">
                  {baseWorkflows.soGhiChuHp.title}
                </h2>
                <span className="rounded bg-[#0b4ea2]/15 px-2 py-0.5 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                  Nội bộ Kỹ sư / Admin
                </span>
              </div>
              <p className="text-sm text-[var(--hp-muted)]">
                Kho tri thức vận hành Hợp Phát gồm 12 tài liệu Google Drive + 2 chuyên trang sản phẩm đã cấu hình sẵn.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              <a
                href={baseWorkflows.soGhiChuHp.url}
                target="_blank"
                rel="noopener noreferrer"
                id="btn-open-so-hp"
                className="hp-touch inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0b4ea2] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#083a7a]"
              >
                <span>Mở Sổ ghi chú HP</span>
                <span aria-hidden="true">↗</span>
              </a>
              <Link
                href="/settings/knowledge"
                id="btn-goto-knowledge-sync"
                className="hp-touch inline-flex items-center justify-center rounded-md border border-[var(--hp-border-strong)] px-3.5 py-2.5 text-sm font-bold hover:border-[#0b4ea2]"
              >
                Đồng bộ 14 nguồn HP
              </Link>
            </div>
          </section>

          {/* 6 Base.vn 1-Tap Hub */}
          <section id="base-vn-hub" aria-labelledby="base-links-heading" className="hp-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h2 id="base-links-heading" className="text-xl font-bold">
                  6 lối tắt quy trình Base.vn (1-Tap Hub)
                </h2>
                <p className="text-sm text-[var(--hp-muted)]">
                  {workflowPrefix ? (
                    <>
                      Tiền tố URL đang bật: <code className="hp-mono font-bold">{workflowPrefix}</code>
                    </>
                  ) : (
                    <>
                      Tiền tố URL Base Workflow: <strong>{PENDING}</strong> — hiển thị nguyên văn mã{" "}
                      <code className="hp-mono">slug</code> để sao chép 1 chạm.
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
                className="hp-touch shrink-0 rounded-md border border-[var(--hp-border-strong)] px-3.5 py-2 text-sm font-bold"
              >
                {workflowPrefix ? "Đổi tiền tố URL" : "Cài tiền tố URL"}
              </button>
            </div>

            {prefixSavedMsg ? (
              <div role="status" className="rounded-md border border-[#10b981] bg-[#10b981]/10 px-3 py-2 text-sm font-semibold">
                ✓ {prefixSavedMsg}
              </div>
            ) : null}

            {showPrefixEditor ? (
              <form onSubmit={savePrefix} className="hp-subpanel p-3.5 space-y-3">
                <label htmlFor="input-workflow-prefix" className="block text-sm font-bold">
                  Tiền tố URL Base Workflow:
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="input-workflow-prefix"
                    type="url"
                    value={prefixDraft}
                    onChange={(e) => setPrefixDraft(e.target.value)}
                    placeholder="https://workflow.base.vn/..."
                    className="hp-touch hp-mono flex-1 rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-base"
                  />
                  <button
                    type="submit"
                    className="hp-touch rounded-md bg-[#0b4ea2] px-4 py-2 text-sm font-bold text-white"
                  >
                    Lưu tiền tố
                  </button>
                </div>
              </form>
            ) : null}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {BASE_LINKS.map((link) => {
                const resolvedUrl = resolveBaseLinkUrl(link, workflowPrefix);
                const copyTarget = resolvedUrl ?? link.slug;
                const isCopied = copiedKey === link.key;

                return (
                  <div key={link.key} className="hp-subpanel flex flex-col justify-between gap-3 p-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-bold">{link.label}</span>
                        <span className="rounded border border-[var(--hp-border)] px-2 py-0.5 text-xs font-semibold">
                          {link.kind === "hrm" ? "Base HRM" : "Workflow"}
                        </span>
                      </div>
                      <code className="hp-mono block break-all text-sm font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                        {resolvedUrl ?? link.slug}
                      </code>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {resolvedUrl ? (
                        <a
                          href={resolvedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hp-touch inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-[#0b4ea2] px-3 py-2 text-sm font-bold text-white"
                        >
                          <span>Mở Base.vn</span>
                          <span aria-hidden="true">↗</span>
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleCopy(link.key, copyTarget)}
                        className={`hp-touch inline-flex items-center justify-center rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold ${
                          resolvedUrl ? "" : "flex-1"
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
        </>
      ) : null}

      {/* Company Footer Info */}
      <section aria-labelledby="company-info-heading" className="hp-panel p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <h2 id="company-info-heading" className="text-lg font-bold">
              {COMPANY.legalName}
            </h2>
            <p className="text-sm text-[var(--hp-ink-secondary)]">
              Địa chỉ: {baseWorkflows.company.address} · MST: <code className="hp-mono font-bold">{COMPANY.taxCode}</code> · Email:{" "}
              <a href={`mailto:${baseWorkflows.company.email}`} className="underline font-semibold">
                {baseWorkflows.company.email}
              </a>
            </p>
          </div>
          <a
            href={COMPANY.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hp-touch inline-flex shrink-0 items-center justify-center rounded-md border border-[#0b4ea2] px-4 py-2 text-sm font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
          >
            {COMPANY.website} ↗
          </a>
        </div>
      </section>
    </div>
  );
}
