import { z } from "zod";
import { callAiResearchCompletion } from "@/lib/ai/providers";
import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BODY = 128 * 1024;

const ProviderConfigSchema = z.object({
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
});

const ResearchRequestSchema = z.object({
  prompt: z.string().trim().min(4).max(6000),
  webSearch: z.boolean().optional().default(true),
  deep: z.boolean().optional().default(true),
  providerConfig: ProviderConfigSchema.optional(),
});

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;

  const body = await readJsonBody(req, MAX_BODY);
  if (!body.ok) return body.response;

  const parsed = ResearchRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return apiError(
      req,
      400,
      "BAD_REQUEST",
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  }

  const { prompt, webSearch, deep, providerConfig } = parsed.data;
  let effectiveConfig = providerConfig?.enabled ? providerConfig : null;
  if (!effectiveConfig) {
    const { getServerFallbackAiConfig } = await import("@/lib/ai/server-env-provider");
    effectiveConfig = getServerFallbackAiConfig();
  }
  if (!effectiveConfig && process.env.ANTHROPIC_API_KEY?.trim()) {
    const { getAiModel } = await import("@/lib/ai/anthropic");
    effectiveConfig = {
      enabled: true,
      provider: "anthropic",
      apiKey: process.env.ANTHROPIC_API_KEY.trim(),
      model: getAiModel(),
      baseUrl: "",
    };
  }
  if (!effectiveConfig) {
    return apiError(req, 400, "AI_NOT_CONFIGURED", "Chưa bật API AI tích hợp cho nghiên cứu nền.");
  }

  const out = await callAiResearchCompletion(prompt, effectiveConfig, { webSearch, deep });
  if (!out.ok) {
    return apiError(req, out.status === 429 ? 429 : 502, out.status === 429 ? "RATE_LIMITED" : "UPSTREAM_ERROR", out.message);
  }
  return json(req, out, 200);
}
