import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { checkOptionalToken, corsHeaders, preflight, readJsonBody } from "@/lib/api/http";
import { resolveRuntimeApiOptions } from "@/lib/api/client";
import { SETTING_KEYS, getDb, setSetting } from "@/lib/db";
import {
  DRIVE_PRIVATE_KEYS,
  backupAllToDrive,
  buildDeepSeekContext,
  clearAllKnowledge,
  collectBackupData,
  importKnowledgePack,
  restoreAllFromDrive,
  validateDriveWebhookUrl,
} from "@/components/ai/DeepSeekKnowledgeModule";
import { getClientApiConfig } from "@/lib/color-sorter-ai";
import { POST as autoDiscoverPost } from "@/app/api/knowledge/auto-discover/route";
import {
  OPTIONS as colorSorterOptions,
  POST as colorSorterPost,
} from "@/app/api/color-sorter-assistant/route";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("Wave 1 P0 — HTTP Security, Streaming Body Cap & CORS", () => {
  const origToken = process.env.TECHOPS_API_TOKEN;

  afterEach(() => {
    if (origToken === undefined) delete process.env.TECHOPS_API_TOKEN;
    else process.env.TECHOPS_API_TOKEN = origToken;
  });

  it("readJsonBody parses valid JSON and rejects malformed JSON with 400", async () => {
    const okReq = new Request("http://localhost:3000/api/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hello: "hopphat" }),
    });
    const okRes = await readJsonBody(okReq, 1024);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) expect(okRes.data).toEqual({ hello: "hopphat" });

    const badReq = new Request("http://localhost:3000/api/test", {
      method: "POST",
      body: "{not-valid-json",
    });
    const badRes = await readJsonBody(badReq, 1024);
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) expect(badRes.response.status).toBe(400);
  });

  it("readJsonBody aborts oversized streaming body with 413 even without Content-Length", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"data":"' + "A".repeat(4096) + '"}'));
        controller.close();
      },
    });
    const req = new Request("http://localhost:3000/api/test", {
      method: "POST",
      body: stream,
      // @ts-expect-error Node fetch duplex option for streaming request body
      duplex: "half",
    });
    const res = await readJsonBody(req, 512);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(413);
  });

  it("checkOptionalToken enforces TECHOPS_API_TOKEN when configured", () => {
    delete process.env.TECHOPS_API_TOKEN;
    expect(checkOptionalToken(new Request("http://localhost:3000/api/test"))).toBeNull();

    process.env.TECHOPS_API_TOKEN = "secret-hopphat-token";
    const denied = checkOptionalToken(new Request("http://localhost:3000/api/test"));
    expect(denied?.status).toBe(401);

    const allowedBearer = checkOptionalToken(
      new Request("http://localhost:3000/api/test", {
        headers: { Authorization: "Bearer secret-hopphat-token" },
      }),
    );
    expect(allowedBearer).toBeNull();

    const allowedHeader = checkOptionalToken(
      new Request("http://localhost:3000/api/test", {
        headers: { "X-TechOps-Token": "secret-hopphat-token" },
      }),
    );
    expect(allowedHeader).toBeNull();
  });

  it("corsHeaders permits capacitor://localhost and blocks untrusted origins", () => {
    const okHeaders = corsHeaders(
      new Request("http://localhost:3000/api/test", { headers: { Origin: "capacitor://localhost" } }),
    );
    expect(okHeaders["Access-Control-Allow-Origin"]).toBe("capacitor://localhost");

    const blockedHeaders = corsHeaders(
      new Request("http://localhost:3000/api/test", { headers: { Origin: "https://evil.example.com" } }),
    );
    expect(blockedHeaders["Access-Control-Allow-Origin"]).toBeUndefined();

    const pf = preflight(
      new Request("http://localhost:3000/api/test", { method: "OPTIONS", headers: { Origin: "capacitor://localhost" } }),
    );
    expect(pf.status).toBe(204);
  });
});

