import { z } from "zod";
import { getAnthropic, isAiConfigured } from "@/lib/ai/anthropic";
import { defaultHarvestTargets, harvestTargets, pickHarvestTargets, type HarvestTarget } from "@/lib/ai/harvest";
import { apiError, checkRequiredSecret, json, preflight, readJsonBody } from "@/lib/api/http";
import { isSupabaseConfigured } from "@/lib/api/supabase-server";
import { upsertServerChunks } from "@/lib/knowledge/server-store";
import { normalizeModelCode } from "@/data";
import type { KnowledgeHarvestReport } from "@/types/contracts";

/**
 * Thu thập tài liệu web về các máy Hợp Phát phân phối → knowledge_chunks (trust "reference").
 *   GET  — cho Vercel Cron / GitHub Actions (chạy hằng đêm, xoay vòng danh mục máy)
 *   POST — chạy tay: { models?: string[], batch?: number }
 * BẮT BUỘC CRON_SECRET hoặc TECHOPS_API_TOKEN (tác vụ tốn phí AI + web search).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const DEFAULT_BATCH = 2;
const MAX_BATCH = 5;

const BodySchema = z.object({
  models: z.array(z.string().trim().min(1).max(64)).max(MAX_BATCH).optional(),
  batch: z.number().int().min(1).max(MAX_BATCH).optional(),
});

export function OPTIONS(req: Request) {
  return preflight(req);
}

async function run(req: Request, targets: HarvestTarget[]) {
  if (!isAiConfigured()) return apiError(req, 503, "AI_NOT_CONFIGURED", "Chưa cấu hình ANTHROPIC_API_KEY.");
  if (!isSupabaseConfigured()) return apiError(req, 503, "SUPABASE_NOT_CONFIGURED", "Chưa cấu hình Supabase để lưu tri thức.");
  const now = new Date();
  const harvested = await harvestTargets(getAnthropic(), targets, now);
  let inserted = 0;
  let skipped = 0;
  const errors = [...harvested.errors];
  if (harvested.chunks.length) {
    try {
      const r = await upsertServerChunks(harvested.chunks);
      inserted = r.inserted;
      skipped = r.skipped;
    } catch (e) {
      errors.push(`Supabase: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const report: KnowledgeHarvestReport = { ok: true, ranAt: now.toISOString(), models: harvested.models, inserted, skipped, errors };
  return json(req, report);
}

export async function GET(req: Request) {
  const denied = checkRequiredSecret(req);
  if (denied) return denied;
  const batch = Number(new URL(req.url).searchParams.get("batch") ?? DEFAULT_BATCH);
  const n = Number.isFinite(batch) ? Math.min(Math.max(1, Math.floor(batch)), MAX_BATCH) : DEFAULT_BATCH;
  return run(req, pickHarvestTargets(defaultHarvestTargets(), new Date(), n));
}

export async function POST(req: Request) {
  const denied = checkRequiredSecret(req);
  if (denied) return denied;
  const body = await readJsonBody(req, 8 * 1024);
  if (!body.ok) return body.response;
  const parsed = BodySchema.safeParse(body.data ?? {});
  if (!parsed.success) return apiError(req, 400, "BAD_REQUEST", parsed.error.issues.map((i) => i.message).join("; "));
  const all = defaultHarvestTargets();
  const targets = parsed.data.models?.length
    ? parsed.data.models.map((code) => all.find((t) => normalizeModelCode(t.code) === normalizeModelCode(code)) ?? { code, familyLabel: "máy Hợp Phát phân phối" })
    : pickHarvestTargets(all, new Date(), parsed.data.batch ?? DEFAULT_BATCH);
  return run(req, targets);
}
