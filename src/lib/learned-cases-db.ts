/**
 * Sổ tay tự học (Verified Casebook) của DeepSeek Agent — IndexedDB RIÊNG `HopphatLearnedCasesDB`.
 * Tách khỏi DB chính (`hopphat-techops-v2`, `src/lib/db.ts`) để không đụng version schema đang chạy
 * và bảo toàn 100% dữ liệu hiện trường v2.4.1.
 *
 * Mỗi ca lưu xong còn được nhân bản sang Kho tri thức (knowledgeChunks, origin "field-case",
 * trust "field-verified", id `learned-case:<id>:<n>`) để AI Kỹ sư (Claude / BYOK / nội bộ) cũng dùng được
 * và ca đi theo "Xuất gói tri thức". Lỗi nhân bản không chặn việc lưu ca.
 */
import Dexie, { type EntityTable } from "dexie";
import { findMachine } from "@/data";
import { getDb } from "@/lib/db";
import { makeChunks } from "@/lib/knowledge/chunk";
import { replaceSourceChunks } from "@/lib/knowledge/store";
import type { LearnedCase, LearnedCaseDraft, MachineSubsystem } from "@/types/contracts";
import { MACHINE_SUBSYSTEMS } from "@/lib/ai/deepseek-agent";
import { isPoisonedOfflineText } from "@/lib/text";

export const LEARNED_CASES_DB_NAME = "HopphatLearnedCasesDB";
export const LEARNED_CASES_EXPORT_SCHEMA = "hopphat-learned-cases-v1";
/** Tiền tố id đoạn tri thức nhân bản từ Sổ tay tự học */
export const LEARNED_CASE_CHUNK_PREFIX = "learned-case:";

class HopphatLearnedCasesDB extends Dexie {
  learnedCases!: EntityTable<LearnedCase, "id">;

  constructor() {
    super(LEARNED_CASES_DB_NAME);
    this.version(1).stores({
      learnedCases: "id, modelCode, subsystem, updatedAt, *tags",
    });
  }
}

let instance: HopphatLearnedCasesDB | null = null;

