/** Xử lý phía máy chủ cho DeepSeek Agent: /api/ai/copilot (engine "deepseek") và /api/ai/extract-case. */
import { z } from "zod";
import { apiError, corsHeaders, json } from "@/lib/api/http";
import type { CopilotRequestPayload, CopilotStreamEvent } from "@/types/contracts";
import { buildDeepSeekChatBody, buildExtractCaseBody, parseCaseDraft, pumpDeepSeekStream, resolveDeepSeekGateway } from "./deepseek-agent";

/** Ảnh data URL ≤ ~3 MB; tổng body do route giới hạn. */
const MAX_IMAGE_DATA_URL = 3 * 1024 * 1024;

const CitationSchema = z.object({
  type: z.enum(["learned_case", "local_kb", "web"]),
  title: z.string().max(400),
  url: z.string().max(2000).optional(),
  sourceId: z.string().max(200).optional(),
  snippet: z.string().max(1000).optional(),
});

const AttachmentSchema = z.object({
  id: z.string().max(100),
  kind: z.enum(["image", "video", "document"]),
  name: z.string().max(300),
  mimeType: z.string().max(200),
  sizeBytes: z.number().nonnegative(),
  images: z
    .array(z.string().max(MAX_IMAGE_DATA_URL).regex(/^data:image\/(jpeg|png|webp|gif);base64,/, "ảnh đính kèm phải là data URL ảnh"))
    .max(16)
    .optional(),
  text: z.string().max(70000).optional(),
  summary: z.string().max(300).optional(),
  truncated: z.boolean().optional(),
});

const MessageSchema = z.object({
  id: z.string().max(100),
  role: z.enum(["user", "assistant"]),
  content: z.string().max(40000),
  reasoningContent: z.string().max(400000).optional(),
  serverToolCalls: z.array(z.unknown()).max(200).optional(),
  citations: z.array(CitationSchema).max(60).optional(),
  imageBase64: z
    .string()
    .max(MAX_IMAGE_DATA_URL)
    .regex(/^data:image\/(jpeg|png|webp|gif);base64,/, "imageBase64 phải là data URL ảnh")
    .optional(),
  attachments: z.array(AttachmentSchema).max(10).optional(),
  isOfflineFallback: z.boolean().optional(),
  createdAt: z.string().max(40),
});

export const DeepSeekPayloadSchema = z.object({
  engine: z.literal("deepseek"),
  messages: z.array(MessageSchema).min(1).max(60),
  localContext: z.string().max(16000).default(""),
  localCitations: z.array(CitationSchema).max(30).default([]),
  effort: z.enum(["high", "max"]).default("high"),
  enableWebSearch: z.boolean().default(true),
  webOnly: z.boolean().optional(),
  modelCodeHint: z.string().max(80).optional(),
  byokApiKey: z.string().max(512).optional(),
});

export function isDeepSeekPayload(data: unknown): boolean {
  return Boolean(data && typeof data === "object" && (data as { engine?: unknown }).engine === "deepseek");
}

/**
 * Ưu tiên khoá máy chủ (DEEPSEEK_API_KEY, rồi OPENROUTER_API_KEY); chưa đặt thì dùng khoá người dùng tự gắn trong app (BYOK).
 * Key `sk-or-…` tự đi qua OpenRouter với model deepseek/deepseek-v4.1-flash-1017.
 */
export function resolveDeepSeekKey(byok?: string | null): string | null {
  return process.env.DEEPSEEK_API_KEY?.trim() || process.env.OPENROUTER_API_KEY?.trim() || byok?.trim() || null;
}

function issues(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}

const DEEPSEEK_STREAM_TIMEOUT_MS = 120_000;
const DEEPSEEK_EXTRACT_TIMEOUT_MS = 30_000;

function withServerTimeout(reqSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal | undefined {
  if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") return reqSignal;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!reqSignal) return timeoutSignal;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([reqSignal, timeoutSignal]);
  return reqSignal;
}

function isTimeoutError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "TimeoutError";
}

