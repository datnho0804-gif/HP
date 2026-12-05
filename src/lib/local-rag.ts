/**
 * RAG nội bộ cho DeepSeek Agent — chạy 100% offline trên thiết bị (không thư viện ngoài).
 * Gộp 4 nguồn theo thứ tự tin cậy:
 *   0. Dữ liệu chuẩn Hợp Phát trong `src/data` (thông số model, bảng lỗi biến tần) — giữ nguyên cờ PENDING / [DISCREPANCY].
 *   1. Sổ tay tự học (`HopphatLearnedCasesDB`) — ca kỹ sư đã xác nhận.
 *   2. Bộ tri thức lõi `CORE_HOPPHAT_KB` + `extraKbDocs` (Kho tri thức trên máy, truyền từ ngoài vào).
 */
import { CORE_HOPPHAT_KB } from "@/data/deepseek-core-kb";
import { buildAgentGroundingContext, extractMentionedModels } from "@/lib/ai/hopphat-agent";
import { isPoisonedLearnedCaseText, LEARNED_CASE_CHUNK_PREFIX, listLearnedCases } from "@/lib/learned-cases-db";
import type { CopilotCitation, KnowledgeChunk, LearnedCase, LocalKbDocument } from "@/types/contracts";

const VI_STOPWORDS = new Set(
  "la cua va cho khi co the nao gi bao nhieu duoc trong voi nhu mot cac nhung thi de tren duoi ra vao lai roi se da dang hay hoac neu ma vi bang tu den theo cung nen can phai lam sao bi khong ve toi giup xem dung huong dan cach xu ly giu anh em chi hoi".split(
    " ",
  ),
);

/** Từ miền rất phổ biến xuất hiện ở hầu hết tài liệu — chỉ dùng làm trọng số phụ, không tự kích hoạt kết quả lạc đề. */
const GENERIC_DOMAIN_TOKENS = new Set(
  "may hat dieu tach mau chinh hieu chuan loi thong so ky thuat van hanh kiem tra cai dat bao tri".split(" "),
);

export function normalizeVietnamese(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s./_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  const norm = normalizeVietnamese(text);
  if (!norm) return [];
  return [...new Set(norm.split(" ").filter((w) => w.length >= 2 && !VI_STOPWORDS.has(w)))];
}

function isGenericModelLabel(modelCode?: string): boolean {
  if (!modelCode) return true;
  const n = normalizeVietnamese(modelCode);
  return !n || n === "chung" || n === "all" || n === "tat ca" || n.includes("chung");
}

function modelsOverlap(docModel: string, targetModels: readonly string[]): boolean {
  const docTokens = normalizeVietnamese(docModel).split(/[\s,./_-]+/).filter(Boolean);
  for (const target of targetModels) {
    const tNorm = normalizeVietnamese(target);
    if (!tNorm) continue;
    const tParts = tNorm.split(/[\s,./_-]+/).filter(Boolean);
    if (
      docTokens.some(
        (dt) =>
          dt === tNorm ||
          tParts.includes(dt) ||
          (dt.length >= 3 && tNorm.startsWith(dt)) ||
          (tNorm.length >= 3 && dt.startsWith(tNorm)),
      )
    ) {
      return true;
    }
  }
  return false;
}

