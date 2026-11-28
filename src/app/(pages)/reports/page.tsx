"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import baseWorkflows from "@/data/base-workflows.json";
import type { FieldReport, GuidedPhotoRecord, HopphatReportType } from "@/types/contracts";
import { SETTING_KEYS, getDb, getSetting, newId, nowIso } from "@/lib/db";
import { exportPdfFile, reshareSavedPdf, type PdfExportResult } from "@/lib/native-pdf-export";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { SignaturePadCanvas } from "@/components/reports/SignaturePadCanvas";
import { Tab5SubNav } from "@/components/reports/Tab5SubNav";

function todayCompact(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function todayMmDd(): string {
  const d = new Date();
  return `${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}

async function compressPhotoToJpeg(file: File, maxDim = 1280): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Không đọc được ảnh"));
      el.src = bitmapUrl;
    });
    const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas không khả dụng");
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const sizeBytes = Math.round(((dataUrl.length - "data:image/jpeg;base64,".length) * 3) / 4);
    return { dataUrl, width, height, sizeBytes };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export default function ReportsAndPdfPage() {
  const { isCustomer } = useUiPreferences();
  const templates = baseWorkflows.fieldReportTemplates;

  // 7 Offline E-Forms + PDF state
  const [selectedType, setSelectedType] = useState<HopphatReportType>("nghiem-thu");
  const [projectCode, setProjectCode] = useState("HP26-BP01");
  const [customerName, setCustomerName] = useState("Công ty TNHH Điều Xuất Khẩu Bình Phước");
  const [customerAddress, setCustomerAddress] = useState("KCN Bắc Đồng Phú, Bình Phước");
  const [modelCode, setModelCode] = useState("LQ4");
  const [serial, setSerial] = useState("HP-LQ4-202608");
  const [technicianName, setTechnicianName] = useState("KS. Trần Minh Hợp Phát");
  const [customerRepName, setCustomerRepName] = useState("Ông Nguyễn Hoàng Nam");
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [engSig, setEngSig] = useState<string | null>(null);
  const [custSig, setCustSig] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [pdfToast, setPdfToast] = useState<PdfExportResult | null>(null);

  // Base HRM & HSTT Helper state
  const [empCode, setEmpCode] = useState("NV084");
  const [hsttType, setHsttType] = useState("ĐNTTTU-CTP");
  const [checkedExpense, setCheckedExpense] = useState<Record<number, boolean>>({ 0: true, 1: true });
  const [copiedHstt, setCopiedHstt] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const db = getDb();
      const savedTech = await getSetting<string>(db, SETTING_KEYS.technicianName, "");
      if (savedTech) setTechnicianName(savedTech);
    })();
  }, []);

  const stored = useLiveQuery(async () => {
    const db = getDb();
    const [reports, photos] = await Promise.all([
      db.fieldReports.orderBy("updatedAt").reverse().toArray(),
      db.guidedPhotos.orderBy("createdAt").reverse().toArray(),
    ]);
    return { reports, photos };
  }, []);

  const activeTemplate = templates.find((t) => t.reportType === selectedType) ?? templates[0]!;

  function buildCurrentReportObject(): FieldReport {
    const now = nowIso();
    const d = new Date();
    const ddMmYyyy = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    return {
      id: newId(),
      reportType: selectedType,
      title: activeTemplate.title,
      projectCode: projectCode.trim() || "HP26",
      passportId: null,
      customerName: customerName.trim(),
      customerAddress: customerAddress.trim(),
      modelCode: modelCode.trim(),
      serial: serial.trim(),
      technicianName: technicianName.trim(),
      customerRepName: customerRepName.trim(),
      date: ddMmYyyy,
      values: { ...formValues },
      engineerSignatureDataUrl: engSig,
      customerSignatureDataUrl: custSig,
      status: engSig && custSig ? "hoan-tat" : "nhap",
      createdAt: now,
      updatedAt: now,
    };
  }

  async function handleSaveReportOffline() {
    const record = buildCurrentReportObject();
    await getDb().fieldReports.put(record);
    setReportNotice(`✓ Đã lưu ngoại tuyến "${record.title}" (${record.status === "hoan-tat" ? "Đủ 2 chữ ký" : "Bản nháp"}).`);
  }

  async function handleExportPdf() {
    setPdfBusy(true);
    setReportNotice(null);
    setPdfToast(null);
    try {
      const record = buildCurrentReportObject();
      await getDb().fieldReports.put(record);
      const { generateFieldReportPdfBlob } = await import("@/lib/pdf-report");
      const blob = await generateFieldReportPdfBlob(record, activeTemplate.fields);

      const exported = await exportPdfFile(blob, {
        modelCode: record.modelCode || record.projectCode,
        title: record.title,
        subtitle: `${record.customerName} · S/N ${record.serial}`,
        onSaved: (savedInfo) => {
          setPdfToast(savedInfo);
          setReportNotice(
            `✓ Đã kết xuất PDF tiếng Việt có chữ ký tại: ${savedInfo.displayPath} (${savedInfo.sizeKb} KB).`,
          );
        },
      });

      setPdfToast(exported);
      if (exported.shareWarning) {
        setReportNotice(
          `✓ Đã lưu PDF tại: ${exported.displayPath} (${exported.sizeKb} KB). Mở chia sẻ không thành công: ${exported.shareWarning}`,
        );
      }
    } catch (err) {
      setReportNotice(`[!] Lỗi tạo / lưu file PDF: ${err instanceof Error ? err.message : "Không xác định"}`);
    } finally {
      setPdfBusy(false);
    }
  }

  async function handleReshareToastPdf() {
    if (!pdfToast?.uri) return;
    await reshareSavedPdf(
      pdfToast.uri,
      pdfToast.fileName,
      `${activeTemplate.title} — ${modelCode} (${customerName})\nĐã lưu tại: ${pdfToast.displayPath}`,
    );
  }

  async function handleGuidedPhotoCapture(slotKey: string, slotLabel: string, file: File | null) {
    if (!file) return;
    const compressed = await compressPhotoToJpeg(file);
    const cleanProj = (projectCode.trim() || "HP26").replace(/[^A-Za-z0-9_-]/g, "");
    const fileName = `${cleanProj}_${slotKey}_${todayCompact()}.jpg`;
    const photo: GuidedPhotoRecord = {
      id: newId(),
      projectCode: cleanProj,
      slotKey,
      slotLabel,
      fileName,
      dataUrl: compressed.dataUrl,
      width: compressed.width,
      height: compressed.height,
      sizeBytes: compressed.sizeBytes,
      createdAt: nowIso(),
    };
    await getDb().guidedPhotos.put(photo);
  }

  const hsttCode = `${hsttType}/HPT/${empCode.trim() || "MaNV"}/26${todayMmDd()}`;
  const otTitle = `[OT] ${empCode.trim() || "MaNV"} - ${technicianName} - ${customerName} - ${new Date().toLocaleDateString("vi-VN")}`;

  async function copyCode(key: string, val: string) {
    await navigator.clipboard.writeText(val);
    setCopiedHstt(key);
    window.setTimeout(() => setCopiedHstt((p) => (p === key ? null : p)), 2000);
  }

  return (
    <div className="space-y-6">
      <Tab5SubNav />

      <div className="border-b border-[var(--hp-border)] pb-4">
        <h1 className="text-2xl font-bold sm:text-3xl">7 Biên bản Ký tay Xuất PDF &amp; Ảnh nghiệm thu</h1>
        <p className="mt-1 text-base text-[var(--hp-muted)]">
          Biên bản điện tử có tiêu đề Hợp Phát, chữ ký cảm ứng 2 bên xuất PDF ngay trên máy không cần mạng.
        </p>
      </div>

      {/* 1. 7 OFFLINE HOPPHAT E-FORMS + 2-PARTY SIGNATURE + PDF EXPORT */}
      <section aria-labelledby="seven-eforms-heading" className="hp-panel p-4 sm:p-5 space-y-4">
        <h2 id="seven-eforms-heading" className="text-xl font-bold">
          1. Chọn mẫu Biên bản hiện trường (7 Biểu mẫu Hợp Phát)
        </h2>

        <div className="flex flex-wrap gap-2">
          {templates.map((tpl, idx) => {
            const active = tpl.reportType === selectedType;
            return (
              <button
                key={tpl.reportType}
                type="button"
                id={`tpl-${tpl.reportType}`}
                onClick={() => setSelectedType(tpl.reportType as HopphatReportType)}
                className={`hp-touch rounded-md border px-3 py-2 text-left text-xs font-bold ${
                  active
                    ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                    : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                }`}
              >
                {idx + 1}. {tpl.title.replace("Biên bản ", "").replace("Checklist ", "")}
              </button>
            );
          })}
        </div>

        {/* Common Header Metadata */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 pt-2">
          <div>
            <label htmlFor="rep-proj" className="mb-1 block text-xs font-bold">Mã dự án:</label>
            <input
              id="rep-proj"
              type="text"
              value={projectCode}
              onChange={(e) => setProjectCode(e.target.value)}
              className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
            />
          </div>
          <div>
            <label htmlFor="rep-model" className="mb-1 block text-xs font-bold">Model máy:</label>
            <input
              id="rep-model"
              type="text"
              value={modelCode}
              onChange={(e) => setModelCode(e.target.value)}
              className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
            />
          </div>
          <div>
            <label htmlFor="rep-serial" className="mb-1 block text-xs font-bold">Số Serial:</label>
            <input
              id="rep-serial"
              type="text"
              value={serial}
              onChange={(e) => setSerial(e.target.value)}
              className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="rep-cust" className="mb-1 block text-xs font-bold">Tên khách hàng / Nhà máy:</label>
            <input
              id="rep-cust"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="rep-addr" className="mb-1 block text-xs font-bold">Địa điểm lắp đặt:</label>
            <input
              id="rep-addr"
              type="text"
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Dynamic Template Fields */}
        <div className="border-t border-[var(--hp-border)] pt-4 space-y-3">
          <h3 className="text-base font-bold text-[#0b4ea2] dark:text-[#60a5fa]">{activeTemplate.title}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {activeTemplate.fields.map((field) => (
              <div key={field.id} className={field.type === "textarea" ? "sm:col-span-2" : ""}>
                <label htmlFor={`f-${field.id}`} className="mb-1 block text-xs font-bold">
                  {field.label}:
                </label>
                {field.type === "textarea" ? (
                  <textarea
                    id={`f-${field.id}`}
                    rows={2}
                    value={formValues[field.id] ?? ""}
                    onChange={(e) => setFormValues((p) => ({ ...p, [field.id]: e.target.value }))}
                    placeholder="Nhập kết quả kiểm tra thực tế..."
                    className="w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                  />
                ) : (
                  <input
                    id={`f-${field.id}`}
                    type="text"
                    value={formValues[field.id] ?? ""}
                    onChange={(e) => setFormValues((p) => ({ ...p, [field.id]: e.target.value }))}
                    placeholder="Điền thông số thực tế..."
                    className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 2-Party HTML5 Canvas Signatures */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 pt-2">
          <div className="space-y-2">
            <label htmlFor="sig-eng-name" className="block text-xs font-bold">Họ tên Kỹ sư Hợp Phát:</label>
            <input
              id="sig-eng-name"
              type="text"
              value={technicianName}
              onChange={(e) => setTechnicianName(e.target.value)}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm font-semibold"
            />
            <SignaturePadCanvas
              id="canvas-sig-engineer"
              label="Chữ ký Kỹ sư Hợp Phát"
              signerName={technicianName}
              value={engSig}
              onChange={setEngSig}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="sig-cust-name" className="block text-xs font-bold">Họ tên Đại diện Khách hàng:</label>
            <input
              id="sig-cust-name"
              type="text"
              value={customerRepName}
              onChange={(e) => setCustomerRepName(e.target.value)}
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-sm font-semibold"
            />
            <SignaturePadCanvas
              id="canvas-sig-customer"
              label="Chữ ký Đại diện Khách hàng"
              signerName={customerRepName}
              value={custSig}
              onChange={setCustSig}
            />
          </div>
        </div>

        {reportNotice ? (
          <div role="status" className="rounded-md border border-[#10b981] bg-[#10b981]/10 px-4 py-2.5 text-sm font-semibold">
            {reportNotice}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            id="btn-save-report-offline"
            onClick={handleSaveReportOffline}
            className="hp-touch rounded-md border-2 border-[#0b4ea2] px-4 py-2.5 text-sm font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
          >
            💾 Lưu biên bản ngoại tuyến
          </button>
          <button
            type="button"
            id="btn-export-signed-pdf"
            disabled={pdfBusy}
            onClick={handleExportPdf}
            className="hp-touch rounded-md bg-[#0b4ea2] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#083a7a] disabled:opacity-60"
          >
            {pdfBusy ? "Đang kết xuất PDF…" : "📄 Xuất file PDF có chữ ký (@react-pdf)"}
          </button>
        </div>

        {(stored?.reports ?? []).length > 0 ? (
          <div className="border-t border-[var(--hp-border)] pt-3">
            <span className="block text-xs font-bold text-[var(--hp-muted)] mb-2">
              Biên bản đã lưu trên máy ({stored?.reports.length}):
            </span>
            <div className="flex flex-wrap gap-2">
              {(stored?.reports ?? []).slice(0, 5).map((r) => (
                <span key={r.id} className="hp-subpanel px-3 py-1.5 text-xs font-semibold">
                  ✓ {r.title} ({r.projectCode} · {r.date})
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. GUIDED PHOTO CAPTURE OVERLAY (6 MANDATORY SLOTS) */}
      <section aria-labelledby="guided-photos-heading" className="hp-panel p-4 sm:p-5 space-y-4">
        <div>
          <h2 id="guided-photos-heading" className="text-xl font-bold">
            2. Chụp ảnh nghiệm thu có khung dẫn hướng (6 Hạng mục bắt buộc)
          </h2>
          <p className="text-sm text-[var(--hp-muted)]">
            Tự động nén ảnh &le; 1280px và đặt tên chuẩn <code className="hp-mono">[MaDuAn]_[HangMuc]_[YYYYMMDD].jpg</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {baseWorkflows.guidedPhotoSlots.map((slot) => {
            const existing = (stored?.photos ?? []).find(
              (p) => p.slotKey === slot.slotKey && p.projectCode === (projectCode.trim() || "HP26").replace(/[^A-Za-z0-9_-]/g, ""),
            );
            return (
              <div key={slot.slotKey} className="hp-subpanel flex flex-col justify-between p-3.5 space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm font-bold">{slot.label}</strong>
                    {existing ? (
                      <span className="rounded bg-[#10b981]/15 px-2 py-0.5 text-[11px] font-bold text-[#047857] dark:text-[#34d399]">
                        ✓ Đã chụp
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-[var(--hp-muted)]">{slot.hint}</p>
                </div>

                {/* Visual Reticle Guide Frame */}
                <div className="relative flex h-32 items-center justify-center overflow-hidden rounded border-2 border-dashed border-[#0b4ea2]/60 bg-[#0b1120]/90 text-xs text-slate-300">
                  {existing ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={existing.dataUrl} alt={slot.label} className="h-full w-full object-cover" />
                  ) : (
                    <span className="px-3 text-center">⌜ Khung ngắm chuẩn: {slot.slotKey} ⌟</span>
                  )}
                </div>

                {existing ? (
                  <p className="hp-mono truncate text-[11px] font-semibold text-[#0b4ea2] dark:text-[#60a5fa]">
                    {existing.fileName} ({Math.round(existing.sizeBytes / 1024)} KB)
                  </p>
                ) : null}

                <label className="hp-touch flex cursor-pointer items-center justify-center rounded-md bg-[#0b4ea2] px-3 py-2 text-xs font-bold text-white hover:bg-[#083a7a]">
                  <span>📷 Chụp / Chọn ảnh hạng mục</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handleGuidedPhotoCapture(slot.slotKey, slot.label, e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. BASE HRM & CÔNG TÁC PHÍ HELPER (HIDDEN FOR CUSTOMER ROLE!) */}
      {!isCustomer ? (
        <section
          id="base-hrm-helper-section"
          aria-labelledby="hrm-helper-heading"
          className="hp-panel p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="hrm-helper-heading" className="text-xl font-bold">
                3. Trợ lý Mã HSTT 2026, Tăng ca / Nghỉ phép &amp; Công tác phí (Base HRM)
              </h2>
              <p className="text-sm text-[var(--hp-muted)]">
                Tạo đúng cú pháp hồ sơ thanh toán <code className="hp-mono">[Loai]/HPT/[MaNV]/26mmdd</code> theo Quy định HPT.
              </p>
            </div>
            <span className="rounded bg-[#0b4ea2]/15 px-2.5 py-1 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
              Nội bộ Nhân sự Hợp Phát
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="hrm-emp-code" className="mb-1 block text-xs font-bold">Mã nhân viên (MaNV):</label>
              <input
                id="hrm-emp-code"
                type="text"
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                className="hp-touch hp-mono w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
              />
            </div>

            <div>
              <label htmlFor="hrm-hstt-type" className="mb-1 block text-xs font-bold">Loại đề nghị HSTT:</label>
              <select
                id="hrm-hstt-type"
                value={hsttType}
                onChange={(e) => setHsttType(e.target.value)}
                className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-bold"
              >
                {baseWorkflows.hsttRules2026.types.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.code} — {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="hp-subpanel flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <span className="block text-xs text-[var(--hp-muted)]">Mã Hồ sơ thanh toán (HSTT):</span>
                <code id="generated-hstt-code" className="hp-mono block truncate text-base font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                  {hsttCode}
                </code>
              </div>
              <button
                type="button"
                onClick={() => copyCode("hstt", hsttCode)}
                className="hp-touch shrink-0 rounded bg-[#0b4ea2] px-3 py-1.5 text-xs font-bold text-white"
              >
                {copiedHstt === "hstt" ? "✓ Đã chép" : "Sao chép"}
              </button>
            </div>

            <div className="hp-subpanel flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <span className="block text-xs text-[var(--hp-muted)]">Tiêu đề đề xuất OT công trường:</span>
                <code className="hp-mono block truncate text-xs font-bold">{otTitle}</code>
              </div>
              <button
                type="button"
                onClick={() => copyCode("ot", otTitle)}
                className="hp-touch shrink-0 rounded border border-[var(--hp-border-strong)] px-3 py-1.5 text-xs font-bold"
              >
                {copiedHstt === "ot" ? "✓ Đã chép" : "Sao chép"}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <strong className="block text-sm font-bold">Checklist 5 chứng từ bắt buộc khi hoàn ứng Công tác phí:</strong>
            {baseWorkflows.hsttRules2026.travelExpenseChecklist.map((item, idx) => (
              <label key={idx} className="hp-touch hp-subpanel flex items-center gap-3 px-3 py-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(checkedExpense[idx])}
                  onChange={(e) => setCheckedExpense((p) => ({ ...p, [idx]: e.target.checked }))}
                  className="h-5 w-5 accent-[#10b981]"
                />
                <span>{item}</span>
              </label>
            ))}
          </div>
        </section>
      ) : null}

      {/* Floating Toast Notification after PDF Save (Android Documents path + Zalo/PDF Share) */}
      {pdfToast ? (
        <div
          id="pdf-export-toast"
          role="status"
          aria-live="polite"
          className="fixed right-3 bottom-20 left-3 z-50 mx-auto max-w-md rounded-lg border-2 border-[#10b981] bg-[#064e3b] p-4 text-white shadow-2xl lg:left-auto lg:right-6 lg:bottom-6"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-bold text-[#6ee7b7]">
                ✓ Đã lưu file PDF thành công ({pdfToast.sizeKb} KB)
              </p>
              <p className="text-xs text-slate-200">Đường dẫn tệp vừa lưu:</p>
              <code className="hp-mono block break-all rounded bg-black/30 px-2 py-1 text-xs font-bold text-white">
                {pdfToast.displayPath}
              </code>
            </div>
            <button
              type="button"
              id="btn-close-pdf-toast"
              onClick={() => setPdfToast(null)}
              aria-label="Đóng thông báo"
              className="hp-touch shrink-0 rounded bg-white/15 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/25"
            >
              ✕
            </button>
          </div>
          {pdfToast.uri ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                id="btn-reshare-pdf-toast"
                onClick={handleReshareToastPdf}
                className="hp-touch flex-1 rounded-md bg-[#10b981] px-3 py-2 text-xs font-bold text-slate-950 hover:bg-[#34d399]"
              >
                📤 Chia sẻ qua Zalo / Mở xem PDF
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
