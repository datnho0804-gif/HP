import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  analyzeImage,
  askCopilot,
  blobToBase64,
  fetchBackup,
  isApiError,
  isLocalAiModel,
  isStaticBuildWithoutServer,
  listBackups,
  pushBackup,
  resolveApiBase,
  runAiResearch,
  testAiProviderConnection,
} from "@/lib/api/client";
import { saveTextFile } from "@/lib/save-text-file";
import { pullKnowledgeFromServer, pushKnowledgeToServer, runDailyLearning } from "@/lib/knowledge/daily";
import { createKnowledgePack } from "@/lib/knowledge/pack";
import { APP_VERSION, SETTING_KEYS, TechOpsDB, getDb, getSetting, setSetting } from "@/lib/db";
import type { BackupBundle, KnowledgeChunk } from "@/types/contracts";
import { OPTIONS as extractCaseOptions, POST as extractCasePost } from "@/app/api/ai/extract-case/route";
import { OPTIONS as aiTestOptions, POST as aiTestPost } from "@/app/api/ai/test/route";
import { GET as appVersionGet, OPTIONS as appVersionOptions } from "@/app/api/app-version/route";
import { OPTIONS as contributeOptions, POST as contributePost } from "@/app/api/knowledge/contribute/route";
import { GET as harvestGet, OPTIONS as harvestOptions, POST as harvestPost } from "@/app/api/knowledge/harvest/route";
import { GET as packGet, OPTIONS as packOptions } from "@/app/api/knowledge/pack/route";
import { GET as syncBackupGet, OPTIONS as syncBackupOptions, POST as syncBackupPost } from "@/app/api/sync-backup/route";
import { GET as syncKnowledgeGet, OPTIONS as syncKnowledgeOptions, POST as syncKnowledgePost } from "@/app/api/sync-knowledge/route";

function mockNavigatorOnline(online: boolean): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: online },
  });
  return () => {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  };
}

function makeSampleChunk(overrides: Partial<KnowledgeChunk> = {}): KnowledgeChunk {
  return {
    id: overrides.id ?? "fc-wave4-1",
    hash: overrides.hash ?? "a".repeat(64),
    title: overrides.title ?? "Inovance Err02 trên RC5",
    content:
      overrides.content ??
      "Quá dòng tăng tốc biến tần Inovance MD290 — tăng F0-17 lên 10s, kiểm tra kẹt cơ khí gầu tải.",
    sourceUrl: overrides.sourceUrl ?? null,
    origin: overrides.origin ?? "field-case",
    trust: overrides.trust ?? "field-verified",
    machineCodes: overrides.machineCodes ?? ["RC5"],
    fetchedAt: overrides.fetchedAt ?? "2026-12-04T08:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-12-04T08:00:00.000Z",
  };
}