function scoreText(
  queryTokens: string[],
  rawQueryNorm: string,
  docText: string,
  docModelCode?: string,
  targetModels: readonly string[] = [],
): number {
  if (queryTokens.length === 0) return 0;
  const docNorm = normalizeVietnamese(docText);
  const docTokens = new Set(tokenize(docText));
  let score = 0;
  let specificHits = 0;
  let hasHighSignalHit = false;
  const specificQueryTokens = queryTokens.filter((t) => !GENERIC_DOMAIN_TOKENS.has(t));
  const queryHasSpecific = specificQueryTokens.length > 0;

  for (const token of queryTokens) {
    const isGeneric = GENERIC_DOMAIN_TOKENS.has(token);
    const isHighSignal = /\d/.test(token) || token.length >= 6 || token.includes("-") || token.includes("_");
    if (docTokens.has(token)) {
      score += isGeneric ? 0.35 : 2.2;
      if (!isGeneric) {
        specificHits += 1;
        if (isHighSignal) hasHighSignalHit = true;
      }
    } else if (token.length >= 3 && docNorm.includes(token)) {
      score += isGeneric ? 0.15 : 1.1;
      if (!isGeneric) {
        specificHits += 1;
        if (isHighSignal) hasHighSignalHit = true;
      }
    }
  }

  // Nếu câu hỏi có từ khóa chuyên môn cụ thể mà tài liệu không khớp nổi 1 từ cụ thể nào ⇒ loại (chống trả lời lạc đề)
  if (queryHasSpecific && specificHits === 0) return 0;

  // Chống khớp nhầm 1 từ đồng âm không dấu (vd. "thời tiết" trùng "thổi bụi") trên câu nhiều từ
  if (specificQueryTokens.length >= 3 && specificHits === 1 && !hasHighSignalHit) return 0;

  // Thưởng cụm từ dài khớp nguyên văn (chỉ khi đã khớp nội dung chuyên môn)
  if (rawQueryNorm.length >= 8 && docNorm.includes(rawQueryNorm)) score += 3.5;

  // Đối chiếu model máy: thưởng khớp model, phạt nặng nếu tài liệu chỉ dành cho model KHÁC (VD: hỏi RC7 không kéo ca P-LQL5)
  if (targetModels.length > 0 && !isGenericModelLabel(docModelCode)) {
    if (modelsOverlap(docModelCode!, targetModels)) {
      score += 3.5;
    } else {
      // Khác model máy cụ thể ⇒ chỉ giữ nếu triệu chứng kỹ thuật khớp cực mạnh (≥ 2 từ khóa đặc trưng)
      if (specificHits < 2 || score < 4.2) return 0;
      score *= 0.35;
    }
  }

  // Ngưỡng tối thiểu để loại khớp mờ nhạt
  const minThreshold = queryHasSpecific ? 1.5 : 0.8;
  return score >= minThreshold ? score : 0;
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
  const maxDocs = options?.maxDocs ?? 4;
  const maxChars = options?.maxChars ?? 10000;
  const modelCodeHint = options?.modelCodeHint;
  const queryNorm = normalizeVietnamese(query);
  const queryTokens = tokenize(query);
  const mentionedModels = extractMentionedModels(query);
  const targetModels =
    mentionedModels.length > 0
      ? mentionedModels
      : modelCodeHint && !isGenericModelLabel(modelCodeHint)
        ? [modelCodeHint]
        : [];

  let allCases: readonly LearnedCase[] = options?.cases ?? [];
  if (!options?.cases) {
    try {
      allCases = await listLearnedCases();
    } catch {
      allCases = [];
    }
  }
  // Loại bỏ hoàn toàn các ca bị lưu nhầm thông báo Chế độ Offline / lỗi kết nối
  const cleanCases = allCases.filter((c) => !isPoisonedLearnedCaseText(c.verifiedFix));

  const matchedCases = cleanCases
    .map((c) => {
      const fullText = `${c.modelCode} ${c.subsystem} ${c.symptom} ${c.rootCause} ${c.verifiedFix} ${c.parameters ?? ""} ${c.tags.join(" ")}`;
      return { item: c, score: scoreText(queryTokens, queryNorm, fullText, c.modelCode, targetModels) * 1.5 };
    })
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCases)
    .map((e) => e.item);

  const combinedKb = [...CORE_HOPPHAT_KB, ...(options?.extraKbDocs ?? [])];
  const matchedDocs = combinedKb
    .map((doc) => ({
      item: doc,
      score: scoreText(queryTokens, queryNorm, `${doc.title} ${doc.modelCode ?? ""} ${doc.subsystem ?? ""} ${doc.content}`, doc.modelCode, targetModels),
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
