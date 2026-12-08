import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  BASE_HRM_POLICY_2026,
  BASE_PORTALS,
  FINANCE_POLICY_003,
  HSTT_POLICY_2026,
} from "@/data/base-policies";
import {
  buildBaseLeaveTitle,
  buildHsttCode,
  calculateBusinessTripBudget,
  computeAdvanceCountdown,
  formatBaseTechnicalReport,
} from "@/lib/base-integration";
import { GET, POST } from "@/app/api/webhooks/morning-briefing/route";

describe("Gói A — Dữ liệu chuẩn Base.vn & Pure Helpers", () => {
  it("đủ 7 cổng Base.vn chính thức và đúng URL chuẩn Hợp Phát", () => {
    expect(BASE_PORTALS).toHaveLength(7);
    expect(BASE_PORTALS.find((p) => p.key === "mo_may")?.url).toBe("https://workflow.base.vn/momayhp-996");
    expect(BASE_PORTALS.find((p) => p.key === "giao_may")?.url).toBe("https://workflow.base.vn/giaochaythunghiemthumaymoihp-818");
    expect(BASE_PORTALS.find((p) => p.key === "kiem_tra")?.url).toBe("https://workflow.base.vn/amkiemtramaybaoduongmayhp-886");
    expect(BASE_PORTALS.find((p) => p.key === "khac_phuc_su_co")?.url).toBe("https://workflow.base.vn/amkhacphucsucohp-940");
    expect(BASE_PORTALS.find((p) => p.key === "xuat_lenh")?.url).toBe("https://workflow.base.vn/xuatlenhcotbdphp-6107");
    expect(BASE_PORTALS.find((p) => p.key === "de_xuat")?.url).toBe("https://request.base.vn/");
    expect(BASE_PORTALS.find((p) => p.key === "cham_cong")?.url).toBe("https://hopphat.base.vn/me");
    expect(BASE_HRM_POLICY_2026.leaveTypes).toHaveLength(12);
    expect(HSTT_POLICY_2026.codeTemplates).toHaveLength(5);
    expect(HSTT_POLICY_2026.appendices).toHaveLength(7);
  });

  it("buildBaseLeaveTitle tạo đúng quy cách tiêu đề OT và đơn nghỉ/công tác", () => {
    expect(
      buildBaseLeaveTitle({
        employeeName: "Nguyễn Thành Đạt",
        department: "Phòng Kỹ thuật",
        leaveLabel: "Đơn đề xuất làm thêm OT",
        date: "2026-05-19",
        isOt: true,
      }),
    ).toBe("Nguyễn Thành Đạt - Phòng Kỹ thuật - 19/05/2026");

    expect(
      buildBaseLeaveTitle({
        employeeName: "Nguyễn Thành Đạt",
        department: "Phòng Kỹ thuật",
        leaveLabel: "Nghỉ phép năm",
        date: "2026-05-19",
      }),
    ).toBe("Nguyễn Thành Đạt - Đơn xin nghỉ phép năm - Ngày 19/05/2026");
  });

  it("buildHsttCode khớp chính xác ví dụ chuẩn ĐNTTTU-CTP/HPT/260116/260519", () => {
    expect(buildHsttCode("ĐNTTTU-CTP", "260116", "2026-05-19")).toBe("ĐNTTTU-CTP/HPT/260116/260519");
    expect(buildHsttCode("ĐNTU-CTP", "260116", "2026-12-08")).toBe("ĐNTU-CTP/HPT/260116/261208");
  });

  it("calculateBusinessTripBudget áp đúng trần lưu trú 460k / 300k, phụ cấp qua đêm, ngưỡng 5tr & cấp duyệt", () => {
    // 1. Có hóa đơn nhân viên (trần 460k), nhập 600k/đêm -> tự cắt xuống 460k
    const r1 = calculateBusinessTripBudget({
      rankId: "nhan_vien",
      tripType: "domestic",
      days: 3,
      nights: 2,
      hasLodgingInvoice: true,
      actualLodgingPerNightVnd: 600_000,
      transportVnd: 1_000_000,
      otherExpenseVnd: 0,
      advancedAmountVnd: 2_000_000,
    });
    expect(r1.perDiemTotalVnd).toBe(3 * FINANCE_POLICY_003.perDiemDomesticVnd);
    expect(r1.lodgingCapPerNightVnd).toBe(460_000);
    expect(r1.lodgingTotalApprovedVnd).toBe(920_000);
    expect(r1.grandTotalVnd).toBe(450_000 + 920_000 + 1_000_000);
    expect(r1.requiresBankTransfer).toBe(false);
    expect(r1.approvalAuthority).toBe("Trưởng phòng / Phó ban");
    expect(r1.settlementDeltaVnd).toBe(370_000);

    // 2. Không hóa đơn (trần 300k), không qua đêm (0 đêm -> PC = 0), tổng >= 10 triệu -> Trưởng ban / GĐ Khối + cảnh báo chuyển khoản >= 5tr
    const r2 = calculateBusinessTripBudget({
      rankId: "truong_phong",
      tripType: "domestic",
      days: 1,
      nights: 0,
      hasLodgingInvoice: false,
      actualLodgingPerNightVnd: 500_000,
      transportVnd: 11_000_000,
      otherExpenseVnd: 0,
    });
    expect(r2.overnightEligible).toBe(false);
    expect(r2.perDiemTotalVnd).toBe(0);
    expect(r2.lodgingCapPerNightVnd).toBe(300_000);
    expect(r2.requiresBankTransfer).toBe(true);
    expect(r2.approvalAuthority).toBe("Trưởng ban / GĐ Khối");
  });

  it("computeAdvanceCountdown cảnh báo đúng ngưỡng <= 7 ngày và quá hạn 30 ngày", () => {
    const now = new Date(2026, 6, 30); // 30/07/2026
    expect(computeAdvanceCountdown("2026-07-20", now).severity).toBe("ok"); // còn 20 ngày
    expect(computeAdvanceCountdown("2026-07-05", now).severity).toBe("warning"); // đã 25 ngày -> còn 5 ngày
    expect(computeAdvanceCountdown("2026-06-25", now).severity).toBe("overdue"); // đã 35 ngày -> quá hạn 5 ngày
  });

  it("formatBaseTechnicalReport định dạng đủ thông tin hiện trường và ghi chú check-in", () => {
    const report = formatBaseTechnicalReport("khac_phuc_su_co", {
      customerName: "NM Điều Bình Phước",
      modelCode: "P-LQL5",
      serial: "SN-2026-01",
      airPressureMpa: "0.65",
      voltage: "220V",
      issueSummary: "Báo Err04",
      workDone: "Kiểm tra áp khí & biến tần",
      sparePartsUsed: "1 van LD",
    });
    expect(report).toContain("NM Điều Bình Phước");
    expect(report).toContain("P-LQL5");
    expect(report).toContain("SN-2026-01");
    expect(report).toContain("0.65 MPa");
    expect(formatBaseTechnicalReport("cham_cong", { locationNote: "KCN Bắc Đồng Phú" })).toBe(
      "Làm việc ngoài văn phòng — KCN Bắc Đồng Phú",
    );
  });
});

