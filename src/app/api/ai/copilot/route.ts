import { z } from "zod";
import type { BetaContentBlockParam, BetaMessageParam, BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { normalizeModelCode } from "@/data";
import { FALLBACK_BETA, getAiModel, getAnthropic, isAiConfigured, mapAnthropicError } from "@/lib/ai/anthropic";
import { collectSourceUrls } from "@/lib/ai/harvest";
import { isDeepSeekPayload } from "@/lib/ai/deepseek-server";
import { buildKnowledgeBase } from "@/lib/ai/knowledge";
import { COPILOT_INSTRUCTIONS } from "@/lib/ai/prompts";
import { appendSourcesSection, buildKnowledgeBlock, dedupeSources, liveWebSources, mergeSnippets, snippetSources, withLocalKnowledge } from "@/lib/ai/rag";
import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";
import { isSupabaseConfigured } from "@/lib/api/supabase-server";
import { searchChunks, toSnippets } from "@/lib/knowledge/retrieve";
import { listServerChunks } from "@/lib/knowledge/server-store";
import type { CopilotResponse, KnowledgeSnippet } from "@/types/contracts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BODY = 256 * 1024;
/** DeepSeek Agent gửi kèm lịch sử suy luận + ảnh data URL ⇒ cho phép body lớn hơn (Vercel giới hạn 4,5 MB). */
const MAX_DEEPSEEK_BODY = 4 * 1024 * 1024;
const MAX_CONTINUATIONS = 3;

const ProviderConfigSchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(["auto", "gemini", "vertex", "openai", "anthropic", "openrouter", "deepseek", "groq", "xai", "mistral", "perplexity", "ollama", "custom"]),
    apiKey: z.string().max(512).default(""),
    model: z.string().max(200).default(""),
    baseUrl: z.string().max(512).default(""),
  })
  .optional();

const SnippetSchema = z.object({
  title: z.string().max(300),
  content: z.string().max(4000),
  sourceUrl: z.string().max(2000).nullable(),
  origin: z.enum(["web-harvest", "field-case", "calibration", "engineer-correction", "manual-import"]),
  trust: z.enum(["verified", "field-verified", "reference"]),
});

const CopilotRequestSchema = z.object({
  question: z.string().trim().min(1).max(8000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(16000) }))
    .max(20)
    .optional(),
  context: z
    .object({
      modelCode: z.string().max(64).optional(),
      hmiSystem: z.enum(["windows", "linux"]).optional(),
      passportSummary: z.string().max(4000).optional(),
      screen: z.string().max(200).optional(),
    })
    .optional(),
  providerConfig: ProviderConfigSchema,
  knowledge: z.array(SnippetSchema).max(8).optional(),
  webSearch: z.boolean().optional(),
  mode: z.enum(["fast", "deep"]).optional(),
});

export function OPTIONS(req: Request) {
  return preflight(req);
}

