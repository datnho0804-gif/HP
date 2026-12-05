/**
 * Universal Multi-Provider AI Adapter (chạy chung cả Server Route & Client/Capacitor APK).
 * Hỗ trợ mọi hãng AI lớn + bất kỳ endpoint chuẩn OpenAI nào:
 *   - Google Gemini (AIza...)
 *   - OpenAI / ChatGPT (sk-...)
 *   - Anthropic Claude (sk-ant-...)
 *   - OpenRouter 300+ models (sk-or-...)
 *   - DeepSeek (sk-...)
 *   - Groq (gsk_...)
 *   - xAI Grok (xai-...)
 *   - Mistral AI
 *   - Perplexity AI (pplx-...)
 *   - Ollama / LM Studio (LAN nội bộ, không cần key)
 *   - Tùy chỉnh — Mọi API chuẩn OpenAI (Azure, Qwen/DashScope, Together, SiliconFlow, Proxy...)
 */
import type {
  AiConnectionTestResult,
  AiProviderId,
  AiProviderPreset,
  ApiResult,
  CopilotRequest,
  CopilotResponse,
  UserAiConfig,
  AiSource,
  VisionAnalysis,
  VisionRequest,
  VisionResponse,
} from "@/types/contracts";
import { buildHmiLabelHints, buildKnowledgeBase } from "./knowledge";
import { COPILOT_INSTRUCTIONS, VISION_INSTRUCTIONS, WEB_ONLY_COPILOT_INSTRUCTIONS } from "./prompts";
import { appendSourcesSection, buildKnowledgeBlock, dedupeSources, liveWebSources, snippetSources } from "./rag";
import { solveEngineeringCalculations } from "./reasoning-calc";
import { checkServerProviderUrl } from "./url-guard";
import { TASK_PROMPTS, VisionAnalysisSchema, enrichVision } from "./vision";