describe("Wave 1 P0 — /api/knowledge/auto-discover SSRF Redirect & Auth", () => {
  const origToken = process.env.TECHOPS_API_TOKEN;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
    if (origToken === undefined) delete process.env.TECHOPS_API_TOKEN;
    else process.env.TECHOPS_API_TOKEN = origToken;
    vi.restoreAllMocks();
  });

  it("rejects unauthorized request when TECHOPS_API_TOKEN is set", async () => {
    process.env.TECHOPS_API_TOKEN = "hp-lock-token";
    const req = new Request("http://localhost:3000/api/knowledge/auto-discover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelCode: "P-LQL5", includeWeb: false }),
    });
    const res = await autoDiscoverPost(req);
    expect(res.status).toBe(401);
  });

  it("blocks SSRF redirect to metadata/internal host without following it", async () => {
    delete process.env.TECHOPS_API_TOKEN;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).not.toContain("169.254.169.254");
      return new Response(null, {
        status: 302,
        headers: { Location: "http://169.254.169.254/latest/meta-data/" },
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const req = new Request("http://localhost:3000/api/knowledge/auto-discover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelCode: "P-LQL5", includeWeb: true }),
    });
    const res = await autoDiscoverPost(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; fetchedUrls: string[]; warnings: string[] };
    expect(data.ok).toBe(true);
    expect(data.fetchedUrls).toEqual([]);
    expect(data.warnings.some((w) => w.includes("Chuyển hướng ra ngoài domain cho phép"))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("Wave 1 P0 — /api/color-sorter-assistant & color-sorter-ai.ts", () => {
  const origDeepSeek = process.env.DEEPSEEK_API_KEY;
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", { localStorage: storage });
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    if (origDeepSeek === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = origDeepSeek;
    vi.unstubAllGlobals();
  });

  it("handles CORS OPTIONS preflight for Capacitor APK", () => {
    const req = new Request("http://localhost:3000/api/color-sorter-assistant", {
      method: "OPTIONS",
      headers: { Origin: "capacitor://localhost" },
    });
    const res = colorSorterOptions(req);
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("capacitor://localhost");
  });

  it("returns 400 for malformed JSON, unsafe image_url, or disallowed model", async () => {
    const badJson = new NextRequest("http://localhost:3000/api/color-sorter-assistant", {
      method: "POST",
      body: "{bad",
    });
    expect((await colorSorterPost(badJson)).status).toBe(400);

    const badImg = new NextRequest("http://localhost:3000/api/color-sorter-assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task_type: "troubleshooting",
        machine_type: "LQ4",
        material: "Hạt điều W320",
        symptom_or_goal: "Kính dơ",
        image_url: "http://127.0.0.1:8080/internal.png",
      }),
    });
    expect((await colorSorterPost(badImg)).status).toBe(400);

    const badModel = new NextRequest("http://localhost:3000/api/color-sorter-assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task_type: "troubleshooting",
        machine_type: "LQ4",
        material: "Hạt điều W320",
        symptom_or_goal: "Kính dơ",
        provider: "deepseek",
        model: "arbitrary-untrusted-model",
      }),
    });
    expect((await colorSorterPost(badModel)).status).toBe(400);
  });

  it("maps upstream HTTP 429 cleanly to 429", async () => {
    process.env.DEEPSEEK_API_KEY = "sk-test-deepseek";
    globalThis.fetch = vi.fn(async () => new Response("rate limited", { status: 429 })) as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/color-sorter-assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task_type: "calibration",
        machine_type: "P-LQL5",
        material: "Nhân trắng W320",
        symptom_or_goal: "Lọc sâu kim",
      }),
    });
    const res = await colorSorterPost(req);
    expect(res.status).toBe(429);
  });

  it("getClientApiConfig reads unified hp.userAiConfig.v1 and ignores stray hp_deepseek_api_key", () => {
    localStorage.setItem("hp_deepseek_api_key", "sk-stray-unsafe");
    expect(getClientApiConfig()).toBeNull();

    localStorage.setItem(
      "hp.userAiConfig.v1",
      JSON.stringify({ enabled: true, provider: "deepseek", apiKey: "sk-unified-ds", model: "deepseek-flash", baseUrl: "" }),
    );
    const cfg = getClientApiConfig();
    expect(cfg?.provider).toBe("deepseek");
    expect(cfg?.apiKey).toBe("sk-unified-ds");
  });
});

