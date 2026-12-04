import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import officialForms from "@/data/hpt-official-forms.json";
import { createDefaultCtpLines, createDefaultGeneralLines } from "@/lib/hpt-hrm-hstt";
import { buildHptOfficialFormPdfDocument } from "@/lib/pdf-hrm-hstt";
import { DEFAULT_BANK_ACCOUNT_NAME, DEFAULT_TECHNICIAN_NAME } from "@/lib/db";
import type { HptOfficialFormId, HptOfficialFormRecord } from "@/types/contracts";

const FONTS_DIR = path.resolve(process.cwd(), "public/fonts");
const LOGO_PATH = path.resolve(process.cwd(), "public/images/hopphat-logo.png");
const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";

function makeOfficialRecord(
  formId: HptOfficialFormId,
  category: "hstt" | "hrm",
  overrides: Partial<HptOfficialFormRecord> = {},
): HptOfficialFormRecord {
  return {
    id: overrides.id ?? `hpt-wave7-${formId}`,
    formId,
    category,
    appendixCode: overrides.appendixCode ?? "Phụ lục 05",
    officialTitle: overrides.officialTitle ?? `Biểu mẫu ${formId}`,
    documentCode: overrides.documentCode ?? `HPT/261204/${formId.toUpperCase()}`,
    createdDate: overrides.createdDate ?? "2026-12-04",
    employeeName: overrides.employeeName ?? DEFAULT_TECHNICIAN_NAME,
    employeeCode: overrides.employeeCode ?? "HPT-KT01",
    department: overrides.department ?? "Phòng Kỹ thuật",
    positionTitle: overrides.positionTitle ?? "Kỹ sư dịch vụ hiện trường",
    jobLevelId: overrides.jobLevelId ?? "nhan-vien",
    projectName: overrides.projectName ?? "Lắp đặt & hiệu chỉnh máy P-LQL5 Bình Phước",
    projectCode: overrides.projectCode ?? "HP26-BP01",
    deptCostCenter: overrides.deptCostCenter ?? "KT-DV",
    budgetCode: overrides.budgetCode ?? "CTP-2026",
    paymentDueDate: overrides.paymentDueDate ?? "2026-12-10",
    advanceVoucherNo: overrides.advanceVoucherNo ?? "DNTU-CTP/HPT/261201",
    advanceAmountVnd: overrides.advanceAmountVnd ?? 3000000,
    paymentMethod: overrides.paymentMethod ?? "chuyen-khoan",
    bankAccountName: overrides.bankAccountName ?? DEFAULT_BANK_ACCOUNT_NAME,
    bankAccountNumber: overrides.bankAccountNumber ?? "19030001234567",
    bankName: overrides.bankName ?? "Techcombank CN TP.HCM",
    fromDate: overrides.fromDate ?? "2026-12-02",
    toDate: overrides.toDate ?? "2026-12-04",
    businessDaysCount: overrides.businessDaysCount ?? 3,
    destinationOrg: overrides.destinationOrg ?? "Công ty TNHH Điều Bình Phước",
    destinationAddress: overrides.destinationAddress ?? "KCN Đồng Xoài, Bình Phước",
    vehicleType: overrides.vehicleType ?? "Xe công ty",
    purposeOrContent: overrides.purposeOrContent ?? "Bảo trì & hiệu chỉnh cảm biến màu W320 trên máy P-LQL5",
    decisionNumber: overrides.decisionNumber ?? "261201/26/HPT/QĐ",
    decisionDate: overrides.decisionDate ?? "2026-12-01",
    approvedAmountNote: overrides.approvedAmountNote ?? "2.850.000 VNĐ",
    expenseLines: overrides.expenseLines ?? createDefaultCtpLines("nhan-vien", 3, "HP26-BP01", "04/12/2026"),
    travelLegs: overrides.travelLegs ?? [
      {
        id: "leg-1",
        fromPlace: "TP.HCM",
        toPlace: "Đồng Xoài, Bình Phước",
        departDate: "02/12/2026",
        arriveDate: "02/12/2026",
        vehicle: "Xe công ty",
        distanceKm: "120",
        businessDays: "2",
        lodgingReason: "Bảo trì P-LQL5",
      },
      {
        id: "leg-2",
        fromPlace: "Đồng Xoài, Bình Phước",
        toPlace: "TP.HCM",
        departDate: "04/12/2026",
        arriveDate: "04/12/2026",
        vehicle: "Xe công ty",
        distanceKm: "120",
        businessDays: "1",
        lodgingReason: "Hoàn tất nghiệm thu",
      },
    ],
    attachments: overrides.attachments ?? ["Hóa đơn GTGT", "Giấy đi đường có đóng dấu"],
    otherAttachmentNote: overrides.otherAttachmentNote ?? "",
    hrmSubType: overrides.hrmSubType ?? "Tăng ca hiện trường ngày thường (150%)",
    hrmScheduleName: overrides.hrmScheduleName ?? "Ca hành chính (08:00–17:00)",
    hrmShiftMode: overrides.hrmShiftMode ?? "ca-ngay",
    hrmStartTime: overrides.hrmStartTime ?? "17:30",
    hrmEndTime: overrides.hrmEndTime ?? "20:30",
    hrmOvernight: overrides.hrmOvernight ?? false,
    hrmLateEarlyMinutes: overrides.hrmLateEarlyMinutes ?? 0,
    hrmDirectManager: overrides.hrmDirectManager ?? "Trưởng phòng Kỹ thuật",
    hrmHrFollower: overrides.hrmHrFollower ?? "Phòng HCNS",
    requesterSignatureDataUrl:
      overrides.requesterSignatureDataUrl === undefined ? SAMPLE_PNG_DATA_URL : overrides.requesterSignatureDataUrl,
    createdAt: "2026-12-04T08:00:00.000Z",
    updatedAt: "2026-12-04T08:30:00.000Z",
  };
}

