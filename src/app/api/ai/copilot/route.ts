import { z } from "zod";
import { buildKnowledgeBase } from "@/lib/ai/knowledge";
import { COPILOT_INSTRUCTIONS } from "@/lib/ai/prompts";
import { FALLBACK_BETA, getAiModel, getAnthropic, isAiConfigured, mapAnthropicError, toUsage } from "@/lib/ai/anthropic";
import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";
import type { CopilotResponse } from "@/types/contracts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BODY = 256 * 1024;

const ProviderConfigSchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum([
      "auto",
      "gemini",
      "vertex",
      "openai",
      "anthropic",
      "openrouter",
      "deepseek",
      "groq",
      "xai",
      "mistral",
      "perplexity",
      "ollama",
      "custom",
    ]),
    apiKey: z.string().max(512).default(""),
    model: z.string().max(200).default(""),
    baseUrl: z.string().max(512).default(""),
  })
  .optional();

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
});

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;

  const body = await readJsonBody(req, MAX_BODY);
  if (!body.ok) return body.response;
  const parsed = CopilotRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return apiError(req, 400, "BAD_REQUEST", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const { question, history = [], context, providerConfig } = parsed.data;

  // Nếu người dùng tự gắn API Key của bất kỳ hãng AI nào trong app → chạy qua Universal Adapter (tránh lỗi CORS trên Web)
  if (providerConfig?.enabled) {
    const { callUniversalCopilot } = await import("@/lib/ai/providers");
    const universalRes = await callUniversalCopilot({ question, history, context }, providerConfig);
    return json(req, universalRes, universalRes.ok ? 200 : 502);
  }

  if (!isAiConfigured()) {
    const { runLocalCopilotFallback } = await import("@/lib/ai/local-rule-engine");
    return json(req, runLocalCopilotFallback({ question, history, context }));
  }

  // Ngữ cảnh thay đổi theo request đặt trong lượt user (sau prefix cache).
  const ctxLines: string[] = [];
  if (context?.modelCode) ctxLines.push(`Mã máy: ${context.modelCode}`);
  if (context?.hmiSystem) ctxLines.push(`Hệ HMI: ${context.hmiSystem}`);
  if (context?.screen) ctxLines.push(`Đang ở màn hình/menu: ${context.screen}`);
  if (context?.passportSummary) ctxLines.push(`Passport/hiện trường: ${context.passportSummary}`);
  const userText = ctxLines.length ? `<ngu_canh_hien_truong>\n${ctxLines.join("\n")}\n</ngu_canh_hien_truong>\n\n${question}` : question;

  const turns = history.filter((t, i) => !(i === 0 && t.role === "assistant"));

  try {
    const response = await getAnthropic().beta.messages.create({
      model: getAiModel(),
      max_tokens: 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: [
        { type: "text", text: COPILOT_INSTRUCTIONS },
        { type: "text", text: buildKnowledgeBase(), cache_control: { type: "ephemeral" } },
      ],
      messages: [...turns.map((t) => ({ role: t.role, content: t.content })), { role: "user", content: userText }],
    });

    if (response.stop_reason === "refusal") {
      return apiError(req, 422, "REFUSED", response.stop_details?.explanation ?? "AI từ chối trả lời yêu cầu này.");
    }
    const answer = response.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n")
      .trim();

    const result: CopilotResponse = {
      ok: true,
      answer,
      model: response.model,
      stopReason: response.stop_reason,
      usage: toUsage(response.usage),
    };
    return json(req, result);
  } catch (err) {
    const mapped = mapAnthropicError(err);
    return apiError(req, mapped.status, mapped.error, mapped.message);
  }
}