async function upstreamError(req: Request, res: Response): Promise<Response> {
  const text = (await res.text().catch(() => "")).slice(0, 400);
  let message = text;
  try {
    const j = JSON.parse(text) as { error?: { message?: string } };
    if (j.error?.message) message = j.error.message;
  } catch {
    /* giữ nguyên text */
  }
  const status = res.status === 401 || res.status === 403 ? 502 : res.status === 429 ? 429 : res.status >= 500 ? 502 : 400;
  const code = res.status === 429 ? "RATE_LIMITED" : res.status === 400 ? "BAD_REQUEST" : "UPSTREAM_ERROR";
  const hint =
    res.status === 401
      ? " (API key DeepSeek / OpenRouter sai hoặc đã thu hồi)"
      : res.status === 402
        ? " (tài khoản DeepSeek / OpenRouter hết số dư)"
        : res.status === 429
          ? " (vượt hạn mức gọi DeepSeek — thử lại sau ít phút)"
          : "";
  return apiError(req, status, code, `AI (DeepSeek) lỗi ${res.status}${hint}: ${message || "không có nội dung"}`);
}

export async function handleDeepSeekAgent(req: Request, data: unknown): Promise<Response> {
  const parsed = DeepSeekPayloadSchema.safeParse(data);
  if (!parsed.success) return apiError(req, 400, "BAD_REQUEST", issues(parsed.error));
  const body = parsed.data as CopilotRequestPayload;
  const apiKey = resolveDeepSeekKey(body.byokApiKey);
  if (!apiKey) {
    return apiError(req, 503, "AI_NOT_CONFIGURED", "Máy chủ chưa đặt DEEPSEEK_API_KEY và chưa gắn API key DeepSeek trong app.");
  }

  let upstream: Response;
  try {
    const gateway = resolveDeepSeekGateway(apiKey);
    upstream = await fetch(gateway.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(buildDeepSeekChatBody(body, gateway)),
      signal: withServerTimeout(req.signal, DEEPSEEK_STREAM_TIMEOUT_MS),
    });
  } catch (err) {
    if (isTimeoutError(err)) {
      return apiError(req, 504, "UPSTREAM_ERROR", "DeepSeek phản hồi quá thời gian chờ — thử lại sau.");
    }
    return apiError(req, 502, "UPSTREAM_ERROR", `Không kết nối được DeepSeek API: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!upstream.ok || !upstream.body) return upstreamError(req, upstream);

  const encoder = new TextEncoder();
  const upstreamBody = upstream.body;
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: CopilotStreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          closed = true;
        }
      };
      try {
        await pumpDeepSeekStream(upstreamBody, send, body.localCitations);
      } catch {
        /* client huỷ — dừng im lặng */
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            /* stream đã đóng */
          }
        }
      }
    },
    cancel() {
      closed = true;
      void upstreamBody.cancel().catch(() => undefined);
    },
  });

  return new Response(stream, {
    headers: {
      ...corsHeaders(req),
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

export const ExtractCaseSchema = z.object({
  question: z.string().max(20000).default(""),
  answer: z.string().trim().min(1, "Thiếu câu trả lời để trích xuất").max(40000),
  modelCodeHint: z.string().max(80).optional(),
  byokApiKey: z.string().max(512).optional(),
});

export async function handleExtractCase(req: Request, data: unknown): Promise<Response> {
  const parsed = ExtractCaseSchema.safeParse(data);
  if (!parsed.success) return apiError(req, 400, "BAD_REQUEST", issues(parsed.error));
  const input = parsed.data;
  const apiKey = resolveDeepSeekKey(input.byokApiKey);
  if (!apiKey) return apiError(req, 503, "AI_NOT_CONFIGURED", "Máy chủ chưa đặt DEEPSEEK_API_KEY.");

  try {
    const gateway = resolveDeepSeekGateway(apiKey);
    const res = await fetch(gateway.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(buildExtractCaseBody(input, gateway)),
      signal: withServerTimeout(req.signal, DEEPSEEK_EXTRACT_TIMEOUT_MS),
    });
    if (!res.ok) return upstreamError(req, res);
    const out = (await res.json()) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
    if (out.error) return apiError(req, 502, "UPSTREAM_ERROR", out.error.message ?? "DeepSeek không trả về kết quả.");
    const draft = parseCaseDraft(out.choices?.[0]?.message?.content ?? "{}", input);
    return json(req, { ok: true as const, draft });
  } catch (err) {
    if (isTimeoutError(err)) {
      return apiError(req, 504, "UPSTREAM_ERROR", "Trích xuất ca hiện trường quá thời gian chờ — thử lại sau.");
    }
    return apiError(req, 502, "UPSTREAM_ERROR", err instanceof Error ? err.message : "Không trích xuất được ca hiện trường.");
  }
}
