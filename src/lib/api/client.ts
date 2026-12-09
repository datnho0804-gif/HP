/**
 * Client gọi API cho Track B (chạy phía trình duyệt / WebView Capacitor).
 * - Bản web (PWA): gọi cùng origin `/api/...` (tự đính kèm cấu hình API AI đa hãng của người dùng nếu đã gắn).
 * - Bản APK (static export): gọi trực tiếp API của hãng AI (Gemini / OpenAI / Anthropic / OpenRouter / Groq / DeepSeek / Ollama...)
 *   hoặc qua NEXT_PUBLIC_API_BASE_URL.
 * Mọi hàm trả `ApiResult<T>` — KHÔNG ném lỗi mạng, để UI hiển thị trạng thái offline / fallback nội bộ.
 */
import type {
  AiConnectionTestResult,
  ApiError,
  ApiResult,
  BackupBundle,
  CopilotRequest,
  CopilotResponse,
  SyncBackupGetResponse,
  SyncBackupListResponse,
  SyncBackupPostResponse,
  UserAiConfig,
  VisionMediaType,
  VisionRequest,
  VisionResponse,
} from "@/types/contracts";
import { hasActiveUserAiConfig, loadUserAiConfig } from "@/lib/ai/user-config";

export interface ApiClientOptions {
  /** Ghi đè base URL (vd. đọc từ setting "api.baseUrl") */
  baseUrl?: string | null;
  /** Token tùy chọn (chỉ cần khi server đặt TECHOPS_API_TOKEN) */
  token?: string | null;
  signal?: AbortSignal;
}

/**
 * Tự động đọc `api.baseUrl` và `api.token` từ IndexedDB nếu người gọi không truyền đè.
 * Giúp cấu hình "URL máy chủ" trong Cài đặt thiết bị có hiệu lực trên APK cho mọi API client.
 */
export async function resolveRuntimeApiOptions(opts: ApiClientOptions = {}): Promise<ApiClientOptions> {
  if (opts.baseUrl !== undefined && opts.token !== undefined) return opts;
  if (typeof indexedDB === "undefined") return opts;
  try {
    const { SETTING_KEYS, getDb, getSetting } = await import("@/lib/db");
    const db = getDb();
    const [savedBaseUrl, savedToken] = await Promise.all([
      opts.baseUrl === undefined ? getSetting<string>(db, SETTING_KEYS.apiBaseUrl, "") : Promise.resolve(opts.baseUrl),
      opts.token === undefined ? getSetting<string>(db, SETTING_KEYS.apiToken, "") : Promise.resolve(opts.token),
    ]);
    return {
      ...opts,
      baseUrl: opts.baseUrl === undefined ? savedBaseUrl : opts.baseUrl,
      token: opts.token === undefined ? savedToken : opts.token,
    };
  } catch {
    return opts;
  }
}

export function resolveApiBase(opts: ApiClientOptions = {}): string {
  const base = opts.baseUrl?.trim() || process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "";
  return base.replace(/\/+$/, "");
}

export function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

/** Bản APK / GitHub Pages không có máy chủ API (chưa cài NEXT_PUBLIC_API_BASE_URL hay api.baseUrl). */
export function isStaticBuildWithoutServer(opts: ApiClientOptions): boolean {
  const target = process.env.NEXT_PUBLIC_BUILD_TARGET;
  return (target === "capacitor" || target === "pages") && !resolveApiBase(opts);
}