describe("Gói B — Webhook POST/GET /api/webhooks/morning-briefing", () => {
  const prevSecret = process.env.BRIEFING_WEBHOOK_SECRET;

  beforeEach(() => {
    process.env.BRIEFING_WEBHOOK_SECRET = "test-hp-briefing-secret";
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.BRIEFING_WEBHOOK_SECRET;
    else process.env.BRIEFING_WEBHOOK_SECRET = prevSecret;
    vi.restoreAllMocks();
  });

  it("từ chối 401 khi sai hoặc thiếu x-briefing-secret", async () => {
    const req = new Request("http://localhost/api/webhooks/morning-briefing", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-briefing-secret": "wrong" },
      body: JSON.stringify({ date: "08/12/2026", summary: "Test", fullText: "Nội dung", counts: { p0: 1 } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("lưu và trả lại bản tin sáng hợp lệ khi đúng x-briefing-secret", async () => {
    const req = new Request("http://localhost/api/webhooks/morning-briefing", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-briefing-secret": "test-hp-briefing-secret" },
      body: JSON.stringify({
        date: "08/12/2026",
        summary: "1 việc P0 khẩn tại Bình Phước, 2 email cần phản hồi.",
        fullText: "1. Tổng quan 30 giây\n- Trọng tâm: xử lý máy P-LQL5.",
        counts: { p0: 1, p1: 2, p2: 0, emails: 2 },
      }),
    });
    const postRes = await POST(req);
    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as { ok: boolean; briefing: { date: string; counts: { p0: number } } };
    expect(postJson.ok).toBe(true);
    expect(postJson.briefing.date).toBe("08/12/2026");
    expect(postJson.briefing.counts.p0).toBe(1);

    const getRes = await GET();
    const getJson = (await getRes.json()) as { ok: boolean; briefing: { date: string; fullText: string } };
    expect(getJson.ok).toBe(true);
    expect(getJson.briefing.fullText).toContain("P-LQL5");
  });

  it("sao lưu JSON phủ đủ 3 bảng Dexie v6 của phân hệ Base.vn & Bản tin sáng", async () => {
    const { ALL_COLLECTIONS, BACKUP_COLLECTION_LABELS } = await import("@/lib/offline-backup");
    expect(ALL_COLLECTIONS).toContain("baseCopyHistory");
    expect(ALL_COLLECTIONS).toContain("baseAdvanceTracking");
    expect(ALL_COLLECTIONS).toContain("morningBriefings");
    expect(BACKUP_COLLECTION_LABELS.baseCopyHistory).toBeTruthy();
    expect(BACKUP_COLLECTION_LABELS.baseAdvanceTracking).toBeTruthy();
    expect(BACKUP_COLLECTION_LABELS.morningBriefings).toBeTruthy();
  });
});