export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  {
    id: "gemini",
    label: "Google Gemini (AI Studio)",
    vendor: "Google",
    protocol: "gemini",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-3.8-flash",
    suggestedModels: ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    keyPlaceholder: "AIzaSy...",
    keyPrefixHints: ["AIza"],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://aistudio.google.com/apikey",
    note: "Key bắt đầu bằng AIza... từ Google AI Studio — có gói miễn phí, đọc ảnh HMI & tủ điện rất tốt.",
  },
  {
    id: "vertex",
    label: "Google Vertex AI (Key AQ.)",
    vendor: "Google Cloud",
    protocol: "gemini",
    defaultBaseUrl: "https://aiplatform.googleapis.com/v1/publishers/google",
    defaultModel: "gemini-3.8-flash",
    suggestedModels: ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    keyPlaceholder: "AQ.Ab8RN...",
    keyPrefixHints: ["AQ."],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://console.cloud.google.com/vertex-ai/studio",
    note: "Key bắt đầu bằng AQ. (Vertex AI Express Mode trên Google Cloud) — tự gọi đúng endpoint aiplatform.googleapis.com, hỗ trợ Chat + Vision.",
  },
  {
    id: "openai",
    label: "OpenAI (ChatGPT)",
    vendor: "OpenAI",
    protocol: "openai-compat",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    suggestedModels: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "o4-mini"],
    keyPlaceholder: "sk-proj-...",
    keyPrefixHints: ["sk-proj-", "sk-"],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://platform.openai.com/api-keys",
    note: "Hỗ trợ đầy đủ Hỏi đáp kỹ thuật & AI Vision (đọc màn hình HMI, nhãn máy, hạt điều).",
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    vendor: "Anthropic",
    protocol: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-20250514",
    suggestedModels: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-latest", "claude-opus-4-20250514"],
    keyPlaceholder: "sk-ant-api03-...",
    keyPrefixHints: ["sk-ant-"],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://console.anthropic.com/settings/keys",
    note: "Rất chính xác trong phân tích quy trình kỹ thuật tiếng Việt và đọc thông số HMI.",
  },
  {
    id: "openrouter",
    label: "OpenRouter (300+ Model)",
    vendor: "OpenRouter",
    protocol: "openai-compat",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-3.8-flash",
    suggestedModels: [
      "google/gemini-3.8-flash",
      "google/gemini-2.5-flash",
      "anthropic/claude-sonnet-4",
      "openai/gpt-4o-mini",
      "deepseek/deepseek-flash",
    ],
    keyPlaceholder: "sk-or-v1-...",
    keyPrefixHints: ["sk-or-"],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://openrouter.ai/keys",
    note: "1 API key duy nhất gọi được cả Gemini, Claude, GPT, DeepSeek, Llama, Qwen...",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    vendor: "DeepSeek",
    protocol: "openai-compat",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-flash",
    suggestedModels: ["deepseek-flash", "deepseek-chat", "deepseek-reasoner"],
    keyPlaceholder: "sk-...",
    keyPrefixHints: ["sk-"],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://platform.deepseek.com/api_keys",
    note: "Hỗ trợ DeepSeek V4.1-Flash (hỏi đáp, suy luận sâu & chẩn đoán ảnh Vision chi phí thấp). Lưu ý: key sk- dùng chung tiền tố với OpenAI nên chọn rõ hãng DeepSeek.",
  },
  {
    id: "groq",
    label: "Groq (Siêu tốc)",
    vendor: "Groq",
    protocol: "openai-compat",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    suggestedModels: ["llama-3.3-70b-versatile", "meta-llama/llama-4-scout-17b-16e-instruct"],
    keyPlaceholder: "gsk_...",
    keyPrefixHints: ["gsk_"],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://console.groq.com/keys",
    note: "Tốc độ phản hồi tức thì, có hạn mức miễn phí hàng ngày; model Llama 4 Scout hỗ trợ đọc ảnh.",
  },
  {
    id: "xai",
    label: "xAI (Grok)",
    vendor: "xAI",
    protocol: "openai-compat",
    defaultBaseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-2-latest",
    suggestedModels: ["grok-2-latest", "grok-2-vision-1212", "grok-3-mini"],
    keyPlaceholder: "xai-...",
    keyPrefixHints: ["xai-"],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://console.x.ai/",
    note: "Hỗ trợ dòng Grok 2 / Grok 3 và Grok Vision.",
  },
  {
    id: "mistral",
    label: "Mistral AI",
    vendor: "Mistral",
    protocol: "openai-compat",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-latest",
    suggestedModels: ["mistral-small-latest", "pixtral-12b-2409", "mistral-large-latest"],
    keyPlaceholder: "Nhập Mistral API Key...",
    keyPrefixHints: [],
    requiresKey: true,
    supportsVision: true,
    docsUrl: "https://console.mistral.ai/api-keys/",
    note: "Dòng Pixtral hỗ trợ đọc ảnh hiện trường, Mistral Small/Large xử lý văn bản nhanh.",
  },
  {
    id: "perplexity",
    label: "Perplexity AI",
    vendor: "Perplexity",
    protocol: "openai-compat",
    defaultBaseUrl: "https://api.perplexity.ai",
    defaultModel: "sonar",
    suggestedModels: ["sonar", "sonar-pro"],
    keyPlaceholder: "pplx-...",
    keyPrefixHints: ["pplx-"],
    requiresKey: true,
    supportsVision: false,
    docsUrl: "https://www.perplexity.ai/settings/api",
    note: "Tích hợp tra cứu trực tuyến theo thời gian thực cùng tri thức Hợp Phát.",
  },
  {
    id: "ollama",
    label: "Ollama / LM Studio (LAN)",
    vendor: "Local AI",
    protocol: "openai-compat",
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
    defaultModel: "qwen2.5:7b",
    suggestedModels: ["qwen2.5:7b", "llama3.2-vision", "gemma3:12b"],
    keyPlaceholder: "Không bắt buộc (để trống)",
    keyPrefixHints: [],
    requiresKey: false,
    supportsVision: true,
    docsUrl: "https://ollama.com/",
    note: "Chạy AI hoàn toàn nội bộ trên máy tính/server nhà máy không cần Internet.",
  },
  {
    id: "custom",
    label: "Tùy chỉnh (Mọi hãng chuẩn OpenAI)",
    vendor: "Custom / Proxy",
    protocol: "openai-compat",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    suggestedModels: ["gpt-4o-mini", "qwen-plus", "meta-llama/Llama-3.3-70B-Instruct-Turbo"],
    keyPlaceholder: "Nhập API Key hoặc để trống...",
    keyPrefixHints: [],
    requiresKey: false,
    supportsVision: true,
    docsUrl: "",
    note: "Tương thích mọi hãng dùng chuẩn OpenAI Chat Completions: Qwen/DashScope, Together, SiliconFlow, LiteLLM, OneAPI, Azure proxy...",
  },
];

export function getAiProviderPreset(id: Exclude<AiProviderId, "auto">): AiProviderPreset {
  return AI_PROVIDER_PRESETS.find((p) => p.id === id) ?? AI_PROVIDER_PRESETS[0]!;
}

