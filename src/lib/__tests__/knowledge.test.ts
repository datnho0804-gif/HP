import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { TechOpsDB } from "@/lib/db";
import { createEFormRecord } from "@/lib/eform-engine";
import { chunkText, makeChunks } from "@/lib/knowledge/chunk";
import { indexFieldLearning, rateInteraction, recordInteraction } from "@/lib/knowledge/learning";
import { createKnowledgePack, validateKnowledgePack } from "@/lib/knowledge/pack";
import { searchChunks, tokenize, toSnippets } from "@/lib/knowledge/retrieve";
import { knowledgeStats, retrieveForQuestion, upsertChunks } from "@/lib/knowledge/store";
import type { KnowledgeChunk } from "@/types/contracts";

const dbs: TechOpsDB[] = [];
function freshDb(): TechOpsDB {
  const db = new TechOpsDB(`kn-${crypto.randomUUID()}`);
  dbs.push(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

async function chunk(over: Partial<KnowledgeChunk> & { content: string; title?: string }): Promise<KnowledgeChunk> {
  const [c] = await makeChunks({
    idPrefix: over.id ?? `t:${Math.random()}`,
    title: over.title ?? "Tài liệu",
    content: over.content,
    origin: over.origin ?? "web-harvest",
    trust: over.trust ?? "reference",
    machineCodes: over.machineCodes ?? [],
    sourceUrl: over.sourceUrl ?? null,
  });
  return c!;
}

describe("chunk", () => {
  it("giữ nguyên văn bản ngắn, chia văn bản dài theo đoạn/câu", () => {
    expect(chunkText("  Ngắn gọn.  ")).toEqual(["Ngắn gọn."]);
    const long = Array.from({ length: 30 }, (_, i) => `Câu số ${i} mô tả cách canh Sóng nền cho máy RC6.`).join(" ");
    const parts = chunkText(long, 300);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => p.length <= 300)).toBe(true);
    expect(parts.join(" ").replace(/\s+/g, " ")).toBe(long);
  });

  it("hash tất định, mã máy chuẩn hoá viết hoa", async () => {
    const a = await makeChunks({ idPrefix: "x", title: "T", content: "Nội dung", origin: "manual-import", trust: "reference", machineCodes: ["rc6", "RC6"] });
    const b = await makeChunks({ idPrefix: "y", title: "T", content: "Nội dung", origin: "manual-import", trust: "reference" });
    expect(a[0]!.hash).toBe(b[0]!.hash);
    expect(a[0]!.machineCodes).toEqual(["RC6"]);
    expect(a[0]!.id).toBe("x:0");
  });
});

describe("retrieve (BM25 tiếng Việt)", () => {
  it("tìm không dấu, giữ mã lỗi/mã máy", async () => {
    expect(tokenize("Biến tần báo Err04 trên RC6, xử lý thế nào?")).toEqual(expect.arrayContaining(["bien", "tan", "err04", "rc6"]));
    const chunks = [
      await chunk({ title: "Sóng nền", content: "Canh Sóng nền trong dải 64–192 trên HMI Windows.", machineCodes: ["RC6"] }),
      await chunk({ title: "Biến tần", content: "Err04 là quá dòng khi chạy ổn định, kiểm tra cách điện motor." }),
      await chunk({ title: "Cân", content: "Cân chân không LZB-120-M3 đóng túi." }),
    ];
    const r = searchChunks(chunks, "song nen bao nhieu");
    expect(r[0]?.chunk.title).toBe("Sóng nền");
    expect(searchChunks(chunks, "err04")[0]?.chunk.title).toBe("Biến tần");
    expect(searchChunks(chunks, "pizza hawaii xyz")).toEqual([]);
  });

  it("ưu tiên đúng mã máy và nguồn tin cậy hơn", async () => {
    const web = await chunk({ title: "Web", content: "Lây nhiễm chỉnh trong khoảng 0 đến 16.", trust: "reference" });
    const field = await chunk({ title: "Hiện trường", content: "Lây nhiễm chỉnh trong khoảng 0 đến 16.", trust: "field-verified", machineCodes: ["NY3"] });
    const r = searchChunks([web, field], "lây nhiễm khoảng", { machineCode: "ny3" });
    expect(r[0]?.chunk.title).toBe("Hiện trường");
    expect(r[0]!.score).toBeGreaterThan(r[1]!.score);
  });

  it("giới hạn tổng ký tự snippet", async () => {
    const base = await chunk({ title: "Dài", content: "sóng nền" });
    const big: KnowledgeChunk = { ...base, content: "sóng nền ".repeat(400).trim() }; // ~3600 ký tự
    const s = toSnippets([{ chunk: big, score: 1 }, { chunk: big, score: 1 }], 2000, 1400);
    expect(s).toHaveLength(1); // đoạn thứ hai vượt tổng 2000
    expect(s[0]!.content.length).toBe(1401); // cắt 1400 ký tự + "…"
  });
});

