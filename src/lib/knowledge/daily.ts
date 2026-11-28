/**
 * TÁC VỤ HỌC HẰNG NGÀY (chạy phía thiết bị, tối đa 1 lần/ngày khi mở app):
 *  1. Quét dữ liệu hiện trường đã hoàn tất → cập nhật kho tri thức (chạy được offline).
 *  2. Có mạng + có máy chủ API: tải gói tri thức mới (tài liệu web thu thập hằng đêm) và gửi ca hiện trường lên máy chủ.
 */
import type { KnowledgeChunk, KnowledgeContributeResponse, KnowledgePack } from "@/types/contracts";
import { type ApiClientOptions, isOnline, isStaticBuildWithoutServer, resolveApiBase } from "../api/client";
import { SETTING_KEYS, getSetting, nowIso, setSetting, type TechOpsDB } from "../db";
import { indexFieldLearning, type LearningReport } from "./learning";
import { validateKnowledgePack } from "./pack";
import { upsertChunks, type UpsertResult } from "./store";

export interface DailyLearningReport {
  ranAt: string;
  skipped: boolean;
  learning: LearningReport | null;
  pulled: UpsertResult | null;
  pushed: number | null;
  errors: string[];
}

function sameLocalDay(a: string, b: Date): boolean {
  const d = new Date(a);
  return d.getFullYear() === b.getFullYear() && d.getMonth() === b.getMonth() && d.getDate() === b.getDate();
}

async function apiOptionsFromSettings(db: TechOpsDB, opts?: ApiClientOptions): Promise<ApiClientOptions> {
  return {
    baseUrl: opts?.baseUrl ?? (await getSetting<string | null>(db, SETTING_KEYS.apiBaseUrl, null)),
    token: opts?.token ?? (await getSetting<string | null>(db, SETTING_KEYS.apiToken, null)),
    signal: opts?.signal,
  };
}

function headers(opts: ApiClientOptions, json = false): Headers {
  const h = new Headers();
  if (json) h.set("Content-Type", "application/json");
  if (opts.token) h.set("Authorization", `Bearer ${opts.token}`);
  return h;
}

/** Tải tri thức mới từ máy chủ (bảng knowledge_chunks trên Supabase). */
export async function pullKnowledgeFromServer(db: TechOpsDB, opts?: ApiClientOptions): Promise<UpsertResult> {
  const o = await apiOptionsFromSettings(db, opts);
  const since = await getSetting<string | null>(db, SETTING_KEYS.knowledgeLastPackSyncAt, null);
  const qs = since ? `?since=${encodeURIComponent(since)}` : "";
  const res = await fetch(`${resolveApiBase(o)}/api/knowledge/pack${qs}`, { headers: headers(o), signal: o.signal });
  const body = (await res.json().catch(() => null)) as (KnowledgePack & { ok?: boolean }) | { ok: false; message: string } | null;
  if (!res.ok || !body || ("ok" in body && body.ok === false)) {
    throw new Error(body && "message" in body ? body.message : `Máy chủ trả HTTP ${res.status}.`);
  }
  const check = await validateKnowledgePack(body);
  if (!check.ok) throw new Error(check.errors.join(" "));
  const result = await upsertChunks(db, check.pack.chunks);
  await setSetting(db, SETTING_KEYS.knowledgeLastPackSyncAt, check.pack.generatedAt);
  return result;
}

/** Gửi ca hiện trường, công thức, phần kỹ sư sửa lên máy chủ — để các thiết bị khác cùng học. */
export async function pushKnowledgeToServer(db: TechOpsDB, opts?: ApiClientOptions): Promise<number> {
  const o = await apiOptionsFromSettings(db, opts);
  const since = await getSetting<string | null>(db, SETTING_KEYS.knowledgeLastContributeAt, null);
  const local = (await db.knowledgeChunks.toArray()).filter(
    (c: KnowledgeChunk) => c.origin !== "web-harvest" && (!since || c.updatedAt > since),
  );
  if (local.length === 0) return 0;
  let sent = 0;
  for (let i = 0; i < local.length; i += 200) {
    const batch = local.slice(i, i + 200);
    const res = await fetch(`${resolveApiBase(o)}/api/knowledge/contribute`, {
      method: "POST",
      headers: headers(o, true),
      body: JSON.stringify({ chunks: batch }),
      signal: o.signal,
    });
    const body = (await res.json().catch(() => null)) as KnowledgeContributeResponse | { ok: false; message: string } | null;
    if (!res.ok || !body || body.ok === false) throw new Error(body && "message" in body ? body.message : `HTTP ${res.status}`);
    sent += batch.length;
  }
  await setSetting(db, SETTING_KEYS.knowledgeLastContributeAt, nowIso());
  return sent;
}

export async function runDailyLearning(
  db: TechOpsDB,
  opts: { force?: boolean; now?: Date; api?: ApiClientOptions } = {},
): Promise<DailyLearningReport> {
  const now = opts.now ?? new Date();
  const report: DailyLearningReport = { ranAt: now.toISOString(), skipped: false, learning: null, pulled: null, pushed: null, errors: [] };
  const last = await getSetting<string | null>(db, SETTING_KEYS.knowledgeLastDailyRunAt, null);
  if (!opts.force && last && sameLocalDay(last, now)) return { ...report, skipped: true };

  try {
    report.learning = await indexFieldLearning(db);
  } catch (e) {
    report.errors.push(`Học từ dữ liệu hiện trường: ${e instanceof Error ? e.message : String(e)}`);
  }

  const api = await apiOptionsFromSettings(db, opts.api);
  if (isOnline() && !isStaticBuildWithoutServer(api)) {
    try {
      report.pulled = await pullKnowledgeFromServer(db, api);
    } catch (e) {
      report.errors.push(`Tải tri thức: ${e instanceof Error ? e.message : String(e)}`);
    }
    try {
      report.pushed = await pushKnowledgeToServer(db, api);
    } catch (e) {
      report.errors.push(`Gửi tri thức: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  await setSetting(db, SETTING_KEYS.knowledgeLastDailyRunAt, report.ranAt);
  return report;
}
