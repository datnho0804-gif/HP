import { timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { NextResponse } from "next/server";
import type { MorningBriefingRecord } from "@/lib/base-integration";
import { getSupabaseAdmin } from "@/lib/api/supabase-server";

const BRIEFING_TMP_PATH = "/tmp/hp-morning-briefing.json";
const SUPABASE_SETTING_KEY = "ops.latestMorningBriefing";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-briefing-secret",
  "Cache-Control": "no-store, max-age=0",
};

let memoryBriefing: MorningBriefingRecord | null = null;

function safeSecretMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function readTmpBriefing(): MorningBriefingRecord | null {
  try {
    if (!existsSync(BRIEFING_TMP_PATH)) return null;
    const parsed = JSON.parse(readFileSync(BRIEFING_TMP_PATH, "utf8")) as MorningBriefingRecord;
    return parsed && typeof parsed.fullText === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function writeTmpBriefing(record: MorningBriefingRecord): void {
  try {
    writeFileSync(BRIEFING_TMP_PATH, JSON.stringify(record), "utf8");
  } catch {
    // môi trường read-only bỏ qua ghi đĩa, vẫn giữ trong memory & Supabase
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  let latest: MorningBriefingRecord | null = memoryBriefing ?? readTmpBriefing();

  if (!latest) {
    try {
      const supabase = getSupabaseAdmin();
      if (supabase) {
        const { data } = await supabase
          .from("settings")
          .select("value")
          .eq("key", SUPABASE_SETTING_KEY)
          .maybeSingle();
        if (data?.value && typeof (data.value as MorningBriefingRecord).fullText === "string") {
          latest = data.value as MorningBriefingRecord;
          memoryBriefing = latest;
        }
      }
    } catch {
      // Supabase tùy chọn chưa cấu hình bảng settings
    }
  }

  return NextResponse.json({ ok: true, briefing: latest }, { headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  const configuredSecret = (process.env.BRIEFING_WEBHOOK_SECRET || "").trim();
  if (configuredSecret) {
    const provided = (req.headers.get("x-briefing-secret") || "").trim();
    if (!provided || !safeSecretMatch(provided, configuredSecret)) {
      return NextResponse.json(
        { ok: false, error: "Sai hoặc thiếu header x-briefing-secret." },
        { status: 401, headers: CORS_HEADERS },
      );
    }
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload JSON không hợp lệ." },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const fullText = typeof body.fullText === "string" ? body.fullText.trim() : "";
  if (!fullText) {
    return NextResponse.json(
      { ok: false, error: "Thiếu trường bắt buộc fullText." },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const rawCounts = (body.counts && typeof body.counts === "object" ? body.counts : {}) as Record<string, unknown>;
  const now = new Date();
  const defaultDate = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  const dateStr = typeof body.date === "string" && body.date.trim() ? body.date.trim().slice(0, 32) : defaultDate;
  const summaryStr =
    typeof body.summary === "string" && body.summary.trim()
      ? body.summary.trim().slice(0, 600)
      : fullText.split("\n").find((l) => l.trim())?.slice(0, 220) || "Bản tin sáng 07:00";

  const record: MorningBriefingRecord = {
    id: `briefing-${dateStr.replace(/[^0-9A-Za-z_-]/g, "")}`,
    date: dateStr,
    summary: summaryStr,
    fullText: fullText.slice(0, 25_000),
    counts: {
      p0: Math.max(0, Math.trunc(Number(rawCounts.p0) || 0)),
      p1: Math.max(0, Math.trunc(Number(rawCounts.p1) || 0)),
      p2: Math.max(0, Math.trunc(Number(rawCounts.p2) || 0)),
      emails: Math.max(0, Math.trunc(Number(rawCounts.emails) || 0)),
    },
    source: "n8n-webhook",
    receivedAt: now.toISOString(),
  };

  memoryBriefing = record;
  writeTmpBriefing(record);

  try {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      await supabase
        .from("settings")
        .upsert({ key: SUPABASE_SETTING_KEY, value: record, updated_at: record.receivedAt });
    }
  } catch {
    // không chặn webhook nếu Supabase chưa cấu hình
  }

  return NextResponse.json({ ok: true, briefing: record }, { status: 200, headers: CORS_HEADERS });
}