describe("Wave 4 — API Client Helpers, Offline Fallback & Backup Transport", () => {
  const origBuildTarget = process.env.NEXT_PUBLIC_BUILD_TARGET;
  const origPublicApi = process.env.NEXT_PUBLIC_API_BASE_URL;
  const origFetch = globalThis.fetch;
  let restoreNav: (() => void) | null = null;

  afterEach(() => {
    restoreNav?.();
    restoreNav = null;
    globalThis.fetch = origFetch;
    if (origBuildTarget === undefined) delete process.env.NEXT_PUBLIC_BUILD_TARGET;
    else process.env.NEXT_PUBLIC_BUILD_TARGET = origBuildTarget;
    if (origPublicApi === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = origPublicApi;
    vi.restoreAllMocks();
  });

  it("resolveApiBase strips trailing slashes and respects opts over env", () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = "https://env.hopphat.vn///";
    expect(resolveApiBase()).toBe("https://env.hopphat.vn");
    expect(resolveApiBase({ baseUrl: "https://custom.hopphat.vn//" })).toBe("https://custom.hopphat.vn");
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    expect(resolveApiBase({})).toBe("");
  });

  it("isStaticBuildWithoutServer detects capacitor/pages builds when no API base URL is configured", () => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    process.env.NEXT_PUBLIC_BUILD_TARGET = "capacitor";
    expect(isStaticBuildWithoutServer({})).toBe(true);
    expect(isStaticBuildWithoutServer({ baseUrl: "https://api.hopphat.vn" })).toBe(false);

    process.env.NEXT_PUBLIC_BUILD_TARGET = "pages";
    expect(isStaticBuildWithoutServer({})).toBe(true);

    delete process.env.NEXT_PUBLIC_BUILD_TARGET;
    expect(isStaticBuildWithoutServer({})).toBe(false);
  });

  it("isApiError and isLocalAiModel accurately classify envelopes and local vs cloud models", () => {
    expect(isApiError({ ok: false, error: "BAD_REQUEST", message: "Thiếu dữ liệu" })).toBe(true);
    expect(isApiError({ ok: true, answer: "OK" } as never)).toBe(false);

    expect(isLocalAiModel("hopphat-ai-agent-v3-local")).toBe(true);
    expect(isLocalAiModel("hopphat-local-vision-guide-v2")).toBe(true);
    expect(isLocalAiModel("hopphat-local-indexer")).toBe(true);
    expect(isLocalAiModel("deepseek-chat")).toBe(false);
    expect(isLocalAiModel("gemini-2.5-flash")).toBe(false);
  });

  it("blobToBase64 encodes binary payload cleanly and normalizes unsupported MIME to image/jpeg", async () => {
    const pngBlob = new Blob([new Uint8Array([72, 80, 50, 56])], { type: "image/png" });
    const outPng = await blobToBase64(pngBlob);
    expect(outPng.mediaType).toBe("image/png");
    expect(outPng.imageBase64).toBe(btoa("HP28"));

    const unknownBlob = new Blob([new Uint8Array([1, 2, 3])], { type: "application/octet-stream" });
    const outFallback = await blobToBase64(unknownBlob);
    expect(outFallback.mediaType).toBe("image/jpeg");
    expect(outFallback.imageBase64.length).toBeGreaterThan(0);
  });

  it("askCopilot falls back to local agent offline, attaches local RAG knowledge, and skips Cloud auto-memory pollution", async () => {
    restoreNav = mockNavigatorOnline(false);
    const db = getDb();
    await db.knowledgeChunks.clear();

    const res = await askCopilot({
      question: "Biến tần Inovance báo Err02 khi khởi động máy RC5 thì kiểm tra gì?",
      context: { modelCode: "RC5" },
      knowledge: [
        {
          title: "Kinh nghiệm xử lý Err02 trên RC5",
          content: "Kiểm tra dây pha U-V-W và tăng F0-17 lên 10 giây.",
          sourceUrl: null,
          origin: "field-case",
          trust: "field-verified",
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(isLocalAiModel(res.model)).toBe(true);
      expect(res.answer).toContain("Err02");
      expect(res.sources?.some((s) => s.title.includes("Err02 trên RC5"))).toBe(true);
      expect(res.interactionId).toBeTruthy();
    }
    // Local reply must NOT pollute knowledgeChunks via Cloud memorizeAiAnswer
    const autoMemRows = await db.knowledgeChunks.toArray();
    expect(autoMemRows.filter((c) => c.id.startsWith("ai-mem-"))).toHaveLength(0);
  });

  it("analyzeImage falls back to local vision engine offline without issuing network requests", async () => {
    restoreNav = mockNavigatorOnline(false);
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const res = await analyzeImage({
      imageBase64: "AAAAAAAAAAAAAAAAAAAAAAAA",
      mediaType: "image/jpeg",
      hint: { modelCode: "RC7", note: "Màn hình báo Err05 quá áp" },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(isLocalAiModel(res.model)).toBe(true);
      expect(res.analysis.summary.length).toBeGreaterThan(10);
    }
  });

  it("analyzeImage falls back directly to Cloud provider Vision when /api/ai/vision fails with network error or HTTP 502/503", async () => {
    restoreNav = mockNavigatorOnline(true);
    delete process.env.NEXT_PUBLIC_BUILD_TARGET;

    const providerJson = {
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: "Màn hình HMI báo lỗi áp suất thấp.",
              suspectedModel: "AMD RC5",
              errorCodes: ["E05"],
              observedParameters: [],
              likelyCauses: ["Tụt áp khí nguồn dưới 0.6 MPa"],
              recommendedActions: ["Kiểm tra máy nén khí ACOMP"],
              safetyWarnings: [],
              confidence: "high",
            }),
          },
        },
      ],
    };

    // Case 1: relay /api/ai/vision throws network error ("Failed to fetch" -> "Không kết nối được máy chủ.")
    const fetchNetworkSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/ai/vision")) {
        throw new TypeError("Failed to fetch");
      }
      return new Response(JSON.stringify(providerJson), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetchNetworkSpy as unknown as typeof fetch;

    const netRes = await analyzeImage(
      {
        imageBase64: "AAAAAAAAAAAAAAAAAAAAAAAA",
        mediaType: "image/jpeg",
        providerConfig: {
          enabled: true,
          provider: "openai",
          apiKey: "sk-test-vision-fallback",
          model: "gpt-4o-mini",
          baseUrl: "",
        },
      },
      { baseUrl: "https://broken-relay.invalid" },
    );
    expect(netRes.ok).toBe(true);
    expect(fetchNetworkSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchNetworkSpy.mock.calls[0]?.[0])).toContain("/api/ai/vision");
    expect(String(fetchNetworkSpy.mock.calls[1]?.[0])).toContain("api.openai.com");

    // Case 2: relay /api/ai/vision returns HTTP 503 Bad Gateway HTML
    const fetch503Spy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/ai/vision")) {
        return new Response("<html>503 Service Unavailable</html>", { status: 503 });
      }
      return new Response(JSON.stringify(providerJson), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetch503Spy as unknown as typeof fetch;

    const gwRes = await analyzeImage(
      {
        imageBase64: "AAAAAAAAAAAAAAAAAAAAAAAA",
        mediaType: "image/jpeg",
        providerConfig: {
          enabled: true,
          provider: "openai",
          apiKey: "sk-test-vision-fallback",
          model: "gpt-4o-mini",
          baseUrl: "",
        },
      },
      { baseUrl: "https://broken-relay.invalid" },
    );
    expect(gwRes.ok).toBe(true);
    expect(fetch503Spy).toHaveBeenCalledTimes(2);
  });

  it("runAiResearch returns UPSTREAM_ERROR offline and AI_NOT_CONFIGURED online without BYOK", async () => {
    restoreNav = mockNavigatorOnline(false);
    const offRes = await runAiResearch("Kiểm tra cảm biến màu điều W320");
    expect(offRes.ok).toBe(false);
    if (!offRes.ok) expect(offRes.error).toBe("UPSTREAM_ERROR");

    restoreNav();
    restoreNav = mockNavigatorOnline(true);
    const noKeyRes = await runAiResearch("Kiểm tra cảm biến màu điều W320");
    expect(noKeyRes.ok).toBe(false);
    if (!noKeyRes.ok) expect(noKeyRes.error).toBe("AI_NOT_CONFIGURED");
  });

  it("testAiProviderConnection returns structured offline error when navigator is offline", async () => {
    restoreNav = mockNavigatorOnline(false);
    const res = await testAiProviderConnection({
      enabled: true,
      provider: "deepseek",
      apiKey: "sk-test-123456",
      model: "deepseek-chat",
      baseUrl: "https://api.deepseek.com/v1",
    });
    expect(res.ok).toBe(false);
    expect(res.provider).toBe("deepseek");
    expect(res.latencyMs).toBe(0);
    expect(res.error).toContain("ngoại tuyến");
  });

  it("pushBackup, listBackups, and fetchBackup send expected URLs, bearer token, and handle AbortError", async () => {
    restoreNav = mockNavigatorOnline(true);
    const calls: Array<{ url: string; method: string; auth: string | null }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      calls.push({ url: String(input), method: init?.method ?? "GET", auth: h.get("Authorization") });
      return new Response(
        JSON.stringify({
          ok: true,
          items: [],
          id: "bk-1",
          checksum: "abc",
          storedAt: "2026-12-04T00:00:00Z",
          deduplicated: false,
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }) as unknown as typeof fetch;

    const fakeBundle = { format: "hopphat-techops-backup", deviceId: "dev-1" } as unknown as BackupBundle;
    const pRes = await pushBackup(fakeBundle, { baseUrl: "https://api.hopphat.vn/", token: "tok-99" });
    expect(pRes.ok).toBe(true);

    const lRes = await listBackups({ deviceId: "dev-1", limit: 15 }, { baseUrl: "https://api.hopphat.vn", token: "tok-99" });
    expect(lRes.ok).toBe(true);

    const fRes = await fetchBackup("snap/special id", { baseUrl: "https://api.hopphat.vn", token: "tok-99" });
    expect(fRes.ok).toBe(true);

    expect(calls).toEqual([
      { url: "https://api.hopphat.vn/api/sync-backup", method: "POST", auth: "Bearer tok-99" },
      { url: "https://api.hopphat.vn/api/sync-backup?deviceId=dev-1&limit=15", method: "GET", auth: "Bearer tok-99" },
      { url: "https://api.hopphat.vn/api/sync-backup?id=snap%2Fspecial%20id", method: "GET", auth: "Bearer tok-99" },
    ]);

    globalThis.fetch = vi.fn(async () => {
      throw new DOMException("Aborted", "AbortError");
    }) as unknown as typeof fetch;
    const aborted = await listBackups({}, { baseUrl: "https://api.hopphat.vn", token: "" });
    expect(aborted.ok).toBe(false);
    if (!aborted.ok) expect(aborted.message).toContain("huỷ");
  });
});

