/**
 * Truy xuất tri thức ngoại tuyến bằng BM25 (không cần embedding, không cần mạng).
 * Chuẩn hoá tiếng Việt không dấu ⇒ gõ "song nen" vẫn tìm ra "Sóng nền".
 */
import { normalizeModelCode } from "@/data";
import type { AiSource, KnowledgeChunk, KnowledgeSnippet, KnowledgeTrust } from "@/types/contracts";
import { normalizeVi } from "../text";

const STOPWORDS = new Set(
  "la cua va cho khi co the nao gi bao nhieu duoc trong voi nhu mot cac nhung thi de o tren duoi ra vao lai roi se da dang hay hoac neu thi ma vi bang tu den theo cung nen can phai lam sao xu ly".split(
    " ",
  ),
);

/** Tách từ: không dấu, chữ thường; giữ mã như err04, rc6, ny3, lzb-120-m3. */
export function tokenize(text: string): string[] {
  return normalizeVi(text)
    .split(/[^a-z0-9-]+/)
    .map((t) => t.replace(/^-+|-+$/g, ""))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

/** Mã "neo" trong câu hỏi: token vừa có chữ vừa có số (err04, w320, lms4, p-lql5, rc7). */
export function anchorTokens(query: string): string[] {
  return [...new Set(tokenize(query))].filter((t) => t.length >= 3 && /[a-z]/.test(t) && /\d/.test(t));
}

/**
 * Câu hỏi có mã neo (vd. "Err04", "W320") ⇒ đoạn tài liệu phải chứa ít nhất 1 mã đó mới được ghép kèm.
 * Chống ghép đoạn chỉ trùng từ chung ("băng tải", "máy") vào câu trả lời tra mã lỗi.
 */
export function passesAnchorFilter(query: string, text: string): boolean {
  const anchors = anchorTokens(query);
  if (anchors.length === 0) return true;
  const docTokens = new Set(tokenize(text));
  const docNorm = normalizeVi(text);
  return anchors.some((a) => docTokens.has(a) || docNorm.includes(a));
}

const TRUST_WEIGHT: Record<KnowledgeTrust, number> = {
  verified: 1.3,
  "field-verified": 1.2,
  reference: 1.0,
};

export interface ScoredChunk {
  chunk: KnowledgeChunk;
  score: number;
}

export interface SearchOptions {
  machineCode?: string | null;
  k?: number;
  /** Bỏ đoạn có điểm thấp hơn ngưỡng (mặc định 0.5) */
  minScore?: number;
  /** Câu hỏi có mã neo (err04, w320…) ⇒ chỉ giữ đoạn chứa mã đó (xem passesAnchorFilter). */
  requireAnchor?: boolean;
}

export function searchChunks(chunks: KnowledgeChunk[], query: string, opts: SearchOptions = {}): ScoredChunk[] {
  const k = opts.k ?? 5;
  const qTokens = [...new Set(tokenize(query))];
  if (chunks.length === 0 || qTokens.length === 0) return [];

  const docs = chunks.map((c) => tokenize(`${c.title} ${c.content}`));
  const avgLen = docs.reduce((s, d) => s + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);

  const k1 = 1.2;
  const b = 0.75;
  const N = docs.length;
  const code = opts.machineCode ? normalizeModelCode(opts.machineCode) : null;
  const anchors = opts.requireAnchor ? anchorTokens(query) : [];

  const scored: ScoredChunk[] = [];
  docs.forEach((tokens, i) => {
    const chunk = chunks[i]!;
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const q of qTokens) {
      const f = tf.get(q);
      if (!f) continue;
      const n = df.get(q) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * tokens.length) / avgLen)));
    }
    if (score <= 0) return;
    if (anchors.length > 0 && !anchors.some((a) => tf.has(a) || normalizeVi(`${chunk.title} ${chunk.content}`).includes(a))) return;
    if (code && chunk.machineCodes.length > 0) {
      if (chunk.machineCodes.includes(code)) score *= 1.5;
      else score *= 0.35;
    }
    score *= TRUST_WEIGHT[chunk.trust];
    scored.push({ chunk, score });
  });

  const min = opts.minScore ?? 0.5;
  return scored
    .filter((s) => s.score >= min)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, k);
}

/** Đoạn gửi kèm câu hỏi AI — giới hạn tổng ký tự để giữ tốc độ & chi phí. */
export function toSnippets(scored: ScoredChunk[], maxTotalChars = 6000, maxEach = 1400): KnowledgeSnippet[] {
  const out: KnowledgeSnippet[] = [];
  let total = 0;
  for (const { chunk } of scored) {
    const content = chunk.content.length > maxEach ? `${chunk.content.slice(0, maxEach)}…` : chunk.content;
    if (total + content.length > maxTotalChars && out.length > 0) break;
    total += content.length;
    out.push({ title: chunk.title, content, sourceUrl: chunk.sourceUrl, origin: chunk.origin, trust: chunk.trust });
  }
  return out;
}

export function snippetsToSources(snippets: KnowledgeSnippet[]): AiSource[] {
  return snippets.map((s) => ({ title: s.title, url: s.sourceUrl, origin: s.origin, trust: s.trust }));
}

export const TRUST_LABELS: Record<KnowledgeTrust, string> = {
  verified: "Đã xác nhận",
  "field-verified": "Thực tế hiện trường",
  reference: "Tham chiếu, chưa xác minh",
};
