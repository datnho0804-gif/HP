/** Lưu & truy xuất kho tri thức trong IndexedDB (Dexie bảng knowledgeChunks). Chỉ chạy phía trình duyệt. */
import type { AiSource, KnowledgeChunk, KnowledgeOrigin, KnowledgeSnippet, KnowledgeTrust } from "@/types/contracts";
import type { TechOpsDB } from "../db";
import { isPoisonedOfflineText } from "../text";
import { searchChunks, snippetsToSources, toSnippets } from "./retrieve";

export interface UpsertResult {
  inserted: number;
  updated: number;
  skipped: number;
}

/**
 * Ghi đoạn tri thức:
 *  - cùng id ⇒ ghi đè nếu nội dung (hash) đổi;
 *  - id mới nhưng trùng hash với đoạn đã có ⇒ bỏ qua (khử trùng tài liệu web trùng lặp).
 */
export async function upsertChunks(db: TechOpsDB, chunks: KnowledgeChunk[]): Promise<UpsertResult> {
  const result: UpsertResult = { inserted: 0, updated: 0, skipped: 0 };
  if (chunks.length === 0) return result;
  await db.transaction("rw", db.knowledgeChunks, async () => {
    const existingById = await db.knowledgeChunks.bulkGet(chunks.map((c) => c.id));
    const hashes = new Set((await db.knowledgeChunks.where("hash").anyOf(chunks.map((c) => c.hash)).toArray()).map((c) => c.hash));
    const toPut: KnowledgeChunk[] = [];
    chunks.forEach((c, i) => {
      const old = existingById[i];
      if (old) {
        if (old.hash === c.hash) result.skipped++;
        else {
          result.updated++;
          toPut.push(c);
        }
      } else if (hashes.has(c.hash)) {
        result.skipped++;
      } else {
        result.inserted++;
        hashes.add(c.hash);
        toPut.push(c);
      }
    });
    if (toPut.length) await db.knowledgeChunks.bulkPut(toPut);
  });
  return result;
}

/** Thay toàn bộ đoạn của một nguồn (vd. một E-Form vừa sửa) bằng bộ đoạn mới. */
export async function replaceSourceChunks(db: TechOpsDB, idPrefix: string, chunks: KnowledgeChunk[]): Promise<void> {
  await db.transaction("rw", db.knowledgeChunks, async () => {
    await db.knowledgeChunks.where("id").startsWith(`${idPrefix}:`).delete();
    if (chunks.length) await db.knowledgeChunks.bulkPut(chunks);
  });
}

export interface RetrievalResult {
  snippets: KnowledgeSnippet[];
  sources: AiSource[];
}

/** Lấy các đoạn liên quan nhất tới câu hỏi (ưu tiên đúng mã máy, loại đoạn thông báo Offline bị nhiễm bẩn). */
export async function retrieveForQuestion(
  db: TechOpsDB,
  question: string,
  ctx: { machineCode?: string | null; k?: number; maxTotalChars?: number; minScore?: number; requireAnchor?: boolean } = {},
): Promise<RetrievalResult> {
  const all = (await db.knowledgeChunks.toArray()).filter((c) => !isPoisonedOfflineText(c.content));
  const scored = searchChunks(all, question, {
    machineCode: ctx.machineCode,
    k: ctx.k ?? 6,
    minScore: ctx.minScore,
    requireAnchor: ctx.requireAnchor,
  });
  const snippets = toSnippets(scored, ctx.maxTotalChars ?? 6000);
  return { snippets, sources: snippetsToSources(snippets) };
}

export interface KnowledgeStats {
  total: number;
  byOrigin: Record<KnowledgeOrigin, number>;
  byTrust: Record<KnowledgeTrust, number>;
  machines: number;
  lastUpdatedAt: string | null;
}

export async function knowledgeStats(db: TechOpsDB): Promise<KnowledgeStats> {
  const all = await db.knowledgeChunks.toArray();
  const byOrigin: Record<KnowledgeOrigin, number> = {
    "web-harvest": 0,
    "field-case": 0,
    calibration: 0,
    "engineer-correction": 0,
    "manual-import": 0,
  };
  const byTrust: Record<KnowledgeTrust, number> = { verified: 0, "field-verified": 0, reference: 0 };
  const machines = new Set<string>();
  let last: string | null = null;
  for (const c of all) {
    byOrigin[c.origin]++;
    byTrust[c.trust]++;
    c.machineCodes.forEach((m) => machines.add(m));
    if (!last || c.updatedAt > last) last = c.updatedAt;
  }
  return { total: all.length, byOrigin, byTrust, machines: machines.size, lastUpdatedAt: last };
}
