/** Supabase (server-side, service role) — CHỈ dùng trong /api/sync-backup. Backup tùy chọn. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const BACKUP_TABLE = "backup_snapshots";

let admin: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  admin ??= createClient(process.env.SUPABASE_URL!.trim(), process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

export interface BackupSnapshotRow {
  id: string;
  device_id: string;
  format: string;
  schema_version: number;
  app_version: string | null;
  checksum: string;
  exported_at: string;
  stored_at: string;
  size_bytes: number;
  counts: Record<string, number>;
  payload: unknown;
}
