import { z } from "zod";
import { testUniversalAiConnection } from "@/lib/ai/providers";
import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TestSchema = z.object({
  enabled: z.boolean().default(true),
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

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;

  const body = await readJsonBody(req, 32 * 1024);
  if (!body.ok) return body.response;

  const parsed = TestSchema.safeParse(body.data);
  if (!parsed.success) {
    return apiError(
      req,
      400,
      "BAD_REQUEST",
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  }

  const result = await testUniversalAiConnection(parsed.data);
  return json(req, result, 200);
}