/** Chỉ gọi phía trình duyệt (Client Component / effect). */
export function getLearnedCasesDb(): HopphatLearnedCasesDB {
  if (!instance) instance = new HopphatLearnedCasesDB();
  return instance;
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `case_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function cleanSubsystem(v: unknown): MachineSubsystem {
  return MACHINE_SUBSYSTEMS.includes(v as MachineSubsystem) ? (v as MachineSubsystem) : "other";
}

function cleanTags(tags: unknown): string[] {
  return Array.isArray(tags) ? [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 12) : [];
}

export function caseToText(c: Pick<LearnedCase, "modelCode" | "subsystem" | "symptom" | "rootCause" | "verifiedFix" | "parameters" | "tags">): string {
  return [
    `Máy: ${c.modelCode} · Hệ thống: ${c.subsystem}`,
    `Triệu chứng: ${c.symptom}`,
    c.rootCause ? `Nguyên nhân gốc: ${c.rootCause}` : "",
    `Cách xử lý đã xác nhận thành công: ${c.verifiedFix}`,
    c.parameters ? `Thông số đã chỉnh: ${c.parameters}` : "",
    c.tags.length ? `Từ khoá: ${c.tags.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function mirrorToKnowledge(c: LearnedCase | null, id: string): Promise<void> {
  try {
    const prefix = `${LEARNED_CASE_CHUNK_PREFIX}${id}`;
    const machine = c ? findMachine(c.modelCode) : null;
    const chunks = c
      ? await makeChunks({
          idPrefix: prefix,
          title: `Ca đã xử lý: ${c.modelCode} — ${c.symptom.slice(0, 80)}`,
          content: caseToText(c),
          origin: "field-case",
          trust: "field-verified",
          machineCodes: machine ? [machine.code] : [],
        })
      : [];
    await replaceSourceChunks(getDb(), prefix, chunks);
  } catch {
    /* Kho tri thức lỗi không chặn Sổ tay tự học */
  }
}

/** Nhận diện văn bản lỗi/thông báo chế độ Offline bị lưu nhầm vào Sổ tay tự học. */
export const isPoisonedLearnedCaseText = isPoisonedOfflineText;

/** Tự động dọn các ca bị lưu nhầm thông báo Offline/lỗi API khỏi HopphatLearnedCasesDB & Kho tri thức. */
export async function purgePoisonedLearnedCases(): Promise<number> {
  let removed = 0;
  try {
    const db = getLearnedCasesDb();
    const all = await db.learnedCases.toArray();
    const poisoned = all.filter((c) => isPoisonedLearnedCaseText(c.verifiedFix));
    for (const c of poisoned) {
      await db.learnedCases.delete(c.id);
      await mirrorToKnowledge(null, c.id);
      removed += 1;
    }
  } catch {
    /* noop */
  }
  // Quét dọn thêm các bản nhân mồ côi trong bảng knowledgeChunks (nếu có)
  try {
    const mainDb = getDb();
    const mirrored = await mainDb.knowledgeChunks.where("id").startsWith(LEARNED_CASE_CHUNK_PREFIX).toArray();
    const poisonedIds = mirrored.filter((ch) => isPoisonedOfflineText(ch.content)).map((ch) => ch.id);
    if (poisonedIds.length > 0) {
      await mainDb.knowledgeChunks.bulkDelete(poisonedIds);
    }
  } catch {
    /* noop */
  }
  return removed;
}

export async function listLearnedCases(): Promise<LearnedCase[]> {
  return getLearnedCasesDb().learnedCases.orderBy("updatedAt").reverse().toArray();
}

export async function addLearnedCase(draft: LearnedCaseDraft): Promise<LearnedCase> {
  const cleanFix = draft.verifiedFix.trim();
  if (isPoisonedLearnedCaseText(cleanFix)) {
    throw new Error("Không lưu thông báo Chế độ Offline / lỗi kết nối vào Sổ tay tự học — hãy nhập cách xử lý kỹ thuật thực tế.");
  }
  const now = new Date().toISOString();
  const record: LearnedCase = {
    id: generateId(),
    modelCode: draft.modelCode.trim() || "Chung",
    subsystem: cleanSubsystem(draft.subsystem),
    symptom: draft.symptom.trim(),
    rootCause: draft.rootCause.trim(),
    verifiedFix: cleanFix,
    parameters: draft.parameters?.trim() || undefined,
    tags: cleanTags(draft.tags),
    verifiedByUser: true,
    createdAt: now,
    updatedAt: now,
  };
  await getLearnedCasesDb().learnedCases.put(record);
  await mirrorToKnowledge(record, record.id);
  return record;
}

export async function updateLearnedCase(id: string, patch: Partial<LearnedCaseDraft>): Promise<void> {
  const db = getLearnedCasesDb();
  await db.learnedCases.update(id, { ...patch, updatedAt: new Date().toISOString() });
  await mirrorToKnowledge((await db.learnedCases.get(id)) ?? null, id);
}

export async function deleteLearnedCase(id: string): Promise<void> {
  await getLearnedCasesDb().learnedCases.delete(id);
  await mirrorToKnowledge(null, id);
}

export async function exportLearnedCasesJson(): Promise<string> {
  const all = await listLearnedCases();
  return JSON.stringify({ schema: LEARNED_CASES_EXPORT_SCHEMA, exportedAt: new Date().toISOString(), count: all.length, cases: all }, null, 2);
}

/** Làm sạch danh sách ca từ tệp JSON (bỏ mục thiếu triệu chứng / cách xử lý hoặc thông báo lỗi offline). Hàm thuần — test được. */
export function sanitizeImportedCases(raw: unknown, now = new Date().toISOString()): LearnedCase[] {
  const parsed = raw as { cases?: unknown } | unknown[];
  const list = Array.isArray(parsed) ? parsed : (parsed as { cases?: unknown })?.cases;
  if (!Array.isArray(list)) throw new Error("Tệp JSON không đúng định dạng danh sách ca hiện trường.");
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .filter((item) => {
      const sym = String(item.symptom ?? "").trim();
      const fix = String(item.verifiedFix ?? "").trim();
      return Boolean(sym && fix && !isPoisonedLearnedCaseText(fix));
    })
    .map((item) => ({
      id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : generateId(),
      modelCode: String(item.modelCode ?? "").trim() || "Chung",
      subsystem: cleanSubsystem(item.subsystem),
      symptom: String(item.symptom).trim(),
      rootCause: String(item.rootCause ?? "").trim(),
      verifiedFix: String(item.verifiedFix).trim(),
      parameters: item.parameters ? String(item.parameters).trim() : undefined,
      tags: cleanTags(item.tags),
      verifiedByUser: true,
      createdAt: typeof item.createdAt === "string" ? item.createdAt : now,
      updatedAt: now,
    }));
}

export async function importLearnedCasesJson(rawJson: string): Promise<number> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Tệp không phải JSON hợp lệ.");
  }
  const sanitized = sanitizeImportedCases(parsed);
  if (sanitized.length > 0) {
    await getLearnedCasesDb().learnedCases.bulkPut(sanitized);
    for (const c of sanitized) await mirrorToKnowledge(c, c.id);
  }
  return sanitized.length;
}
