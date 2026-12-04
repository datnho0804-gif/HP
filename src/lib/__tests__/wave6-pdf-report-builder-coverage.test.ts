import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import baseWorkflows from "@/data/base-workflows.json";
import { buildFieldReportPdfDocument } from "@/lib/pdf-report";
import { DEFAULT_TECHNICIAN_NAME } from "@/lib/db";
import type { FieldReport, GuidedPhotoRecord } from "@/types/contracts";

const FONTS_DIR = path.resolve(process.cwd(), "public/fonts");
const LOGO_PATH = path.resolve(process.cwd(), "public/images/hopphat-logo.png");
// Valid 1x1 transparent PNG data URL for signature & guided photo rendering
const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";

function makeSampleReport(overrides: Partial<FieldReport> = {}): FieldReport {
  return {
    id: overrides.id ?? "rep-wave6-1",
    passportId: overrides.passportId ?? null,
    reportType: overrides.reportType ?? "nghiem-thu",
    title: overrides.title ?? "Biên bản Bàn giao & Nghiệm thu đưa vào sử dụng",
    projectCode: overrides.projectCode ?? "HP26-BP01",
    date: overrides.date ?? "2026-12-04",
    customerName: overrides.customerName ?? "Công ty TNHH Điều Bình Phước",
    customerAddress: overrides.customerAddress ?? "KCN Đồng Xoài, Bình Phước",
    modelCode: overrides.modelCode ?? "P-LQL5",
    serial: overrides.serial ?? "HP-PLQL5-202604",
    technicianName: overrides.technicianName ?? DEFAULT_TECHNICIAN_NAME,
    customerRepName: overrides.customerRepName ?? "Ông Trần Văn Minh",
    values: overrides.values ?? {
      ketQua: "Đạt chuẩn xuất khẩu W320 (99,4% sạch thành phẩm)",
      tiepDiaOk: true,
      apKhiMpa: 0.72,
      ghiChuTrong: "",
    },
    engineerSignatureDataUrl: overrides.engineerSignatureDataUrl ?? SAMPLE_PNG_DATA_URL,
    customerSignatureDataUrl: overrides.customerSignatureDataUrl ?? SAMPLE_PNG_DATA_URL,
    status: overrides.status ?? "hoan-tat",
    createdAt: "2026-12-04T08:00:00.000Z",
    updatedAt: "2026-12-04T08:30:00.000Z",
  };
}

function makeSamplePhoto(index: number): GuidedPhotoRecord {
  return {
    id: `photo-wave6-${index}`,
    projectCode: "HP26-BP01",
    slotKey: index === 1 ? "tu-dien" : "thanh-pham",
    slotLabel: index === 1 ? "Tủ điện & Tiếp địa (< 4 Ω)" : "Mẫu thành phẩm W320",
    fileName: `HP26-BP01_slot${index}_20261204.jpg`,
    dataUrl: SAMPLE_PNG_DATA_URL,
    width: 1,
    height: 1,
    sizeBytes: 68,
    createdAt: "2026-12-04T08:15:00.000Z",
  };
}

describe("Wave 6 — Field Report PDF Builder (Logo, Signatures, Guided Photos & Edge Cases)", () => {
  const sampleFields = [
    { id: "ketQua", label: "Kết quả nghiệm thu" },
    { id: "tiepDiaOk", label: "Đo điện trở tiếp địa < 4 Ω" },
    { id: "apKhiMpa", label: "Áp suất khí nén (MPa)" },
    { id: "ghiChuTrong", label: "Ghi chú phát sinh" },
  ];

  it("renders a full Vietnamese Field Report PDF with logo, 2-party signatures, and all value types", async () => {
    const doc = buildFieldReportPdfDocument(makeSampleReport(), sampleFields, {
      fontBaseDir: FONTS_DIR,
      logoSrc: LOGO_PATH,
    });
    const buf = await renderToBuffer(doc);
    expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(10000);
  });

  it("attaches captured guided site photos cleanly and ignores malformed non-image photo URLs", async () => {
    const photos: GuidedPhotoRecord[] = [
      makeSamplePhoto(1),
      makeSamplePhoto(2),
      { ...makeSamplePhoto(3), id: "photo-bad", dataUrl: "javascript:alert(1)" },
    ];
    const withoutPhotos = await renderToBuffer(
      buildFieldReportPdfDocument(makeSampleReport(), sampleFields, {
        fontBaseDir: FONTS_DIR,
        logoSrc: null,
        photos: [],
      }),
    );
    const withPhotos = await renderToBuffer(
      buildFieldReportPdfDocument(makeSampleReport(), sampleFields, {
        fontBaseDir: FONTS_DIR,
        logoSrc: null,
        photos,
      }),
    );
    expect(withPhotos.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(withPhotos.length).toBeGreaterThan(withoutPhotos.length);
  });

  it("renders unsigned draft report with empty optional metadata without crashing", async () => {
    const draft = makeSampleReport({
      projectCode: "",
      customerName: "",
      customerAddress: "",
      serial: "",
      customerRepName: "",
      engineerSignatureDataUrl: null,
      customerSignatureDataUrl: null,
      status: "nhap",
      values: { tiepDiaOk: false },
    });
    const buf = await renderToBuffer(
      buildFieldReportPdfDocument(draft, sampleFields, {
        fontBaseDir: FONTS_DIR,
        logoSrc: null,
      }),
    );
    expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(5000);
  });

  it("renders all 7 Hopphat E-Form report templates cleanly into valid PDFs", async () => {
    expect(baseWorkflows.fieldReportTemplates.length).toBe(7);
    for (const tpl of baseWorkflows.fieldReportTemplates) {
      const rep = makeSampleReport({
        reportType: tpl.reportType as FieldReport["reportType"],
        title: tpl.title,
        values: Object.fromEntries(tpl.fields.map((f) => [f.id, f.type === "checkbox" ? true : "Đạt chuẩn"])),
      });
      const buf = await renderToBuffer(
        buildFieldReportPdfDocument(rep, tpl.fields, {
          fontBaseDir: FONTS_DIR,
          logoSrc: null,
        }),
      );
      expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    }
  });
});