/** Tự động nhận diện hãng AI dựa trên tiền tố phổ biến của API Key. */
export function detectProviderFromKey(rawKey: string): Exclude<AiProviderId, "auto"> | null {
  const key = rawKey.trim();
  if (!key) return null;
  if (key.startsWith("AQ.")) return "vertex";
  if (key.startsWith("AIza")) return "gemini";
  if (key.startsWith("sk-ant-")) return "anthropic";
  if (key.startsWith("sk-or-")) return "openrouter";
  if (key.startsWith("gsk_")) return "groq";
  if (key.startsWith("xai-")) return "xai";
  if (key.startsWith("pplx-")) return "perplexity";
  if (key.startsWith("sk-proj-") || key.startsWith("sk-")) return "openai";
  return null;
}

export interface ResolvedAiConfig {
  provider: Exclude<AiProviderId, "auto">;
  preset: AiProviderPreset;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export function resolveEffectiveAiConfig(config: UserAiConfig): ResolvedAiConfig {
  const apiKey = config.apiKey.trim();
  let resolvedProvider: Exclude<AiProviderId, "auto"> =
    config.provider === "auto" ? (detectProviderFromKey(apiKey) ?? "openai") : config.provider;

  // Nếu chọn nhầm "Google Gemini" nhưng dán key Vertex AI Express Mode (AQ.), tự chuyển sang Vertex AI
  if (resolvedProvider === "gemini" && apiKey.startsWith("AQ.")) {
    resolvedProvider = "vertex";
  }

  const preset = getAiProviderPreset(resolvedProvider);
  const rawBase = config.baseUrl.trim().replace(/\/+$/, "");
  const baseUrl =
    resolvedProvider === "vertex" && (!rawBase || rawBase.includes("generativelanguage.googleapis.com"))
      ? preset.defaultBaseUrl
      : rawBase || preset.defaultBaseUrl;
  const model = config.model.trim() || preset.defaultModel;
  return { provider: resolvedProvider, preset, apiKey, model, baseUrl };
}

export function buildOpenAiCompletionsUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, "");
  if (clean.endsWith("/chat/completions")) return clean;
  return `${clean}/chat/completions`;
}

function buildCopilotContextPrefix(req: CopilotRequest): string {
  const ctxLines: string[] = [];
  if (req.context?.modelCode) ctxLines.push(`Mã máy: ${req.context.modelCode}`);
  if (req.context?.hmiSystem) ctxLines.push(`Hệ HMI: ${req.context.hmiSystem}`);
  if (req.context?.screen) ctxLines.push(`Đang ở màn hình/menu: ${req.context.screen}`);
  if (req.context?.passportSummary) ctxLines.push(`Passport/hiện trường: ${req.context.passportSummary}`);
  const ctx = ctxLines.length ? `<ngu_canh_hien_truong>\n${ctxLines.join("\n")}\n</ngu_canh_hien_truong>\n\n` : "";
  return `${ctx}${buildKnowledgeBlock(req.knowledge ?? [])}${req.question}`;
}

function extractErrorDetail(status: number, bodyText: string): string {
  let detail = "";
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === "string") detail = parsed.error;
    else if (parsed.error?.message) detail = parsed.error.message;
    else if (parsed.message) detail = parsed.message;
  } catch {
    detail = bodyText.slice(0, 180).trim();
  }
  if (status === 401 || status === 403) {
    return `API Key không hợp lệ hoặc thiếu quyền (HTTP ${status})${detail ? `: ${detail}` : ""}`;
  }
  if (status === 429) {
    return `API đã chạm giới hạn lượt gọi / hết hạn mức (HTTP 429)${detail ? `: ${detail}` : ""}`;
  }
  if (status === 404) {
    return `Không tìm thấy Model hoặc Endpoint URL (HTTP 404)${detail ? `: ${detail}` : ""}`;
  }
  return `Lỗi máy chủ AI (HTTP ${status})${detail ? `: ${detail}` : ""}`;
}

interface CompletionOptions {
  webSearch?: boolean;
  /** Bắt buộc tìm web mỗi lượt (OpenRouter: plugin `web`) */
  forceWebSearch?: boolean;
  mode?: "fast" | "deep";
  maxTokens?: number;
}

type CompletionResult =
  | {
      ok: true;
      text: string;
      model: string;
      inputTokens: number;
      outputTokens: number;
      webSources: Map<string, string>;
    }
  | { ok: false; status: number; message: string };