describe("Wave 1 P0 — DeepSeekKnowledgeModule Security & Diacritic-Free Search", () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", { localStorage: storage });
    clearAllKnowledge();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("DRIVE_PRIVATE_KEYS excludes hp.userAiConfig.v1 and legacy API key names from Drive backup", () => {
    localStorage.setItem("hp.userAiConfig.v1", '{"apiKey":"secret"}');
    localStorage.setItem("hp_deepseek_api_key", "sk-legacy-1");
    localStorage.setItem("hp_openrouter_api_key", "sk-or-legacy-2");
    localStorage.setItem("hp_drive_backup_config_v1", '{"url":"https://x","token":"t"}');
    localStorage.setItem("hp_safe_pref", "ok");

    const collected = collectBackupData();
    expect(DRIVE_PRIVATE_KEYS.has("hp_deepseek_api_key")).toBe(true);
    expect(DRIVE_PRIVATE_KEYS.has("hp_openrouter_api_key")).toBe(true);
    expect(collected["hp.userAiConfig.v1"]).toBeUndefined();
    expect(collected["hp_deepseek_api_key"]).toBeUndefined();
    expect(collected["hp_openrouter_api_key"]).toBeUndefined();
    expect(collected["hp_drive_backup_config_v1"]).toBeUndefined();
    expect(collected["hp_safe_pref"]).toBe("ok");
  });

  it("validateDriveWebhookUrl, backupAllToDrive and restoreAllFromDrive enforce HTTPS", async () => {
    expect(validateDriveWebhookUrl("http://insecure.example.com/exec").ok).toBe(false);
    expect(validateDriveWebhookUrl("https://script.google.com/macros/s/abc/exec").ok).toBe(true);

    const bRes = await backupAllToDrive("http://insecure.example.com/exec", "tok");
    expect(bRes.ok).toBe(false);
    expect(bRes.error).toContain("HTTPS");

    const rRes = await restoreAllFromDrive("http://insecure.example.com/exec", "tok");
    expect(rRes.ok).toBe(false);
    expect(rRes.error).toContain("HTTPS");
  });

  it("buildDeepSeekContext matches diacritic-free Vietnamese queries with punctuation", () => {
    importKnowledgePack(
      {
        schemaVersion: "1.0",
        packId: "pack-diacritic-test",
        packName: "Test Pack",
        updatedAt: "2026-12-04T00:00:00Z",
        entries: [
          {
            id: "entry-plql5",
            category: "calibration",
            models: ["P-LQL5"],
            title: "Hiệu chỉnh lỗi sâu kim trên P-LQL5",
            keywords: ["sâu kim", "hiệu chỉnh", "xanh lam"],
            priority: "high",
            content: "Tăng độ nhạy kênh sâu kim từng bước nhỏ và kiểm tra mẫu thành phẩm.",
          },
        ],
      },
      "replace",
    );

    const ctx = buildDeepSeekContext("hieu chinh sau kim tren P-LQL5?");
    expect(ctx).toContain("Hiệu chỉnh lỗi sâu kim trên P-LQL5");
  });
});

describe("Wave 1 P0 — IndexedDB Runtime API Base URL Resolution", () => {
  it("resolveRuntimeApiOptions reads api.baseUrl and api.token from IndexedDB when omitted", async () => {
    const db = getDb();
    await setSetting(db, SETTING_KEYS.apiBaseUrl, "https://techops.hopphat.example.vn/");
    await setSetting(db, SETTING_KEYS.apiToken, "tok-from-db");

    const autoOpts = await resolveRuntimeApiOptions();
    expect(autoOpts.baseUrl).toBe("https://techops.hopphat.example.vn/");
    expect(autoOpts.token).toBe("tok-from-db");

    const overrideOpts = await resolveRuntimeApiOptions({ baseUrl: "https://override.example.vn", token: "override-tok" });
    expect(overrideOpts.baseUrl).toBe("https://override.example.vn");
    expect(overrideOpts.token).toBe("override-tok");

    await setSetting(db, SETTING_KEYS.apiBaseUrl, "");
    await setSetting(db, SETTING_KEYS.apiToken, "");
  });
});
