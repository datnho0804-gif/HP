import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  BASE_HRM_POLICY_2026,
  BASE_PORTALS,
  BASE_PORTAL_MAP,
  BASE_WORKFLOW_URL_FLAG,
  FINANCE_POLICY_003,
  HRM_TITLE_DISCREPANCY_FLAG,
  HRM_TITLE_NO_XIN_LEAVE_IDS,
  HSTT_POLICY_2026,
  PER_DIEM_DISCREPANCY_FLAG,
  PER_DIEM_WITH_EXPERT_FLAG,
  resolveBasePortalUrl,
} from "@/data/base-policies";
import {
  buildBaseLeaveTitle,
  openBaseWorkflowWithPrefill,
  buildHsttCode,
  calculateBusinessTripBudget,
  computeAdvanceCountdown,
  describeFieldReportWork,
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

describe("Gia cố #031 — URL theo tiền tố & cờ dữ liệu", () => {
  it("URL Workflow dùng tiền tố người dùng cài; chưa cài thì dùng gợi ý (có cờ CẦN XÁC NHẬN)", () => {
    const portal = BASE_PORTAL_MAP.khac_phuc_su_co;
    expect(resolveBasePortalUrl(portal, "")).toBe("https://workflow.base.vn/amkhacphucsucohp-940");
    expect(resolveBasePortalUrl(portal, "https://hopphat.base.vn/workflow")).toBe(
      "https://hopphat.base.vn/workflow/amkhacphucsucohp-940",
    );
    expect(resolveBasePortalUrl(portal, " https://x.base.vn/w/ ")).toBe("https://x.base.vn/w/amkhacphucsucohp-940");
    // Base Request / Base HRM không bị tiền tố Workflow ghi đè
    expect(resolveBasePortalUrl(BASE_PORTAL_MAP.cham_cong, "https://x.base.vn/w/")).toBe("https://hopphat.base.vn/me");
    expect(BASE_WORKFLOW_URL_FLAG.message.startsWith("[CẦN XÁC NHẬN]")).toBe(true);
  });

  it("openBaseWorkflowWithPrefill mở theo tiền tố đã cài", async () => {
    const res = await openBaseWorkflowWithPrefill(
      "xuat_lenh",
      { rawText: "Xuất 2 van LT" },
      { skipHistory: true, skipOpenBrowser: true, workflowPrefix: "https://hopphat.base.vn/wf/" },
    );
    expect(res.url).toBe("https://hopphat.base.vn/wf/xuatlenhcotbdphp-6107");
    expect(res.copiedText).toContain("Xuất 2 van LT");
  });

  it("công tác phí: cảnh báo [DISCREPANCY] từ Trưởng nhóm trở lên, không cảnh báo ở cấp Nhân viên", () => {
    const base = {
      tripType: "domestic" as const,
      days: 2,
      nights: 1,
      hasLodgingInvoice: true,
      actualLodgingPerNightVnd: 400_000,
      transportVnd: 0,
      otherExpenseVnd: 0,
    };
    expect(PER_DIEM_DISCREPANCY_FLAG.message.startsWith("[DISCREPANCY]")).toBe(true);
    expect(PER_DIEM_DISCREPANCY_FLAG.values).toHaveLength(2);
    expect(calculateBusinessTripBudget({ ...base, rankId: "nhan_vien" }).warnings).not.toContain(PER_DIEM_DISCREPANCY_FLAG.message);
    expect(calculateBusinessTripBudget({ ...base, rankId: "truong_nhom" }).warnings).toContain(PER_DIEM_DISCREPANCY_FLAG.message);
    expect(calculateBusinessTripBudget({ ...base, rankId: "nhan_vien", tripType: "with_expert" }).warnings).toContain(
      PER_DIEM_WITH_EXPERT_FLAG.message,
    );
  });

  it("tiêu đề đơn: cờ [DISCREPANCY] áp đúng 4 loại đơn có trong biểu mẫu HRM cũ", () => {
    expect(HRM_TITLE_DISCREPANCY_FLAG.message.startsWith("[DISCREPANCY]")).toBe(true);
    const ids = BASE_HRM_POLICY_2026.leaveTypes.map((t) => t.id);
    for (const id of HRM_TITLE_NO_XIN_LEAVE_IDS) expect(ids).toContain(id);
    const title = buildBaseLeaveTitle({
      employeeName: "Nguyễn Văn A",
      department: "Phòng Kỹ thuật",
      leaveLabel: "Đơn công tác",
      date: "2026-05-05",
    });
    expect(title).toBe("Nguyễn Văn A - Đơn xin công tác - Ngày 05/05/2026");
    expect(title.replace(" - Đơn xin ", " - Đơn ")).toBe("Nguyễn Văn A - Đơn công tác - Ngày 05/05/2026");
  });

  it("biên bản /reports → Base: nhãn mẫu nguyên văn, bỏ trường đã có dòng riêng, không lặp đơn vị MPa", () => {
    const fields = [
      { id: "apSuatKhiMpa", label: "Áp suất khí nén sau lọc 1 µm (0,6–0,8 MPa)" },
      { id: "songNenRgb", label: "Sóng nền Đỏ / Lục / Lam (chuẩn 64–192)" },
      { id: "canhBienPixel", label: "Canh biên Pixel" },
    ];
    const work = describeFieldReportWork({
      title: "Checklist Kiểm tra trước vận hành",
      projectCode: "HP26-BP01",
      fields,
      values: { apSuatKhiMpa: "0,7 MPa", songNenRgb: "128/130/125", canhBienPixel: " " },
      excludeIds: ["apSuatKhiMpa"],
    });
    expect(work).toBe(
      "Checklist Kiểm tra trước vận hành · Mã dự án: HP26-BP01 · Sóng nền Đỏ / Lục / Lam (chuẩn 64–192): 128/130/125",
    );
    expect(describeFieldReportWork({ title: "Biên bản Giao nhận", fields, values: {} })).toBe("");
    const text = formatBaseTechnicalReport("kiem_tra", { airPressureMpa: "0,7 MPa", workDone: work });
    expect(text).toContain("Áp suất khí: 0,7 MPa");
    expect(text).not.toContain("MPa MPa");
  });
});