/** Bổ sung tri thức từ kho máy chủ (nếu có Supabase) — để thiết bị chưa đồng bộ vẫn được hưởng tài liệu mới. */
async function serverSnippets(question: string, modelCode: string | null): Promise<KnowledgeSnippet[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const pool = await listServerChunks({ machineCode: modelCode, limit: 300 });
    const general = modelCode ? await listServerChunks({ limit: 300 }) : [];
    const scored = searchChunks([...pool, ...general.filter((g) => !pool.some((p) => p.id === g.id))], question, { machineCode: modelCode, k: 4 });
    return toSnippets(scored, 4000);
  } catch {
    return [];
  }
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;

  const body = await readJsonBody(req, MAX_DEEPSEEK_BODY);
  if (!body.ok) return body.response;

  // DeepSeek V4.1-Flash Agent (thinking + web tools, stream SSE) — payload có `engine: "deepseek"`.
  if (isDeepSeekPayload(body.data)) {
    const { handleDeepSeekAgent } = await import("@/lib/ai/deepseek-server");
    return handleDeepSeekAgent(req, body.data);
  }
  if (body.bytes > MAX_BODY) {
    return apiError(req, 413, "PAYLOAD_TOO_LARGE", `Dữ liệu vượt ${Math.round(MAX_BODY / 1024)} KB.`);
  }

  const parsed = CopilotRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return apiError(req, 400, "BAD_REQUEST", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const { question, history = [], context, providerConfig, webSearch = false, mode = "fast" } = parsed.data;
  const modelCode = context?.modelCode ? normalizeModelCode(context.modelCode) : null;
  const knowledge = mergeSnippets(parsed.data.knowledge ?? [], await serverSnippets(question, modelCode));

  // API riêng của người dùng (BYOK, mọi hãng) → bộ chuyển đổi đa hãng, kèm tri thức truy xuất + webSearch + mode
  if (providerConfig?.enabled) {
    const { callUniversalCopilot } = await import("@/lib/ai/providers");
    const universalRes = await callUniversalCopilot(
      { question, history, context, knowledge, webSearch, mode },
      providerConfig,
    );
    const status = universalRes.ok ? 200 : universalRes.error === "RATE_LIMITED" ? 429 : universalRes.error === "BAD_REQUEST" ? 400 : 502;
    return json(req, universalRes, status);
  }

  if (!isAiConfigured()) {
    const { getServerFallbackAiConfig } = await import("@/lib/ai/server-env-provider");
    const serverFallback = getServerFallbackAiConfig();
    if (serverFallback) {
      const { callUniversalCopilot } = await import("@/lib/ai/providers");
      const universalRes = await callUniversalCopilot(
        { question, history, context, knowledge, webSearch, mode },
        serverFallback,
      );
      const status = universalRes.ok ? 200 : universalRes.error === "RATE_LIMITED" ? 429 : universalRes.error === "BAD_REQUEST" ? 400 : 502;
      return json(req, universalRes, status);
    }
    const { runLocalCopilotFallback } = await import("@/lib/ai/local-rule-engine");
    return json(req, withLocalKnowledge(runLocalCopilotFallback({ question, history, context }), knowledge));
  }

  // Ngữ cảnh thay đổi theo request đặt trong lượt user (sau prefix cache của system).
  const ctxLines: string[] = [];
  if (context?.modelCode) ctxLines.push(`Mã máy: ${context.modelCode}`);
  if (context?.hmiSystem) ctxLines.push(`Hệ HMI: ${context.hmiSystem}`);
  if (context?.screen) ctxLines.push(`Đang ở màn hình/menu: ${context.screen}`);
  if (context?.passportSummary) ctxLines.push(`Passport/hiện trường: ${context.passportSummary}`);
  const ctx = ctxLines.length ? `<ngu_canh_hien_truong>\n${ctxLines.join("\n")}\n</ngu_canh_hien_truong>\n\n` : "";
  const userText = `${ctx}${buildKnowledgeBlock(knowledge)}${question}`;

  const turns = history.filter((t, i) => !(i === 0 && t.role === "assistant"));
  const messages: BetaMessageParam[] = [...turns.map((t) => ({ role: t.role, content: t.content })), { role: "user", content: userText }];
  const tools: BetaToolUnion[] | undefined = webSearch
    ? [
        { type: "web_search_20260209", name: "web_search", max_uses: 3 },
        { type: "web_fetch_20260209", name: "web_fetch", max_uses: 2 },
      ]
    : undefined;

  try {
    const client = getAnthropic();
    const textParts: string[] = [];
    const webUrls = new Map<string, string>();
    let usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 };
    let model = getAiModel();
    let stopReason: string | null = null;

    for (let turn = 0; turn <= MAX_CONTINUATIONS; turn++) {
      const response = await client.beta.messages.create({
        model: getAiModel(),
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        output_config: { effort: mode === "deep" ? "high" : "low" },
        system: [
          { type: "text", text: COPILOT_INSTRUCTIONS },
          { type: "text", text: buildKnowledgeBase(), cache_control: { type: "ephemeral" } },
        ],
        ...(tools ? { tools } : {}),
        messages,
      });

      if (response.stop_reason === "refusal") {
        return apiError(req, 422, "REFUSED", response.stop_details?.explanation ?? "AI từ chối trả lời yêu cầu này.");
      }
      model = response.model;
      stopReason = response.stop_reason;
      usage = {
        inputTokens: usage.inputTokens + response.usage.input_tokens,
        outputTokens: usage.outputTokens + response.usage.output_tokens,
        cacheReadTokens: usage.cacheReadTokens + (response.usage.cache_read_input_tokens ?? 0),
      };
      for (const [u, t] of collectSourceUrls(response.content)) webUrls.set(u, t);
      for (const b of response.content) if (b.type === "text") textParts.push(b.text);

      if (response.stop_reason !== "pause_turn") break;
      // Server tool (web search) chạm giới hạn vòng lặp ⇒ gửi lại để máy chủ tiếp tục, không thêm lượt user.
      messages.push({ role: "assistant", content: response.content as unknown as BetaContentBlockParam[] });
    }

    const sources = dedupeSources([...snippetSources(knowledge), ...liveWebSources(webUrls)]);
    const result: CopilotResponse = {
      ok: true,
      answer: appendSourcesSection(textParts.join("").trim(), sources),
      model,
      stopReason,
      usage,
      sources,
    };
    return json(req, result);
  } catch (err) {
    const mapped = mapAnthropicError(err);
    return apiError(req, mapped.status, mapped.error, mapped.message);
  }
}
