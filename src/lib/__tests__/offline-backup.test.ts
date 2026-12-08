import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { TechOpsDB, SETTING_KEYS, getDeviceId, setSetting } from "@/lib/db";
import {
  ALL_COLLECTIONS,
  FIELD_SHARE_COLLECTIONS,
  QrFrameAssembler,
  SYNC_PHOTOS_OMITTED_NOTICE,
  canonicalJson,
  computeChecksum,
  createBackupBundle,
  encodeBundleToQrFrames,
  exportBackup,
  importBackup,
  parseBackupJson,
  parseQrFrame,
  prepareBundleForCloudSync,
  renderQrDataUrls,
  serializeBundle,
  validateBackupBundle,
} from "@/lib/offline-backup";
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  type AiInteraction,
  type EFormRecord,
  type FieldReport,
  type GuidedPhotoRecord,
  type HandbookBookmark,
  type HptOfficialFormRecord,
  type MachinePassport,
  type Recipe,
} from "@/types/contracts";

const dbs: TechOpsDB[] = [];
function freshDb(): TechOpsDB {
  const db = new TechOpsDB(`test-${crypto.randomUUID()}`);
  dbs.push(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

const T1 = "2026-11-01T08:00:00.000Z";
const T2 = "2026-11-02T08:00:00.000Z";

const passport = (id: string, updatedAt = T1): MachinePassport => ({
  id,
  modelCode: "NY3",
  family: "mang-truot",
  hmiSystem: "linux",
  serial: `SN-${id}`,
  customerName: "Nhà máy điều Bình Phước",
  events: [],
  createdAt: T1,
  updatedAt,
});

const recipes = (passportId: string): Recipe[] => [
  ...Array.from({ length: 40 }, (_, i): Recipe => ({
    id: `w-${passportId}-${i + 1}`,
    passportId,
    hmiSystem: "windows",
    slot: i + 1,
    name: `Ô nhớ ${i + 1}`,
    values: { "kich-co": 16, "song-nen": 64 + i, "canh-bien-dau": 30, "canh-bien-cuoi": 994 },
    createdAt: T1,
    updatedAt: T1,
  })),
  {
    id: `l-${passportId}-1`,
    passportId,
    hmiSystem: "linux",
    slot: null,
    name: "Điều W320",
    values: { "kich-thuoc": 16, diem: 240, "lay-nhiem": 4 },
    createdAt: T1,
    updatedAt: T1,
  },
];

const eform = (id: string, passportId: string): EFormRecord => ({
  id,
  type: "bb-chay-thu",
  passportId,
  status: "nhap",
  values: { sanPham: "Hạt điều", tyLeThuHoiPct: 97.8 },
  submittedToBaseAt: null,
  createdAt: T1,
  updatedAt: T1,
});

async function seed(db: TechOpsDB) {
  await db.passports.bulkPut([passport("p1"), passport("p2")]);
  await db.recipes.bulkPut([...recipes("p1"), ...recipes("p2")]);
  await db.eforms.bulkPut([eform("e1", "p1"), eform("e2", "p2")]);
  await setSetting(db, SETTING_KEYS.technicianName, "Kỹ sư A");
  await setSetting(db, SETTING_KEYS.apiToken, "secret-token");
}

describe("checksum & JSON", () => {
  it("canonical JSON không phụ thuộc thứ tự key", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { f: 1, e: 2 }] } })).toBe(canonicalJson({ a: { c: [3, { e: 2, f: 1 }], d: 2 }, b: 1 }));
  });

  it("phát hiện file bị sửa", async () => {
    const bundle = await createBackupBundle({ passports: [passport("p1")] }, { deviceId: "dev-1" });
    expect((await parseBackupJson(serializeBundle(bundle))).ok).toBe(true);
    const tampered = JSON.parse(serializeBundle(bundle));
    tampered.data.passports[0].serial = "HACKED";
    const res = await parseBackupJson(JSON.stringify(tampered));
    expect(res.ok).toBe(false);
    expect(!res.ok && res.errors[0]).toContain("Checksum");
    expect((await parseBackupJson("not json")).ok).toBe(false);
  });
});

