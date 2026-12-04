/** Helpers cho Route Handlers: CORS (bản APK Capacitor), JSON, giới hạn body, token tùy chọn. */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { ApiError, ApiErrorCode } from "@/types/contracts";

/** capacitor://localhost, http(s)://localhost[:port] luôn được phép (APK + dev). */
const LOCAL_ORIGIN = /^(capacitor|https?):\/\/localhost(:\d+)?$/;

function extraOrigins(): string[] {
  return (process.env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const headers: Record<string, string> = { Vary: "Origin" };
  if (origin && (LOCAL_ORIGIN.test(origin) || extraOrigins().includes(origin))) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-TechOps-Token";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

export function preflight(req: Request): NextResponse {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

export function json<T>(req: Request, body: T, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { ...corsHeaders(req), "Cache-Control": "no-store" } });
}

export function apiError(req: Request, status: number, error: ApiErrorCode, message: string): NextResponse {
  const body: ApiError = { ok: false, error, message };
  return json(req, body, status);
}

/**
 * Token TÙY CHỌN: chỉ kiểm khi biến môi trường TECHOPS_API_TOKEN được đặt (mặc định tắt — Single-User, không đăng nhập).
 * Gửi qua `Authorization: Bearer <token>` hoặc `X-TechOps-Token`.
 */
export function checkOptionalToken(req: Request): NextResponse | null {
  const expected = process.env.TECHOPS_API_TOKEN?.trim();
  if (!expected) return null;
  const auth = req.headers.get("authorization");
  const provided = (auth?.startsWith("Bearer ") ? auth.slice(7) : req.headers.get("x-techops-token"))?.trim() ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length === b.length && timingSafeEqual(a, b)) return null;
  return apiError(req, 401, "UNAUTHORIZED", "Thiếu hoặc sai token API (TECHOPS_API_TOKEN).");
}

export async function readJsonBody(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; data: unknown; bytes: number } | { ok: false; response: NextResponse }> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, response: apiError(req, 413, "PAYLOAD_TOO_LARGE", `Dữ liệu vượt ${Math.round(maxBytes / 1024)} KB.`) };
  }

  let text: string;
  let bytes = 0;

  if (req.body) {
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          bytes += value.byteLength;
          if (bytes > maxBytes) {
            await reader.cancel().catch(() => undefined);
            return {
              ok: false,
              response: apiError(req, 413, "PAYLOAD_TOO_LARGE", `Dữ liệu vượt ${Math.round(maxBytes / 1024)} KB.`),
            };
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    text = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString("utf8");
  } else {
    text = await req.text();
    bytes = Buffer.byteLength(text, "utf8");
    if (bytes > maxBytes) {
      return { ok: false, response: apiError(req, 413, "PAYLOAD_TOO_LARGE", `Dữ liệu vượt ${Math.round(maxBytes / 1024)} KB.`) };
    }
  }

  try {
    return { ok: true, data: JSON.parse(text), bytes };
  } catch {
    return { ok: false, response: apiError(req, 400, "BAD_REQUEST", "Body không phải JSON hợp lệ.") };
  }
}

/**
 * Bí mật BẮT BUỘC cho tác vụ tốn phí (vd. thu thập tri thức bằng AI + web search).
 * Chấp nhận `Authorization: Bearer <CRON_SECRET>` (Vercel Cron) hoặc `<TECHOPS_API_TOKEN>`.
 * Chưa đặt biến nào ⇒ từ chối, để người lạ không tiêu hạn mức AI của chủ app.
 */
export function checkRequiredSecret(req: Request): NextResponse | null {
  const secrets = [process.env.CRON_SECRET, process.env.TECHOPS_API_TOKEN].map((s) => s?.trim()).filter((s): s is string => Boolean(s));
  if (secrets.length === 0) {
    return apiError(req, 503, "UNAUTHORIZED", "Chưa đặt CRON_SECRET hoặc TECHOPS_API_TOKEN — tác vụ tốn phí này bị khoá.");
  }
  const auth = req.headers.get("authorization");
  const provided = (auth?.startsWith("Bearer ") ? auth.slice(7) : req.headers.get("x-techops-token"))?.trim() ?? "";
  const a = Buffer.from(provided);
  for (const s of secrets) {
    const b = Buffer.from(s);
    if (a.length === b.length && timingSafeEqual(a, b)) return null;
  }
  return apiError(req, 401, "UNAUTHORIZED", "Sai hoặc thiếu bí mật xác thực.");
}