const DEFAULT_PROVIDER_TIMEOUT_MS = 45_000;
/** Ngân sách token cộng thêm cho phần suy luận của model qua OpenRouter (token suy luận tính vào max_tokens). */
export const OPENROUTER_REASONING_HEADROOM_TOKENS = 4096;

function mergeProviderSignal(callerSignal?: AbortSignal, timeoutMs = DEFAULT_PROVIDER_TIMEOUT_MS): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!callerSignal) return timeoutSignal;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([callerSignal, timeoutSignal]);
  }
  return callerSignal;
}

function parseProviderJson<T>(raw: string, providerLabel: string): { ok: true; data: T } | { ok: false; message: string } {
  try {
    return { ok: true, data: JSON.parse(raw) as T };
  } catch {
    return { ok: false, message: `${providerLabel} trả về phản hồi không phải JSON hợp lệ.` };
  }
}

async function runTextCompletion(
  resolved: ResolvedAiConfig,
  systemPrompt: string,
  turns: Array<{ role: "user" | "assistant"; content: string }>,
  userText: string,
  image?: { base64: string; mediaType: string },
  signal?: AbortSignal,
  options: CompletionOptions = {},
): Promise<CompletionResult> {
  const { preset, apiKey, model, baseUrl } = resolved;
  const wantWebSearch = Boolean(options.webSearch) && !image;
  const isDeep = options.mode === "deep";

  if (preset.requiresKey && !apiKey) {
    return { ok: false, status: 400, message: `Vui lòng nhập API Key cho ${preset.label}.` };
  }

  // Chạy trên máy chủ ⇒ chặn SSRF: chỉ chuyển tiếp tới host mặc định của hãng (trình duyệt/APK gọi thẳng thì không cần).
  if (typeof window === "undefined") {
    const blocked = checkServerProviderUrl(baseUrl, preset.defaultBaseUrl);
    if (blocked) return { ok: false, status: 400, message: blocked };
  }

  const effectiveSignal = mergeProviderSignal(signal, isDeep ? 60_000 : DEFAULT_PROVIDER_TIMEOUT_MS);

  try {
    if (preset.protocol === "gemini") {
      const endpointBase = baseUrl.endsWith(":generateContent")
        ? baseUrl
        : `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
      const sep = endpointBase.includes("?") ? "&" : "?";
      const url = `${endpointBase}${sep}key=${encodeURIComponent(apiKey)}`;

      const contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];
      for (const t of turns) {
        contents.push({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] });
      }
      const userParts: Array<Record<string, unknown>> = [];
      if (image) {
        userParts.push({ inlineData: { mimeType: image.mediaType, data: image.base64 } });
      }
      userParts.push({ text: userText });
      contents.push({ role: "user", parts: userParts });

      const supportsThinking = isDeep && /gemini-(?:2\.5|3)/i.test(model);

      const makeBody = (withExtras: boolean) => {
        const generationConfig: Record<string, unknown> = {
          temperature: isDeep ? 0.15 : 0.2,
          ...(options.maxTokens ? { maxOutputTokens: options.maxTokens } : isDeep ? { maxOutputTokens: 8192 } : {}),
        };
        if (withExtras && supportsThinking) {
          generationConfig.thinkingConfig = { thinkingBudget: 4096 };
        }
        const payload: Record<string, unknown> = {
          systemInstruction: { role: "system", parts: [{ text: systemPrompt }] },
          contents,
          generationConfig,
        };
        if (withExtras && wantWebSearch) {
          payload.tools = [{ google_search: {} }];
        }
        return payload;
      };

      const useExtras = wantWebSearch || supportsThinking;
      let res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        body: JSON.stringify(makeBody(useExtras)),
        signal: effectiveSignal,
      });
      let raw = await res.text();

      // Safe fallback: một số model/endpoint cũ không hỗ trợ google_search hoặc thinkingConfig → gọi lại bản chuẩn
      if (!res.ok && res.status === 400 && useExtras) {
        res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          redirect: "error",
          body: JSON.stringify(makeBody(false)),
          signal: effectiveSignal,
        });
        raw = await res.text();
      }

      if (!res.ok) return { ok: false, status: res.status, message: extractErrorDetail(res.status, raw) };
      const parsedJson = parseProviderJson<{
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          groundingMetadata?: {
            groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
          };
        }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      }>(raw, preset.label);
      if (!parsedJson.ok) return { ok: false, status: 502, message: parsedJson.message };
      const data = parsedJson.data;
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const nonThought = parts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text!);
      const text = (nonThought.length ? nonThought : parts.map((p) => p.text ?? "")).join("\n").trim();
      if (!text) return { ok: false, status: 502, message: `${preset.label} trả về nội dung rỗng.` };

      const webSources = new Map<string, string>();
      for (const ch of data.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []) {
        if (ch.web?.uri) webSources.set(ch.web.uri, ch.web.title || ch.web.uri);
      }

      return {
        ok: true,
        text,
        model: `${resolved.provider}:${model}`,
        inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
        webSources,
      };
    }

    if (preset.protocol === "anthropic") {
      const url = baseUrl.endsWith("/messages") ? baseUrl : `${baseUrl}/messages`;
      const messages: Array<{ role: "user" | "assistant"; content: unknown }> = turns.map((t) => ({
        role: t.role,
        content: t.content,
      }));
      if (image) {
        messages.push({
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } },
            { type: "text", text: userText },
          ],
        });
      } else {
        messages.push({ role: "user", content: userText });
      }

      const makeAnthropicBody = (withExtras: boolean) => {
        const body: Record<string, unknown> = {
          model,
          max_tokens: options.maxTokens ?? (isDeep ? 8192 : 4096),
          system: systemPrompt,
          messages,
        };
        if (withExtras && wantWebSearch) {
          body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }];
        }
        if (withExtras && isDeep) {
          body.thinking = { type: "enabled", budget_tokens: 4096 };
        }
        return body;
      };

      const useExtras = wantWebSearch || isDeep;
      const anthropicHeaders = {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      };
      let res = await fetch(url, {
        method: "POST",
        headers: anthropicHeaders,
        redirect: "error",
        body: JSON.stringify(makeAnthropicBody(useExtras)),
        signal: effectiveSignal,
      });
      let raw = await res.text();
      if (!res.ok && res.status === 400 && useExtras) {
        res = await fetch(url, {
          method: "POST",
          headers: anthropicHeaders,
          redirect: "error",
          body: JSON.stringify(makeAnthropicBody(false)),
          signal: effectiveSignal,
        });
        raw = await res.text();
      }

      if (!res.ok) return { ok: false, status: res.status, message: extractErrorDetail(res.status, raw) };
      const parsedJson = parseProviderJson<{
        model?: string;
        content?: Array<{
          type?: string;
          text?: string;
          citations?: Array<{ url?: string; title?: string }>;
          content?: Array<{ type?: string; url?: string; title?: string }>;
        }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      }>(raw, preset.label);
      if (!parsedJson.ok) return { ok: false, status: 502, message: parsedJson.message };
      const data = parsedJson.data;
      const webSources = new Map<string, string>();
      for (const b of data.content ?? []) {
        for (const c of b.citations ?? []) {
          if (c.url) webSources.set(c.url, c.title || c.url);
        }
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
          for (const item of b.content) {
            if (item.url) webSources.set(item.url, item.title || item.url);
          }
        }
      }
      const text = (data.content ?? [])
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text!)
        .join("\n")
        .trim();
      if (!text) return { ok: false, status: 502, message: "Anthropic Claude trả về nội dung rỗng." };
      return {
        ok: true,
        text,
        model: `anthropic:${data.model ?? model}`,
        inputTokens: data.usage?.input_tokens ?? 0,
        outputTokens: data.usage?.output_tokens ?? 0,
        webSources,
      };
    }

    // Default: OpenAI-compatible protocol (OpenAI, OpenRouter, DeepSeek, Groq, xAI, Mistral, Perplexity, Ollama, Custom)
    const url = buildOpenAiCompletionsUrl(baseUrl);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    if (resolved.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://hopphattech.vn";
      headers["X-Title"] = "Hopphat TechOps Pro";
    }

    const messages: Array<{ role: "system" | "user" | "assistant"; content: unknown }> = [
      { role: "system", content: systemPrompt },
      ...turns.map((t) => ({ role: t.role, content: t.content })),
    ];

    if (image) {
      messages.push({
        role: "user",
        content: [
          { type: "text", text: userText },
          { type: "image_url", image_url: { url: `data:${image.mediaType};base64,${image.base64}` } },
        ],
      });
    } else {
      messages.push({ role: "user", content: userText });
    }

    const isReasoningModel = /(?:^|\/)(?:o1|o3|o4|deepseek-reasoner)/i.test(model);
    const isOpenRouter = resolved.provider === "openrouter";
    const answerTokens = options.maxTokens ?? (isDeep ? 4096 : undefined);
    const bodyPayload: Record<string, unknown> = {
      model,
      messages,
      ...(isReasoningModel ? {} : { temperature: isDeep ? 0.15 : 0.2 }),
      ...(answerTokens ? { max_tokens: answerTokens } : {}),
    };
    if (isOpenRouter) {
      // Model suy luận (vd. deepseek/deepseek-v4.1-flash-1017) tính token suy luận vào max_tokens:
      // giới hạn mức suy luận và chừa thêm ngân sách để phần trả lời không bị rỗng (finish_reason=length).
      bodyPayload.reasoning = { effort: isDeep ? "medium" : "low" };
      if (answerTokens) bodyPayload.max_tokens = answerTokens + OPENROUTER_REASONING_HEADROOM_TOKENS;
      if (wantWebSearch && options.forceWebSearch) bodyPayload.plugins = [{ id: "web", max_results: 5 }];
      else if (wantWebSearch) bodyPayload.tools = [{ type: "openrouter:web_search", parameters: { max_results: 5 } }];
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      redirect: "error",
      body: JSON.stringify(bodyPayload),
      signal: effectiveSignal,
    });
    const raw = await res.text();
    if (!res.ok) return { ok: false, status: res.status, message: extractErrorDetail(res.status, raw) };
    const parsedJson = parseProviderJson<{
      model?: string;
      citations?: string[];
      choices?: Array<{
        finish_reason?: string;
        message?: {
          content?: string | Array<{ text?: string }>;
          annotations?: Array<{ type?: string; url_citation?: { url?: string; title?: string } }>;
        };
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    }>(raw, preset.label);
    if (!parsedJson.ok) return { ok: false, status: 502, message: parsedJson.message };
    const data = parsedJson.data;
    const msgObj = data.choices?.[0]?.message;
    const msgContent = msgObj?.content;
    const text = Array.isArray(msgContent)
      ? msgContent
          .map((p) => p.text ?? "")
          .join("\n")
          .trim()
      : (msgContent ?? "").trim();

    if (!text) {
      const cutByLength = data.choices?.[0]?.finish_reason === "length";
      return {
        ok: false,
        status: 502,
        message: cutByLength
          ? `${preset.label} dùng hết giới hạn token cho phần suy luận nên chưa kịp trả lời — thử lại hoặc chọn chế độ nhanh.`
          : `${preset.label} trả về nội dung rỗng.`,
      };
    }

    const webSources = new Map<string, string>();
    for (const cUrl of data.citations ?? []) {
      if (typeof cUrl === "string" && cUrl.startsWith("http")) webSources.set(cUrl, cUrl);
    }
    for (const ann of msgObj?.annotations ?? []) {
      if (ann.url_citation?.url) {
        webSources.set(ann.url_citation.url, ann.url_citation.title || ann.url_citation.url);
      }
    }

    return {
      ok: true,
      text,
      model: `${resolved.provider}:${data.model ?? model}`,
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
      webSources,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, status: 499, message: "Đã huỷ yêu cầu tới AI." };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      status: 503,
      message: `Không kết nối được tới ${preset.label} (${msg}). Kiểm tra mạng hoặc CORS/Base URL.`,
    };
  }
}

export async function callUniversalCopilot(
  req: CopilotRequest,
  config: UserAiConfig,
  signal?: AbortSignal,
  opts: { webOnly?: boolean } = {},
): Promise<ApiResult<CopilotResponse>> {
  const resolved = resolveEffectiveAiConfig(config);
  // Chế độ Tra cứu web: không nhúng cơ sở tri thức của app, bắt buộc tra web.
  const systemPrompt = opts.webOnly ? WEB_ONLY_COPILOT_INSTRUCTIONS : `${COPILOT_INSTRUCTIONS}\n\n${buildKnowledgeBase()}`;
  if (opts.webOnly) req = { ...req, knowledge: [], webSearch: true, context: { ...req.context, passportSummary: undefined } };
  const turns = (req.history ?? []).filter((t, i) => !(i === 0 && t.role === "assistant"));

  let userText = buildCopilotContextPrefix(req);

  // Tự động nhúng kết quả tính toán định lượng nếu ngữ cảnh chưa có sẵn
  if (!userText.includes("<ket_qua_tinh_toan_chuan>")) {
    const calc = solveEngineeringCalculations(req.question);
    if (calc.groundingBlock) {
      userText = `${calc.groundingBlock}\n\n${userText}`;
    }
  }

  if (req.mode === "deep") {
    userText = `<che_do_suy_luan_sau>Hãy phân tích kỹ theo từng bước: (1) Dữ kiện & nguyên lý học thuật/kỹ thuật → (2) Công thức & tính toán kiểm chứng → (3) Suy luận nguyên nhân gốc rễ & bước chỉnh máy theo đúng hệ HMI → (4) Kết luận & lưu ý an toàn.</che_do_suy_luan_sau>\n\n${userText}`;
  }

  const out = await runTextCompletion(resolved, systemPrompt, turns, userText, undefined, signal, {
    webSearch: req.webSearch === true,
    forceWebSearch: opts.webOnly === true,
    mode: req.mode ?? "fast",
  });
  if (!out.ok) {
    return {
      ok: false,
      error: out.status === 429 ? "RATE_LIMITED" : out.status === 400 ? "BAD_REQUEST" : "UPSTREAM_ERROR",
      message: out.message,
    };
  }

  const sources = dedupeSources([...snippetSources(req.knowledge ?? []), ...liveWebSources(out.webSources)]);
  return {
    ok: true,
    answer: appendSourcesSection(out.text, sources),
    model: out.model,
    stopReason: "end_turn",
    usage: {
      inputTokens: out.inputTokens,
      outputTokens: out.outputTokens,
      cacheReadTokens: null,
    },
    sources,
  };
}

export interface AiResearchCallResult {
  ok: true;
  text: string;
  model: string;
  sources: AiSource[];
  usage: { inputTokens: number; outputTokens: number };
}

const RESEARCH_SYSTEM_PROMPT = `Bạn là Kỹ sư Nghiên cứu & Tổng hợp Tri thức Kỹ thuật cao cấp của Công ty TNHH Thiết bị Công nghệ Hợp Phát (máy tách màu quang học RGB/NIR/InGaAs, máy X-Ray công nghiệp, dây chuyền chế biến hạt điều, khí nén, biến tần Inovance, tự động hoá).

Nhiệm vụ: Nghiên cứu sâu chủ đề kỹ thuật hoặc học thuật được giao, sử dụng công cụ tìm kiếm web (nếu có) và tri thức khoa học chuẩn để biên soạn một bản ghi nhớ kỹ thuật cô đọng, chính xác, hữu ích lâu dài cho kỹ sư hiện trường.

Quy tắc bắt buộc:
1. Trình bày bằng tiếng Việt có cấu trúc rõ ràng gồm 4 mục:
   - **Nguyên lý & Khái niệm cốt lõi**
   - **Công thức & Thông số định lượng** (ghi rõ đơn vị SI/TCVN và ví dụ số cụ thể)
   - **Ứng dụng thực tế trên máy tách màu / nhà máy điều Hợp Phát**
   - **Ranh giới xác minh & Lưu ý an toàn**
2. TUYỆT ĐỐI KHÔNG tự bịa thông số riêng của một model máy Hợp Phát nếu nguồn không ghi rõ (ghi rõ đâu là kiến thức học thuật / tham chiếu chung, đâu là thông số đã kiểm chứng).
3. Viết súc tích (khoảng 250–500 từ) để lưu gọn vào bộ nhớ tri thức offline (RAG).`;

/**
 * Gọi API AI tích hợp để thực hiện một phiên nghiên cứu tài liệu / học thuật độc lập
 * (có bật Web Search Grounding + Suy luận sâu khi nhà cung cấp hỗ trợ).
 */
export async function callAiResearchCompletion(
  topicPrompt: string,
  config: UserAiConfig,
  opts: { webSearch?: boolean; deep?: boolean; signal?: AbortSignal } = {},
): Promise<AiResearchCallResult | { ok: false; status: number; message: string }> {
  const resolved = resolveEffectiveAiConfig(config);
  const out = await runTextCompletion(
    resolved,
    RESEARCH_SYSTEM_PROMPT,
    [],
    topicPrompt,
    undefined,
    opts.signal,
    {
      webSearch: opts.webSearch !== false,
      mode: opts.deep !== false ? "deep" : "fast",
      maxTokens: 2048,
    },
  );
  if (!out.ok) return out;
  return {
    ok: true,
    text: out.text,
    model: out.model,
    sources: dedupeSources(liveWebSources(out.webSources)),
    usage: { inputTokens: out.inputTokens, outputTokens: out.outputTokens },
  };
}

function tryExtractVisionJson(rawText: string): VisionAnalysis | null {
  const cleaned = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    const validated = VisionAnalysisSchema.safeParse(parsed);
    if (validated.success) return validated.data;
  } catch {
    return null;
  }
  return null;
}

export async function callUniversalVision(
  req: VisionRequest,
  config: UserAiConfig,
  signal?: AbortSignal,
): Promise<ApiResult<VisionResponse>> {
  const resolved = resolveEffectiveAiConfig(config);
  if (!resolved.preset.supportsVision) {
    return {
      ok: false,
      error: "BAD_REQUEST",
      message: `${resolved.preset.label} không hỗ trợ phân tích ảnh (Vision). Hãy chọn Google Gemini, OpenAI (gpt-4o-mini), Claude hoặc OpenRouter.`,
    };
  }

  const task = req.task ?? "auto";
  const hintLines: string[] = [];
  if (req.hint?.modelCode) hintLines.push(`Mã máy theo kỹ sư: ${req.hint.modelCode}`);
  if (req.hint?.hmiSystem) hintLines.push(`Hệ HMI theo kỹ sư: ${req.hint.hmiSystem}`);
  if (req.hint?.note) hintLines.push(`Ghi chú: ${req.hint.note}`);

  const jsonContractNote =
    '\n\nTrả về JSON hợp lệ theo khung: {"detectedType":"hmi-windows|hmi-linux|nameplate|alarm-screen|product-sample|other","hmiSystem":"windows|linux|null","screenTitle":"...","readings":[{"label":"...","value":"...","unit":null,"confidence":"high|medium|low"}],"alarmCodes":["Err04"],"nameplate":null,"uncertainties":[],"summary":"1-3 câu tiếng Việt"}';
  const taskText = [TASK_PROMPTS[task], ...hintLines].join("\n") + jsonContractNote;
  const systemPrompt = VISION_INSTRUCTIONS.replace("{{HMI_LABEL_HINTS}}", buildHmiLabelHints());

  const cleanBase64 = req.imageBase64.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  const out = await runTextCompletion(
    resolved,
    systemPrompt,
    [],
    taskText,
    { base64: cleanBase64, mediaType: req.mediaType },
    signal,
  );
  if (!out.ok) {
    return {
      ok: false,
      error: out.status === 429 ? "RATE_LIMITED" : out.status === 400 ? "BAD_REQUEST" : "UPSTREAM_ERROR",
      message: out.message,
    };
  }

  const parsedAnalysis = tryExtractVisionJson(out.text);
  const faultMatches = Array.from(new Set((out.text.match(/Err\d{2}/gi) ?? []).map((c) => `Err${c.slice(3)}`)));

  const fallbackDetectedType: VisionAnalysis["detectedType"] =
    task === "alarm"
      ? "alarm-screen"
      : task === "nameplate"
        ? "nameplate"
        : task === "product-sample"
          ? "product-sample"
          : task === "hmi-screen"
            ? req.hint?.hmiSystem === "linux"
              ? "hmi-linux"
              : "hmi-windows"
            : "other";

  const analysis: VisionAnalysis = parsedAnalysis ?? {
    detectedType: fallbackDetectedType,
    hmiSystem: req.hint?.hmiSystem ?? null,
    screenTitle: `Phân tích từ ${resolved.preset.label}`,
    readings: [],
    alarmCodes: faultMatches,
    nameplate: null,
    uncertainties: [],
    summary: out.text.slice(0, 1200),
  };

  return {
    ok: true,
    analysis,
    enrichment: enrichVision(analysis, req.hint),
    model: out.model,
    usage: {
      inputTokens: out.inputTokens,
      outputTokens: out.outputTokens,
      cacheReadTokens: null,
    },
  };
}

export async function testUniversalAiConnection(
  config: UserAiConfig,
  signal?: AbortSignal,
): Promise<AiConnectionTestResult> {
  const resolved = resolveEffectiveAiConfig(config);
  const started = Date.now();
  const out = await runTextCompletion(
    resolved,
    "Bạn là trợ lý kỹ thuật Hợp Phát. Chỉ trả lời ngắn gọn đúng yêu cầu.",
    [],
    "Trả lời đúng 1 cụm: KẾT NỐI THÀNH CÔNG",
    undefined,
    signal,
  );
  const latencyMs = Math.max(1, Date.now() - started);

  if (!out.ok) {
    return {
      ok: false,
      provider: resolved.provider,
      providerLabel: resolved.preset.label,
      model: resolved.model,
      latencyMs,
      error: out.message,
    };
  }

  return {
    ok: true,
    provider: resolved.provider,
    providerLabel: resolved.preset.label,
    model: out.model,
    latencyMs,
    reply: out.text.slice(0, 120),
  };
}