describe("store & học từ dữ liệu hiện trường", () => {
  it("upsert khử trùng theo hash, cập nhật khi nội dung đổi", async () => {
    const db = freshDb();
    const a = await chunk({ id: "web:a", content: "Tài liệu A về RC6." });
    const dup = { ...a, id: "web:dup:0" };
    expect(await upsertChunks(db, [a, dup])).toEqual({ inserted: 1, updated: 0, skipped: 1 });
    expect(await upsertChunks(db, [a])).toEqual({ inserted: 0, updated: 0, skipped: 1 });
    const changed = { ...a, content: "Tài liệu A đã sửa.", hash: "f".repeat(64) };
    expect(await upsertChunks(db, [changed])).toEqual({ inserted: 0, updated: 1, skipped: 0 });
  });

  it("E-Form sự cố đã hoàn tất thành ca hiện trường, chạy lại không nhân bản", async () => {
    const db = freshDb();
    const draft = createEFormRecord("phieu-khac-phuc-su-co", { values: { modelMay: "RC6", hienTuong: "Băng tải dừng", maLoi: "Err04" } });
    const done = {
      ...createEFormRecord("phieu-khac-phuc-su-co", {
        values: { modelMay: "RC6", hienTuong: "Biến tần báo Err04 khi tăng tải", maLoi: "Err04", nguyenNhan: "Cáp motor chạm vỏ", bienPhap: "Thay cáp, đo cách điện 500 V", ketQua: "Đã khắc phục" },
      }),
      status: "hoan-tat" as const,
    };
    await db.eforms.bulkAdd([draft, done]);
    const r1 = await indexFieldLearning(db);
    const r2 = await indexFieldLearning(db);
    expect(r1.cases).toBe(1);
    expect(r2.cases).toBe(1);
    expect(await db.knowledgeChunks.where("origin").equals("field-case").count()).toBe(1);

    const found = await retrieveForQuestion(db, "RC6 báo err04 nguyên nhân", { machineCode: "RC6" });
    expect(found.snippets[0]?.content).toContain("Cáp motor chạm vỏ");
    expect(found.sources[0]).toMatchObject({ origin: "field-case", trust: "field-verified" });
  });

  it("kỹ sư sửa câu trả lời ⇒ thành tri thức field-verified", async () => {
    const db = freshDb();
    const it1 = await recordInteraction(db, { kind: "copilot", question: "Chu kỳ thổi bụi NY3 bao nhiêu?", answer: "10 s", machineCode: "NY3" });
    const res = await rateInteraction(db, it1.id, "down", "Chu kỳ thổi 15 s, Thời gian cách 8 phút.");
    expect(res?.interaction).toMatchObject({ rating: "down", correction: "Chu kỳ thổi 15 s, Thời gian cách 8 phút." });
    const stats = await knowledgeStats(db);
    expect(stats.byOrigin["engineer-correction"]).toBe(1);
    const found = await retrieveForQuestion(db, "chu kỳ thổi bụi", { machineCode: "NY3" });
    expect(found.snippets[0]?.content).toContain("15 s");
  });
});

describe("gói tri thức", () => {
  it("tạo, kiểm checksum, phát hiện sửa", async () => {
    const pack = await createKnowledgePack([await chunk({ content: "Nội dung gói." })]);
    expect((await validateKnowledgePack(pack)).ok).toBe(true);
    const tampered = JSON.parse(JSON.stringify(pack));
    tampered.chunks[0].content = "Đã bị sửa.";
    const v = await validateKnowledgePack(tampered);
    expect(v.ok).toBe(false);
    expect(!v.ok && v.errors[0]).toContain("Checksum");
    expect((await validateKnowledgePack({ format: "x" })).ok).toBe(false);
  });
});