describe("Wave 4 — saveTextFile Web Download Helper", () => {
  const origDocument = globalThis.document;
  const origWindow = globalThis.window;

  afterEach(() => {
    Object.defineProperty(globalThis, "document", { configurable: true, value: origDocument });
    Object.defineProperty(globalThis, "window", { configurable: true, value: origWindow });
    vi.restoreAllMocks();
  });

  it("triggers browser anchor download and revokes object URL cleanly in Web mode", async () => {
    const clicked: Array<{ href: string; download: string }> = [];
    const revoked: string[] = [];
    const scheduled: Array<() => void> = [];

    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:hopphat-test-1");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((u) => {
      revoked.push(u);
    });

    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        createElement: (tag: string) => {
          expect(tag).toBe("a");
          return {
            href: "",
            download: "",
            click() {
              clicked.push({ href: this.href, download: this.download });
            },
          };
        },
      },
    });
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        setTimeout: (cb: () => void) => {
          scheduled.push(cb);
          return 1;
        },
      },
    });

    const out = await saveTextFile("hopphat-kb-export.json", JSON.stringify({ v: 1 }));
    expect(out.mode).toBe("web");
    expect(out.fileName).toBe("hopphat-kb-export.json");
    expect(out.shared).toBe(false);
    expect(out.displayPath).toContain("hopphat-kb-export.json");
    expect(clicked).toEqual([{ href: "blob:hopphat-test-1", download: "hopphat-kb-export.json" }]);

    scheduled.forEach((fn) => fn());
    expect(revoked).toEqual(["blob:hopphat-test-1"]);
  });
});

