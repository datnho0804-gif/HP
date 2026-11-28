/**
 * GÓI TRI THỨC — trao đổi kho tri thức giữa máy chủ ↔ thiết bị (và nhập/xuất file khi không có mạng).
 * Có checksum SHA-256 để phát hiện gói hỏng hoặc bị sửa.
 */
import { KNOWLEDGE_PACK_FORMAT, type KnowledgeChunk, type KnowledgePack } from "@/types/contracts";
import { canonicalJson, sha256Hex } from "../offline-backup";

const ORIGINS = new Set(["web-harvest", "field-case", "calibration", "engineer-correction", "manual-import"]);
const TRUSTS = new Set(["verified", "field-verified", "reference"]);

export async function createKnowledgePack(chunks: KnowledgeChunk[], generatedAt = new Date().toISOString()): Promise<KnowledgePack> {
  return { format: KNOWLEDGE_PACK_FORMAT, version: 1, generatedAt, chunks, checksum: await sha256Hex(canonicalJson(chunks)) };
}

export function isValidChunk(c: unknown): c is KnowledgeChunk {
  if (!c || typeof c !== "object") return false;
  const k = c as Record<string, unknown>;
  return (
    typeof k.id === "string" &&
    k.id.length > 0 &&
    k.id.length <= 300 &&
    typeof k.hash === "string" &&
    /^[0-9a-f]{64}$/.test(k.hash) &&
    typeof k.title === "string" &&
    typeof k.content === "string" &&
    k.content.length > 0 &&
    k.content.length <= 20_000 &&
    (k.sourceUrl === null || typeof k.sourceUrl === "string") &&
    typeof k.origin === "string" &&
    ORIGINS.has(k.origin) &&
    typeof k.trust === "string" &&
    TRUSTS.has(k.trust) &&
    Array.isArray(k.machineCodes) &&
    k.machineCodes.every((m) => typeof m === "string") &&
    typeof k.fetchedAt === "string" &&
    typeof k.updatedAt === "string"
  );
}

export type PackValidation = { ok: true; pack: KnowledgePack } | { ok: false; errors: string[] };

export async function validateKnowledgePack(input: unknown): Promise<PackValidation> {
  if (!input || typeof input !== "object") return { ok: false, errors: ["Gói tri thức không phải object JSON."] };
  const p = input as Partial<KnowledgePack>;
  const errors: string[] = [];
  if (p.format !== KNOWLEDGE_PACK_FORMAT) errors.push(`format phải là "${KNOWLEDGE_PACK_FORMAT}".`);
  if (p.version !== 1) errors.push("version không được hỗ trợ.");
  if (!Array.isArray(p.chunks)) errors.push("Thiếu chunks.");
  else p.chunks.forEach((c, i) => !isValidChunk(c) && errors.push(`chunks[${i}] không hợp lệ.`));
  if (typeof p.checksum !== "string") errors.push("Thiếu checksum.");
  if (errors.length) return { ok: false, errors: errors.slice(0, 10) };
  if ((await sha256Hex(canonicalJson(p.chunks))) !== p.checksum) {
    return { ok: false, errors: ["Checksum không khớp — gói tri thức bị hỏng hoặc đã bị sửa."] };
  }
  return { ok: true, pack: p as KnowledgePack };
}
