/**
 * Client DeepSeek Agent (chỉ chạy phía trình duyệt / WebView).
 *  1. Luôn chạy RAG nội bộ trước (Sổ tay tự học + tri thức lõi + Kho tri thức + src/data) — không cần mạng.
 *  2. Mất mạng / không gọi được AI ⇒ trả lời "Chế độ Offline" từ RAG nội bộ, không báo lỗi trống.
 *  3. Có máy chủ (web hoặc APK đặt NEXT_PUBLIC_API_BASE_URL / api.baseUrl) ⇒ POST /api/ai/copilot (engine "deepseek").
 *  4. APK không có máy chủ nhưng đã gắn API key DeepSeek (BYOK) ⇒ gọi thẳng api.deepseek.com từ thiết bị.
 */
import { DEEPSEEK_CHAT_URL, buildDeepSeekChatBody, buildExtractCaseBody, fallbackCaseDraft, parseCaseDraft, pumpDeepSeekStream } from "@/lib/ai/deepseek-agent";
import { resolveEffectiveAiConfig } from "@/lib/ai/providers";
import { hasActiveUserAiConfig, loadUserAiConfig } from "@/lib/ai/user-config";
import { isStaticBuildWithoutServer, resolveApiBase } from "@/lib/api/client";
import { SETTING_KEYS, getDb, getSetting } from "@/lib/db";
import { retrieveLocalContext, type LocalRagResult } from "@/lib/local-rag";
import { buildDeepSeekContext } from "@/components/ai/DeepSeekKnowledgeModule";
import type {
  ApiError,
  CopilotCitation,
  CopilotMessage,
  CopilotRequestPayload,
  CopilotStreamEvent,
  LearnedCaseDraft,
  LocalKbDocument,
  ThinkingEffort,
} from "@/types/contracts";

export interface StreamCopilotCallbacks {
  onThinking?: (delta: string) => void;
  onToolStatus?: (label: string) => void;
  onText?: (delta: string) => void;
  onDone?: (result: { citations: CopilotCitation[]; serverToolCalls?: unknown[]; isOfflineFallback: boolean }) => void;
  onError?: (message: string) => void;
}

const STREAM_TIMEOUT_MS = 120_000;
const EXTRACT_TIMEOUT_MS = 25_000;

interface Connection {
  baseUrl: string;
  token: string | null;
  byokKey: string | null;
  byokChatUrl: string;
  /** Bản APK / Pages không có máy chủ API */
  serverless: boolean;
}

/**
 * Chuẩn hoá endpoint Chat Completions cho DeepSeek BYOK.
 * Chỉ chấp nhận HTTPS để không bao giờ gửi API key qua HTTP thuần; mặc định trả DEEPSEEK_CHAT_URL.
 */
export function resolveDeepSeekChatUrl(baseUrl?: string | null): string {
  const raw = baseUrl?.trim();
  if (!raw) return DEEPSEEK_CHAT_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return DEEPSEEK_CHAT_URL;
    const clean = raw.replace(/\/+$/, "");
    return clean.endsWith("/chat/completions") ? clean : `${clean}/chat/completions`;
  } catch {
    return DEEPSEEK_CHAT_URL;
  }
}

/** Định dạng lỗi HTTP từ DeepSeek BYOK sang thông điệp tiếng Việt ngắn gọn, không đổ JSON thô. */
export function formatDeepSeekHttpError(status: number, rawBody: string): string {
  const trimmed = rawBody.trim().slice(0, 400);
  let detail = trimmed;
  try {
    const parsed = JSON.parse(trimmed) as { error?: { message?: string }; message?: string };
    if (parsed.error?.message) detail = parsed.error.message;
    else if (parsed.message) detail = parsed.message;
  } catch {
    /* giữ nguyên văn bản đã cắt gọn */
  }
  const hint =
    status === 401 || status === 403
      ? " (API key DeepSeek sai hoặc đã thu hồi)"
      : status === 402
        ? " (tài khoản DeepSeek hết số dư)"
        : status === 429
          ? " (vượt hạn mức gọi DeepSeek — thử lại sau ít phút)"
          : "";
  return `DeepSeek API lỗi ${status}${hint}: ${detail.slice(0, 300) || "không có nội dung"}`;
}

function combineAbortSignal(userSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal | undefined {
  const hasTimeout = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function";
  if (!hasTimeout) return userSignal;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!userSignal) return timeoutSignal;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([userSignal, timeoutSignal]);
  return userSignal;
}

