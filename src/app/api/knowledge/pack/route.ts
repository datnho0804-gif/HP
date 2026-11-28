import { apiError, checkOptionalToken, json, preflight } from "@/lib/api/http";
import { isSupabaseConfigured } from "@/lib/api/supabase-server";
import { createKnowledgePack } from "@/lib/knowledge/pack";
import { listServerChunks } from "@/lib/knowledge/server-store";

/**
 * GET /api/knowledge/pack?since=<ISO>&machine=<mã máy>
 * Trả gói tri thức (KnowledgePack) để thiết bị nạp vào IndexedDB dùng offline.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function GET(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;
  if (!isSupabaseConfigured()) {
    return apiError(req, 503, "SUPABASE_NOT_CONFIGURED", "Chưa cấu hình Supabase — kho tri thức máy chủ chưa bật.");
  }
  const url = new URL(req.url);
  const since = url.searchParams.get("since");
  if (since && Number.isNaN(Date.parse(since))) return apiError(req, 400, "BAD_REQUEST", "since không hợp lệ.");
  try {
    const generatedAt = new Date().toISOString();
    const chunks = await listServerChunks({ since, machineCode: url.searchParams.get("machine"), limit: 2000 });
    return json(req, { ok: true, ...(await createKnowledgePack(chunks, generatedAt)) });
  } catch (e) {
    return apiError(req, 502, "UPSTREAM_ERROR", `Supabase: ${e instanceof Error ? e.message : String(e)}`);
  }
}
