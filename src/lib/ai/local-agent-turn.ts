/**
 * Một lượt trả lời của Hopphat AI Agent nội bộ (offline, < 15 ms) + ghép tài liệu Kho tri thức trên máy
 * + ghi nhận tương tác để tự học. Dùng cho chế độ "Nhanh · Nội bộ" của khung chat Hỏi đáp.
 */
import type { ChatTurn, CopilotCitation } from "@/types/contracts";
import { inferHmiSystem } from "@/data";
import { runHopphatAgent } from "./hopphat-agent";

export interface LocalAgentTurnResult {
  answer: string;
  model: string;
  latencyMs: number;
  toolsUsed: { tool: string; label: string }[];
  followUps: string[];
  citations: CopilotCitation[];
  detectedModel: string | null;
  interactionId?: string;
}

export async function runLocalAgentTurn(question: string, history: ChatTurn[], modelCode: string): Promise<LocalAgentTurnResult> {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const hmiSystem = inferHmiSystem(modelCode) === "linux" ? "linux" : "windows";
  const localRes = runHopphatAgent({ question, history, context: { modelCode, hmiSystem } });
  const machine = localRes.detectedModels[0] ?? modelCode;
  const isHonestGuardOnly = localRes.toolsUsed.length > 0 && localRes.toolsUsed.every((t) => t.tool === "honest_guard");

  let answer = localRes.answer;
  let sources = localRes.sources ?? [];
  let interactionId: string | undefined;
  try {
    const { getDb } = await import("@/lib/db");
    const { retrieveForQuestion } = await import("@/lib/knowledge/store");
    const { recordInteraction } = await import("@/lib/knowledge/learning");
    const db = getDb();
    if (!isHonestGuardOnly) {
      const rag = await retrieveForQuestion(db, question, { machineCode: machine, k: 3, minScore: 1.8, requireAnchor: true });
      if (rag.snippets.length > 0) {
        answer = [
          answer,
          "",
          "---",
          `**Tài liệu tự động đã nạp trong máy (${rag.snippets.length} đoạn):**`,
          ...rag.snippets.map((s) => `- **${s.title}:** ${s.content.slice(0, 220).replace(/\n+/g, " ")}${s.content.length > 220 ? "…" : ""}`),
        ].join("\n");
        sources = [...sources, ...rag.sources];
      }
    }
    const rec = await recordInteraction(db, { kind: "copilot", question, answer, machineCode: machine, sources, model: localRes.model });
    interactionId = rec.id;
  } catch {
    // Không chặn câu trả lời khi IndexedDB lỗi
  }

  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    answer,
    model: "Hopphat AI Agent (nội bộ)",
    latencyMs: Math.max(1, Math.round(now - t0)),
    toolsUsed: localRes.toolsUsed,
    followUps: localRes.suggestedFollowUps ?? [],
    citations: sources.map((s) => ({ type: s.url ? "web" : "local_kb", title: s.title, ...(s.url ? { url: s.url } : {}) })),
    detectedModel: localRes.detectedModels[0] ?? null,
    interactionId,
  };
}
