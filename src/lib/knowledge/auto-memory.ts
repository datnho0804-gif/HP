/**
 * BỘ NHỚ TRI THỨC TỰ ĐỘNG (Auto-Memory Distillation & Persistent Storage).
 *
 * Tự động chưng cất & lưu bền vững vào IndexedDB (`db.knowledgeChunks`):
 *  1. Kết quả nghiên cứu tài liệu / học thuật từ vòng lặp AI liên tục (`ai-research:<topicId>:<idx>`)
 *  2. Tri thức rút ra từ các lượt hỏi đáp AI Cloud có chiều sâu (`ai-memory:<hash>:0`)
 *
 * Mọi đoạn tri thức tự động đều gắn `trust: "reference"` ("Tham chiếu, chưa xác minh")
 * để KHÔNG BAO GIỜ ghi đè thông số chuẩn Hợp Phát (`verified`) hoặc sửa lỗi hiện trường (`field-verified`).
 */
import type { AiSource, KnowledgeChunk } from "@/types/contracts";
import { extractMentionedModels } from "@/lib/ai/hopphat-agent";
import { nowIso, type TechOpsDB } from "@/lib/db";
import { chunkText } from "@/lib/knowledge/chunk";
import { replaceSourceChunks, upsertChunks, type UpsertResult } from "@/lib/knowledge/store";

