import { describe, expect, it } from "vitest";
import {
  APPROVAL_LIMITS,
  CHECKIN_METHODS,
  approvalLevelFor,
  buildBaseReportText,
  buildCheckinNote,
  buildFieldReportPrefill,
  computeAdvanceStatuses,
  hasReportContent,
  nextHsttCutoff,
  parseDateVn,
  requiresNonCash,
} from "@/lib/base-integration";
import type { HptOfficialFormRecord } from "@/types/contracts";

const link = { label: "Khắc phục sự cố" };

describe("Báo cáo kỹ thuật dán vào Base Workflow", () => {
  it("ghép đủ trường, đơn vị SI, bỏ trường trống", () => {
    const text = buildBaseReportText(
      link,
      {
        customerName: "Nhà máy A",
        machineModel: "RC7",
        serial: "",
        airPressureMpa: "0,6",
        voltageV: "380 V",
        currentStatus: "Báo Err04",
        workDone: "Thay van",
      },
      { technicianName: "Ks. B", date: new Date(2026, 11, 8) },
    );
    expect(text.split("\n")).toEqual([
      "[Khắc phục sự cố] — 08/12/2026",
      "Khách hàng: Nhà máy A",
      "Dòng máy: RC7",
      "Áp suất khí: 0,6 MPa",
      "Điện áp: 380 V",
      "Hiện trạng / Lỗi: Báo Err04",
      "Hạng mục đã làm: Thay van",
      "Kỹ sư: Ks. B",
    ]);
  });

  it("nhận biết báo cáo rỗng", () => {
    expect(hasReportContent({})).toBe(false);
    expect(hasReportContent({ serial: "  " })).toBe(false);
    expect(hasReportContent({ serial: "X1" })).toBe(true);
  });
});

describe("Check-in & quy định tài chính (dữ liệu src/data)", () => {
  it("3 hình thức chấm công, nhãn nguyên văn", () => {
    expect(CHECKIN_METHODS.map((m) => m.label)).toEqual([
      "Làm việc ngoài văn phòng",
      "HL – Chấm công tại văn phòng bằng điện thoại",
      "BP – Chấm công tại văn phòng bằng điện thoại",
    ]);
    expect(buildCheckinNote({ content: "Bảo dưỡng máy RC7", location: "Nhà máy A, Bình Phước" })).toBe(
      "Làm việc ngoài văn phòng — Bảo dưỡng máy RC7 — Tại: Nhà máy A, Bình Phước",
    );
    expect(buildCheckinNote({ content: "", location: "" })).toBe("Làm việc ngoài văn phòng");
  });

  it("cấp duyệt chi theo mốc 10 / 20 triệu", () => {
    expect(APPROVAL_LIMITS).toHaveLength(3);
    expect(approvalLevelFor(9_999_999)?.approver).toBe("Trưởng phòng / Phó ban");
    expect(approvalLevelFor(10_000_000)?.approver).toBe("Trưởng ban / GĐ Khối");
    expect(approvalLevelFor(19_999_999)?.approver).toBe("Trưởng ban / GĐ Khối");
    expect(approvalLevelFor(20_000_000)?.approver).toBe("Ban Tổng Giám đốc");
    expect(approvalLevelFor(-1)).toBeNull();
    expect(approvalLevelFor(Number.NaN)).toBeNull();
  });

  it("ngưỡng chuyển khoản 5 triệu (gồm VAT)", () => {
    expect(requiresNonCash(4_999_999)).toBe(false);
    expect(requiresNonCash(5_000_000)).toBe(true);
  });
});

describe("Hạn chốt HSTT 12h00 Thứ 5 → chi Thứ 3", () => {
  it("trước 12h00 Thứ 5 ⇒ Thứ 5 tuần này", () => {
    // 08/12/2026 là Thứ 3
    const { cutoff, payoutDay } = nextHsttCutoff(new Date(2026, 11, 8, 9, 0));
    expect([cutoff.getDate(), cutoff.getMonth(), cutoff.getHours(), cutoff.getDay()]).toEqual([10, 11, 12, 4]);
    expect([payoutDay.getDate(), payoutDay.getDay()]).toEqual([15, 2]);
  });

  it("sau 12h00 Thứ 5 ⇒ Thứ 5 tuần sau", () => {
    const { cutoff } = nextHsttCutoff(new Date(2026, 11, 10, 12, 0));
    expect([cutoff.getDate(), cutoff.getDay()]).toEqual([17, 4]);
    expect(nextHsttCutoff(new Date(2026, 11, 10, 11, 59)).cutoff.getDate()).toBe(10);
  });
});

