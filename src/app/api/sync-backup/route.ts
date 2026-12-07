import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";
import { BACKUP_TABLE, getSupabaseAdmin, type BackupSnapshotRow } from "@/lib/api/supabase-server";
import { prepareBundleForCloudSync, validateBackupBundle } from "@/lib/offline-backup";
import type {
  BackupBundle,
  SyncBackupGetResponse,
  SyncBackupListItem,
  SyncBackupListResponse,
  SyncBackupPostResponse,
} from "@/types/contracts";

/**
 * /api/sync-backup — sao lưu TÙY CHỌN lên Supabase (app vẫn chạy 100% offline khi chưa cấu hình).
 *   POST  body = BackupBundle        → lưu snapshot (trùng checksum + deviceId ⇒ không ghi lại; > 4 MB lược guidedPhotos)
 *   GET   ?deviceId=&limit=          → danh sách snapshot (metadata)
 *   GET   ?id=<uuid>                 → bundle đầy đủ để khôi phục
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 20 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_COLUMNS = "id, device_id, checksum, exported_at, stored_at, size_bytes, counts";

function notConfigured(req: Request) {
  return apiError(req, 503, "SUPABASE_NOT_CONFIGURED", "Chưa cấu hình Supabase — dữ liệu vẫn an toàn trong máy (IndexedDB).");
}

function toListItem(row: Pick<BackupSnapshotRow, "id" | "device_id" | "checksum" | "exported_at" | "stored_at" | "size_bytes" | "counts">): SyncBackupListItem {
  return {
    id: row.id,
    deviceId: row.device_id,
    checksum: row.checksum,
    exportedAt: row.exported_at,
    storedAt: row.stored_at,
    sizeBytes: row.size_bytes,
    counts: row.counts,
  };
}

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;
  const supabase = getSupabaseAdmin();
  if (!supabase) return notConfigured(req);

  const body = await readJsonBody(req, MAX_BODY);
  if (!body.ok) return body.response;
  const check = await validateBackupBundle(body.data);
  if (!check.ok) {
    const mismatch = check.errors.some((e) => e.startsWith("Checksum"));
    return apiError(req, mismatch ? 422 : 400, mismatch ? "CHECKSUM_MISMATCH" : "BAD_REQUEST", check.errors.join(" "));
  }
  const prepared = await prepareBundleForCloudSync(check.bundle);
  const bundle = prepared.bundle;
  const storedBytes = prepared.omittedPhotos ? prepared.sizeBytes : body.bytes;
  const warningFields = prepared.omittedPhotos
    ? { warning: prepared.notice, omittedCollections: ["guidedPhotos" as const] }
    : {};

  const existing = await supabase
    .from(BACKUP_TABLE)
    .select("id, stored_at")
    .eq("device_id", bundle.deviceId)
    .eq("checksum", bundle.checksum)
    .maybeSingle();
  if (existing.error) return apiError(req, 502, "UPSTREAM_ERROR", `Supabase: ${existing.error.message}`);
  if (existing.data) {
    const result: SyncBackupPostResponse = {
      ok: true,
      id: existing.data.id as string,
      checksum: bundle.checksum,
      storedAt: existing.data.stored_at as string,
      deduplicated: true,
      ...warningFields,
    };
    return json(req, result);
  }

  const inserted = await supabase
    .from(BACKUP_TABLE)
    .insert({
      device_id: bundle.deviceId,
      format: bundle.format,
      schema_version: bundle.schemaVersion,
      app_version: bundle.appVersion,
      checksum: bundle.checksum,
      exported_at: bundle.exportedAt,
      size_bytes: storedBytes,
      counts: bundle.counts,
      payload: bundle,
    })
    .select("id, stored_at")
    .single();
  if (inserted.error) return apiError(req, 502, "UPSTREAM_ERROR", `Supabase: ${inserted.error.message}`);

  const result: SyncBackupPostResponse = {
    ok: true,
    id: inserted.data.id as string,
    checksum: bundle.checksum,
    storedAt: inserted.data.stored_at as string,
    deduplicated: false,
    ...warningFields,
  };
  return json(req, result, 201);
}

export async function GET(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;
  const supabase = getSupabaseAdmin();
  if (!supabase) return notConfigured(req);

  const url = new URL(req.url);
  const id = url.searchParams.get("id");

  if (id) {
    if (!UUID_RE.test(id)) return apiError(req, 400, "BAD_REQUEST", "id không hợp lệ.");
    const row = await supabase.from(BACKUP_TABLE).select("id, stored_at, payload").eq("id", id).maybeSingle();
    if (row.error) return apiError(req, 502, "UPSTREAM_ERROR", `Supabase: ${row.error.message}`);
    if (!row.data) return apiError(req, 404, "NOT_FOUND", "Không tìm thấy bản sao lưu.");
    const check = await validateBackupBundle(row.data.payload);
    if (!check.ok) return apiError(req, 422, "CHECKSUM_MISMATCH", check.errors.join(" "));
    const result: SyncBackupGetResponse = {
      ok: true,
      id: row.data.id as string,
      storedAt: row.data.stored_at as string,
      bundle: check.bundle satisfies BackupBundle,
    };
    return json(req, result);
  }

  const limitRaw = Number(url.searchParams.get("limit") ?? "20");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, Math.floor(limitRaw)), 100) : 20;
  let query = supabase.from(BACKUP_TABLE).select(LIST_COLUMNS).order("stored_at", { ascending: false }).limit(limit);
  const deviceId = url.searchParams.get("deviceId");
  if (deviceId) query = query.eq("device_id", deviceId);
  const rows = await query;
  if (rows.error) return apiError(req, 502, "UPSTREAM_ERROR", `Supabase: ${rows.error.message}`);

  const result: SyncBackupListResponse = {
    ok: true,
    items: (rows.data as BackupSnapshotRow[]).map(toListItem),
  };
  return json(req, result);
}
