/** Kho tri thức phía máy chủ (Supabase bảng knowledge_chunks, service role). Chỉ dùng trong Route Handler. */
import type { KnowledgeChunk, KnowledgeOrigin, KnowledgeTrust } from "@/types/contracts";
import { getSupabaseAdmin } from "../api/supabase-server";

export const KNOWLEDGE_TABLE = "knowledge_chunks";

interface KnowledgeRow {
  chunk_id: string;
  content_hash: string;
  title: string;
  content: string;
  source_url: string | null;
  origin: KnowledgeOrigin;
  trust: KnowledgeTrust;
  machine_codes: string[];
  fetched_at: string;
  updated_at: string;
  source_id: string;
  category: string;
  internal_only: boolean;
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export function toRow(c: KnowledgeChunk): KnowledgeRow {
  return {
    chunk_id: c.id,
    content_hash: c.hash,
    title: c.title.slice(0, 500),
    content: c.content,
    source_url: c.sourceUrl,
    origin: c.origin,
    trust: c.trust,
    machine_codes: c.machineCodes,
    fetched_at: c.fetchedAt,
    updated_at: c.updatedAt,
    source_id: hostOf(c.sourceUrl) ?? c.origin,
    category: c.origin === "web-harvest" ? "web-san-pham" : "ky-thuat",
    internal_only: c.origin !== "web-harvest",
  };
}

export function fromRow(r: KnowledgeRow): KnowledgeChunk {
  return {
    id: r.chunk_id,
    hash: r.content_hash,
    title: r.title,
    content: r.content,
    sourceUrl: r.source_url,
    origin: r.origin,
    trust: r.trust,
    machineCodes: r.machine_codes ?? [],
    fetchedAt: r.fetched_at,
    updatedAt: r.updated_at,
  };
}

const COLUMNS = "chunk_id, content_hash, title, content, source_url, origin, trust, machine_codes, fetched_at, updated_at, source_id, category, internal_only";

/** Ghi đoạn tri thức: bỏ qua đoạn không đổi (cùng id + hash) và đoạn trùng nội dung với id khác. */
export async function upsertServerChunks(chunks: KnowledgeChunk[]): Promise<{ inserted: number; skipped: number }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("SUPABASE_NOT_CONFIGURED");
  let inserted = 0;
  let skipped = 0;
  for (let i = 0; i < chunks.length; i += 100) {
    const batch = chunks.slice(i, i + 100);
    const existing = await supabase
      .from(KNOWLEDGE_TABLE)
      .select("chunk_id, content_hash")
      .in("content_hash", batch.map((c) => c.hash));
    if (existing.error) throw new Error(existing.error.message);
    const known = new Map((existing.data ?? []).map((r) => [r.content_hash as string, r.chunk_id as string]));
    const rows = batch.filter((c) => !known.has(c.hash)).map(toRow);
    skipped += batch.length - rows.length;
    if (rows.length) {
      const up = await supabase.from(KNOWLEDGE_TABLE).upsert(rows, { onConflict: "chunk_id" });
      if (up.error) throw new Error(up.error.message);
      inserted += rows.length;
    }
  }
  return { inserted, skipped };
}

export async function listServerChunks(opts: { since?: string | null; machineCode?: string | null; limit?: number } = {}): Promise<KnowledgeChunk[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("SUPABASE_NOT_CONFIGURED");
  let q = supabase
    .from(KNOWLEDGE_TABLE)
    .select(COLUMNS)
    .not("chunk_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(Math.min(Math.max(opts.limit ?? 500, 1), 2000));
  if (opts.since) q = q.gt("updated_at", opts.since);
  if (opts.machineCode) q = q.contains("machine_codes", [opts.machineCode]);
  const res = await q;
  if (res.error) throw new Error(res.error.message);
  return (res.data as unknown as KnowledgeRow[]).map(fromRow);
}