async function request<T>(path: string, init: RequestInit, opts: ApiClientOptions): Promise<ApiResult<T>> {
  if (!isOnline()) return { ok: false, error: "UPSTREAM_ERROR", message: "Đang offline — tính năng này cần mạng." };
  const resolvedOpts = await resolveRuntimeApiOptions(opts);
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  if (resolvedOpts.token) headers.set("Authorization", `Bearer ${resolvedOpts.token}`);
  try {
    const res = await fetch(`${resolveApiBase(resolvedOpts)}${path}`, { ...init, headers, signal: resolvedOpts.signal });
    const data = (await res.json().catch(() => null)) as T | ApiError | null;
    if (data && typeof data === "object" && "ok" in data) return data;
    return { ok: false, error: "UPSTREAM_ERROR", message: `Phản hồi không hợp lệ (HTTP ${res.status}).` };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, error: "UPSTREAM_ERROR", message: "Đã huỷ yêu cầu." };
    }
    return { ok: false, error: "UPSTREAM_ERROR", message: "Không kết nối được máy chủ." };
  }
}

export function isApiError(r: ApiResult<unknown>): r is ApiError {
  return typeof r === "object" && r !== null && (r as ApiError).ok === false;
}

function getEffectiveProviderConfig(explicit?: UserAiConfig): UserAiConfig | undefined {
  if (explicit && hasActiveUserAiConfig(explicit)) return explicit;
  if (typeof window === "undefined") return undefined;
  const saved = loadUserAiConfig();
  return hasActiveUserAiConfig(saved) ? saved : undefined;
}

/** Nhận diện model nội bộ chạy trên thiết bị (bao gồm hopphat-local-* và hopphat-ai-agent-v3-local). */
export function isLocalAiModel(model: string): boolean {
  const m = model.trim().toLowerCase();
  return m.startsWith("hopphat-local") || m.endsWith("-local") || m.startsWith("hopphat-ai-agent");
}

/**
 * Hỏi Copilot. Trên thiết bị có IndexedDB:
 *  1. tự truy xuất tri thức liên quan (ca hiện trường, công thức, kỹ sư sửa, tài liệu web đã thu thập) gửi kèm (RAG);
 *  2. offline / chưa cài AI ⇒ câu trả lời nội bộ kèm trích đoạn tài liệu liên quan;
 *  3. ghi nhật ký hỏi đáp để kỹ sư đánh giá / sửa ⇒ app học thêm.
 */
export async function askCopilot(body: CopilotRequest, opts: ApiClientOptions = {}): Promise<ApiResult<CopilotResponse>> {
  const enriched: CopilotRequest = { ...body };
  let db: import("@/lib/db").TechOpsDB | null = null;
  if (typeof indexedDB !== "undefined") {
    try {
      const { SETTING_KEYS, getDb, getSetting } = await import("@/lib/db");
      db = getDb();
      // Học hằng ngày (tối đa 1 lần/ngày, chạy nền): ca hiện trường → kho tri thức; có mạng thì đồng bộ máy chủ.
      const dbForDaily = db;
      void import("@/lib/knowledge/daily")
        .then(({ runDailyLearning }) => runDailyLearning(dbForDaily))
        .catch(() => undefined);
      if (!enriched.knowledge) {
        const { retrieveForQuestion } = await import("@/lib/knowledge/store");
        enriched.knowledge = (await retrieveForQuestion(db, body.question, { machineCode: body.context?.modelCode })).snippets;
      }
      enriched.webSearch ??= await getSetting<boolean>(db, SETTING_KEYS.aiWebSearch, true);
      enriched.mode ??= await getSetting<"fast" | "deep">(db, SETTING_KEYS.aiMode, "fast");
    } catch {
      /* lỗi kho tri thức không được chặn câu hỏi */
    }
  }

  let res = await askCopilotRaw(enriched, opts);
  if (res.ok && isLocalAiModel(res.model) && enriched.knowledge?.length && !res.sources?.length) {
    const { withLocalKnowledge } = await import("@/lib/ai/rag");
    res = withLocalKnowledge(res, enriched.knowledge);
  }
  if (res.ok && db) {
    try {
      const { recordInteraction } = await import("@/lib/knowledge/learning");
      const it = await recordInteraction(db, {
        kind: "copilot",
        question: body.question,
        answer: res.answer,
        machineCode: body.context?.modelCode ?? null,
        sources: res.sources ?? [],
        model: res.model,
      });
      res = { ...res, interactionId: it.id };

      // Tự động chưng cất & ghi nhớ tri thức từ các lượt hỏi đáp Cloud AI có chiều sâu
      if (!isLocalAiModel(res.model)) {
        const { SETTING_KEYS, getSetting } = await import("@/lib/db");
        const autoMem = await getSetting<boolean>(db, SETTING_KEYS.aiAutoMemorize, true);
        if (autoMem !== false) {
          const { memorizeAiAnswer } = await import("@/lib/knowledge/auto-memory");
          await memorizeAiAnswer(db, {
            question: body.question,
            answer: res.answer,
            machineCode: body.context?.modelCode ?? null,
            sources: res.sources ?? [],
            model: res.model,
          });
        }
      }
    } catch {
      /* không ghi được nhật ký / bộ nhớ thì vẫn trả câu trả lời */
    }
  }
  return res;
}

