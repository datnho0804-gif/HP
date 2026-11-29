import { describe, expect, it } from "vitest";
import officialForms from "@/data/hpt-official-forms.json";
import {
  buildBaseHrmTitle,
  buildHsttDocumentCode,
  countBusinessDaysInclusive,
  createDefaultCtpLines,
  docSoTienTiengViet,
  evaluateHsttForm,
  formatDateVn,
  formatVnd,
} from "@/lib/hpt-hrm-hstt";

describe("HPT-TCKT-QTTT001 — Số chứng từ HSTT & Phụ lục chuẩn Công ty", () => {
  it("tạo đúng ví dụ chính thức trong Quy định HPT-TCKT-QTTT001 trang 5", () => {
    // Ví dụ gốc: Mã NV 260116, ngày 19/05/2026 -> ĐNTTTU-CTP/HPT/260116/260519
    expect(buildHsttDocumentCode("dntttu-ctp", "260116", "2026-05-19")).toBe(
      "ĐNTTTU-CTP/HPT/260116/260519",
    );
    expect(buildHsttDocumentCode("dntt", "260116", "2026-05-19")).toBe(
      "ĐNTT/HPT/260116/260519",
    );
    expect(buildHsttDocumentCode("dntu-oh", "260116", "2026-05-19")).toBe(
      "ĐNTU-OH/HPT/260116/260519",
    );
    expect(buildHsttDocumentCode("dntttu-oh", "260116", "2026-05-19")).toBe(
      "ĐNTTTU-OH/HPT/260116/260519",
    );
    expect(buildHsttDocumentCode("dntu-ctp", "260116", "2026-05-19")).toBe(
      "ĐNTU-CTP/HPT/260116/260519",
    );
  });

  it("tạo đúng số Quyết định cử đi công tác (Phụ lục 06) và Giấy đi đường (Phụ lục 07)", () => {
    expect(buildHsttDocumentCode("qd-cong-tac", "260116", "2026-07-01", "08")).toBe(
      "08/26/HPT/QĐ",
    );
    expect(buildHsttDocumentCode("giay-di-duong", "260116", "2026-07-01")).toBe(
      "GĐĐ/HPT/260116/260701",
    );
  });

  it("đủ 7 Phụ lục chuẩn HPT-TCKT-QTTT001 và 6 nhóm chi phí công tác phí", () => {
    expect(officialForms.hsttForms).toHaveLength(7);
    expect(officialForms.hsttForms.map((f) => f.appendixCode)).toEqual([
      "Phụ lục 01",
      "Phụ lục 02",
      "Phụ lục 03",
      "Phụ lục 04",
      "Phụ lục 05",
      "Phụ lục 06",
      "Phụ lục 07",
    ]);
    expect(officialForms.ctpCostCategories).toHaveLength(6);
    expect(officialForms.departments).toContain("Phòng Kỹ thuật");
    expect(officialForms.jobLevels).toHaveLength(7);
  });
});

describe("Base HRM 2026 — Quy cách đặt tiêu đề đơn chuẩn (Tài liệu 4. HPT_Quy dinh cham cong)", () => {
  it("đặt đúng tiêu đề Đơn OT: Họ và tên - Phòng - dd/mm/yyyy", () => {
    expect(
      buildBaseHrmTitle({
        formId: "hrm-ot",
        employeeName: "Nguyễn Văn A",
        department: "Phòng Kỹ thuật",
        date: "2026-04-14",
      }),
    ).toBe("Nguyễn Văn A - Phòng Kỹ thuật - 14/04/2026");
  });

  it("đặt đúng tiêu đề Đơn nghỉ phép / Công tác / Vắng mặt / Check-in-out", () => {
    expect(
      buildBaseHrmTitle({
        formId: "hrm-nghi-phep",
        employeeName: "Nguyễn Văn A",
        department: "Phòng Kỹ thuật",
        subType: "Đơn xin nghỉ không lương",
        date: "2026-05-05",
      }),
    ).toBe("Nguyễn Văn A - Đơn xin nghỉ không lương - Ngày 05/05/2026");

    expect(
      buildBaseHrmTitle({
        formId: "hrm-cong-tac",
        employeeName: "Trần Minh Hợp Phát",
        department: "Phòng Kỹ thuật",
        subType: "Đơn công tác",
        date: "2026-05-05",
      }),
    ).toBe("Trần Minh Hợp Phát - Đơn công tác - Ngày 05/05/2026");

    expect(
      buildBaseHrmTitle({
        formId: "hrm-vang-mat",
        employeeName: "Nguyễn Văn A",
        department: "Phòng Kỹ thuật",
        subType: "Đơn vắng mặt (Làm việc ngoài văn phòng)",
        date: "2026-05-05",
      }),
    ).toBe("Nguyễn Văn A - Đơn vắng mặt - Ngày 05/05/2026");
  });
});

