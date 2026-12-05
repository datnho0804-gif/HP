/**
 * Client DeepSeek Agent (chỉ chạy phía trình duyệt / WebView).
 *  1. Luôn chạy RAG nội bộ trước (Sổ tay tự học + tri thức lõi + Kho tri thức + src/data) — không cần mạng.
 *  2. Mất mạng / không gọi được AI ⇒ trả lời "Chế độ Offline" từ RAG nội bộ, không báo lỗi trống.
 *  3. Có máy chủ (web hoặc APK đặt NEXT_PUBLIC_API_BASE_URL / api.baseUrl) ⇒ POST /api/ai/copilot (engine "deepseek").
 *     Máy chủ không dùng được (URL sai, bị chặn, trang lỗi HTML, 401/404/413) mà thiết bị đã gắn API key
 *     ⇒ gọi thẳng hãng AI từ thiết bị (như bước 4) thay vì báo lỗi.
 *  4. APK không có máy chủ nhưng đã gắn API key DeepSeek (BYOK) ⇒ gọi thẳng api.deepseek.com từ thiết bị.
 */
import { inferHmiSystem } from "@/data";
import {
  DEEPSEEK_CHAT_URL,
  buildDeepSeekChatBody,
  buildExtractCaseBody,
  fallbackCaseDraft,
  parseCaseDraft,
  pumpDeepSeekStream,
  resolveDeepSeekGateway,
  type DeepSeekGateway,
} from "@/lib/ai/deepseek-agent";
import { buildAgentGroundingContext, runHopphatAgent } from "@/lib/ai/hopphat-agent";
import { callUniversalCopilot, resolveEffectiveAiConfig } from "@/lib/ai/providers";
import { hasActiveUserAiConfig, loadUserAiConfig } from "@/lib/ai/user-config";
import { isStaticBuildWithoutServer, resolveApiBase } from "@/lib/api/client";
import { SETTING_KEYS, getDb, getSetting } from "@/lib/db";
import { isPoisonedLearnedCaseText } from "@/lib/learned-cases-db";
import { retrieveLocalContext, type LocalRagResult } from "@/lib/local-rag";
import { passesAnchorFilter } from "@/lib/knowledge/retrieve";
import { attachmentsToPromptText, compactMessagesForTransport } from "@/lib/chat-attachment-prompt";
import { buildDeepSeekContext } from "@/components/ai/DeepSeekKnowledgeModule";
import type {
  AiProviderId,
  ApiError,
  ChatTurn,
  CopilotCitation,
  CopilotMessage,
  CopilotRequestPayload,
  CopilotStreamEvent,
  LearnedCaseDraft,
  LocalKbDocument,
  ThinkingEffort,
  UserAiConfig,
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
  /** Cấu hình BYOK của bất kỳ hãng AI Cloud nào (Gemini, OpenAI, Claude, OpenRouter, Groq, xAI, Mistral, Ollama...) */
  userAiConfig: UserAiConfig | null;
  effectiveProvider: Exclude<AiProviderId, "auto"> | null;
  effectiveProviderLabel: string | null;
  /** Cổng gọi trực tiếp khi không có máy chủ: DeepSeek gốc hoặc OpenRouter (key sk-or-) */
  gateway: DeepSeekGateway;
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
  const active = hasActiveUserAiConfig(cfg);
  const effective = active ? resolveEffectiveAiConfig(cfg) : null;
  // DeepSeek gốc, hoặc OpenRouter chạy model deepseek/… (suy luận + openrouter:web_search, stream)
  const isOpenRouterDeepSeek =
    effective?.provider === "openrouter" && Boolean(effective.apiKey) && (!effective.model || /^deepseek\//.test(effective.model));
  const isDeepSeekByok = (effective?.provider === "deepseek" || isOpenRouterDeepSeek) && Boolean(effective?.apiKey);
  const byokKey = isDeepSeekByok ? effective!.apiKey : null;
  const gateway = resolveDeepSeekGateway(byokKey, isOpenRouterDeepSeek ? effective?.model : null);
  const byokChatUrl = gateway.kind === "openrouter" ? gateway.url : resolveDeepSeekChatUrl(isDeepSeekByok ? effective?.baseUrl : null);
  const opts = { baseUrl: baseSetting };
  return {
    baseUrl: resolveApiBase(opts),
    token: token?.trim() || null,
    byokKey,
    byokChatUrl,
    gateway,
    userAiConfig: active ? cfg : null,
    effectiveProvider: effective?.provider ?? null,
    effectiveProviderLabel: effective?.preset.label ?? null,
    serverless: isStaticBuildWithoutServer(opts),
  };
}

/** Gỡ tiêu đề/ghi chú Chế độ Offline để không bao giờ lưu nhầm vào Sổ tay tự học. */
export function stripOfflineBanner(answer: string): string {
  return answer
    .replace(/^\*\*\[Chế độ Offline[^\]]*\]\*\*\s*/gim, "")
    .replace(/^_?\(?\[?Chế độ Offline[^\n]*\]?\)?_?\s*/gim, "")
    .trim();
}

