/**
 * Chia tài liệu thành đoạn (chunk) để truy xuất. Hàm thuần — chạy được cả trình duyệt lẫn server.
 */
import { normalizeModelCode } from "@/data";
import type { KnowledgeChunk, KnowledgeOrigin, KnowledgeTrust } from "@/types/contracts";
import { sha256Hex } from "../offline-backup";

/** Độ dài tối đa mỗi đoạn (ký tự). Đủ ngắn để truy xuất chính xác, đủ dài giữ ngữ cảnh. */
export const DEFAULT_CHUNK_CHARS = 900;

export function normalizeContent(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Tách câu thô (giữ dấu câu). */
function splitSentences(paragraph: string): string[] {
  return paragraph.split(/(?<=[.!?;:])\s+/).filter(Boolean);
}

/** Gộp đoạn văn/câu thành các khối ≤ maxChars, không cắt giữa câu khi có thể. */
export function chunkText(text: string, maxChars = DEFAULT_CHUNK_CHARS): string[] {
  const clean = normalizeContent(text);
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const pieces: string[] = [];
  for (const para of clean.split(/\n\s*\n/)) {
    if (para.length <= maxChars) {
      pieces.push(para);
      continue;
    }
    for (const sentence of splitSentences(para)) {
      if (sentence.length <= maxChars) pieces.push(sentence);
      else for (let i = 0; i < sentence.length; i += maxChars) pieces.push(sentence.slice(i, i + maxChars));
    }
  }

  const chunks: string[] = [];
  let current = "";
  for (const p of pieces) {
    const next = current ? `${current}\n${p}` : p;
    if (next.length > maxChars && current) {
      chunks.push(current);
      current = p;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export interface ChunkInput {
  /** Tiền tố id ổn định (vd. "case:<recordId>") — cùng nguồn sinh lại thì ghi đè đúng chỗ. */
  idPrefix: string;
  title: string;
  content: string;
  sourceUrl?: string | null;
  origin: KnowledgeOrigin;
  trust: KnowledgeTrust;
  machineCodes?: string[];
  fetchedAt?: string;
}

export async function makeChunks(input: ChunkInput, maxChars = DEFAULT_CHUNK_CHARS): Promise<KnowledgeChunk[]> {
  const parts = chunkText(input.content, maxChars);
  const now = new Date().toISOString();
  const codes = [...new Set((input.machineCodes ?? []).filter(Boolean).map(normalizeModelCode))];
  return Promise.all(
    parts.map(async (content, i) => ({
      id: `${input.idPrefix}:${i}`,
      hash: await sha256Hex(`${normalizeContent(input.title)}\n${content}`),
      title: parts.length > 1 ? `${input.title} (${i + 1}/${parts.length})` : input.title,
      content,
      sourceUrl: input.sourceUrl ?? null,
      origin: input.origin,
      trust: input.trust,
      machineCodes: codes,
      fetchedAt: input.fetchedAt ?? now,
      updatedAt: now,
    })),
  );
}