async function resolveConnection(): Promise<Connection> {
  let baseSetting: string | null = null;
  let token: string | null = null;
  try {
    const db = getDb();
    [baseSetting, token] = await Promise.all([
      getSetting<string | null>(db, SETTING_KEYS.apiBaseUrl, null),
      getSetting<string | null>(db, SETTING_KEYS.apiToken, null),
    ]);
  } catch {
    /* IndexedDB không sẵn sàng — dùng cấu hình build */
  }
  const cfg = loadUserAiConfig();
  const effective = hasActiveUserAiConfig(cfg) ? resolveEffectiveAiConfig(cfg) : null;
  const isDeepSeekByok = effective?.provider === "deepseek" && Boolean(effective.apiKey);
  const byokKey = isDeepSeekByok ? effective!.apiKey : null;
  const byokChatUrl = resolveDeepSeekChatUrl(isDeepSeekByok ? effective?.baseUrl : null);
  const opts = { baseUrl: baseSetting };
  return { baseUrl: resolveApiBase(opts), token: token?.trim() || null, byokKey, byokChatUrl, serverless: isStaticBuildWithoutServer(opts) };
}

/** Câu trả lời dựng từ RAG nội bộ khi không gọi được AI. Hàm thuần — test được. */
export function buildOfflineAnswer(rag: LocalRagResult, reason: string): string {
  const lines: string[] = [`**[Chế độ Offline — ${reason}]**`, ""];
  if (rag.groundTruth) {
    lines.push("**Dữ liệu chuẩn Hợp Phát trong app:**");
    for (const l of rag.groundTruth.split("\n")) lines.push(`- ${l}`);
    lines.push("");
  }
  if (rag.matchedCases.length > 0) {
    lines.push("**1. Kinh nghiệm thực chiến đã lưu khớp nhất:**");
    for (const c of rag.matchedCases) {
      lines.push(`- **${c.modelCode}** (${c.symptom}): ${c.verifiedFix}${c.parameters ? ` *(Thông số: ${c.parameters})*` : ""}`);
    }
    lines.push("");
  }
  if (rag.matchedDocs.length > 0) {
    lines.push("**2. Tài liệu kỹ thuật nội bộ Hợp Phát:**");
    for (const d of rag.matchedDocs) lines.push(`- **${d.title}:** ${d.content}`);
  }
  if (!rag.groundTruth && rag.matchedCases.length === 0 && rag.matchedDocs.length === 0) {
    lines.push("Chưa tìm thấy mục khớp trực tiếp trong bộ nhớ offline. Khi có mạng 4G/Wi-Fi, bật **Tìm web** để DeepSeek tra cứu tài liệu hãng.");
  }
  return lines.join("\n").trim();
}

function dispatch(ev: CopilotStreamEvent, cb: StreamCopilotCallbacks) {
  if (ev.type === "thinking") cb.onThinking?.(ev.delta);
  else if (ev.type === "tool_status") cb.onToolStatus?.(ev.label);
  else if (ev.type === "text") cb.onText?.(ev.delta);
  else if (ev.type === "done") cb.onDone?.({ citations: ev.citations, serverToolCalls: ev.serverToolCalls, isOfflineFallback: Boolean(ev.isOfflineFallback) });
  else if (ev.type === "error") cb.onError?.(ev.message);
}