/**
 * Câu trả lời dựng từ bộ não Hopphat AI Agent + RAG nội bộ đã lọc nhiễu khi không gọi được Cloud AI.
 * Hàm thuần — test được; ưu tiên trả lời thẳng đúng trọng tâm thay vì xả nguyên khối dữ liệu thô.
 */
export function buildOfflineAnswer(
  rag: LocalRagResult,
  reason: string,
  opts?: { query?: string; modelCodeHint?: string },
): string {
  const cleanCases = rag.matchedCases.filter((c) => !isPoisonedLearnedCaseText(c.verifiedFix));
  const query = opts?.query?.trim();

  if (query) {
    const modelCode = opts?.modelCodeHint && opts.modelCodeHint !== "Chung" ? opts.modelCodeHint : undefined;
    const hmiSystem = modelCode ? (inferHmiSystem(modelCode) === "linux" ? "linux" : "windows") : undefined;
    const agent = runHopphatAgent({
      question: query,
      context: { modelCode, hmiSystem },
    });

    const sections: string[] = [agent.answer];

    if (cleanCases.length > 0) {
      const caseLines = ["### Kinh nghiệm thực chiến đã xác nhận trong Sổ tay"];
      for (const c of cleanCases.slice(0, 3)) {
        caseLines.push(`- **${c.modelCode}** (${c.symptom}): ${c.verifiedFix}${c.parameters ? ` *(Thông số: ${c.parameters})*` : ""}`);
      }
      sections.push(caseLines.join("\n"));
    }

    const relevantDocs = rag.matchedDocs.filter((d) => passesAnchorFilter(query, `${d.title} ${d.content}`));
    if (relevantDocs.length > 0) {
      const docLines = ["### Tài liệu nội bộ liên quan"];
      for (const d of relevantDocs.slice(0, 2)) {
        const snippet = d.content.length > 320 ? `${d.content.slice(0, 320)}…` : d.content;
        docLines.push(`- **${d.title}:** ${snippet}`);
      }
      sections.push(docLines.join("\n"));
    }

    sections.push(`_(Chế độ Offline — ${reason})_`);
    return sections.join("\n\n").trim();
  }

  // Giữ tương thích ngược cho lời gọi 2 tham số cũ (unit test / caller không truyền query)
  const lines: string[] = [`**[Chế độ Offline — ${reason}]**`, ""];
  if (rag.groundTruth) {
    lines.push("**Dữ liệu chuẩn Hợp Phát trong app:**");
    for (const l of rag.groundTruth.split("\n")) lines.push(`- ${l}`);
    lines.push("");
  }
  if (cleanCases.length > 0) {
    lines.push("**1. Kinh nghiệm thực chiến đã lưu khớp nhất:**");
    for (const c of cleanCases) {
      lines.push(`- **${c.modelCode}** (${c.symptom}): ${c.verifiedFix}${c.parameters ? ` *(Thông số: ${c.parameters})*` : ""}`);
    }
    lines.push("");
  }
  if (rag.matchedDocs.length > 0) {
    lines.push("**2. Tài liệu kỹ thuật nội bộ Hợp Phát:**");
    for (const d of rag.matchedDocs.slice(0, 3)) lines.push(`- **${d.title}:** ${d.content}`);
  }
  if (!rag.groundTruth && cleanCases.length === 0 && rag.matchedDocs.length === 0) {
    lines.push("Chưa tìm thấy mục khớp trực tiếp trong bộ nhớ offline. Khi có mạng 4G/Wi-Fi, gắn API Key AI ở tab **Vision & API** và bật **Tìm web** để tra cứu tài liệu hãng.");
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

/** Tên miền máy chủ API đang dùng, để thông báo lỗi chỉ rõ địa chỉ nào hỏng. */
export function serverHostLabel(baseUrl: string): string {
  if (!baseUrl) return "máy chủ cùng tên miền app";
  try {
    return new URL(baseUrl).host || baseUrl;
  } catch {
    return baseUrl;
  }
}

/** Chi tiết lỗi fetch (TypeError "Failed to fetch", hết thời gian chờ…). */
function fetchErrorDetail(err: unknown): string {
  if (err instanceof DOMException && err.name === "TimeoutError") return `quá ${STREAM_TIMEOUT_MS / 1000} s không phản hồi`;
  return err instanceof Error && err.message ? err.message : "không phản hồi";
}

function directGatewayLabel(conn: Connection): string {
  return conn.gateway.kind === "openrouter" ? "OpenRouter" : "DeepSeek";
}

/** Gọi thẳng DeepSeek / OpenRouter (model deepseek/…) từ thiết bị bằng key người dùng đã gắn — stream SSE. */
async function runDirectDeepSeekByok(
  conn: Connection,
  chatInput: Parameters<typeof buildDeepSeekChatBody>[0],
  signal: AbortSignal | undefined,
  localCitations: CopilotCitation[],
  callbacks: StreamCopilotCallbacks,
  offline: (reason: string) => void,
): Promise<void> {
  const label = directGatewayLabel(conn);
  try {
    const res = await fetch(conn.byokChatUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${conn.byokKey}` },
      body: JSON.stringify(buildDeepSeekChatBody(chatInput, conn.gateway)),
      signal: combineAbortSignal(signal, STREAM_TIMEOUT_MS),
    });
    if (!res.ok || !res.body) {
      if (res.status >= 502 && res.status <= 504) {
        offline(`Dịch vụ ${label} đang gián đoạn (HTTP ${res.status})`);
        return;
      }
      const txt = await res.text().catch(() => "");
      // Key sai / hết số dư / quá hạn mức: vẫn trả lời bằng tri thức trên máy, ghi rõ lý do ở đầu câu trả lời.
      offline(formatDeepSeekHttpError(res.status, txt));
      return;
    }
    await pumpDeepSeekStream(res.body, (ev) => dispatch(ev, callbacks), localCitations);
  } catch (err) {
    if (isAbort(err)) return;
    offline(`Không kết nối được ${label} từ thiết bị (${fetchErrorDetail(err)})`);
  }
}

/** Chuyển sang gọi trực tiếp hãng AI BYOK đa nhà cung cấp (Gemini, OpenAI, Claude, OpenRouter, Groq, xAI, Mistral, Ollama...) */
async function runUniversalByokFallback(
  conn: Connection,
  params: {
    messages: CopilotMessage[];
    effort: ThinkingEffort;
    enableWebSearch: boolean;
    modelCodeHint?: string;
    signal?: AbortSignal;
    webOnly?: boolean;
  },
  query: string,
  localContext: string,
  localCitations: CopilotCitation[],
  callbacks: StreamCopilotCallbacks,
): Promise<boolean> {
  if (!conn.userAiConfig) return false;
  callbacks.onToolStatus?.(
    params.webOnly
      ? `Đang tra cứu web qua ${conn.effectiveProviderLabel ?? "AI Cloud"}…`
      : `Đang hỏi ${conn.effectiveProviderLabel ?? "AI Cloud"} theo dữ liệu chuẩn Hợp Phát…`,
  );
  const history: ChatTurn[] = params.messages
    .slice(0, -1)
    .filter((m) => !(m.role === "assistant" && (m.isOfflineFallback || !m.content.trim())))
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content }));
  const modelCode = params.modelCodeHint && params.modelCodeHint !== "Chung" ? params.modelCodeHint : undefined;
  const hmiSystem = modelCode ? (inferHmiSystem(modelCode) === "linux" ? "linux" : "windows") : undefined;

  const lastUserMsg = [...params.messages].reverse().find((m) => m.role === "user");
  const attText = attachmentsToPromptText(lastUserMsg?.attachments);
  const hasMedia = Boolean(lastUserMsg?.imageBase64) || (lastUserMsg?.attachments ?? []).some((a) => (a.images?.length ?? 0) > 0);
  const res = await callUniversalCopilot(
    {
      question: [
        query || (attText ? "Hãy phân tích tệp đính kèm." : ""),
        attText,
        hasMedia ? "(Ghi chú: ảnh / khung hình video đính kèm chỉ gửi được qua DeepSeek V4.1-Flash hoặc tab AI Vision — trả lời dựa trên phần văn bản.)" : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      history,
      mode: params.effort === "max" ? "deep" : "fast",
      webSearch: params.enableWebSearch,
      context: {
        modelCode,
        hmiSystem,
        passportSummary: localContext || undefined,
      },
    },
    conn.userAiConfig,
    combineAbortSignal(params.signal, STREAM_TIMEOUT_MS),
    { webOnly: params.webOnly },
  );

  if (!res.ok) {
    callbacks.onError?.(res.message);
    return true;
  }

  const webCitations: CopilotCitation[] = (res.sources ?? [])
    .filter((s) => Boolean(s.url))
    .map((s) => ({ type: "web", title: s.title, url: s.url! }));
  callbacks.onText?.(res.answer);
  callbacks.onDone?.({ citations: [...localCitations, ...webCitations], isOfflineFallback: false });
  return true;
}

export async function runCopilotTurn(
  params: {
    messages: CopilotMessage[];
    effort: ThinkingEffort;
    enableWebSearch: boolean;
    modelCodeHint?: string;
    extraKbDocs?: LocalKbDocument[];
    signal?: AbortSignal;
    /**
     * Chế độ "Tra cứu web" (khung chat Hỏi đáp mặc định): bắt buộc tìm web, KHÔNG ghép bộ nhớ app
     * (RAG nội bộ, gói tri thức, ca đã học) và KHÔNG thay câu trả lời bằng bộ não offline khi lỗi — báo lỗi rõ ràng.
     */
    webOnly?: boolean;
  },
  callbacks: StreamCopilotCallbacks,
): Promise<void> {
  const lastUser = [...params.messages].reverse().find((m) => m.role === "user");
  const query = lastUser?.content ?? "";
  const webOnly = params.webOnly === true;
  if (webOnly) params = { ...params, enableWebSearch: true };

  // Bước 1: RAG nội bộ (100% offline, đã lọc stop-word, ca lỗi và lệch model) — bỏ qua ở chế độ Tra cứu web.
  const rag = webOnly
    ? ({ localContext: "", localCitations: [], matchedCases: [], matchedDocs: [], groundTruth: "" } satisfies LocalRagResult)
    : await retrieveLocalContext(query, { modelCodeHint: params.modelCodeHint, extraKbDocs: params.extraKbDocs });

  // Gói tri thức HopphatKnowledgePack đã nạp ở Sổ tay ⇒ ghép lên đầu ngữ cảnh cho Cloud AI.
  const packContext = webOnly ? "" : buildDeepSeekContext(query, 4, params.modelCodeHint);

  const offline = (reason: string) => {
    if (webOnly) {
      callbacks.onError?.(`${reason}. Hỏi đáp đang ở chế độ Tra cứu web nên cần mạng và API Key AI Cloud — hoặc chọn chế độ "Nội bộ (offline)" để hỏi bộ nhớ của app.`);
      return;
    }
    const atts = lastUser?.attachments ?? [];
    const attNote = atts.length
      ? `\n\n> Tệp đính kèm (${atts.map((a) => a.name).join(", ")}) cần AI Cloud để phân tích nội dung — chế độ offline chỉ trả lời theo câu hỏi văn bản.`
      : "";
    const answer = buildOfflineAnswer(rag, reason, { query: query || "Phân tích tệp đính kèm", modelCodeHint: params.modelCodeHint }) + attNote;
    callbacks.onText?.(answer);
    const droppedDocIds = new Set(
      rag.matchedDocs.filter((d) => !passesAnchorFilter(query, `${d.title} ${d.content}`)).map((d) => d.id),
    );
    const citations = rag.localCitations.filter((c) => c.type !== "local_kb" || !droppedDocIds.has(c.sourceId ?? ""));
    callbacks.onDone?.({ citations, isOfflineFallback: true });
  };

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    offline("Thiết bị đang ngoại tuyến");
    return;
  }

  const conn = await resolveConnection();
  const grounding = query && !webOnly ? buildAgentGroundingContext(query, params.modelCodeHint && params.modelCodeHint !== "Chung" ? params.modelCodeHint : undefined) : "";
  const combinedLocalContext = [grounding, packContext, rag.localContext].filter(Boolean).join("\n\n").slice(0, 16000);
  const chatInput = {
    messages: compactMessagesForTransport(params.messages),
    localContext: combinedLocalContext,
    modelCodeHint: params.modelCodeHint,
    effort: params.effort,
    enableWebSearch: params.enableWebSearch,
    ...(webOnly ? { webOnly: true } : {}),
  };

  // APK không có máy chủ: ưu tiên DeepSeek BYOK streaming, sau đó mọi hãng AI BYOK khác (Gemini/OpenAI/Claude/OpenRouter...)
  if (conn.serverless) {
    if (!conn.byokKey) {
      if (conn.userAiConfig) {
        try {
          await runUniversalByokFallback(conn, params, query, combinedLocalContext, rag.localCitations, callbacks);
          return;
        } catch (err) {
          if (isAbort(err)) return;
          offline(`Không kết nối được ${conn.effectiveProviderLabel ?? "AI Cloud"} từ thiết bị`);
          return;
        }
      }
      offline("Chưa gắn API Key AI Cloud — vào tab Vision & API để gắn DeepSeek / Gemini / OpenAI / Claude");
      return;
    }
    await runDirectDeepSeekByok(conn, chatInput, params.signal, rag.localCitations, callbacks, offline);
    return;
  }

  const serverHost = serverHostLabel(conn.baseUrl);
  // APK / bản tĩnh trỏ tới máy chủ do người dùng điền ⇒ gợi ý chỗ sửa khi máy chủ hỏng.
  const serverSettingHint =
    conn.baseUrl && process.env.NEXT_PUBLIC_BUILD_TARGET !== "web"
      ? " — kiểm tra ô \"Địa chỉ máy chủ API\" trong Cài đặt (để trống thì app gọi thẳng hãng AI bằng key trên máy)"
      : "";

  /**
   * Máy chủ API không dùng được (URL sai, bị chặn CORS, trang lỗi HTML, 401/404/413, chưa đặt key) mà thiết bị đã gắn
   * API key ⇒ gọi thẳng hãng AI từ thiết bị. Trả `true` khi đã xử lý xong lượt hỏi (kể cả báo lỗi của hãng).
   */
  const answerFromDevice = async (why: string): Promise<boolean> => {
    if (conn.byokKey) {
      callbacks.onToolStatus?.(`Máy chủ API không dùng được (${why}) — gọi thẳng ${directGatewayLabel(conn)} từ thiết bị…`);
      await runDirectDeepSeekByok(conn, chatInput, params.signal, rag.localCitations, callbacks, offline);
      return true;
    }
    if (conn.userAiConfig) {
      try {
        await runUniversalByokFallback(conn, params, query, combinedLocalContext, rag.localCitations, callbacks);
        return true;
      } catch (err) {
        if (isAbort(err)) return true;
      }
    }
    return false;
  };

  // Có máy chủ: gọi server trước (có thể dùng key của máy chủ); server hỏng thì tự gọi thẳng hãng AI bằng key người dùng gắn trên máy.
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
    const why = `${serverHost}: ${fetchErrorDetail(err)}`;
    if (await answerFromDevice(why)) return;
    offline(`Không kết nối được máy chủ AI (${why})${serverSettingHint}`);
    return;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok || !response.body || !contentType.includes("text/event-stream")) {
    const data = (await response.json().catch(() => null)) as ApiError | null;
    // Không phải API của app (trang lỗi HTML, 404/405) hoặc máy chủ chưa phục vụ được thiết bị này ⇒ thử gọi thẳng từ thiết bị.
    const serverUnusable =
      !data?.error ||
      data.error === "AI_NOT_CONFIGURED" ||
      data.error === "UNAUTHORIZED" ||
      data.error === "NOT_FOUND" ||
      data.error === "PAYLOAD_TOO_LARGE";
    if (serverUnusable && (await answerFromDevice(`${serverHost}: HTTP ${response.status}`))) return;
    if (data?.error === "AI_NOT_CONFIGURED") {
      offline("Máy chủ chưa đặt DEEPSEEK_API_KEY — gắn API Key AI ở tab Vision & API để dùng AI Cloud");
      return;
    }
    // Cổng mạng / Vercel 502–504 không trả JSON lỗi chuẩn ⇒ tự hạ cánh sang bộ não Offline thay vì treo trắng
    if (!data && response.status >= 502 && response.status <= 504) {
      offline(`Máy chủ AI đang gián đoạn (HTTP ${response.status})`);
      return;
    }
    if (response.status === 429 || (data?.error === "UPSTREAM_ERROR" && response.status !== 400)) {
      offline(data?.message ?? `Máy chủ AI lỗi (HTTP ${response.status})`);
      return;
    }
    callbacks.onError?.(data?.message ?? `Lỗi máy chủ AI (${serverHost}: HTTP ${response.status})${serverSettingHint}.`);
    return;
  }

  try {
    await readAppStream(response.body, callbacks);
  } catch (err) {
    if (isAbort(err)) return;
    callbacks.onError?.(err instanceof Error ? err.message : "Lỗi đọc luồng phản hồi.");
  }
}

/** DeepSeek tóm tắt 1 lượt hỏi đáp thành bản nháp ca hiện trường; lỗi / offline ⇒ bản nháp dự phòng đã lọc sạch tiêu đề offline. */
export async function extractLearnedCaseFromTurn(params: { question: string; answer: string; modelCodeHint?: string }): Promise<LearnedCaseDraft> {
  const cleanedAnswer = stripOfflineBanner(params.answer);
  const cleanParams = {
    ...params,
    answer: isPoisonedLearnedCaseText(cleanedAnswer) ? "" : cleanedAnswer,
  };
  const fallback = fallbackCaseDraft(cleanParams);
  if (typeof navigator !== "undefined" && !navigator.onLine) return fallback;
  try {
    const conn = await resolveConnection();
    const signal = combineAbortSignal(undefined, EXTRACT_TIMEOUT_MS);
    if (conn.serverless) {
      if (!conn.byokKey) return fallback;
      const res = await fetch(conn.byokChatUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${conn.byokKey}` },
        body: JSON.stringify(buildExtractCaseBody(cleanParams, conn.gateway)),
        signal,
      });
      if (!res.ok) return fallback;
      const out = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return parseCaseDraft(out.choices?.[0]?.message?.content ?? "{}", cleanParams);
    }
    const res = await fetch(`${conn.baseUrl}/api/ai/extract-case`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(conn.token ? { Authorization: `Bearer ${conn.token}` } : {}) },
      body: JSON.stringify({ ...cleanParams, ...(conn.byokKey ? { byokApiKey: conn.byokKey } : {}) }),
      signal,
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as { ok?: boolean; draft?: unknown };
    return data.ok && data.draft ? parseCaseDraft(data.draft, cleanParams) : fallback;
  } catch {
    return fallback;
  }
}
