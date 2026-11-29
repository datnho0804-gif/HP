/**
 * RAG nội bộ cho DeepSeek Agent — chạy 100% offline trên thiết bị (không thư viện ngoài).
 * Gộp 4 nguồn theo thứ tự tin cậy:
 *   0. Dữ liệu chuẩn Hợp Phát trong `src/data` (thông số model, bảng lỗi biến tần) — giữ nguyên cờ PENDING / [DISCREPANCY].
 *   1. Sổ tay tự học (`HopphatLearnedCasesDB`) — ca kỹ sư đã xác nhận.
 *   2. Bộ tri thức lõi `CORE_HOPPHAT_KB` + `extraKbDocs` (Kho tri thức trên máy, truyền từ ngoài vào).
 */
import { CORE_HOPPHAT_KB } from "@/data/deepseek-core-kb";
import { buildAgentGroundingContext } from "@/lib/ai/hopphat-agent";
import { LEARNED_CASE_CHUNK_PREFIX, listLearnedCases } from "@/lib/learned-cases-db";
import type { CopilotCitation, KnowledgeChunk, LearnedCase, LocalKbDocument } from "@/types/contracts";

export function normalizeVietnamese(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s./_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  const norm = normalizeVietnamese(text);
  if (!norm) return [];
  return norm.split(" ").filter((w) => w.length >= 2);
}

function scoreText(queryTokens: string[], rawQueryNorm: string, docText: string, modelCode?: string, modelCodeHint?: string): number {
  if (queryTokens.length === 0) return 0;
  const docNorm = normalizeVietnamese(docText);
  const docTokens = new Set(tokenize(docText));
  let score = 0;
  for (const token of queryTokens) {
    if (docTokens.has(token)) score += 2.0;
    else if (docNorm.includes(token)) score += 1.1;
  }
  // Thưởng cụm từ dài khớp nguyên văn
  if (rawQueryNorm.length >= 6 && docNorm.includes(rawQueryNorm)) score += 4.0;
  // Thưởng khớp model máy đang chọn (chỉ khi đã có điểm nội dung — tránh kéo tài liệu không liên quan)
  if (score > 0 && modelCodeHint && modelCode) {
    const hintNorm = normalizeVietnamese(modelCodeHint);
    const modelTokens = normalizeVietnamese(modelCode).split(/[\s,./_-]+/).filter(Boolean);
    if (hintNorm && modelTokens.some((t) => t === hintNorm || hintNorm.startsWith(t))) score += 3.5;
  }
  return score;
}

/** Kho tri thức trên máy (knowledgeChunks) → LocalKbDocument; bỏ bản nhân từ Sổ tay tự học để không trùng. */
export function knowledgeChunksToKbDocs(chunks: readonly KnowledgeChunk[]): LocalKbDocument[] {
  return chunks
    .filter((c) => !c.id.startsWith(LEARNED_CASE_CHUNK_PREFIX))
    .map((c) => ({
      id: `kc:${c.id}`,
      title: c.title,
      modelCode: c.machineCodes.length ? c.machineCodes.join(", ") : undefined,
      content: c.content,
      sourceLabel: c.trust === "reference" ? "Kho tri thức (tham chiếu chưa xác minh)" : "Kho tri thức trên máy",
    }));
}

export interface LocalRagResult {
  localContext: string;
  localCitations: CopilotCitation[];
  matchedCases: LearnedCase[];
  matchedDocs: LocalKbDocument[];
  /** Khối dữ liệu chuẩn từ src/data (rỗng nếu câu hỏi không nhắc model / mã lỗi) */
  groundTruth: string;
}

export async function retrieveLocalContext(
  query: string,
  options?: {
    modelCodeHint?: string;
    extraKbDocs?: readonly LocalKbDocument[];
    maxCases?: number;
    maxDocs?: number;
    maxChars?: number;
    /** Truyền sẵn danh sách ca (test / đã tải) — bỏ qua đọc IndexedDB */
    cases?: readonly LearnedCase[];
  },
): Promise<LocalRagResult> {
  const maxCases = options?.maxCases ?? 4;
  const maxDocs = options?.maxDocs ?? 5;
  const maxChars = options?.maxChars ?? 10000;
  const modelCodeHint = options?.modelCodeHint;
  const queryNorm = normalizeVietnamese(query);
  const queryTokens = tokenize(query);

  let allCases: readonly LearnedCase[] = options?.cases ?? [];
  if (!options?.cases) {
    try {
      allCases = await listLearnedCases();
    } catch {
      allCases = [];
    }
  }

  const matchedCases = allCases
    .map((c) => {
      const fullText = `${c.modelCode} ${c.subsystem} ${c.symptom} ${c.rootCause} ${c.verifiedFix} ${c.parameters ?? ""} ${c.tags.join(" ")}`;
      return { item: c, score: scoreText(queryTokens, queryNorm, fullText, c.modelCode, modelCodeHint) * 1.5 };
    })
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCases)
    .map((e) => e.item);

  const combinedKb = [...CORE_HOPPHAT_KB, ...(options?.extraKbDocs ?? [])];
  const matchedDocs = combinedKb
    .map((doc) => ({
      item: doc,
      score: scoreText(queryTokens, queryNorm, `${doc.title} ${doc.modelCode ?? ""} ${doc.subsystem ?? ""} ${doc.content}`, doc.modelCode, modelCodeHint),
    }))
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxDocs)
    .map((e) => e.item);

  let groundTruth = "";
  try {
    groundTruth = buildAgentGroundingContext(query, modelCodeHint);
  } catch {
    groundTruth = "";
  }

  const blocks: string[] = [];
  const citations: CopilotCitation[] = [];

  if (groundTruth) {
    blocks.push("### [NGUỒN 0 — DỮ LIỆU CHUẨN HỢP PHÁT TRONG APP]", groundTruth);
  }
  if (matchedCases.length > 0) {
    blocks.push("### [NGUỒN 1 — KINH NGHIỆM THỰC CHIẾN ĐÃ XÁC NHẬN]");
    for (const c of matchedCases) {
      blocks.push(
        `- Ca [${c.modelCode} | ${c.subsystem}]: Triệu chứng: ${c.symptom} | Nguyên nhân gốc: ${c.rootCause || "chưa ghi"} | Cách xử lý thành công: ${c.verifiedFix}${c.parameters ? ` | Thông số: ${c.parameters}` : ""}`,
      );
      citations.push({ type: "learned_case", title: `Ca đã học: ${c.modelCode} — ${c.symptom.slice(0, 60)}`, sourceId: c.id, snippet: c.verifiedFix.slice(0, 140) });
    }
  }
  if (matchedDocs.length > 0) {
    blocks.push("### [NGUỒN 2 — TÀI LIỆU KỸ THUẬT NỘI BỘ HỢP PHÁT]");
    for (const d of matchedDocs) {
      blocks.push(`- ${d.title} (${d.modelCode ?? "Chung"}${d.sourceLabel ? ` · ${d.sourceLabel}` : ""}): ${d.content}`);
      citations.push({ type: "local_kb", title: d.title, sourceId: d.id, snippet: d.content.slice(0, 140) });
    }
  }

  return {
    localContext: blocks.join("\n").slice(0, maxChars),
    localCitations: citations,
    matchedCases,
    matchedDocs,
    groundTruth,
  };
}
