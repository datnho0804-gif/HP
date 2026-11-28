import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";
import { isSupabaseConfigured } from "@/lib/api/supabase-server";
import { isValidChunk } from "@/lib/knowledge/pack";
import { upsertServerChunks } from "@/lib/knowledge/server-store";
import type { KnowledgeChunk, KnowledgeContributeResponse } from "@/types/contracts";

/**
 * POST /api/knowledge/contribute  body: { chunks: KnowledgeChunk[] }
 * Thiết bị gửi ca hiện trường, công thức, phần kỹ sư sửa lên máy chủ để các thiết bị khác cùng học.
 * Thiết bị KHÔNG được tự gắn "verified" (chỉ Kỹ sư trưởng xác nhận) và không được gửi "web-harvest".
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_ORIGINS = new Set(["field-case", "calibration", "engineer-correction", "manual-import"]);

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;
  if (!isSupabaseConfigured()) {
    return apiError(req, 503, "SUPABASE_NOT_CONFIGURED", "Chưa cấu hình Supabase — dữ liệu vẫn được học trên máy.");
  }
  const body = await readJsonBody(req, 4 * 1024 * 1024);
  if (!body.ok) return body.response;
  const raw = (body.data as { chunks?: unknown })?.chunks;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500) {
    return apiError(req, 400, "BAD_REQUEST", "chunks phải là mảng 1–500 phần tử.");
  }
  const chunks: KnowledgeChunk[] = [];
  for (const [i, c] of raw.entries()) {
    if (!isValidChunk(c) || !ALLOWED_ORIGINS.has(c.origin)) {
      return apiError(req, 400, "BAD_REQUEST", `chunks[${i}] không hợp lệ hoặc nguồn không được phép.`);
    }
    chunks.push({ ...c, trust: c.trust === "verified" ? "field-verified" : c.trust });
  }
  try {
    const r = await upsertServerChunks(chunks);
    const result: KnowledgeContributeResponse = { ok: true, ...r };
    return json(req, result);
  } catch (e) {
    return apiError(req, 502, "UPSTREAM_ERROR", `Supabase: ${e instanceof Error ? e.message : String(e)}`);
  }
}
