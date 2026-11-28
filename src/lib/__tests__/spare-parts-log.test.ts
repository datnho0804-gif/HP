import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { TechOpsDB } from "@/lib/db";
import {
  buildXuatLenhText,
  computeVehicleStock,
  markExportedToXuatLenh,
  pendingXuatLenhMovements,
  recordMovement,
  suggestValveSeries,
  upsertSparePartItem,
} from "@/lib/spare-parts-log";

const dbs: TechOpsDB[] = [];
function freshDb(): TechOpsDB {
  const db = new TechOpsDB(`test-${crypto.randomUUID()}`);
  dbs.push(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

describe("vật tư trên xe", () => {
  it("tính tồn, chặn tồn âm khi chưa cho phép", async () => {
    const db = freshDb();
    const van = await upsertSparePartItem(db, { code: "lt-demo", name: "Van LT (mã minh hoạ)", unit: "cái", series: "LT", minOnVehicle: 5 });
    expect(van.code).toBe("LT-DEMO");

    expect((await recordMovement(db, { itemId: van.id, kind: "nap-xe", qty: 6 })).ok).toBe(true);
    const use = await recordMovement(db, { itemId: van.id, kind: "xuat-dung", qty: 2, customerName: "KH A", machineSerial: "SN1", at: "2026-11-28T03:00:00.000Z" });
    expect(use.ok).toBe(true);

    const over = await recordMovement(db, { itemId: van.id, kind: "xuat-dung", qty: 10, customerName: "KH A" });
    expect(over.ok).toBe(false);
    const forced = await recordMovement(db, { itemId: van.id, kind: "xuat-dung", qty: 10, customerName: "KH A" }, { allowWarnings: true });
    expect(forced.ok).toBe(true);

    expect((await recordMovement(db, { itemId: van.id, kind: "nap-xe", qty: -1 })).ok).toBe(false);

    const [line] = computeVehicleStock(await db.sparePartItems.toArray(), await db.sparePartMovements.toArray());
    expect(line).toMatchObject({ onHand: -6, loaded: 6, used: 12, negative: true, belowMin: true });
  });

  it("upsert theo mã không tạo trùng", async () => {
    const db = freshDb();
    const a = await upsertSparePartItem(db, { code: "LD-X", name: "A", unit: "cái", series: "LD", minOnVehicle: null });
    const b = await upsertSparePartItem(db, { code: "ld-x", name: "B", unit: "cái", series: "LD", minOnVehicle: null });
    expect(b.id).toBe(a.id);
    expect(await db.sparePartItems.count()).toBe(1);
  });

  it("văn bản Xuất lệnh gộp theo mã, đánh dấu đã xuất", async () => {
    const db = freshDb();
    const v1 = await upsertSparePartItem(db, { code: "LD-A", name: "Van LD A", unit: "cái", series: "LD", minOnVehicle: null });
    const v2 = await upsertSparePartItem(db, { code: "LD-B", name: "Van LD B", unit: "cái", series: "LD", minOnVehicle: null });
    await recordMovement(db, { itemId: v1.id, kind: "nap-xe", qty: 10 });
    await recordMovement(db, { itemId: v2.id, kind: "nap-xe", qty: 10 });
    await recordMovement(db, { itemId: v1.id, kind: "xuat-dung", qty: 1, customerName: "KH B", machineSerial: "SN9", at: "2026-11-28T03:00:00.000Z" });
    await recordMovement(db, { itemId: v1.id, kind: "xuat-dung", qty: 2, customerName: "KH B", note: "thay van kẹt" });
    await recordMovement(db, { itemId: v2.id, kind: "xuat-dung", qty: 1, customerName: "KH B" });

    const pending = await pendingXuatLenhMovements(db);
    expect(pending).toHaveLength(3);
    const text = buildXuatLenhText({
      movements: pending,
      items: await db.sparePartItems.toArray(),
      technicianName: "Kỹ sư A",
      machine: { modelCode: "BS300DY-FX" },
      reason: "Thay van",
    });
    expect(text).toContain("XUẤT LỆNH VẬT TƯ — Công ty TNHH Thiết bị Công nghệ Hợp Phát");
    expect(text).toContain("xuatlenhcotbdphp-6107");
    expect(text).toContain("Khách hàng: KH B");
    expect(text).toContain("Máy: BS300DY-FX — S/N SN9");
    expect(text).toContain("1 | LD-A | Van LD A | 3 | cái | thay van kẹt");
    expect(text).toContain("2 | LD-B | Van LD B | 1 | cái | ");
    expect(text).toContain("Tổng: 2 mã vật tư, 4 đơn vị.");

    expect(await markExportedToXuatLenh(db, pending.map((m) => m.id))).toBe(3);
    expect(await pendingXuatLenhMovements(db)).toHaveLength(0);
  });

  it("gợi ý dòng van theo mã máy", () => {
    expect(suggestValveSeries("BF1200CJ-2FX")?.series).toBe("LD");
    expect(suggestValveSeries("RC7")?.series).toBe("LT");
    expect(suggestValveSeries("NY3")).toBeNull();
  });
});