function rec(over: Partial<HptOfficialFormRecord>): HptOfficialFormRecord {
  return {
    id: "x",
    formId: "dntu-ctp",
    category: "hstt",
    appendixCode: "PL04",
    officialTitle: "ĐNTU-CTP",
    documentCode: "",
    createdDate: "",
    employeeName: "",
    employeeCode: "",
    department: "",
    positionTitle: "",
    jobLevelId: "nhan-vien",
    projectName: "",
    projectCode: "",
    deptCostCenter: "",
    budgetCode: "",
    paymentDueDate: "",
    advanceVoucherNo: "",
    advanceAmountVnd: 0,
    paymentMethod: "chuyen-khoan",
    bankAccountName: "",
    bankAccountNumber: "",
    bankName: "",
    fromDate: "",
    toDate: "",
    businessDaysCount: 0,
    destinationOrg: "",
    destinationAddress: "",
    vehicleType: "",
    purposeOrContent: "",
    decisionNumber: "",
    decisionDate: "",
    approvedAmountNote: "",
    expenseLines: [],
    travelLegs: [],
    attachments: [],
    otherAttachmentNote: "",
    hrmSubType: "",
    hrmScheduleName: "",
    hrmShiftMode: "ca-ngay",
    hrmStartTime: "",
    hrmEndTime: "",
    hrmOvernight: false,
    hrmLateEarlyMinutes: 0,
    hrmDirectManager: "",
    hrmHrFollower: "",
    requesterSignatureDataUrl: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  };
}

describe("Hạn hoàn ứng 30 ngày", () => {
  const now = new Date(2026, 11, 8, 10, 0);

  it("đếm 30 ngày từ ngày lập, cảnh báo ≤ 7 ngày, quá hạn âm, bỏ qua đơn không phải tạm ứng", () => {
    const list = computeAdvanceStatuses(
      [
        rec({ id: "a", documentCode: "ĐNTU-CTP/HPT/1/261201", createdDate: "01/12/2026" }),
        rec({ id: "b", documentCode: "ĐNTU-OH/HPT/1/261112", formId: "dntu-oh", createdDate: "12/11/2026" }),
        rec({ id: "c", documentCode: "ĐNTU-CTP/HPT/1/261101", createdDate: "01/11/2026" }),
        rec({ id: "d", formId: "dntt", createdDate: "01/12/2026" }),
      ],
      now,
    );
    expect(list.map((s) => [s.record.id, s.level, s.daysLeft])).toEqual([
      ["c", "overdue", -7],
      ["b", "warn", 4],
      ["a", "ok", 23],
    ]);
    expect(list[2]!.dueDate.getDate()).toBe(31);
  });

  it("đã hoàn ứng khi đơn PL05 ghi đúng số chứng từ tạm ứng (không phân biệt hoa thường, khoảng trắng)", () => {
    const list = computeAdvanceStatuses(
      [
        rec({ id: "a", documentCode: "ĐNTU-CTP/HPT/1/261101", createdDate: "01/11/2026" }),
        rec({
          id: "s",
          formId: "dntttu-ctp",
          documentCode: "ĐNTTTU-CTP/HPT/1/261120",
          advanceVoucherNo: " đntu-ctp/hpt/1/261101 ",
        }),
      ],
      now,
    );
    expect(list).toHaveLength(1);
    expect(list[0]!.level).toBe("settled");
    expect(list[0]!.settledBy).toBe("ĐNTTTU-CTP/HPT/1/261120");
  });

  it("đọc ngày dd/mm/yyyy, từ chối ngày sai", () => {
    expect(parseDateVn("31/12/2026")?.getMonth()).toBe(11);
    expect(parseDateVn("31/02/2026")).toBeNull();
    expect(parseDateVn("2026-12-01")).toBeNull();
  });
});

describe("Điền sẵn báo cáo Base từ biên bản /reports", () => {
  const fields = [
    { id: "apSuatKhiMpa", label: "Áp suất khí nén sau lọc 1 µm (0,6–0,8 MPa)" },
    { id: "songNenRgb", label: "Sóng nền Đỏ / Lục / Lam (chuẩn 64–192)" },
    { id: "canhBienPixel", label: "Canh biên Pixel" },
  ];

  it("chỉ chép trường đã nhập, tách áp suất khí, giữ nhãn nguyên văn", () => {
    const p = buildFieldReportPrefill({
      title: "Checklist Kiểm tra trước vận hành",
      projectCode: " HP26-BP01 ",
      customerName: "",
      customerAddress: "KCN Bắc Đồng Phú",
      modelCode: "RC7",
      serial: "",
      fields,
      values: { apSuatKhiMpa: "0,7 MPa", songNenRgb: "128/130/125", canhBienPixel: "  " },
    });
    expect(p).toEqual({
      projectCode: "HP26-BP01",
      machineModel: "RC7",
      airPressureMpa: "0,7 MPa",
      workDone: "Checklist Kiểm tra trước vận hành:\n• Sóng nền Đỏ / Lục / Lam (chuẩn 64–192): 128/130/125",
      extraNote: "Địa điểm lắp đặt: KCN Bắc Đồng Phú",
    });
    expect(buildBaseReportText(link, p, { date: new Date(2026, 11, 8) })).toContain("Áp suất khí: 0,7 MPa");
  });

  it("biên bản trống ⇒ không có nội dung (nút gửi bị khoá)", () => {
    const p = buildFieldReportPrefill({ title: "Biên bản Giao nhận", fields, values: {} });
    expect(p).toEqual({});
    expect(hasReportContent(p)).toBe(false);
  });
});
