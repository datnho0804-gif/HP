import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { TechOpsDB, SETTING_KEYS, getDeviceId, setSetting } from "@/lib/db";
import {
  QrFrameAssembler,
  canonicalJson,
  createBackupBundle,
  encodeBundleToQrFrames,
  exportBackup,
  importBackup,
  parseBackupJson,
  parseQrFrame,
  renderQrDataUrls,
  serializeBundle,
} from "@/lib/offline-backup";
import type { EFormRecord, MachinePassport, Recipe } from "@/types/contracts";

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