export interface AiResearchClientResult {
  ok: true;
  text: string;
  model: string;
  sources: import("@/types/contracts").AiSource[];
  usage: { inputTokens: number; outputTokens: number };
}

/**
 * Gọi API AI tích hợp để thực hiện 1 chu kỳ nghiên cứu tài liệu / học thuật.
 * Tự chuyển tiếp qua `/api/ai/research` trên Web PWA (tránh CORS) hoặc gọi trực tiếp trên Android APK.
 */
export async function runAiResearch(
  prompt: string,
  opts: {
    webSearch?: boolean;
    deep?: boolean;
    providerConfig?: UserAiConfig;
    api?: ApiClientOptions;
  } = {},
): Promise<ApiResult<AiResearchClientResult>> {
  if (!isOnline()) {
    return { ok: false, error: "UPSTREAM_ERROR", message: "Đang ngoại tuyến — tạm hoãn nghiên cứu Cloud AI." };
  }
  const providerConfig = getEffectiveProviderConfig(opts.providerConfig);
  if (!providerConfig) {
    return {
      ok: false,
      error: "AI_NOT_CONFIGURED",
      message: "Chưa gắn API Key AI — mở tab Vision & API hoặc Cài đặt để kích hoạt nghiên cứu Cloud AI liên tục.",
    };
  }

  const apiOpts = await resolveRuntimeApiOptions(opts.api ?? {});
  const webSearch = opts.webSearch !== false;
  const deep = opts.deep !== false;

  if (isStaticBuildWithoutServer(apiOpts)) {
    const { callAiResearchCompletion } = await import("@/lib/ai/providers");
    const out = await callAiResearchCompletion(prompt, providerConfig, { webSearch, deep, signal: apiOpts.signal });
    if (!out.ok) {
      return {
        ok: false,
        error: out.status === 429 ? "RATE_LIMITED" : "UPSTREAM_ERROR",
        message: out.message,
      };
    }
    return out;
  }

  const relay = await request<AiResearchClientResult>(
    "/api/ai/research",
    {
      method: "POST",
      body: JSON.stringify({ prompt, webSearch, deep, providerConfig }),
    },
    apiOpts,
  );
  if (!relay.ok && (relay.message.includes("HTTP 404") || relay.message.includes("HTTP 405") || relay.message.includes("HTTP 501"))) {
    const { callAiResearchCompletion } = await import("@/lib/ai/providers");
    const out = await callAiResearchCompletion(prompt, providerConfig, { webSearch, deep, signal: apiOpts.signal });
    if (!out.ok) {
      return {
        ok: false,
        error: out.status === 429 ? "RATE_LIMITED" : "UPSTREAM_ERROR",
        message: out.message,
      };
    }
    return out;
  }
  return relay;
}