describe("Wave 4 — Daily Field Learning & Knowledge Server Sync", () => {
  const origFetch = globalThis.fetch;
  let db: TechOpsDB;
  let restoreNav: (() => void) | null = null;

  beforeEach(async () => {
    db = new TechOpsDB(`hp-wave4-daily-${Math.random().toString(36).slice(2, 10)}`);
    await db.open();
  });

  afterEach(async () => {
    restoreNav?.();
    restoreNav = null;
    globalThis.fetch = origFetch;
    await db.delete();
  });

  it("runDailyLearning executes offline once per local day and skips duplicate runs unless forced", async () => {
    restoreNav = mockNavigatorOnline(false);
    const day1Morning = new Date(2026, 11, 4, 8, 30, 0);
    const first = await runDailyLearning(db, { now: day1Morning });
    expect(first.skipped).toBe(false);
    expect(first.learning).not.toBeNull();
    expect(first.pulled).toBeNull();
    expect(first.pushed).toBeNull();
    expect(first.errors).toEqual([]);

    const day1Afternoon = new Date(2026, 11, 4, 16, 45, 0);
    const second = await runDailyLearning(db, { now: day1Afternoon });
    expect(second.skipped).toBe(true);

    const forced = await runDailyLearning(db, { now: day1Afternoon, force: true });
    expect(forced.skipped).toBe(false);
  });

  it("pullKnowledgeFromServer validates signed pack, upserts chunks, and records sync timestamp", async () => {
    const chunk = makeSampleChunk({
      id: "web-pack-1",
      hash: "b".repeat(64),
      origin: "web-harvest",
      trust: "reference",
    });
    const pack = await createKnowledgePack([chunk], "2026-12-04T09:00:00.000Z");

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.hopphat.vn/api/knowledge/pack");
      const h = new Headers(init?.headers);
      expect(h.get("Authorization")).toBe("Bearer secret-k");
      return new Response(JSON.stringify({ ok: true, ...pack }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const upserted = await pullKnowledgeFromServer(db, { baseUrl: "https://api.hopphat.vn", token: "secret-k" });
    expect(upserted.inserted).toBe(1);
    const savedAt = await getSetting<string | null>(db, SETTING_KEYS.knowledgeLastPackSyncAt, null);
    expect(savedAt).toBe("2026-12-04T09:00:00.000Z");
  });

  it("pushKnowledgeToServer skips web-harvest chunks and sends only local field chunks", async () => {
    await db.knowledgeChunks.bulkPut([
      makeSampleChunk({ id: "local-1", hash: "c".repeat(64), origin: "field-case", updatedAt: "2026-12-04T10:00:00.000Z" }),
      makeSampleChunk({
        id: "harvest-1",
        hash: "d".repeat(64),
        origin: "web-harvest",
        trust: "reference",
        updatedAt: "2026-12-04T10:01:00.000Z",
      }),
    ]);
    await setSetting(db, SETTING_KEYS.apiBaseUrl, "https://api.hopphat.vn");
    await setSetting(db, SETTING_KEYS.apiToken, "tok-sync");

    const sentIds: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.hopphat.vn/api/knowledge/contribute");
      const h = new Headers(init?.headers);
      expect(h.get("Authorization")).toBe("Bearer tok-sync");
      const parsed = JSON.parse(String(init?.body)) as { chunks: KnowledgeChunk[] };
      sentIds.push(...parsed.chunks.map((c) => c.id));
      return new Response(JSON.stringify({ ok: true, accepted: parsed.chunks.length, updated: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const count = await pushKnowledgeToServer(db);
    expect(count).toBe(1);
    expect(sentIds).toEqual(["local-1"]);
    const lastPush = await getSetting<string | null>(db, SETTING_KEYS.knowledgeLastContributeAt, null);
    expect(lastPush).toBeTruthy();
  });
});

describe("Wave 4 — Full API Route Security, Validation & Offline Guards", () => {
  const origToken = process.env.TECHOPS_API_TOKEN;
  const origCronSecret = process.env.CRON_SECRET;
  const origSupaUrl = process.env.SUPABASE_URL;
  const origSupaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const origDeepSeekKey = process.env.DEEPSEEK_API_KEY;
  const origAnthropicKey = process.env.ANTHROPIC_API_KEY;

  beforeEach(() => {
    delete process.env.TECHOPS_API_TOKEN;
    delete process.env.CRON_SECRET;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterEach(() => {
    if (origToken === undefined) delete process.env.TECHOPS_API_TOKEN;
    else process.env.TECHOPS_API_TOKEN = origToken;
    if (origCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = origCronSecret;
    if (origSupaUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = origSupaUrl;
    if (origSupaKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = origSupaKey;
    if (origDeepSeekKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = origDeepSeekKey;
    if (origAnthropicKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = origAnthropicKey;
  });

  it("all remaining routes respond 204 with CORS headers on OPTIONS preflight", async () => {
    const req = new Request("http://localhost:3000/api/test", {
      method: "OPTIONS",
      headers: { Origin: "https://localhost" },
    });
    for (const handler of [
      extractCaseOptions,
      aiTestOptions,
      contributeOptions,
      harvestOptions,
      packOptions,
      syncBackupOptions,
      syncKnowledgeOptions,
    ]) {
      const res = handler(req);
      expect(res.status).toBe(204);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://localhost");
    }
    const verOpt = await appVersionOptions();
    expect(verOpt.status).toBe(204);
    expect(verOpt.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("token-protected routes enforce TECHOPS_API_TOKEN with HTTP 401 when configured", async () => {
    process.env.TECHOPS_API_TOKEN = "hp-guard-token";

    const unauthPost = () =>
      new Request("http://localhost:3000/api/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
    const unauthGet = () => new Request("http://localhost:3000/api/test", { method: "GET" });

    expect((await extractCasePost(unauthPost())).status).toBe(401);
    expect((await aiTestPost(unauthPost())).status).toBe(401);
    expect((await contributePost(unauthPost())).status).toBe(401);
    expect((await packGet(unauthGet())).status).toBe(401);
    expect((await syncBackupPost(unauthPost())).status).toBe(401);
    expect((await syncBackupGet(unauthGet())).status).toBe(401);
    expect((await syncKnowledgeGet(unauthGet())).status).toBe(401);
    expect((await syncKnowledgePost(unauthPost())).status).toBe(401);
  });

  it("/api/knowledge/harvest always requires CRON_SECRET or TECHOPS_API_TOKEN and rejects unconfigured server", async () => {
    const reqGet = new Request("http://localhost:3000/api/knowledge/harvest", { method: "GET" });
    const reqPost = new Request("http://localhost:3000/api/knowledge/harvest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batch: 2 }),
    });
    // Without secret env configured → 503 or 401 (denied)
    expect((await harvestGet(reqGet)).status).toBeGreaterThanOrEqual(401);
    expect((await harvestPost(reqPost)).status).toBeGreaterThanOrEqual(401);

    // With CRON_SECRET configured & valid bearer, rejects invalid batch > 5 with 400
    process.env.CRON_SECRET = "cron-sec-42";
    const badBatch = await harvestPost(
      new Request("http://localhost:3000/api/knowledge/harvest", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer cron-sec-42" },
        body: JSON.stringify({ batch: 99 }),
      }),
    );
    expect(badBatch.status).toBe(400);

    // With valid batch & no ANTHROPIC_API_KEY → 503 AI_NOT_CONFIGURED
    const noAi = await harvestPost(
      new Request("http://localhost:3000/api/knowledge/harvest", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer cron-sec-42" },
        body: JSON.stringify({ batch: 2 }),
      }),
    );
    expect(noAi.status).toBe(503);
    expect((await noAi.json()).error).toBe("AI_NOT_CONFIGURED");
  });

  it("/api/ai/extract-case and /api/ai/test reject malformed JSON and invalid schemas with 400", async () => {
    const badJson = new Request("http://localhost:3000/api/ai/extract-case", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad",
    });
    expect((await extractCasePost(badJson)).status).toBe(400);

    const missingFields = new Request("http://localhost:3000/api/ai/extract-case", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "", answer: "" }),
    });
    expect((await extractCasePost(missingFields)).status).toBe(400);

    const badProvider = new Request("http://localhost:3000/api/ai/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "unknown-vendor", apiKey: "abc" }),
    });
    expect((await aiTestPost(badProvider)).status).toBe(400);
  });

  it("/api/app-version returns current APP_VERSION and /api/sync-knowledge returns offline pack payload", async () => {
    const verRes = await appVersionGet();
    expect(verRes.status).toBe(200);
    expect(verRes.headers.get("Cache-Control")).toContain("no-store");
    const verJson = await verRes.json();
    expect(verJson.version).toBe(APP_VERSION);
    expect(verJson.apkFileName).toBe(`Hopphat-TechOps-Pro-v${APP_VERSION}.apk`);

    const skGet = await syncKnowledgeGet(new Request("http://localhost:3000/api/sync-knowledge"));
    expect(skGet.status).toBe(200);
    const skData = await skGet.json();
    expect(skData.ok).toBe(true);

    const skBadPost = await syncKnowledgePost(
      new Request("http://localhost:3000/api/sync-knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderId: "x".repeat(200) }),
      }),
    );
    expect(skBadPost.status).toBe(400);
  });

  it("knowledge & sync-backup routes fail gracefully with 503 SUPABASE_NOT_CONFIGURED when Supabase env is absent", async () => {
    const cRes = await contributePost(
      new Request("http://localhost:3000/api/knowledge/contribute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chunks: [makeSampleChunk()] }),
      }),
    );
    expect(cRes.status).toBe(503);
    expect((await cRes.json()).error).toBe("SUPABASE_NOT_CONFIGURED");

    const pRes = await packGet(new Request("http://localhost:3000/api/knowledge/pack"));
    expect(pRes.status).toBe(503);
    expect((await pRes.json()).error).toBe("SUPABASE_NOT_CONFIGURED");

    const sbPost = await syncBackupPost(
      new Request("http://localhost:3000/api/sync-backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(sbPost.status).toBe(503);
    expect((await sbPost.json()).error).toBe("SUPABASE_NOT_CONFIGURED");

    const sbGet = await syncBackupGet(new Request("http://localhost:3000/api/sync-backup"));
    expect(sbGet.status).toBe(503);
    expect((await sbGet.json()).error).toBe("SUPABASE_NOT_CONFIGURED");
  });
});
