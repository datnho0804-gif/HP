import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { buildHmiLabelHints } from "@/lib/ai/knowledge";
import { VISION_INSTRUCTIONS } from "@/lib/ai/prompts";
import { FALLBACK_BETA, getAiModel, getAnthropic, isAiConfigured, mapAnthropicError, toUsage } from "@/lib/ai/anthropic";
import { TASK_PROMPTS, VisionAnalysisSchema, enrichVision } from "@/lib/ai/vision";
import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";
import type { VisionResponse } from "@/types/contracts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Giới hạn ảnh của API là 5 MB/ảnh (sau giải mã). Body JSON base64 ≈ 4/3 kích thước ảnh. */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_BODY = 7 * 1024 * 1024 + 64 * 1024;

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

const VisionRequestSchema = z.object({
  imageBase64: z.string().min(16),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
  task: z.enum(["auto", "hmi-screen", "nameplate", "alarm", "product-sample"]).optional(),
  hint: z
    .object({
      modelCode: z.string().max(64).optional(),
      hmiSystem: z.enum(["windows", "linux"]).optional(),
      note: z.string().max(1000).optional(),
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
  const parsed = VisionRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return apiError(req, 400, "BAD_REQUEST", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const { mediaType, task = "auto", hint, providerConfig } = parsed.data;
  // Chấp nhận cả chuỗi có tiền tố data URL.
  const imageBase64 = parsed.data.imageBase64.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
    return apiError(req, 400, "BAD_REQUEST", "imageBase64 không phải base64 hợp lệ.");
  }
  if (Math.floor((imageBase64.length * 3) / 4) > MAX_IMAGE_BYTES) {
    return apiError(req, 413, "PAYLOAD_TOO_LARGE", "Ảnh vượt 5 MB — nén/thu nhỏ ảnh trước khi gửi.");
  }

  // Nếu người dùng tự gắn API Key của bất kỳ hãng AI nào trong app → chạy qua Universal Adapter
  if (providerConfig?.enabled) {
    const { callUniversalVision } = await import("@/lib/ai/providers");
    const universalRes = await callUniversalVision({ imageBase64, mediaType, task, hint }, providerConfig);
    const status = universalRes.ok ? 200 : universalRes.error === "RATE_LIMITED" ? 429 : universalRes.error === "BAD_REQUEST" ? 400 : 502;
    return json(req, universalRes, status);
  }

  if (!isAiConfigured()) {
    const { getServerFallbackAiConfig } = await import("@/lib/ai/server-env-provider");
    const serverFallback = getServerFallbackAiConfig({ requireVision: true });
    if (serverFallback) {
      const { callUniversalVision } = await import("@/lib/ai/providers");
      const universalRes = await callUniversalVision({ imageBase64, mediaType, task, hint }, serverFallback);
      const status = universalRes.ok ? 200 : universalRes.error === "RATE_LIMITED" ? 429 : universalRes.error === "BAD_REQUEST" ? 400 : 502;
      return json(req, universalRes, status);
    }
    const { runLocalVisionFallback } = await import("@/lib/ai/local-rule-engine");
    return json(req, runLocalVisionFallback({ imageBase64, mediaType, task, hint }));
  }

  const hintLines: string[] = [];
  if (hint?.modelCode) hintLines.push(`Mã máy theo kỹ sư: ${hint.modelCode}`);
  if (hint?.hmiSystem) hintLines.push(`Hệ HMI theo kỹ sư: ${hint.hmiSystem}`);
  if (hint?.note) hintLines.push(`Ghi chú: ${hint.note}`);
  const taskText = [TASK_PROMPTS[task], ...hintLines].join("\n");

  try {
    const response = await getAnthropic().beta.messages.parse({
      model: getAiModel(),
      max_tokens: 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(VisionAnalysisSchema) },
      system: [
        {
          type: "text",
          text: VISION_INSTRUCTIONS.replace("{{HMI_LABEL_HINTS}}", buildHmiLabelHints()),
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
            { type: "text", text: taskText },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return apiError(req, 422, "REFUSED", response.stop_details?.explanation ?? "AI từ chối phân tích ảnh này.");
    }
    const analysis = response.parsed_output;
    if (!analysis) {
      return apiError(
        req,
        502,
        "UPSTREAM_ERROR",
        response.stop_reason === "max_tokens" ? "Kết quả AI bị cắt ngắn — thử lại." : "AI không trả về dữ liệu đúng cấu trúc.",
      );
    }

    const result: VisionResponse = {
      ok: true,
      analysis,
      enrichment: enrichVision(analysis, hint),
      model: response.model,
      usage: toUsage(response.usage),
    };
    return json(req, result);
  } catch (err) {
    const mapped = mapAnthropicError(err);
    return apiError(req, mapped.status, mapped.error, mapped.message);
  }
}
