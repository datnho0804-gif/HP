import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { SETTING_KEYS, TechOpsDB, getSetting, setSetting } from "@/lib/db";
import { PRIVATE_SETTING_KEYS, exportBackup, importBackup } from "@/lib/offline-backup";

const dbs: TechOpsDB[] = [];
function freshDb(): TechOpsDB {
  const db = new TechOpsDB(`privacy-${crypto.randomUUID()}`);
  dbs.push(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

async function seedPrivate(db: TechOpsDB, who: string) {
  await setSetting(db, SETTING_KEYS.technicianName, who);
  await setSetting(db, SETTING_KEYS.apiToken, `token-${who}`);
  await setSetting(db, SETTING_KEYS.telegramBotToken, `tg-bot-${who}`);
  await setSetting(db, SETTING_KEYS.employeeBankAccountName, `TK ${who}`);
  await setSetting(db, SETTING_KEYS.employeeBankAccountNumber, `0000-${who}`);
  await setSetting(db, SETTING_KEYS.employeeBankName, `NH ${who}`);
}

describe("Bản sao lưu không mang thông tin riêng tư", () => {
  it("danh sách riêng tư gồm token API, Telegram Bot Token, mật khẩu IMAP và thông tin ngân hàng", () => {
    for (const k of [
      SETTING_KEYS.apiToken,
      SETTING_KEYS.telegramBotToken,
      SETTING_KEYS.mailImapPassword,
      SETTING_KEYS.employeeBankAccountName,
      SETTING_KEYS.employeeBankAccountNumber,
      SETTING_KEYS.employeeBankName,
    ]) {
      expect(PRIVATE_SETTING_KEYS.has(k)).toBe(true);
    }
  });

  it("xuất backup: bỏ token và tài khoản ngân hàng, giữ cài đặt thường", async () => {
    const db = freshDb();
    await seedPrivate(db, "A");
    const bundle = await exportBackup(db);
    const keys = (bundle.data.settings ?? []).map((s) => s.key);
    expect(keys).toContain(SETTING_KEYS.technicianName);
    for (const k of PRIVATE_SETTING_KEYS) expect(keys).not.toContain(k);
    expect(JSON.stringify(bundle)).not.toContain("0000-A");
  });

  it("nhập backup của máy khác (kể cả bản cũ còn chứa tài khoản ngân hàng) không ghi đè thông tin riêng tư", async () => {
    const other = freshDb();
    await seedPrivate(other, "B");
    const bundle = await exportBackup(other);
    // Mô phỏng bản sao lưu cũ (trước bản sửa) còn chứa thông tin ngân hàng của người B
    bundle.data.settings = [
      ...(bundle.data.settings ?? []),
      { key: SETTING_KEYS.employeeBankAccountNumber, value: "0000-B", updatedAt: "2099-01-01T00:00:00.000Z" },
    ];

    const mine = freshDb();
    await seedPrivate(mine, "A");
    await importBackup(mine, bundle, "merge");
    expect(await getSetting(mine, SETTING_KEYS.employeeBankAccountNumber, "")).toBe("0000-A");
    expect(await getSetting(mine, SETTING_KEYS.apiToken, "")).toBe("token-A");
  });

  it("khôi phục kiểu replace giữ lại token và thông tin ngân hàng trên máy", async () => {
    const db = freshDb();
    await seedPrivate(db, "A");
    const bundle = await exportBackup(db);
    await importBackup(db, bundle, "replace");
    expect(await getSetting(db, SETTING_KEYS.apiToken, "")).toBe("token-A");
    expect(await getSetting(db, SETTING_KEYS.employeeBankAccountNumber, "")).toBe("0000-A");
    expect(await getSetting(db, SETTING_KEYS.technicianName, "")).toBe("A");
  });
});
