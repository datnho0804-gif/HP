"use client";

import Link from "next/link";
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
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { SignaturePadCanvas } from "@/components/reports/SignaturePadCanvas";
import { BaseReportActionButton } from "@/components/base/BaseHubSheet";
import { describeFieldReportWork } from "@/lib/base-integration";
import {
  IconCamera,
  IconCheck,
  IconChevronRight,
  IconFileText,
  IconFolder,
  IconSave,
  IconShare,
  IconX,
} from "@/components/ui/NativeIcons";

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
  const { confirmFileShare } = useBaseActionConfirm();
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
    const { record, missingRequired } = buildCurrentReportObject();
    const cleanProj = (projectCode.trim() || "HP26").replace(/[^A-Za-z0-9_-]/g, "");
    const projectPhotos = (stored?.photos ?? []).filter((p) => p.projectCode === cleanProj);
    const previewFileName = `${record.modelCode || record.projectCode || "BienBan"}_${cleanProj}.pdf`;

    await confirmFileShare({
      title: "Xác nhận xuất & chia sẻ Biên bản PDF",
      fileName: previewFileName,
      extraLines: [
        `Biên bản: ${record.title}`,
        `Khách hàng: ${record.customerName || "Chưa nhập"}`,
        `Model / Serial: ${record.modelCode || "—"} · S/N ${record.serial || "—"}`,
        projectPhotos.length > 0 ? `Ảnh hiện trường đính kèm: ${projectPhotos.length} ảnh` : "",
      ],
      action: async () => {
        setPdfBusy(true);
        setReportNotice(null);
        setPdfToast(null);
        try {
          await getDb().fieldReports.put(record);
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
      },
    });
  }

  async function handleReshareToastPdf() {
    if (!pdfToast?.uri) return;
    await confirmFileShare({
      title: "Xác nhận chia sẻ lại tệp PDF",
      fileName: pdfToast.fileName,
      extraLines: [
        `Biên bản: ${activeTemplate.title}`,
        `Khách hàng / Máy: ${customerName || "—"} · ${modelCode || "—"}`,
      ],
      action: async () => {
        await reshareSavedPdf(
          pdfToast.uri!,
          pdfToast.fileName,
          `${activeTemplate.title} — ${modelCode} (${customerName})\nĐã lưu tại: ${pdfToast.displayPath}`,
        );
      },
    });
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
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[20px] font-bold tracking-tight text-[var(--hp-ink)]">Biên bản kỹ thuật PDF</h1>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
            7 biên bản ký tay ngoại tuyến kèm 6 ảnh nghiệm thu chuẩn dự án.
          </p>
        </div>
        {!isCustomer ? (
          <BaseReportActionButton
            id="btn-reports-send-base"
            label="Gửi Base / TG"
            contextSource="reports"
            className="!min-h-[42px] !px-3 !text-xs"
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
              workDone: describeFieldReportWork({
                title: activeTemplate.title,
                projectCode,
                fields: activeTemplate.fields,
                values: formValues,
                excludeIds: ["apSuatKhiMpa", "dienNguon"],
              }),
            }}
          />
        ) : null}
      </div>

      {/* 1 dòng điều hướng gọn sang /base-docs (thay cho phần nhúng trùng HptHrmHsttWorkbench) */}
      {!isCustomer ? (
        <Link
          href="/base-docs"
          className="hp-panel hp-panel-interactive flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 transition-transform active:scale-[0.99]"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]">
              <IconFolder size={18} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-[var(--hp-ink)]">
                Hồ sơ Base.vn, Đơn từ &amp; HSTT
              </span>
              <span className="block truncate text-xs text-[var(--hp-muted)]">
                7 cổng Base, 12 đơn HRM, dự toán 003/TCKT &amp; phụ lục PDF
              </span>
            </span>
          </span>
          <IconChevronRight size={18} className="text-[var(--hp-muted)]" />
        </Link>
      ) : null}

      {/* 1. 7 OFFLINE HOPPHAT E-FORMS — Grouped Inset List */}
      <section aria-labelledby="seven-eforms-heading" className="space-y-2">
        <h2 id="seven-eforms-heading" className="hp-kicker px-0.5">
          Chọn mẫu biên bản (7 mẫu)
        </h2>
        <ul className="hp-panel overflow-hidden divide-y divide-[var(--hp-border)]">
          {templates.map((tpl, idx) => {
            const active = tpl.reportType === selectedType;
            return (
              <li key={tpl.reportType}>
                <button
                  type="button"
                  id={`tpl-${tpl.reportType}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setSelectedType(tpl.reportType as HopphatReportType)}
                  className={`flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] transition-colors active:scale-[0.99] ${
                    active
                      ? "bg-[var(--hp-blue-soft)] font-bold text-[var(--hp-blue)]"
                      : "text-[var(--hp-ink)] hover:bg-[var(--hp-subpanel)]"
                  }`}
                >
                  <span
                    className={`hp-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      active
                        ? "bg-[#0056b3] text-white"
                        : "bg-[var(--hp-subpanel)] text-[var(--hp-muted)]"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {tpl.title.replace("Biên bản ", "").replace("Checklist ", "")}
                  </span>
                  <IconChevronRight size={16} className={active ? "text-[var(--hp-blue)]" : "text-[var(--hp-muted)]"} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Thông tin biên bản" className="hp-panel p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="truncate text-xs text-[var(--hp-muted)]">
            Nhập thông tin thực tế dự án trước khi ký xuất PDF.
          </p>
          <button
            type="button"
            id="btn-fill-report-sample"
            onClick={fillExampleCustomerMeta}
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            Điền ví dụ mẫu
          </button>
        </div>

        {/* Common Header Metadata */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 pt-1">
          <div>
            <label htmlFor="rep-proj" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">Mã dự án</label>
            <input
              id="rep-proj"
              type="text"
              value={projectCode}
              onChange={(e) => setProjectCode(e.target.value)}
              placeholder="VD: HP26-BP01"
              className="hp-touch hp-mono w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm font-bold text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="rep-model" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">Model máy</label>
            <input
              id="rep-model"
              type="text"
              value={modelCode}
              onChange={(e) => setModelCode(e.target.value)}
              placeholder="VD: P-LQL5 / LQ4"
              className="hp-touch hp-mono w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm font-bold text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="rep-serial" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">Số Serial</label>
            <input
              id="rep-serial"
              type="text"
              value={serial}
              onChange={(e) => setSerial(e.target.value)}
              placeholder="VD: HP-LQ4-202608"
              className="hp-touch hp-mono w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm font-bold text-[var(--hp-ink)]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="rep-cust" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">Tên khách hàng / Nhà máy</label>
            <input
              id="rep-cust"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Nhập tên công ty / nhà máy khách hàng..."
              className="hp-touch w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="rep-addr" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">Địa điểm lắp đặt</label>
            <input
              id="rep-addr"
              type="text"
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="VD: KCN Bắc Đồng Phú, Bình Phước"
              className="hp-touch w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm text-[var(--hp-ink)]"
            />
          </div>
        </div>

        {/* Dynamic Template Fields */}
        <div className="border-t border-[var(--hp-border)] pt-4 space-y-3">
          <h3 className="text-base font-bold text-[var(--hp-blue)]">{activeTemplate.title}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {activeTemplate.fields.map((field) => (
              <div key={field.id} className={field.type === "textarea" ? "sm:col-span-2" : ""}>
                <label htmlFor={`f-${field.id}`} className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
                  {field.label}
                </label>
                {field.type === "textarea" ? (
                  <textarea
                    id={`f-${field.id}`}
                    rows={2}
                    value={formValues[field.id] ?? ""}
                    onChange={(e) => setFormValues((p) => ({ ...p, [field.id]: e.target.value }))}
                    placeholder="Nhập kết quả kiểm tra thực tế..."
                    className="w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm text-[var(--hp-ink)]"
                  />
                ) : (
                  <input
                    id={`f-${field.id}`}
                    type="text"
                    value={formValues[field.id] ?? ""}
                    onChange={(e) => setFormValues((p) => ({ ...p, [field.id]: e.target.value }))}
                    placeholder="Điền thông số thực tế..."
                    className="hp-touch w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm text-[var(--hp-ink)]"
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 2-Party HTML5 Canvas Signatures */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 pt-2">
          <div className="space-y-2">
            <label htmlFor="sig-eng-name" className="block text-xs font-bold text-[var(--hp-ink)]">Họ và tên Kỹ sư Hợp Phát</label>
            <input
              id="sig-eng-name"
              type="text"
              value={technicianName}
              onChange={(e) => setTechnicianName(e.target.value)}
              className="hp-touch w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-1.5 text-sm font-semibold text-[var(--hp-ink)]"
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
            <label htmlFor="sig-cust-name" className="block text-xs font-bold text-[var(--hp-ink)]">Họ tên Đại diện Khách hàng</label>
            <input
              id="sig-cust-name"
              type="text"
              value={customerRepName}
              onChange={(e) => setCustomerRepName(e.target.value)}
              placeholder="Nhập họ tên người đại diện ký nhận..."
              className="hp-touch w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-1.5 text-sm font-semibold text-[var(--hp-ink)]"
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
          <div role="status" className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
            {reportNotice}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2.5 pt-2">
          <button
            type="button"
            id="btn-save-report-offline"
            onClick={handleSaveReportOffline}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            <IconSave size={18} />
            <span>Lưu ngoại tuyến</span>
          </button>
          <button
            type="button"
            id="btn-export-signed-pdf"
            disabled={pdfBusy}
            onClick={handleExportPdf}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-5 text-sm font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98] disabled:opacity-60 sm:flex-none"
          >
            <IconFileText size={18} />
            <span>{pdfBusy ? "Đang kết xuất PDF…" : "Xuất file PDF có chữ ký"}</span>
          </button>
        </div>

        {(stored?.reports ?? []).length > 0 ? (
          <div className="border-t border-[var(--hp-border)] pt-3">
            <span className="block text-xs font-bold text-[var(--hp-muted)] mb-2">
              Biên bản đã lưu trên máy (<span className="hp-num">{stored?.reports.length}</span>):
            </span>
            <div className="flex flex-wrap gap-2">
              {(stored?.reports ?? []).slice(0, 5).map((r) => (
                <span key={r.id} className="hp-subpanel inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--hp-ink)]">
                  <IconCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
                  <span>{r.title} ({r.projectCode} · {r.date})</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. GUIDED PHOTO CAPTURE OVERLAY (6 MANDATORY SLOTS) */}
      <section aria-labelledby="guided-photos-heading" className="hp-panel p-4 sm:p-5 space-y-4">
        <div>
          <h2 id="guided-photos-heading" className="text-[16px] font-bold text-[var(--hp-ink)]">
            Chụp ảnh nghiệm thu (6 hạng mục)
          </h2>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
            Tự nén &le; 1280px và đặt tên chuẩn <code className="hp-mono">[MaDuAn]_[HangMuc]_[YYYYMMDD].jpg</code>.
          </p>
        </div>

        {photoError ? (
          <div role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
            {photoError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {baseWorkflows.guidedPhotoSlots.map((slot) => {
            const existing = (stored?.photos ?? []).find(
              (p) => p.slotKey === slot.slotKey && p.projectCode === (projectCode.trim() || "HP26").replace(/[^A-Za-z0-9_-]/g, ""),
            );
            return (
              <div key={slot.slotKey} className="hp-subpanel flex flex-col justify-between p-3.5 space-y-2.5">
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="truncate text-sm font-bold text-[var(--hp-ink)]">{slot.label}</strong>
                    {existing ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <IconCheck size={12} />
                        <span>Đã chụp</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="truncate text-xs text-[var(--hp-muted)]">{slot.hint}</p>
                </div>

                {/* Visual Reticle Guide Frame */}
                <div className="relative flex h-32 items-center justify-center overflow-hidden rounded-xl border border-dashed border-[var(--hp-border-strong)] bg-[#0b1120] text-xs text-slate-300">
                  {existing ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={existing.dataUrl} alt={slot.label} className="h-full w-full object-cover" />
                  ) : (
                    <span className="px-3 text-center">Khung chuẩn: {slot.slotKey}</span>
                  )}
                </div>

                {existing ? (
                  <p className="hp-mono truncate text-[11px] font-semibold text-[var(--hp-blue)]">
                    {existing.fileName} ({Math.round(existing.sizeBytes / 1024)} KB)
                  </p>
                ) : null}

                <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]">
                  <IconCamera size={16} />
                  <span>Chụp / Chọn ảnh</span>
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

      {/* Floating Toast Notification after PDF Save */}
      {pdfToast ? (
        <div
          id="pdf-export-toast"
          role="status"
          aria-live="polite"
          className="fixed right-3 bottom-[calc(96px+env(safe-area-inset-bottom))] left-3 z-50 mx-auto max-w-md rounded-2xl border border-emerald-500/60 bg-[#064e3b] p-4 text-white shadow-2xl lg:left-auto lg:right-6 lg:bottom-6"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#6ee7b7]">
                <IconCheck size={16} />
                <span>Đã lưu file PDF ({pdfToast.sizeKb} KB)</span>
              </p>
              <code className="hp-mono block break-all rounded bg-black/30 px-2 py-1 text-xs font-bold text-white">
                {pdfToast.displayPath}
              </code>
            </div>
            <button
              type="button"
              id="btn-close-pdf-toast"
              onClick={() => setPdfToast(null)}
              aria-label="Đóng thông báo"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
            >
              <IconX size={16} />
            </button>
          </div>
          {pdfToast.uri ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                id="btn-reshare-pdf-toast"
                onClick={handleReshareToastPdf}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#10b981] px-3 py-2 text-xs font-bold text-slate-950 transition-transform hover:bg-[#34d399] active:scale-[0.98]"
              >
                <IconShare size={16} />
                <span>Chia sẻ qua Zalo / Mở PDF</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <Link
        href="/cai-dat#sao-luu"
        className="hp-panel hp-panel-interactive flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 transition-transform active:scale-[0.99]"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-[var(--hp-ink)]">Cài đặt &amp; Sao lưu dữ liệu</span>
          <span className="block truncate text-xs text-[var(--hp-muted)]">Sao lưu ngoại tuyến, Telegram, API AI &amp; cập nhật</span>
        </span>
        <IconChevronRight size={18} className="text-[var(--hp-muted)]" />
      </Link>
    </div>
  );
}