/** Đọc luồng SSE app (data: CopilotStreamEvent) do /api/ai/copilot trả về. */
async function readAppStream(body: ReadableStream<Uint8Array>, cb: StreamCopilotCallbacks): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  const handle = (raw: string) => {
    const line = raw.trim();
    if (!line.startsWith("data:")) return;
    try {
      const ev = JSON.parse(line.slice(5).trim()) as CopilotStreamEvent;
      if (ev.type === "done" || ev.type === "error") finished = true;
      dispatch(ev, cb);
    } catch {
      /* bỏ dòng hỏng */
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const l of lines) handle(l);
  }
  if (buffer) handle(buffer);
  if (!finished) cb.onError?.("Kết nối tới máy chủ AI bị ngắt giữa chừng — thử gửi lại.");
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export async function runCopilotTurn(
  params: {
    messages: CopilotMessage[];
    effort: ThinkingEffort;
    enableWebSearch: boolean;
    modelCodeHint?: string;
    extraKbDocs?: LocalKbDocument[];
    signal?: AbortSignal;
  },
  callbacks: StreamCopilotCallbacks,
): Promise<void> {
  const lastUser = [...params.messages].reverse().find((m) => m.role === "user");
  const query = lastUser?.content ?? "";

  // Bước 1: RAG nội bộ (100% offline)
  const rag = await retrieveLocalContext(query, { modelCodeHint: params.modelCodeHint, extraKbDocs: params.extraKbDocs });

  // Gói tri thức HopphatKnowledgePack đã nạp ở Sổ tay ⇒ ghép lên đầu ngữ cảnh (vào systemPrompt DeepSeek).
  const packContext = buildDeepSeekContext(query);

  const offline = (reason: string) => {
    const base = buildOfflineAnswer(rag, reason);
    callbacks.onText?.(packContext ? `${base}\n\n${packContext}` : base);
    callbacks.onDone?.({ citations: rag.localCitations, isOfflineFallback: true });
  };

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    offline("Thiết bị đang ngoại tuyến");
    return;
  }

  const conn = await resolveConnection();
  const chatInput = {
    messages: params.messages,
    localContext: [packContext, rag.localContext].filter(Boolean).join("\n\n").slice(0, 16000),
    modelCodeHint: params.modelCodeHint,
    effort: params.effort,
    enableWebSearch: params.enableWebSearch,
  };

  // APK không có máy chủ: gọi thẳng DeepSeek bằng key BYOK
  if (conn.serverless) {
    if (!conn.byokKey) {
      offline("Bản APK chưa có máy chủ API — gắn API key DeepSeek ở tab Vision & API để dùng AI Cloud");
      return;
    }
    try {
      const res = await fetch(conn.byokChatUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${conn.byokKey}` },
        body: JSON.stringify(buildDeepSeekChatBody(chatInput)),
        signal: combineAbortSignal(params.signal, STREAM_TIMEOUT_MS),
      });
      if (!res.ok || !res.body) {
        if (res.status >= 502 && res.status <= 504) {
          offline(`Dịch vụ DeepSeek đang gián đoạn (HTTP ${res.status})`);
          return;
        }
        const txt = await res.text().catch(() => "");
        callbacks.onError?.(formatDeepSeekHttpError(res.status, txt));
        return;
      }
      await pumpDeepSeekStream(res.body, (ev) => dispatch(ev, callbacks), rag.localCitations);
    } catch (err) {
      if (isAbort(err)) return;
      offline("Không kết nối được DeepSeek từ thiết bị");
    }
    return;
  }

  const payload: CopilotRequestPayload = {
    engine: "deepseek",
    ...chatInput,
    localCitations: rag.localCitations,
    ...(conn.byokKey ? { byokApiKey: conn.byokKey } : {}),
  };

  let response: Response;
  try {
    response = await fetch(`${conn.baseUrl}/api/ai/copilot`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(conn.token ? { Authorization: `Bearer ${conn.token}` } : {}) },
      body: JSON.stringify(payload),
      signal: combineAbortSignal(params.signal, STREAM_TIMEOUT_MS),
    });
  } catch (err) {
    if (isAbort(err)) return;
    offline("Không kết nối được máy chủ AI");
    return;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok || !response.body || !contentType.includes("text/event-stream")) {
    const data = (await response.json().catch(() => null)) as ApiError | null;
    if (data?.error === "AI_NOT_CONFIGURED") {
      offline("Máy chủ chưa đặt DEEPSEEK_API_KEY — gắn API key DeepSeek ở tab Vision & API hoặc nhờ quản trị đặt khoá");
      return;
    }
    // Cổng mạng / Vercel 502–504 không trả JSON lỗi chuẩn ⇒ tự hạ cánh sang tri thức Offline thay vì treo trắng
    if (!data && response.status >= 502 && response.status <= 504) {
      offline(`Máy chủ AI đang gián đoạn (HTTP ${response.status})`);
      return;
    }
    callbacks.onError?.(data?.message ?? `Lỗi máy chủ AI (HTTP ${response.status}).`);
    return;
  }

  try {
    await readAppStream(response.body, callbacks);
  } catch (err) {
    if (isAbort(err)) return;
    callbacks.onError?.(err instanceof Error ? err.message : "Lỗi đọc luồng phản hồi.");
  }
}

/** DeepSeek tóm tắt 1 lượt hỏi đáp thành bản nháp ca hiện trường; lỗi / offline ⇒ bản nháp dự phòng để kỹ sư tự sửa. */
export async function extractLearnedCaseFromTurn(params: { question: string; answer: string; modelCodeHint?: string }): Promise<LearnedCaseDraft> {
  const fallback = fallbackCaseDraft(params);
  if (typeof navigator !== "undefined" && !navigator.onLine) return fallback;
  try {
    const conn = await resolveConnection();
    const signal = combineAbortSignal(undefined, EXTRACT_TIMEOUT_MS);
    if (conn.serverless) {
      if (!conn.byokKey) return fallback;
      const res = await fetch(conn.byokChatUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${conn.byokKey}` },
        body: JSON.stringify(buildExtractCaseBody(params)),
        signal,
      });
      if (!res.ok) return fallback;
      const out = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return parseCaseDraft(out.choices?.[0]?.message?.content ?? "{}", params);
    }
    const res = await fetch(`${conn.baseUrl}/api/ai/extract-case`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(conn.token ? { Authorization: `Bearer ${conn.token}` } : {}) },
      body: JSON.stringify({ ...params, ...(conn.byokKey ? { byokApiKey: conn.byokKey } : {}) }),
      signal,
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as { ok?: boolean; draft?: unknown };
    return data.ok && data.draft ? parseCaseDraft(data.draft, params) : fallback;
  } catch {
    return fallback;
  }
}