function fnv1aHash(text: string): string {
  let h = 2166136261;
  const s = text.trim().toLowerCase();
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a-${(h >>> 0).toString(16).padStart(8, "0")}`;
}

function stripSourcesBlock(answer: string): string {
  const idx = answer.lastIndexOf("\n\nNguồn tham khảo:");
  return (idx > 0 ? answer.slice(0, idx) : answer).trim();
}

export type ResearchCategory = "tai-lieu-may" | "hoc-thuat" | "suy-luan-tinh-toan";

const CATEGORY_PREFIX: Record<ResearchCategory, string> = {
  "tai-lieu-may": "[Tài liệu máy]",
  "hoc-thuat": "[Học thuật]",
  "suy-luan-tinh-toan": "[Suy luận & Tính toán]",
};

export interface MemorizeResearchInput {
  topicId: string;
  title: string;
  category: ResearchCategory;
  machineCodes?: string[];
  content: string;
  sources?: AiSource[];
  model?: string;
}

/**
 * Lưu kết quả nghiên cứu tài liệu / học thuật của AI vào kho tri thức offline (`db.knowledgeChunks`).
 */
export async function memorizeResearchTopic(
  db: TechOpsDB,
  input: MemorizeResearchInput,
): Promise<{ chunksSaved: number; firstUrl: string | null }> {
  const cleanBody = stripSourcesBlock(input.content);
  if (cleanBody.length < 60) return { chunksSaved: 0, firstUrl: null };

  const now = nowIso();
  const detected = extractMentionedModels(`${input.title} ${cleanBody}`);
  const machineCodes = Array.from(
    new Set([...(input.machineCodes ?? []).map((m) => m.toUpperCase()), ...detected.map((m) => m.toUpperCase())]),
  );
  const firstUrl = input.sources?.find((s) => Boolean(s.url))?.url ?? null;
  const sourceNote =
    input.sources && input.sources.length > 0
      ? `\n\nNguồn tra cứu (${input.model ?? "AI"}): ${input.sources
          .slice(0, 4)
          .map((s) => (s.url ? `${s.title} (${s.url})` : s.title))
          .join(" · ")}`
      : input.model
        ? `\n\nTổng hợp tự động bởi ${input.model} (tham chiếu học thuật/kỹ thuật).`
        : "";

  const parts = chunkText(`${cleanBody}${sourceNote}`, 1200);
  const idPrefix = `ai-research:${input.topicId}`;
  const chunks: KnowledgeChunk[] = parts.map((part, idx) => ({
    id: `${idPrefix}:${idx}`,
    hash: fnv1aHash(`${input.topicId}|${part}`),
    title: `${CATEGORY_PREFIX[input.category]} ${input.title}${parts.length > 1 ? ` (Phần ${idx + 1})` : ""}`,
    content: part,
    sourceUrl: firstUrl,
    origin: "web-harvest",
    trust: "reference",
    machineCodes,
    fetchedAt: now,
    updatedAt: now,
  }));

  await replaceSourceChunks(db, idPrefix, chunks);
  return { chunksSaved: chunks.length, firstUrl };
}

export interface MemorizeAnswerInput {
  question: string;
  answer: string;
  machineCode?: string | null;
  sources?: AiSource[];
  model?: string;
}

/**
 * Tự động ghi nhớ câu trả lời chất lượng từ Cloud AI vào kho tri thức dài hạn (`ai-memory:*`).
 * Bỏ qua câu trả lời quá ngắn hoặc thông báo lỗi.
 */
export async function memorizeAiAnswer(
  db: TechOpsDB,
  input: MemorizeAnswerInput,
): Promise<UpsertResult> {
  const cleanAnswer = stripSourcesBlock(input.answer);
  const cleanQuestion = input.question.trim();

  if (cleanQuestion.length < 8 || cleanAnswer.length < 140) {
    return { inserted: 0, updated: 0, skipped: 1 };
  }
  if (/không kết nối được|api key không hợp lệ|lỗi máy chủ ai/i.test(cleanAnswer)) {
    return { inserted: 0, updated: 0, skipped: 1 };
  }

  const now = nowIso();
  const detected = extractMentionedModels(`${cleanQuestion} ${cleanAnswer}`);
  const machineCodes = Array.from(
    new Set([
      ...(input.machineCode ? [input.machineCode.trim().toUpperCase()] : []),
      ...detected.map((m) => m.toUpperCase()),
    ]),
  );
  const firstUrl = input.sources?.find((s) => Boolean(s.url))?.url ?? null;
  const excerpt = cleanAnswer.length > 1500 ? `${cleanAnswer.slice(0, 1500)}…` : cleanAnswer;
  const body = `Hỏi: ${cleanQuestion}\n\nTổng hợp & suy luận (${input.model ?? "AI Cloud"}):\n${excerpt}`;
  const hash = fnv1aHash(`${cleanQuestion}|${excerpt}`);

  const chunk: KnowledgeChunk = {
    id: `ai-memory:${hash}`,
    hash,
    title: `[Ghi nhớ AI] ${cleanQuestion.length > 88 ? `${cleanQuestion.slice(0, 88)}…` : cleanQuestion}`,
    content: body,
    sourceUrl: firstUrl,
    origin: "web-harvest",
    trust: "reference",
    machineCodes,
    fetchedAt: now,
    updatedAt: now,
  };

  return upsertChunks(db, [chunk]);
}

export async function listAiMemories(db: TechOpsDB, limit = 25): Promise<KnowledgeChunk[]> {
  const all = await db.knowledgeChunks.orderBy("updatedAt").reverse().toArray();
  return all.filter((c) => c.id.startsWith("ai-research:") || c.id.startsWith("ai-memory:")).slice(0, limit);
}

export async function getAiMemoryStats(
  db: TechOpsDB,
  limit = 40,
): Promise<{ total: number; researchedTopicIds: string[]; recent: KnowledgeChunk[] }> {
  const all = await db.knowledgeChunks.orderBy("updatedAt").reverse().toArray();
  const memories = all.filter((c) => c.id.startsWith("ai-research:") || c.id.startsWith("ai-memory:"));
  const topicIds = Array.from(
    new Set(
      memories
        .filter((m) => m.id.startsWith("ai-research:"))
        .map((m) => m.id.split(":")[1] ?? "")
        .filter(Boolean),
    ),
  );
  return {
    total: memories.length,
    researchedTopicIds: topicIds,
    recent: memories.slice(0, limit),
  };
}

export async function deleteMemoryChunk(db: TechOpsDB, id: string): Promise<void> {
  await db.knowledgeChunks.delete(id);
}
