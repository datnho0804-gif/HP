import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  BASE_HRM_POLICY_2026,
  BASE_PORTALS,
  BASE_PORTAL_MAP,
  BASE_WORKFLOW_URL_FLAG,
  FINANCE_POLICY_003,
  HSTT_POLICY_2026,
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
    ).toBe("Nguyễn Thành Đạt - Nghỉ phép năm - 19/05/2026");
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
    expect(r1.perDiemTotalVnd).toBe(3 * 150_000);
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

  it("công tác phí theo cấp bậc (D3, Điều 5 Chương I 003/TCKT) & đi cùng chuyên gia (V12, Điều 9 mục 2)", () => {
    const base = {
      tripType: "domestic" as const,
      days: 2,
      nights: 1,
      hasLodgingInvoice: true,
      actualLodgingPerNightVnd: 1_000_000,
      transportVnd: 0,
      otherExpenseVnd: 0,
    };
    const expected = [
      ["nhan_vien", 150_000, 460_000],
      ["truong_nhom", 200_000, 520_000],
      ["pho_phong", 250_000, 580_000],
      ["truong_phong", 300_000, 630_000],
    ] as const;
    for (const [rankId, perDiem, lodging] of expected) {
      const r = calculateBusinessTripBudget({ ...base, rankId });
      expect(r.perDiemTotalVnd).toBe(2 * perDiem);
      expect(r.lodgingCapPerNightVnd).toBe(lodging);
      expect(r.warnings.some((w) => w.includes("[DISCREPANCY]") || w.includes("[CẦN XÁC NHẬN]"))).toBe(false);
    }
    expect(calculateBusinessTripBudget({ ...base, rankId: "truong_nhom", hasLodgingInvoice: false }).lodgingCapPerNightVnd).toBe(300_000);
    const expert = calculateBusinessTripBudget({ ...base, rankId: "truong_phong", tripType: "with_expert" });
    expect(expert.perDiemTotalVnd).toBe(2 * 150_000);
    expect(expert.warnings.join(" ")).toContain("450.000");
  });

  it("tiêu đề đơn HRM: 1 định dạng duy nhất (D4)", () => {
    expect(BASE_HRM_POLICY_2026.titleFormats.standard).toBe("Họ và tên - [Tên loại đơn] - dd/mm/yyyy");
    const title = buildBaseLeaveTitle({
      employeeName: "Nguyễn Văn A",
      department: "Phòng Kỹ thuật",
      leaveLabel: "Đơn công tác",
      date: "2026-05-05",
    });
    expect(title).toBe("Nguyễn Văn A - Đơn công tác - 05/05/2026");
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

describe("#031 — Bộ workflow n8n (Merge append, 1 lần gọi Gemini, không lộ pro207)", () => {
  const root = path.resolve(__dirname, "../../..");

  type N8nNode = { id: string; name: string; type: string; parameters: Record<string, unknown> };
  type N8nConn = { node: string; type: string; index: number };
  type N8nWorkflow = { nodes: N8nNode[]; connections: Record<string, { main: N8nConn[][] }> };

  const load = (file: string): N8nWorkflow =>
    JSON.parse(fs.readFileSync(path.join(root, "n8n", file), "utf8")) as N8nWorkflow;

  const briefing = load("morning-ops-briefing-workflow.json");
  const imap = load("imap-inbox-collector-workflow.json");
  const CLASSIFY = "Tổng hợp & Phân loại Email + Base.vn";
  const MERGE = "Gộp Hàng đợi Email & Base.vn";

  it("đã gỡ public/n8n/ (không đóng gói workflow vào APK/Pages)", () => {
    expect(fs.existsSync(path.join(root, "public", "n8n"))).toBe(false);
  });

  it("mọi khóa connections đều trỏ tới node có thật & IMAP không còn pro207", () => {
    for (const wf of [briefing, imap]) {
      const names = new Set(wf.nodes.map((n) => n.name));
      for (const [from, conn] of Object.entries(wf.connections)) {
        expect(names.has(from)).toBe(true);
        for (const branch of conn.main) for (const c of branch) expect(names.has(c.node)).toBe(true);
      }
    }
    const trigger = imap.nodes.find((n) => n.type === "n8n-nodes-base.emailReadImap");
    expect(trigger?.name).toBe("IMAP Trigger Hợp Phát (SSL 993)");
    expect(JSON.stringify(imap)).not.toMatch(/pro207/);
    expect(JSON.stringify(briefing)).not.toMatch(/pro207/);
  });

  it("model mặc định gemini-2.5-flash", () => {
    const raw = JSON.stringify(briefing);
    expect(raw).toContain("gemini-2.5-flash");
    expect(raw).not.toContain("gemini-4-hydrogen");
  });

  it("node Merge (append) gộp 2 nguồn ở input 0/1 trước node Tổng hợp", () => {
    const merge = briefing.nodes.find((n) => n.name === MERGE);
    expect(merge?.type).toBe("n8n-nodes-base.merge");
    expect(merge?.parameters.mode).toBe("append");
    const c = briefing.connections;
    expect(c["Đọc Hàng đợi Email 24h (từ Workflow 1)"].main[0]).toEqual([{ node: MERGE, type: "main", index: 0 }]);
    expect(c["Kéo thẻ Job Base.vn (API mở rộng)"].main[0]).toEqual([{ node: MERGE, type: "main", index: 1 }]);
    expect(c[MERGE].main[0]).toEqual([{ node: CLASSIFY, type: "main", index: 0 }]);
    const intoClassify = Object.entries(c).filter(([, v]) => v.main.some((b) => b.some((x) => x.node === CLASSIFY)));
    expect(intoClassify.map(([k]) => k)).toEqual([MERGE]);
  });

  it("node Tổng hợp lọc item pass-through và trả đúng 1 item", () => {
    const node = briefing.nodes.find((n) => n.name === CLASSIFY);
    const jsCode = String(node?.parameters.jsCode ?? "");
    const recent = new Date().toISOString();
    const items = [
      { json: { geminiModel: "gemini-2.5-flash", telegramChatId: "123", queueSheetId: "abc" } },
      { json: {} },
      { json: { subject: "Giao thẻ mở máy HP-01", from: "noreply@base.vn", receivedAt: recent, snippet: "Thẻ mới" } },
      { json: { title: "Báo giá linh kiện", sender: "khach@example.com", date: recent } },
    ];
    const $input = { all: () => items };
    const $ = () => ({ first: () => ({ json: { geminiModel: "gemini-2.5-flash" } }) });
    const run = new Function("$input", "$", jsCode) as (
      i: typeof $input,
      s: typeof $,
    ) => Array<{ json: { status: string; geminiModel: string; counts: { base_jobs: number; work_emails: number } } }>;
    const out = run($input, $);
    expect(out).toHaveLength(1);
    expect(out[0].json.counts).toEqual({ base_jobs: 1, work_emails: 1 });
    expect(out[0].json.status).toBe("ok");
    expect(out[0].json.geminiModel).toBe("gemini-2.5-flash");
  });
});