describe("Dexie export/import", () => {
  it("round-trip đủ 40 ô nhớ + Cấu hình Linux + E-Forms; không xuất token API", async () => {
    const src = freshDb();
    await seed(src);
    const bundle = await exportBackup(src);
    expect(bundle.counts).toMatchObject({ passports: 2, recipes: 82, eforms: 2 });
    expect(bundle.data.settings?.some((s) => s.key === SETTING_KEYS.apiToken)).toBe(false);

    const dst = freshDb();
    const dstDevice = await getDeviceId(dst);
    const report = await importBackup(dst, bundle);
    expect(report.inserted).toMatchObject({ passports: 2, recipes: 82, eforms: 2 });
    expect(await dst.recipes.where("passportId").equals("p1").count()).toBe(41);
    expect((await dst.recipes.get("l-p1-1"))?.name).toBe("Điều W320");
    // ID thiết bị đích không bị ghi đè
    expect(await getDeviceId(dst)).toBe(dstDevice);
  });

  it("merge: giữ bản mới hơn theo updatedAt", async () => {
    const db = freshDb();
    await db.passports.put({ ...passport("p1", T2), customerName: "Bản mới trên máy" });
    const bundle = await createBackupBundle(
      { passports: [{ ...passport("p1", T1), customerName: "Bản cũ" }, passport("p3", T1)] },
      { deviceId: "other" },
    );
    const report = await importBackup(db, bundle, "merge");
    expect(report).toMatchObject({ inserted: { passports: 1 }, updated: { passports: 0 }, skipped: { passports: 1 } });
    expect((await db.passports.get("p1"))?.customerName).toBe("Bản mới trên máy");
  });

  it("replace: xoá collection rồi ghi lại, giữ device.id", async () => {
    const db = freshDb();
    await seed(db);
    const device = await getDeviceId(db);
    const bundle = await createBackupBundle({ passports: [passport("p9")], settings: [] }, { deviceId: "other" });
    await importBackup(db, bundle, "replace");
    expect((await db.passports.toArray()).map((p) => p.id)).toEqual(["p9"]);
    expect(await db.recipes.count()).toBe(82); // collection không có trong bundle → giữ nguyên
    expect(await getDeviceId(db)).toBe(device);
  });

  it("lọc theo passport khi chia sẻ", async () => {
    const db = freshDb();
    await seed(db);
    const bundle = await exportBackup(db, { collections: ["passports", "recipes", "eforms"], passportIds: ["p2"] });
    expect(bundle.counts).toEqual({ passports: 1, recipes: 41, eforms: 1 });
  });
});

describe("QR ngoại tuyến", () => {
  it("chia khung, ghép lại theo thứ tự bất kỳ, bỏ trùng", async () => {
    const db = freshDb();
    await seed(db);
    const bundle = await exportBackup(db, { collections: ["passports", "recipes", "eforms"] });
    const frames = encodeBundleToQrFrames(bundle, { chunkChars: 300, transferId: "ABC123" });
    expect(frames.length).toBeGreaterThan(1);
    expect(parseQrFrame(frames[0]!)).toMatchObject({ transferId: "ABC123", index: 1, total: frames.length });

    const asm = new QrFrameAssembler();
    const shuffled = [...frames].reverse();
    asm.add(shuffled[0]!);
    asm.add(shuffled[0]!); // trùng
    expect(asm.progress().received).toBe(1);
    for (const f of shuffled.slice(1)) asm.add(f);
    expect(asm.progress().complete).toBe(true);
    const res = await asm.assemble();
    expect(res.ok).toBe(true);
    expect(res.ok && res.bundle.checksum).toBe(bundle.checksum);
    expect(res.ok && res.bundle.data.recipes).toHaveLength(82);
  });

  it("từ chối khung lạ / khác lượt truyền, báo khung thiếu", async () => {
    const bundle = await createBackupBundle({ passports: [passport("p1")] }, { deviceId: "d" });
    const a = encodeBundleToQrFrames(bundle, { chunkChars: 100, transferId: "AAAAAA" });
    const b = encodeBundleToQrFrames(bundle, { chunkChars: 100, transferId: "BBBBBB" });
    const asm = new QrFrameAssembler();
    expect(() => asm.add("https://example.com")).toThrow();
    asm.add(a[0]!);
    expect(() => asm.add(b[1]!)).toThrow(/lượt truyền/);
    const res = await asm.assemble();
    expect(res.ok).toBe(false);
  });

  it("render ảnh QR PNG", async () => {
    const bundle = await createBackupBundle({ passports: [passport("p1")] }, { deviceId: "d" });
    const urls = await renderQrDataUrls(encodeBundleToQrFrames(bundle));
    expect(urls[0]).toMatch(/^data:image\/png;base64,/);
  });
});

