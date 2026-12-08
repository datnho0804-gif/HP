"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import baseWorkflows from "@/data/base-workflows.json";
import type { FieldReport, GuidedPhotoRecord, HopphatReportType } from "@/types/contracts";
import {
  DEFAULT_TECHNICIAN_NAME,
  SETTING_KEYS,
  getDb,
  getSetting,
  newId,
  nowIso,
  resolveTechnicianName,
} from "@/lib/db";
import { exportPdfFile, reshareSavedPdf, type PdfExportResult } from "@/lib/native-pdf-export";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { SignaturePadCanvas } from "@/components/reports/SignaturePadCanvas";
import { BaseReportActionButton } from "@/components/base/BaseHubSheet";

const HptHrmHsttWorkbench = dynamic(
  () => import("@/components/reports/HptHrmHsttWorkbench").then((m) => m.HptHrmHsttWorkbench),
  {
    ssr: false,
    loading: () => (
      <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">
        Đang tải bộ biểu mẫu chuẩn HRM &amp; HSTT Hợp Phát…
      </div>
    ),
  },
);

function todayCompact(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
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

  // 7 Offline E-Forms + PDF state (để trống mặc định, tránh xuất nhầm tên khách hàng mẫu lên biên bản pháp lý)
  const [selectedType, setSelectedType] = useState<HopphatReportType>("nghiem-thu");
  const [projectCode, setProjectCode] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [modelCode, setModelCode] = useState("");
  const [serial, setSerial] = useState("");
  const [technicianName, setTechnicianName] = useState(DEFAULT_TECHNICIAN_NAME);
  const [customerRepName, setCustomerRepName] = useState("");
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [engSig, setEngSig] = useState<string | null>(null);
  const [custSig, setCustSig] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [pdfToast, setPdfToast] = useState<PdfExportResult | null>(null);

  function fillExampleCustomerMeta() {
    setProjectCode("HP26-BP01");
    setModelCode("LQ4");
    setSerial("HP-LQ4-202608");
    setCustomerName("Công ty TNHH Điều Xuất Khẩu Bình Phước");
    setCustomerAddress("KCN Bắc Đồng Phú, Bình Phước");
    setCustomerRepName("Ông Nguyễn Hoàng Nam");
    setReportNotice("Đã điền thông tin ví dụ mẫu — nhớ cập nhật đúng thông tin thực tế trước khi ký xuất PDF.");
  }

  useEffect(() => {
    (async () => {
      const db = getDb();
      const savedTech = await getSetting<string>(db, SETTING_KEYS.technicianName, "");
      setTechnicianName(resolveTechnicianName(savedTech));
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

  function getMissingRequiredFields(): string[] {
    return activeTemplate.fields
      .filter((f) => Boolean((f as { required?: boolean }).required) && !(formValues[f.id] ?? "").trim())
      .map((f) => f.label);
  }

  function buildCurrentReportObject(): { record: FieldReport; missingRequired: string[] } {
    const now = nowIso();
    const d = new Date();
    const ddMmYyyy = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    const missingRequired = getMissingRequiredFields();
    const isComplete = Boolean(engSig && custSig) && missingRequired.length === 0;
    const record: FieldReport = {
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
      status: isComplete ? "hoan-tat" : "nhap",
      createdAt: now,
      updatedAt: now,
    };
    return { record, missingRequired };
  }

  async function handleSaveReportOffline() {
    const { record, missingRequired } = buildCurrentReportObject();
    await getDb().fieldReports.put(record);
    if (missingRequired.length > 0) {
      setReportNotice(`✓ Đã lưu ngoại tuyến "${record.title}" (Bản nháp — còn thiếu: ${missingRequired.join(", ")}).`);
      return;
    }
    setReportNotice(`✓ Đã lưu ngoại tuyến "${record.title}" (${record.status === "hoan-tat" ? "Hoàn tất · Đủ 2 chữ ký" : "Bản nháp"}).`);
  }

  async function handleExportPdf() {
    setPdfBusy(true);
    setReportNotice(null);
    setPdfToast(null);
    try {
      const { record, missingRequired } = buildCurrentReportObject();
      await getDb().fieldReports.put(record);
      const cleanProj = (projectCode.trim() || "HP26").replace(/[^A-Za-z0-9_-]/g, "");
      const projectPhotos = (stored?.photos ?? []).filter((p) => p.projectCode === cleanProj);
      const { generateFieldReportPdfBlob } = await import("@/lib/pdf-report");
      const blob = await generateFieldReportPdfBlob(record, activeTemplate.fields, { photos: projectPhotos });

      const photoNote = projectPhotos.length > 0 ? ` · kèm ${projectPhotos.length} ảnh hiện trường` : "";
      const draftNote = missingRequired.length > 0 ? ` · Bản nháp — còn thiếu: ${missingRequired.join(", ")}` : "";
      const exported = await exportPdfFile(blob, {
        modelCode: record.modelCode || record.projectCode,
        title: record.title,
        subtitle: `${record.customerName || "Khách hàng"} · S/N ${record.serial || "—"}`,
        onSaved: (savedInfo) => {
          setPdfToast(savedInfo);
          setReportNotice(
            `✓ Đã kết xuất PDF tiếng Việt có chữ ký${photoNote}${draftNote} tại: ${savedInfo.displayPath} (${savedInfo.sizeKb} KB).`,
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
    setPhotoError(null);
    try {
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
    } catch (err) {
      setPhotoError(
        `Không thể xử lý ảnh hạng mục "${slotLabel}": ${err instanceof Error ? err.message : "Định dạng ảnh không hỗ trợ (hãy chọn JPG/PNG/WebP)."}`,
      );
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Hồ sơ — 7 Biên bản ký tay xuất PDF</h1>

      {!isCustomer ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#bfdbfe] bg-white px-4 py-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#0056b3]">Base.vn · Đồng bộ biên bản</div>
            <p className="text-xs text-[#475569]">
              Copy nhanh thông tin biên bản hiện tại để dán lên Base Workflow hoặc mở phân hệ Hồ sơ Base.vn.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <BaseReportActionButton
              id="btn-reports-send-base"
              contextSource="reports"
              defaultWorkflow={
                selectedType === "kiem-tra-truoc-vh"
                  ? "mo_may"
                  : selectedType === "giao-may" || selectedType === "chay-thu" || selectedType === "nghiem-thu"
                    ? "giao_may"
                    : "kiem_tra"
              }
              prefill={{
                customerName,
                modelCode,
                serial,
                technicianName,
                airPressureMpa: formValues.apSuatKhiMpa || "",
                voltage: formValues.dienNguon || "",
                workDone: [
                  templates.find((t) => t.reportType === selectedType)?.title,
                  projectCode ? `Mã dự án: ${projectCode}` : "",
                  ...Object.entries(formValues)
                    .filter(([, v]) => Boolean(v && v.trim()))
                    .map(([k, v]) => `${k}: ${v.trim()}`),
                ]
                  .filter(Boolean)
                  .join(" · "),
              }}
            />
            <Link
              href="/base-docs"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-xs font-bold text-white hover:bg-[#004494]"
            >
              Hồ sơ Base.vn →
            </Link>
          </div>
        </div>
      ) : null}

      {/* 1. 7 OFFLINE HOPPHAT E-FORMS + 2-PARTY SIGNATURE + PDF EXPORT */}
      <section aria-labelledby="seven-eforms-heading" className="space-y-2">
        <h2 id="seven-eforms-heading" className="px-1 text-[15px] font-bold">
          Chọn mẫu biên bản
        </h2>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-[14px] border border-[#e5e9f0] bg-white">
          {templates.map((tpl, idx) => {
            const active = tpl.reportType === selectedType;
            return (
              <li key={tpl.reportType}>
                <button
                  type="button"
                  id={`tpl-${tpl.reportType}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setSelectedType(tpl.reportType as HopphatReportType)}
                  className={`flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] ${
                    active ? "bg-[#ebf3fc] font-semibold text-[#0056b3]" : "text-[var(--hp-ink)] hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`hp-num flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${
                      active ? "bg-[#0056b3] text-white" : "bg-[#f4f6f9] text-[var(--hp-muted)]"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="min-w-0 flex-1">{tpl.title.replace("Biên bản ", "").replace("Checklist ", "")}</span>
                  <svg className="h-4 w-4 shrink-0 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Thông tin biên bản" className="hp-panel p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--hp-muted)]">
            Nhập thông tin thực tế của dự án và khách hàng (để trống mặc định để tránh nhầm dữ liệu mẫu khi xuất PDF).
          </p>
          <button
            type="button"
            id="btn-fill-report-sample"
            onClick={fillExampleCustomerMeta}
            className="hp-btn-ghost min-h-[44px] px-3 py-2 text-xs font-semibold"
          >
            Điền ví dụ mẫu
          </button>
        </div>

        {/* Common Header Metadata */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 pt-1">
          <div>
            <label htmlFor="rep-proj" className="mb-1 block text-xs font-bold">Mã dự án:</label>
            <input
              id="rep-proj"
              type="text"
              value={projectCode}
              onChange={(e) => setProjectCode(e.target.value)}
              placeholder="VD: HP26-BP01"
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
              placeholder="VD: P-LQL5 / LQ4"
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
              placeholder="VD: HP-LQ4-202608"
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
              placeholder="Nhập tên công ty / nhà máy khách hàng..."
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
              placeholder="VD: KCN Bắc Đồng Phú, Bình Phước"
              className="hp-touch w-full rounded border border-[var(--hp-border-strong)] px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Dynamic Template Fields */}
        <div className="border-t border-[var(--hp-border)] pt-4 space-y-3">
          <h3 className="text-base font-bold text-[#0056b3]">{activeTemplate.title}</h3>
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
            <label htmlFor="sig-eng-name" className="block text-xs font-bold">Họ và tên Kỹ sư Hợp Phát:</label>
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
              placeholder="Nhập họ tên người đại diện ký nhận..."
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

        {photoError ? (
          <div role="alert" className="rounded-md border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {photoError}
          </div>
        ) : null}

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
                      <span className="rounded bg-[#10b981]/15 px-2 py-0.5 text-[11px] font-bold text-[#047857]">
                        ✓ Đã chụp
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-[var(--hp-muted)]">{slot.hint}</p>
                </div>

                {/* Visual Reticle Guide Frame */}
                <div className="relative flex h-32 items-center justify-center overflow-hidden rounded border-2 border-dashed border-[#0056b3]/60 bg-[#0b1120]/90 text-xs text-slate-300">
                  {existing ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={existing.dataUrl} alt={slot.label} className="h-full w-full object-cover" />
                  ) : (
                    <span className="px-3 text-center">⌜ Khung ngắm chuẩn: {slot.slotKey} ⌟</span>
                  )}
                </div>

                {existing ? (
                  <p className="hp-mono truncate text-[11px] font-semibold text-[#0056b3]">
                    {existing.fileName} ({Math.round(existing.sizeBytes / 1024)} KB)
                  </p>
                ) : null}

                <label className="hp-touch flex min-h-[44px] cursor-pointer items-center justify-center rounded-md bg-[#0056b3] px-3 py-2 text-xs font-bold text-white hover:bg-[#004494]">
                  <span>📷 Chụp / Chọn ảnh hạng mục</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const picked = e.target.files?.[0] ?? null;
                      e.target.value = "";
                      void handleGuidedPhotoCapture(slot.slotKey, slot.label, picked);
                    }}
                  />
                </label>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. OFFICIAL HOPPHAT HRM & HSTT FORMS WORKBENCH (STRICTLY HIDDEN FOR CUSTOMER ROLE!) */}
      {!isCustomer ? (
        <HptHrmHsttWorkbench
          defaultEmployeeName={technicianName}
          defaultProjectCode={projectCode}
          defaultCustomerName={customerName}
          defaultCustomerAddress={customerAddress}
          sharedEngineerSignature={engSig}
          onPdfExported={setPdfToast}
        />
      ) : null}

      {/* Floating Toast Notification after PDF Save (Android Documents path + Zalo/PDF Share) */}
      {pdfToast ? (
        <div
          id="pdf-export-toast"
          role="status"
          aria-live="polite"
          className="fixed right-3 bottom-[calc(96px+env(safe-area-inset-bottom))] left-3 z-50 mx-auto max-w-md rounded-lg border-2 border-[#10b981] bg-[#064e3b] p-4 text-white shadow-2xl lg:left-auto lg:right-6 lg:bottom-6"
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

      <Link
        href="/cai-dat#sao-luu"
        className="hp-panel hp-panel-interactive flex min-h-[56px] items-center justify-between gap-3 px-4 py-3"
      >
        <span>
          <span className="block text-[15px] font-bold">Cài đặt &amp; Sao lưu dữ liệu</span>
          <span className="block text-xs text-[var(--hp-muted)]">Tải tệp sao lưu trước khi gỡ / cài lại app · API AI · cập nhật</span>
        </span>
        <span aria-hidden className="text-[var(--hp-blue)]">→</span>
      </Link>
    </div>
  );
}