describe("Wave 7 — Official HPT HRM & HSTT PDF Builder End-to-End Coverage (12 Forms)", () => {
  it("renders all 7 HSTT Phụ lục 01–07 official forms cleanly into valid PDFs", async () => {
    expect(officialForms.hsttForms.length).toBe(7);
    for (const meta of officialForms.hsttForms) {
      const formId = meta.id as HptOfficialFormId;
      const isCtp = formId === "dntu-ctp" || formId === "dntttu-ctp";
      const rec = makeOfficialRecord(formId, "hstt", {
        appendixCode: meta.appendixCode,
        officialTitle: meta.officialTitle,
        expenseLines: isCtp
          ? createDefaultCtpLines("nhan-vien", 3, "HP26-BP01", "04/12/2026")
          : createDefaultGeneralLines("04/12/2026"),
      });
      const buf = await renderToBuffer(
        buildHptOfficialFormPdfDocument(rec, { fontBaseDir: FONTS_DIR, logoSrc: LOGO_PATH }),
      );
      expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
      expect(buf.length).toBeGreaterThan(8000);
    }
  });

  it("renders all 5 Base HRM 2026 request forms cleanly into valid PDFs", async () => {
    expect(officialForms.hrmForms.length).toBe(5);
    for (const meta of officialForms.hrmForms) {
      const formId = meta.id as HptOfficialFormId;
      const rec = makeOfficialRecord(formId, "hrm", {
        appendixCode: "BASE HRM 2026",
        officialTitle: meta.officialTitle,
        hrmShiftMode: formId === "hrm-vang-mat" ? "theo-gio" : "ca-ngay",
      });
      const buf = await renderToBuffer(
        buildHptOfficialFormPdfDocument(rec, { fontBaseDir: FONTS_DIR, logoSrc: LOGO_PATH }),
      );
      expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
      expect(buf.length).toBeGreaterThan(8000);
    }
  });

  it("handles long multi-page expense table with cash payout mode and ignores malformed signature URLs safely", async () => {
    const manyLines = Array.from({ length: 18 }, (_, i) => ({
      id: `line-${i + 1}`,
      categoryKey: "khac" as const,
      categoryLabel: "Chi phí hiện trường",
      description: `Chi phí công tác hạng mục #${i + 1} (Bình Phước)`,
      amountVnd: 250000 + i * 50000,
      expenseDate: "04/12/2026",
      invoiceNo: `HD-00${i + 1}`,
      projectOrNote: "HP26-BP01",
      costGroup: "Công tác phí",
    }));
    const rec = makeOfficialRecord("dntt", "hstt", {
      paymentMethod: "tien-mat",
      expenseLines: manyLines,
      requesterSignatureDataUrl: "javascript:alert(1)",
    });
    const buf = await renderToBuffer(
      buildHptOfficialFormPdfDocument(rec, { fontBaseDir: FONTS_DIR, logoSrc: null }),
    );
    expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(10000);
  });
});
