/**
 * Hopphat TechOps Pro — Giai đoạn 4 (v3.0.0)
 * Micro-Backend Cloudflare Worker 0 đồng (100.000 request/ngày miễn phí)
 * Đường dẫn đích trong repo: `workers/hopphat-techops-edge.ts`
 *
 * Các nhóm Endpoint cần server:
 *  1. GET /api/health — Kiểm tra kết nối Worker & Cloudflare KV
 *  2. POST & GET /api/webhooks/morning-briefing — Nhận bản tin sáng 07:00 từ GitHub Actions HP-RT
 *     (Hỗ trợ ký HMAC-SHA256 qua `x-briefing-signature: sha256=<hex>` hoặc fallback `x-briefing-secret`)
 *  3. GET, PUT & DELETE /api/sync/vault — Đồng bộ 2 chiều Điện thoại <-> PC có kiểm soát phiên bản
 *     (optimistic lock + schemaVersion + lưu lịch sử tối đa 50 bản snapshot gần nhất)
 *  4. GET & PUT /api/calibration/:batchId — (Optional IDEA.1) Lưu cấu hình màu hạt điều theo mã lô
 *
 * Chính sách lưu trữ KV:
 *  - `morning_briefing:latest`: TTL 7 ngày (tự hết hạn).
 *  - `techops_vault:main` & `techops_vault:meta`: KHÔNG có TTL (tồn tại vĩnh viễn cho đến khi ghi đè hoặc DELETE).
 *  - `vault:history:<version>`: Lưu tối đa 50 bản snapshot gần nhất (tự dọn bản cũ hơn `version - 50`).
 *
 * Yêu cầu cài `@cloudflare/workers-types` (devDependency), bind KV Namespace `TECHOPS_KV` và đặt 2 Secret:
 *  - `SYNC_SECRET` (khóa bảo vệ đồng bộ Điện thoại <-> PC)
 *  - `BRIEFING_WEBHOOK_SECRET` (khóa ký HMAC / xác thực bản tin từ repo Private HP-RT)
 */

import type { KVNamespace } from "@cloudflare/workers-types";

export interface Env {
  TECHOPS_KV: KVNamespace;
  SYNC_SECRET: string;
  BRIEFING_WEBHOOK_SECRET: string;
}

interface VaultMeta {
  version: number;
  schemaVersion: number;
  updatedAt: string | null;
}

const BRIEFING_KEY = "morning_briefing:latest";
const VAULT_DATA_KEY = "techops_vault:main";
const VAULT_META_KEY = "techops_vault:meta";
const VAULT_HISTORY_PREFIX = "vault:history:";
const CALIBRATION_PREFIX = "calibration:";
const HEALTH_PROBE_KEY = "__health_probe__";

const BRIEFING_MAX_BYTES = 100_000; // 100 KB (UTF-8 bytes)
const VAULT_MAX_BYTES = 2_000_000; // 2 MB (UTF-8 bytes)
const CALIBRATION_MAX_BYTES = 20_000; // 20 KB (UTF-8 bytes)
const MAX_VAULT_HISTORY_VERSIONS = 50;
const DEFAULT_SCHEMA_VERSION = 1;

const textEncoder = new TextEncoder();

const ALLOWED_ORIGINS = new Set([
  // Capacitor Android WebView mặc định chạy trên https://localhost (androidScheme: "https")
  "https://localhost",
  "http://localhost:3000",
  "http://localhost:5173", // Vite dev
  "http://localhost:4173", // Vite preview
  "https://datnho0804-gif.github.io",
]);

const KNOWN_EXACT_PATHS = new Set([
  "/api/health",
  "/api/webhooks/morning-briefing",
  "/api/sync/vault",
]);

function normalizePathname(rawPathname: string): string {
  if (rawPathname.length <= 1) return rawPathname;
  return rawPathname.replace(/\/+$/, "");
}

function isCalibrationPath(pathname: string): boolean {
  return /^\/api\/calibration\/[a-zA-Z0-9._-]{1,64}$/.test(pathname);
}

function isKnownPath(pathname: string): boolean {
  return KNOWN_EXACT_PATHS.has(pathname) || isCalibrationPath(pathname);
}

function corsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin =
    origin && ALLOWED_ORIGINS.has(origin)
      ? origin
      : "https://datnho0804-gif.github.io";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, x-briefing-secret, x-briefing-signature, x-sync-secret",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store, max-age=0",
    Vary: "Origin",
    "Content-Type": "application/json; charset=utf-8",
  };
}

function constantTimeEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Log lỗi có cấu trúc dạng JSON (KHÔNG bao giờ log secret hay nội dung body).
 */
function logError(
  level: "warn" | "error",
  path: string,
  method: string,
  origin: string | null,
  error: string,
  extra?: Record<string, unknown>
): void {
  console.error(
    JSON.stringify({
      level,
      path,
      method,
      origin,
      error,
      ...(extra ?? {}),
      at: new Date().toISOString(),
    })
  );
}

function jsonResponse(
  data: unknown,
  status: number,
  origin: string | null
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders(origin),
  });
}

function errorResponse(
  request: Request,
  pathname: string,
  origin: string | null,
  status: number,
  body: Record<string, unknown>,
  logReason: string,
  extra?: Record<string, unknown>
): Response {
  const level = status >= 500 ? "error" : "warn";
  logError(level, pathname, request.method, origin, logReason, extra);
  return jsonResponse(body, status, origin);
}

/**
 * Xác thực chữ ký HMAC-SHA256 (`x-briefing-signature: sha256=<hex>`) trên raw body.
 */
async function verifyHmacSha256Signature(
  rawBody: string,
  signatureHeader: string,
  secret: string
): Promise<boolean> {
  if (!secret || !signatureHeader.startsWith("sha256=")) return false;
  const providedHex = signatureHeader.slice("sha256=".length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    textEncoder.encode(rawBody)
  );
  const computedHex = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return constantTimeEquals(providedHex, computedHex);
}

/**
 * Kiểm tra Content-Length trước khi đọc body, sau đó đo đúng số byte UTF-8 bằng TextEncoder.
 */
async function readTextWithByteLimit(
  request: Request,
  pathname: string,
  maxBytes: number,
  tooLargeMessage: string,
  origin: string | null
): Promise<{ ok: true; text: string; byteLength: number } | { ok: false; response: Response }> {
  const contentLengthHeader = request.headers.get("Content-Length");
  if (contentLengthHeader !== null) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      return {
        ok: false,
        response: errorResponse(
          request,
          pathname,
          origin,
          413,
          { ok: false, error: tooLargeMessage },
          "Content-Length exceeds limit",
          { declaredBytes, maxBytes }
        ),
      };
    }
  }

  const text = await request.text();
  const actualBytes = textEncoder.encode(text).length;
  if (actualBytes > maxBytes) {
    return {
      ok: false,
      response: errorResponse(
        request,
        pathname,
        origin,
        413,
        { ok: false, error: tooLargeMessage },
        "Body byte length exceeds limit",
        { actualBytes, maxBytes }
      ),
    };
  }

  return { ok: true, text, byteLength: actualBytes };
}

/**
 * Parse JSON lưu trong KV có bọc try/catch, log debug và trả HTTP 500 kèm đủ CORS header.
 */
function parseStoredJson(
  request: Request,
  pathname: string,
  raw: string,
  key: string,
  origin: string | null
): { ok: true; value: unknown } | { ok: false; response: Response } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch (err) {
    return {
      ok: false,
      response: errorResponse(
        request,
        pathname,
        origin,
        500,
        {
          ok: false,
          error: "Stored data is corrupt",
          message:
            "Dữ liệu lưu trên máy chủ bị lỗi định dạng. Vui lòng đồng bộ lại hoặc đặt lại kho dữ liệu.",
          key,
        },
        err instanceof Error ? err.message : "Stored JSON parse failed",
        { key, length: raw.length, firstChars: raw.slice(0, 200) }
      ),
    };
  }
}

/**
 * Parse JSON từ body request có bọc try/catch và trả HTTP 400 tiếng Việt kèm CORS.
 */
function parseRequestJson(
  request: Request,
  pathname: string,
  raw: string,
  origin: string | null
): { ok: true; value: unknown } | { ok: false; response: Response } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return {
      ok: false,
      response: errorResponse(
        request,
        pathname,
        origin,
        400,
        {
          ok: false,
          error: "Dữ liệu gửi lên không đúng định dạng JSON hợp lệ.",
        },
        "Invalid request JSON",
        { length: raw.length }
      ),
    };
  }
}