describe("Đọc số tiền VNĐ thành chữ & Kiểm tra Quy chế tài chính HPT", () => {
  it("đọc đúng số tiền VNĐ bằng chữ chuẩn kế toán", () => {
    expect(docSoTienTiengViet(0)).toBe("Không đồng.");
    expect(docSoTienTiengViet(150_000)).toBe("Một trăm năm mươi nghìn đồng chẵn.");
    expect(docSoTienTiengViet(460_000)).toBe("Bốn trăm sáu mươi nghìn đồng chẵn.");
    expect(docSoTienTiengViet(1_005_000)).toBe("Một triệu không trăm lẻ năm nghìn đồng chẵn.");
    expect(docSoTienTiengViet(2_345_000)).toBe(
      "Hai triệu ba trăm bốn mươi lăm nghìn đồng chẵn.",
    );
    expect(docSoTienTiengViet(20_000_000)).toBe("Hai mươi triệu đồng chẵn.");
  });

  it("tính đúng ngày công tác, định dạng tiền và đối chiếu chênh lệch hoàn ứng", () => {
    expect(countBusinessDaysInclusive("2026-07-01", "2026-07-03")).toBe(3);
    expect(formatDateVn("2026-07-01")).toBe("01/07/2026");
    expect(formatVnd(1500000)).toBe("1.500.000");

    const lines = createDefaultCtpLines("nhan-vien", 3, "HP26-BP01", "03/07/2026");
    // 3 ngày * 150.000 = 450.000
    expect(lines[0]!.amountVnd).toBe(450_000);

    const summary = evaluateHsttForm({
      formId: "dntttu-ctp",
      lines,
      advanceAmountVnd: 1_000_000,
      jobLevelId: "nhan-vien",
      businessDaysCount: 3,
      paymentMethod: "chuyen-khoan",
    });
    expect(summary.totalAmountVnd).toBe(450_000);
    expect(summary.balanceDiffVnd).toBe(550_000);
    expect(summary.balanceLabel).toContain("Thu hồi");
    expect(summary.policyWarnings).toHaveLength(0);
  });

  it("cảnh báo vi phạm Quy định HPT: tiền mặt >= 5 triệu, vượt định mức CTP & lưu trú không HĐ > 300k/đêm", () => {
    const lines = createDefaultCtpLines("nhan-vien", 2, "HP26-BP01", "03/07/2026");
    // Cố tình nhập phụ cấp vượt 300.000 (2 ngày NV) và lưu trú không hóa đơn 450.000 (1 đêm > 300k) + tổng >= 5tr tiền mặt
    lines[0]!.amountVnd = 500_000;
    lines[1]!.amountVnd = 450_000;
    lines[1]!.invoiceNo = "";
    lines[5]!.amountVnd = 20_000_000;

    const summary = evaluateHsttForm({
      formId: "dntttu-ctp",
      lines,
      advanceAmountVnd: 2_000_000,
      jobLevelId: "nhan-vien",
      businessDaysCount: 2,
      paymentMethod: "tien-mat",
    });

    expect(summary.balanceDiffVnd).toBeLessThan(0);
    expect(summary.balanceLabel).toContain("trả thêm cho NV");
    expect(summary.approvalAuthority).toContain("Ban Tổng Giám đốc");
    expect(summary.policyWarnings.some((w) => w.includes("5.000.000"))).toBe(true);
    expect(summary.policyWarnings.some((w) => w.includes("Phụ cấp công tác phí"))).toBe(true);
    expect(summary.policyWarnings.some((w) => w.includes("300.000"))).toBe(true);
  });
});
