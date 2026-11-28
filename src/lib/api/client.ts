/**
 * Client gọi API cho Track B (chạy phía trình duyệt / WebView Capacitor).
 * - Bản web (PWA): gọi cùng origin `/api/...`.
 * - Bản APK (static export): đặt NEXT_PUBLIC_API_BASE_URL hoặc setting "api.baseUrl".
 * Mọi hàm trả `ApiResult<T>` — KHÔNG ném lỗi mạng, để UI hiển thị trạng thái offline.
 */
import type {
  ApiError,
  ApiResult,
  BackupBundle,
  CopilotRequest,
  CopilotResponse,
  SyncBackupGetResponse,
  SyncBackupListResponse,
  SyncBackupPostResponse,
  VisionMediaType,
  VisionRequest,
  VisionResponse,
} from "@/types/contracts";

export interface ApiClientOptions {
  /** Ghi đè base URL (vd. đọc từ setting "api.baseUrl") */
  baseUrl?: string | null;
  /** Token tùy chọn (chỉ cần khi server đặt TECHOPS_API_TOKEN) */
  token?: string | null;
  signal?: AbortSignal;
}

export function resolveApiBase(opts: ApiClientOptions = {}): string {
  const base = opts.baseUrl?.trim() || process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "";
  return base.replace(/\/+$/, "");
}

export function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

async function request<T>(path: string, init: RequestInit, opts: ApiClientOptions): Promise<ApiResult<T>> {
  if (!isOnline()) return { ok: false, error: "UPSTREAM_ERROR", message: "Đang offline — tính năng này cần mạng." };
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  if (opts.token) headers.set("Authorization", `Bearer ${opts.token}`);
  try {
    const res = await fetch(`${resolveApiBase(opts)}${path}`, { ...init, headers, signal: opts.signal });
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

export async function askCopilot(body: CopilotRequest, opts: ApiClientOptions = {}): Promise<ApiResult<CopilotResponse>> {
  if (!isOnline()) {
    const { runLocalCopilotFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalCopilotFallback(body);
  }
  const res = await request<CopilotResponse>("/api/ai/copilot", { method: "POST", body: JSON.stringify(body) }, opts);
  if (!res.ok && (res.error === "AI_NOT_CONFIGURED" || res.error === "UPSTREAM_ERROR")) {
    const { runLocalCopilotFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalCopilotFallback(body);
  }
  return res;
}

export async function analyzeImage(body: VisionRequest, opts: ApiClientOptions = {}): Promise<ApiResult<VisionResponse>> {
  if (!isOnline()) {
    const { runLocalVisionFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalVisionFallback(body);
  }
  const res = await request<VisionResponse>("/api/ai/vision", { method: "POST", body: JSON.stringify(body) }, opts);
  if (!res.ok && (res.error === "AI_NOT_CONFIGURED" || res.error === "UPSTREAM_ERROR")) {
    const { runLocalVisionFallback } = await import("@/lib/ai/local-rule-engine");
    return runLocalVisionFallback(body);
  }
  return res;
}

export function pushBackup(bundle: BackupBundle, opts: ApiClientOptions = {}) {
  return request<SyncBackupPostResponse>("/api/sync-backup", { method: "POST", body: JSON.stringify(bundle) }, opts);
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