async function readVaultMeta(
  request: Request,
  pathname: string,
  env: Env,
  origin: string | null
): Promise<{ ok: true; meta: VaultMeta } | { ok: false; response: Response }> {
  const rawMeta = await env.TECHOPS_KV.get(VAULT_META_KEY);
  if (!rawMeta) {
    return {
      ok: true,
      meta: {
        version: 0,
        schemaVersion: DEFAULT_SCHEMA_VERSION,
        updatedAt: null,
      },
    };
  }

  const parsed = parseStoredJson(request, pathname, rawMeta, VAULT_META_KEY, origin);
  if (!parsed.ok) return parsed;

  const obj = parsed.value as Partial<VaultMeta> | null;
  if (
    !obj ||
    typeof obj !== "object" ||
    typeof obj.version !== "number" ||
    !Number.isInteger(obj.version) ||
    obj.version < 0
  ) {
    return {
      ok: false,
      response: errorResponse(
        request,
        pathname,
        origin,
        500,
        {
          ok: false,
          error: "Stored data is corrupt",
          message: "Thông tin phiên bản kho dữ liệu bị lỗi. Vui lòng kiểm tra lại.",
          key: VAULT_META_KEY,
        },
        "Invalid vault meta shape",
        { key: VAULT_META_KEY, length: rawMeta.length, firstChars: rawMeta.slice(0, 200) }
      ),
    };
  }

  const schemaVersion =
    typeof obj.schemaVersion === "number" &&
    Number.isInteger(obj.schemaVersion) &&
    obj.schemaVersion >= 1
      ? obj.schemaVersion
      : DEFAULT_SCHEMA_VERSION;

  return {
    ok: true,
    meta: {
      version: obj.version,
      schemaVersion,
      updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
    },
  };
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = normalizePathname(url.pathname);
    const origin = request.headers.get("Origin");

    // P3: OPTIONS chỉ trả 204 cho các path hợp lệ; path lạ trả 404
    if (request.method === "OPTIONS") {
      if (!isKnownPath(pathname)) {
        return errorResponse(
          request,
          pathname,
          origin,
          404,
          { ok: false, error: "Không tìm thấy đường dẫn API yêu cầu." },
          "Unknown path on OPTIONS"
        );
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    // 1. Health check (kiểm tra thực tế KV binding)
    if (pathname === "/api/health" && request.method === "GET") {
      try {
        await env.TECHOPS_KV.get(HEALTH_PROBE_KEY);
        return jsonResponse(
          {
            ok: true,
            kv: "ok",
            service: "hopphat-techops-edge",
            timestamp: new Date().toISOString(),
          },
          200,
          origin
        );
      } catch (err) {
        return errorResponse(
          request,
          pathname,
          origin,
          503,
          {
            ok: false,
            kv: "unavailable",
            error: "Không thể kết nối kho lưu trữ KV trên máy chủ.",
          },
          err instanceof Error ? err.message : "KV health probe failed"
        );
      }
    }

    // 2. Webhook Bản tin sáng 07:00 từ GitHub Actions HP-RT
    if (pathname === "/api/webhooks/morning-briefing") {
      if (request.method === "POST") {
        const bodyResult = await readTextWithByteLimit(
          request,
          pathname,
          BRIEFING_MAX_BYTES,
          "Dung lượng bản tin vượt quá giới hạn 100 KB.",
          origin
        );
        if (!bodyResult.ok) return bodyResult.response;

        // Hỗ trợ HMAC-SHA256 (IDEA.4) và fallback x-briefing-secret để tương thích ngược
        const signatureHeader = request.headers.get("x-briefing-signature");
        const legacySecret = request.headers.get("x-briefing-secret") ?? "";
        const expectedSecret = env.BRIEFING_WEBHOOK_SECRET || "";

        const isAuthorized = signatureHeader
          ? await verifyHmacSha256Signature(
              bodyResult.text,
              signatureHeader,
              expectedSecret
            )
          : constantTimeEquals(legacySecret, expectedSecret);

        if (!isAuthorized) {
          return errorResponse(
            request,
            pathname,
            origin,
            401,
            { ok: false, error: "Khóa hoặc chữ ký xác thực bản tin sáng không hợp lệ." },
            "Unauthorized morning-briefing POST",
            { length: bodyResult.byteLength }
          );
        }

        const parsed = parseRequestJson(request, pathname, bodyResult.text, origin);
        if (!parsed.ok) return parsed.response;

        await env.TECHOPS_KV.put(BRIEFING_KEY, bodyResult.text, {
          expirationTtl: 7 * 24 * 3600,
        });
        return jsonResponse(
          { ok: true, savedAt: new Date().toISOString() },
          200,
          origin
        );
      }

      if (request.method === "GET") {
        const syncSecret = request.headers.get("x-sync-secret") ?? "";
        if (!constantTimeEquals(syncSecret, env.SYNC_SECRET || "")) {
          return errorResponse(
            request,
            pathname,
            origin,
            401,
            { ok: false, error: "Khóa đồng bộ không hợp lệ." },
            "Unauthorized morning-briefing GET"
          );
        }

        const raw = await env.TECHOPS_KV.get(BRIEFING_KEY);
        if (!raw) {
          return jsonResponse({ ok: true, briefing: null }, 200, origin);
        }

        const parsed = parseStoredJson(request, pathname, raw, BRIEFING_KEY, origin);
        if (!parsed.ok) return parsed.response;

        return jsonResponse({ ok: true, briefing: parsed.value }, 200, origin);
      }
    }

    // 3. Đồng bộ 2 chiều Vault (KHÔNG có TTL — tồn tại vĩnh viễn trên KV)
    if (pathname === "/api/sync/vault") {
      const syncSecret = request.headers.get("x-sync-secret") ?? "";
      if (!constantTimeEquals(syncSecret, env.SYNC_SECRET || "")) {
        return errorResponse(
          request,
          pathname,
          origin,
          401,
          { ok: false, error: "Khóa đồng bộ không hợp lệ." },
          "Unauthorized vault access"
        );
      }

      if (request.method === "GET") {
        const [rawVault, metaResult] = await Promise.all([
          env.TECHOPS_KV.get(VAULT_DATA_KEY),
          readVaultMeta(request, pathname, env, origin),
        ]);
        if (!metaResult.ok) return metaResult.response;

        let vault: unknown = null;
        if (rawVault) {
          const parsedVault = parseStoredJson(
            request,
            pathname,
            rawVault,
            VAULT_DATA_KEY,
            origin
          );
          if (!parsedVault.ok) return parsedVault.response;
          vault = parsedVault.value;
        }

        return jsonResponse(
          {
            ok: true,
            version: metaResult.meta.version,
            schemaVersion: metaResult.meta.schemaVersion,
            updatedAt: metaResult.meta.updatedAt,
            vault,
          },
          200,
          origin
        );
      }

      // TODO: IDEA.5 — Nâng cấp sang Delta Sync ({ baseVersion, changes }) sau khi client hoàn thiện luồng xử lý 409 Conflict từ P0.4 để giảm băng thông 2MB.
      // TODO: IDEA.7 — Phía client gọi /api/sync/vault cần bọc retry 3 lần với exponential backoff (1s, 3s, 9s) khi gặp 5xx hoặc mất sóng xưởng.
      if (request.method === "PUT") {
        const bodyResult = await readTextWithByteLimit(
          request,
          pathname,
          VAULT_MAX_BYTES,
          "Dung lượng kho dữ liệu đồng bộ vượt quá giới hạn 2 MB.",
          origin
        );
        if (!bodyResult.ok) return bodyResult.response;

        const parsedBody = parseRequestJson(request, pathname, bodyResult.text, origin);
        if (!parsedBody.ok) return parsedBody.response;

        const payload = parsedBody.value as {
          version?: unknown;
          schemaVersion?: unknown;
          data?: unknown;
        } | null;

        const hasValidVersion =
          payload &&
          typeof payload === "object" &&
          typeof payload.version === "number" &&
          Number.isInteger(payload.version) &&
          payload.version >= 0 &&
          "data" in payload;

        const hasValidSchemaVersion =
          payload?.schemaVersion === undefined ||
          (typeof payload.schemaVersion === "number" &&
            Number.isInteger(payload.schemaVersion) &&
            payload.schemaVersion >= 1);

        if (!hasValidVersion || !hasValidSchemaVersion) {
          return errorResponse(
            request,
            pathname,
            origin,
            400,
            {
              ok: false,
              error:
                "Gói dữ liệu đồng bộ phải có dạng { version: số nguyên >= 0, schemaVersion?: số nguyên >= 1, data: dữ liệu }.",
            },
            "Invalid vault PUT payload shape",
            { length: bodyResult.byteLength }
          );
        }

        const metaResult = await readVaultMeta(request, pathname, env, origin);
        if (!metaResult.ok) return metaResult.response;

        const {
          version: currentVersion,
          schemaVersion: currentSchemaVersion,
          updatedAt: serverUpdatedAt,
        } = metaResult.meta;

        if (payload.version !== currentVersion) {
          return errorResponse(
            request,
            pathname,
            origin,
            409,
            {
              ok: false,
              error:
                "Dữ liệu trên máy chủ đã được cập nhật từ thiết bị khác. Vui lòng tải phiên bản mới và gộp trước khi lưu.",
              currentVersion,
              currentSchemaVersion,
              serverUpdatedAt,
            },
            "Vault version conflict",
            { clientVersion: payload.version, currentVersion }
          );
        }

        const nextVersion = currentVersion + 1;
        const nextSchemaVersion =
          typeof payload.schemaVersion === "number"
            ? payload.schemaVersion
            : currentSchemaVersion;
        const updatedAt = new Date().toISOString();
        const serializedData = JSON.stringify(payload.data);

        if (textEncoder.encode(serializedData).length > VAULT_MAX_BYTES) {
          return errorResponse(
            request,
            pathname,
            origin,
            413,
            {
              ok: false,
              error: "Dung lượng dữ liệu đồng bộ vượt quá giới hạn 2 MB.",
            },
            "Serialized vault data exceeds limit",
            { length: textEncoder.encode(serializedData).length }
          );
        }

        /**
         * Lưu ý kiến trúc KV (eventual consistency):
         * Cloudflare KV không hỗ trợ transaction nguyên tử giữa 2 key. Ta ghi `data` trước rồi
         * mới nâng `meta.version` (không đặt TTL — vault tồn tại vĩnh viễn); nếu về sau có nhiều
         * thiết bị ghi đồng thời dày đặc, nên chuyển sang Cloudflare Durable Object.
         */
        await env.TECHOPS_KV.put(VAULT_DATA_KEY, serializedData);
        await env.TECHOPS_KV.put(
          VAULT_META_KEY,
          JSON.stringify({
            version: nextVersion,
            schemaVersion: nextSchemaVersion,
            updatedAt,
          })
        );

        // IDEA.6: Lưu bản snapshot rollback (giới hạn 50 bản gần nhất)
        await env.TECHOPS_KV.put(`${VAULT_HISTORY_PREFIX}${nextVersion}`, serializedData);
        if (nextVersion > MAX_VAULT_HISTORY_VERSIONS) {
          const expiredVersion = nextVersion - MAX_VAULT_HISTORY_VERSIONS;
          await env.TECHOPS_KV.delete(`${VAULT_HISTORY_PREFIX}${expiredVersion}`);
        }

        return jsonResponse(
          {
            ok: true,
            version: nextVersion,
            schemaVersion: nextSchemaVersion,
            syncedAt: updatedAt,
          },
          200,
          origin
        );
      }

      if (request.method === "DELETE") {
        await Promise.all([
          env.TECHOPS_KV.delete(VAULT_DATA_KEY),
          env.TECHOPS_KV.delete(VAULT_META_KEY),
        ]);
        return jsonResponse(
          {
            ok: true,
            deletedAt: new Date().toISOString(),
            message: "Đã xóa và đặt lại kho dữ liệu đồng bộ.",
          },
          200,
          origin
        );
      }
    }

    // 4. Optional IDEA.1 — Calibration Profile theo mã lô hạt điều
    if (isCalibrationPath(pathname)) {
      const syncSecret = request.headers.get("x-sync-secret") ?? "";
      if (!constantTimeEquals(syncSecret, env.SYNC_SECRET || "")) {
        return errorResponse(
          request,
          pathname,
          origin,
          401,
          { ok: false, error: "Khóa đồng bộ không hợp lệ." },
          "Unauthorized calibration access"
        );
      }

      const batchId = pathname.slice("/api/calibration/".length);
      const kvKey = `${CALIBRATION_PREFIX}${batchId}`;

      if (request.method === "GET") {
        const raw = await env.TECHOPS_KV.get(kvKey);
        if (!raw) {
          return jsonResponse({ ok: true, batchId, config: null }, 200, origin);
        }
        const parsed = parseStoredJson(request, pathname, raw, kvKey, origin);
        if (!parsed.ok) return parsed.response;
        return jsonResponse(
          { ok: true, batchId, config: parsed.value },
          200,
          origin
        );
      }

      if (request.method === "PUT") {
        const bodyResult = await readTextWithByteLimit(
          request,
          pathname,
          CALIBRATION_MAX_BYTES,
          "Dung lượng cấu hình màu lô hạt vượt quá giới hạn 20 KB.",
          origin
        );
        if (!bodyResult.ok) return bodyResult.response;

        const parsed = parseRequestJson(request, pathname, bodyResult.text, origin);
        if (!parsed.ok) return parsed.response;

        await env.TECHOPS_KV.put(kvKey, bodyResult.text);
        return jsonResponse(
          { ok: true, batchId, savedAt: new Date().toISOString() },
          200,
          origin
        );
      }
    }

    return errorResponse(
      request,
      pathname,
      origin,
      404,
      { ok: false, error: "Không tìm thấy đường dẫn API yêu cầu." },
      "Route not found"
    );
  },
};

export default worker;