async function askCopilotRaw(body: CopilotRequest, opts: ApiClientOptions = {}): Promise<ApiResult<CopilotResponse>> {
  if (!isOnline()) {
    const { runLocalCopilotFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalCopilotFallback(body);
  }

  const resolvedOpts = await resolveRuntimeApiOptions(opts);
  const providerConfig = getEffectiveProviderConfig(body.providerConfig);

  // Khi có gắn API AI riêng của người dùng:
  if (providerConfig) {
    // 1) Bản APK / Static Hosting không có server API → gọi trực tiếp tới hãng AI từ thiết bị
    if (isStaticBuildWithoutServer(resolvedOpts)) {
      const { callUniversalCopilot } = await import("@/lib/ai/providers");
      return callUniversalCopilot(body, providerConfig, resolvedOpts.signal);
    }
    // 2) Bản Web PWA có Next.js server → chuyển qua /api/ai/copilot để tránh lỗi CORS cho mọi hãng
    const payload: CopilotRequest = { ...body, providerConfig };
    const relay = await request<CopilotResponse>("/api/ai/copilot", { method: "POST", body: JSON.stringify(payload) }, resolvedOpts);
    // Nếu không có server (vd. chạy file tĩnh), thử gọi trực tiếp từ trình duyệt
    if (!relay.ok && (relay.message.includes("HTTP 404") || relay.message.includes("HTTP 405") || relay.message.includes("HTTP 501"))) {
      const { callUniversalCopilot } = await import("@/lib/ai/providers");
      return callUniversalCopilot(body, providerConfig, resolvedOpts.signal);
    }
    return relay;
  }

  // Không gắn key riêng → gọi server mặc định; nếu chưa cấu hình / lỗi mạng thì chuyển Local Rule-Engine
  if (isStaticBuildWithoutServer(resolvedOpts)) {
    const { runLocalCopilotFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalCopilotFallback(body);
  }

  const res = await request<CopilotResponse>("/api/ai/copilot", { method: "POST", body: JSON.stringify(body) }, resolvedOpts);
  if (!res.ok && (res.error === "AI_NOT_CONFIGURED" || res.error === "UPSTREAM_ERROR")) {
    const { runLocalCopilotFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalCopilotFallback(body);
  }
  return res;
}

function isVisionRelayNetworkOrServerFailure(relay: ApiError): boolean {
  if (relay.message.includes("Đã huỷ yêu cầu")) return false;
  const msg = relay.message;
  const err = String(relay.error ?? "");
  return (
    err === "NETWORK_ERROR" ||
    msg.includes("Không kết nối được máy chủ") ||
    /Failed to fetch|NetworkError|Load failed|NETWORK_ERROR|ECONNREFUSED|ETIMEDOUT/i.test(msg) ||
    /HTTP\s*(404|405|501|502|503|504)\b/i.test(msg) ||
    msg.includes("Phản hồi không hợp lệ")
  );
}

export async function analyzeImage(body: VisionRequest, opts: ApiClientOptions = {}): Promise<ApiResult<VisionResponse>> {
  if (!isOnline()) {
    const { runLocalVisionFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalVisionFallback(body);
  }

  const resolvedOpts = await resolveRuntimeApiOptions(opts);
  const providerConfig = getEffectiveProviderConfig(body.providerConfig);

  if (providerConfig) {
    if (isStaticBuildWithoutServer(resolvedOpts)) {
      const { callUniversalVision } = await import("@/lib/ai/providers");
      return callUniversalVision(body, providerConfig, resolvedOpts.signal);
    }
    const payload: VisionRequest = { ...body, providerConfig };
    const relay = await request<VisionResponse>("/api/ai/vision", { method: "POST", body: JSON.stringify(payload) }, resolvedOpts);
    if (!relay.ok && isVisionRelayNetworkOrServerFailure(relay)) {
      const { callUniversalVision } = await import("@/lib/ai/providers");
      return callUniversalVision(body, providerConfig, resolvedOpts.signal);
    }
    return relay;
  }

  if (isStaticBuildWithoutServer(resolvedOpts)) {
    const { runLocalVisionFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalVisionFallback(body);
  }

  const res = await request<VisionResponse>("/api/ai/vision", { method: "POST", body: JSON.stringify(body) }, resolvedOpts);
  if (!res.ok && (res.error === "AI_NOT_CONFIGURED" || res.error === "UPSTREAM_ERROR")) {
    const { runLocalVisionFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalVisionFallback(body);
  }
  return res;
}

export async function testAiProviderConnection(
  config: UserAiConfig,
  opts: ApiClientOptions = {},
): Promise<AiConnectionTestResult> {
  if (!isOnline()) {
    const { resolveEffectiveAiConfig } = await import("@/lib/ai/providers");
    const r = resolveEffectiveAiConfig(config);
    return {
      ok: false,
      provider: r.provider,
      providerLabel: r.preset.label,
      model: r.model,
      latencyMs: 0,
      error: "Thiết bị đang ngoại tuyến (Offline) — cần kết nối mạng để kiểm tra API AI.",
    };
  }

  const resolvedOpts = await resolveRuntimeApiOptions(opts);

  if (isStaticBuildWithoutServer(resolvedOpts)) {
    const { testUniversalAiConnection } = await import("@/lib/ai/providers");
    return testUniversalAiConnection(config, resolvedOpts.signal);
  }

  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (resolvedOpts.token) headers.Authorization = `Bearer ${resolvedOpts.token}`;
    const res = await fetch(`${resolveApiBase(resolvedOpts)}/api/ai/test`, {
      method: "POST",
      headers,
      body: JSON.stringify(config),
      signal: resolvedOpts.signal,
    });
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as AiConnectionTestResult | null;
      if (data && typeof data === "object" && "ok" in data) return data;
    }
  } catch {
    // Fallback sang kiểm tra trực tiếp phía trình duyệt
  }

  const { testUniversalAiConnection } = await import("@/lib/ai/providers");
  return testUniversalAiConnection(config, resolvedOpts.signal);
}

export async function pushBackup(bundle: BackupBundle, opts: ApiClientOptions = {}) {
  const { prepareBundleForCloudSync } = await import("@/lib/offline-backup");
  const prepared = await prepareBundleForCloudSync(bundle);
  const res = await request<SyncBackupPostResponse>(
    "/api/sync-backup",
    { method: "POST", body: JSON.stringify(prepared.bundle) },
    opts,
  );
  if (res.ok && prepared.omittedPhotos) {
    return {
      ...res,
      warning: res.warning ?? prepared.notice,
      omittedCollections: res.omittedCollections ?? ["guidedPhotos" as const],
    };
  }
  return res;
}

export function listBackups(query: { deviceId?: string; limit?: number } = {}, opts: ApiClientOptions = {}) {
  const qs = new URLSearchParams();
  if (query.deviceId) qs.set("deviceId", query.deviceId);
  if (query.limit) qs.set("limit", String(query.limit));
  const suffix = qs.size ? `?${qs.toString()}` : "";
  return request<SyncBackupListResponse>(`/api/sync-backup${suffix}`, { method: "GET" }, opts);
}

export function fetchBackup(id: string, opts: ApiClientOptions = {}) {
  return request<SyncBackupGetResponse>(`/api/sync-backup?id=${encodeURIComponent(id)}`, { method: "GET" }, opts);
}

/** File/Blob ảnh → base64 thuần cho VisionRequest (không tiền tố data:). */
export async function blobToBase64(blob: Blob): Promise<{ imageBase64: string; mediaType: VisionMediaType }> {
  const allowed: VisionMediaType[] = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const mediaType = (allowed.includes(blob.type as VisionMediaType) ? blob.type : "image/jpeg") as VisionMediaType;
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buf.length; i += 0x8000) binary += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { imageBase64: btoa(binary), mediaType };
}