describe("T1 — Backup schemaVersion 2 (5 bảng Dexie v2–v5, tương thích v1 & Supabase > 4 MB)", () => {
  const sampleReport: FieldReport = {
    id: "fr-1",
    reportType: "tiep-dia",
    title: "Biên bản Kiểm tra An toàn Tiếp địa (< 4 Ω)",
    projectCode: "HP26-BP01",
    passportId: "p1",
    customerName: "Nhà máy Điều Bình Phước",
    customerAddress: "KCN Bắc Đồng Phú",
    modelCode: "LQ4",
    serial: "HP-LQ4-001",
    technicianName: "Ks. Nguyễn Thành Đạt",
    customerRepName: "Ông Nam",
    date: "06/12/2026",
    values: { dienTroDoDuoc: "2.4 Ω" },
    engineerSignatureDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    customerSignatureDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    status: "hoan-tat",
    createdAt: T1,
    updatedAt: T1,
  };

  const samplePhoto: GuidedPhotoRecord = {
    id: "gp-1",
    projectCode: "HP26-BP01",
    slotKey: "CocTiepDia",
    slotLabel: "3. Cọc tiếp địa riêng & Đồng hồ đo Ω",
    fileName: "HP26-BP01_CocTiepDia_20261206.jpg",
    dataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    width: 800,
    height: 600,
    sizeBytes: 1234,
    createdAt: T1,
  };

  const sampleHrm: HptOfficialFormRecord = {
    id: "hrm-1",
    formId: "dntu-ctp",
    category: "hstt",
    appendixCode: "Phụ lục 04",
    officialTitle: "Giấy đề nghị tạm ứng công tác phí",
    documentCode: "ĐNTU-CTP/HPT/260116/261206",
    createdDate: "06/12/2026",
    employeeName: "Nguyễn Thành Đạt",
    employeeCode: "260116",
    department: "Kỹ thuật",
    positionTitle: "Kỹ sư dịch vụ",
    jobLevelId: "nhan-vien",
    projectName: "Lắp máy LQ4",
    projectCode: "HP26-BP01",
    deptCostCenter: "KT-01",
    budgetCode: "BG-26",
    paymentDueDate: "10/12/2026",
    advanceVoucherNo: "",
    advanceAmountVnd: 2000000,
    paymentMethod: "chuyen-khoan",
    bankAccountName: "NGUYỄN THÀNH ĐẠT",
    bankAccountNumber: "",
    bankName: "",
    fromDate: "06/12/2026",
    toDate: "08/12/2026",
    businessDaysCount: 3,
    destinationOrg: "Nhà máy Điều Bình Phước",
    destinationAddress: "Bình Phước",
    vehicleType: "Xe công ty",
    purposeOrContent: "Lắp đặt và nghiệm thu LQ4",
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
    hrmStartTime: "08:00",
    hrmEndTime: "17:00",
    hrmOvernight: false,
    hrmLateEarlyMinutes: 0,
    hrmDirectManager: "",
    hrmHrFollower: "",
    requesterSignatureDataUrl: null,
    createdAt: T1,
    updatedAt: T1,
  };

  const sampleBookmark: HandbookBookmark = {
    id: "hb-1",
    modelCode: "LQ4",
    title: "Tách sâu hạt điều W320",
    goodProduct: "W320",
    defectToReject: "Sâu, chấm kim",
    guide: {
      title: "Hướng dẫn 2 bước LQ4",
      bypassedConfirmation: false,
      sections: [{ id: "pre-checks", title: "Kiểm tra đầu vào", steps: ["Áp suất khí 0,6–0,8 MPa"] }],
      disclaimer: "Đối chiếu thực tế máy.",
    },
    notes: "Chạy tốt ở 55%",
    createdAt: T1,
    updatedAt: T1,
  };

  const sampleInteraction: AiInteraction = {
    id: "ai-1",
    at: T1,
    kind: "copilot",
    question: "Err04 MD290 là lỗi gì?",
    answer: "Quá dòng khi tăng tốc",
    machineCode: "MD290",
    sources: [],
    model: "deepseek/deepseek-v4.1-flash-1017",
    rating: "up",
    correction: null,
    updatedAt: T1,
  };

  it("xuất & khôi phục đủ cả 5 bảng mới (fieldReports, guidedPhotos, hrmHsttRecords, handbookBookmarks, aiInteractions)", async () => {
    expect(ALL_COLLECTIONS).toContain("fieldReports");
    expect(ALL_COLLECTIONS).toContain("guidedPhotos");
    expect(ALL_COLLECTIONS).toContain("hrmHsttRecords");
    expect(ALL_COLLECTIONS).toContain("handbookBookmarks");
    expect(ALL_COLLECTIONS).toContain("aiInteractions");
    expect(FIELD_SHARE_COLLECTIONS).toEqual(["passports", "recipes", "eforms"]);

    const src = freshDb();
    await src.fieldReports.put(sampleReport);
    await src.guidedPhotos.put(samplePhoto);
    await src.hrmHsttRecords.put(sampleHrm);
    await src.handbookBookmarks.put(sampleBookmark);
    await src.aiInteractions.put(sampleInteraction);

    const bundle = await exportBackup(src);
    expect(bundle.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(bundle.schemaVersion).toBe(2);
    expect(bundle.counts).toMatchObject({
      fieldReports: 1,
      guidedPhotos: 1,
      hrmHsttRecords: 1,
      handbookBookmarks: 1,
      aiInteractions: 1,
    });

    const parsed = await parseBackupJson(serializeBundle(bundle));
    expect(parsed.ok).toBe(true);

    const dst = freshDb();
    const rep = await importBackup(dst, bundle, "merge");
    expect(rep.inserted).toMatchObject({
      fieldReports: 1,
      guidedPhotos: 1,
      hrmHsttRecords: 1,
      handbookBookmarks: 1,
      aiInteractions: 1,
    });
    expect((await dst.fieldReports.get("fr-1"))?.values.dienTroDoDuoc).toBe("2.4 Ω");
    expect((await dst.guidedPhotos.get("gp-1"))?.dataUrl).toBe(samplePhoto.dataUrl);
    expect((await dst.hrmHsttRecords.get("hrm-1"))?.documentCode).toBe(sampleHrm.documentCode);
    expect((await dst.handbookBookmarks.get("hb-1"))?.title).toBe(sampleBookmark.title);
    expect((await dst.aiInteractions.get("ai-1"))?.rating).toBe("up");
  });

  it("xuất & khôi phục 3 bảng Dexie v6 của /base-docs (sao chép, tạm ứng, bản tin sáng)", async () => {
    expect(ALL_COLLECTIONS).toEqual(expect.arrayContaining(["baseCopyHistory", "baseAdvanceTracking", "morningBriefings"]));
    const src = freshDb();
    await src.baseCopyHistory.put({
      id: "bch-1",
      workflowKey: "khac_phuc_su_co",
      workflowLabel: "Khắc phục sự cố",
      url: "https://workflow.base.vn/amkhacphucsucohp-940",
      content: "Khách hàng: Nhà máy A",
      contextSource: "base-docs",
      createdAt: T1,
    });
    await src.baseAdvanceTracking.put({
      id: "adv-1",
      documentCode: "ĐNTU-CTP/HPT/260116/261201",
      purpose: "Công tác Bình Phước",
      customerOrDestination: "Nhà máy A",
      amountVnd: 3_000_000,
      advanceDate: "2026-12-01",
      status: "open",
      updatedAt: T1,
    });
    await src.morningBriefings.put({
      id: "mb-1",
      date: "2026-12-08",
      summary: "2 việc P1",
      fullText: "1. TỔNG QUAN 30 GIÂY",
      counts: { p0: 0, p1: 2, p2: 1, emails: 3 },
      receivedAt: T1,
    });

    const bundle = await exportBackup(src);
    expect(bundle.counts).toMatchObject({ baseCopyHistory: 1, baseAdvanceTracking: 1, morningBriefings: 1 });

    const dst = freshDb();
    const rep = await importBackup(dst, bundle, "merge");
    expect(rep.inserted).toMatchObject({ baseCopyHistory: 1, baseAdvanceTracking: 1, morningBriefings: 1 });
    expect((await dst.baseAdvanceTracking.get("adv-1"))?.amountVnd).toBe(3_000_000);
    expect((await dst.baseCopyHistory.get("bch-1"))?.content).toContain("Nhà máy A");
    expect((await dst.morningBriefings.get("mb-1"))?.counts.p1).toBe(2);
  });

  it("xuất & khôi phục lịch bảo dưỡng nhắc việc (Dexie v7)", async () => {
    expect(ALL_COLLECTIONS).toContain("maintenanceReminders");
    const src = freshDb();
    await src.maintenanceReminders.put({
      id: "mr-1",
      customerName: "Nhà máy A",
      machineLabel: "Máy nén khí #2",
      dueDate: "2027-01-15",
      repeatMonths: 3,
      status: "active",
      updatedAt: T1,
    });
    const bundle = await exportBackup(src);
    expect(bundle.counts).toMatchObject({ maintenanceReminders: 1 });
    const dst = freshDb();
    const rep = await importBackup(dst, bundle, "merge");
    expect(rep.inserted).toMatchObject({ maintenanceReminders: 1 });
    expect((await dst.maintenanceReminders.get("mr-1"))?.repeatMonths).toBe(3);
  });

  it("chấp nhận và khôi phục tệp sao lưu schemaVersion: 1 cũ, từ chối schemaVersion không hợp lệ", async () => {
    const v1Data = { passports: [passport("p-v1")] };
    const v1Bundle = {
      format: BACKUP_FORMAT,
      schemaVersion: 1,
      appVersion: "2.9.2",
      exportedAt: T1,
      deviceId: "legacy-device",
      collections: ["passports"],
      counts: { passports: 1 },
      data: v1Data,
      checksum: await computeChecksum(v1Data),
    };
    const parsed = await parseBackupJson(JSON.stringify(v1Bundle));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const dst = freshDb();
    const rep = await importBackup(dst, parsed.bundle, "merge");
    expect(rep.inserted.passports).toBe(1);
    expect((await dst.passports.get("p-v1"))?.serial).toBe("SN-p-v1");

    const v99 = { ...v1Bundle, schemaVersion: 99 };
    const bad = await validateBackupBundle(v99);
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.some((e) => e.includes("schemaVersion"))).toBe(true);
  });

  it("prepareBundleForCloudSync lược guidedPhotos khi vượt ngưỡng 4 MB, tính lại checksum hợp lệ và báo đúng thông điệp", async () => {
    const heavyPhoto: GuidedPhotoRecord = {
      ...samplePhoto,
      dataUrl: `data:image/jpeg;base64,${"A".repeat(4_300_000)}`,
    };
    const bundle = await createBackupBundle(
      { fieldReports: [sampleReport], guidedPhotos: [heavyPhoto] },
      { deviceId: "dev-heavy" },
    );

    const prepared = await prepareBundleForCloudSync(bundle);
    expect(prepared.omittedPhotos).toBe(true);
    expect(prepared.notice).toBe(SYNC_PHOTOS_OMITTED_NOTICE);
    expect(prepared.notice).toBe("Ảnh chỉ có trong tệp JSON");
    expect(prepared.bundle.data.guidedPhotos).toBeUndefined();
    expect(prepared.bundle.collections).not.toContain("guidedPhotos");
    expect(prepared.bundle.data.fieldReports).toHaveLength(1);
    const check = await validateBackupBundle(prepared.bundle);
    expect(check.ok).toBe(true);

    // Gói nhỏ hơn 4 MB giữ nguyên guidedPhotos
    const smallBundle = await createBackupBundle(
      { fieldReports: [sampleReport], guidedPhotos: [samplePhoto] },
      { deviceId: "dev-small" },
    );
    const smallPrepared = await prepareBundleForCloudSync(smallBundle);
    expect(smallPrepared.omittedPhotos).toBe(false);
    expect(smallPrepared.bundle.data.guidedPhotos).toHaveLength(1);
  });
});
