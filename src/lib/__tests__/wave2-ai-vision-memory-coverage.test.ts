import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAiProviderPreset, callUniversalCopilot } from "@/lib/ai/providers";
import { getServerFallbackAiConfig } from "@/lib/ai/server-env-provider";
import {
  clearUserAiConfig,
  hasActiveUserAiConfig,
  loadUserAiConfig,
  saveUserAiConfig,
  subscribeUserAiConfig,
} from "@/lib/ai/user-config";
import { formatDateVi, normalizeVi, round } from "@/lib/text";
import { getDb } from "@/lib/db";
import { getAiMemoryStats } from "@/lib/knowledge/auto-memory";
import { POST as visionPost } from "@/app/api/ai/vision/route";
import { POST as researchPost } from "@/app/api/ai/research/route";
import { POST as testAiPost } from "@/app/api/ai/test/route";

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

describe("Wave 2 P1 — DeepSeek Vision Preset, Server Fallback & Safe JSON Parse", () => {
  const envKeys = [
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "VERTEX_API_KEY",
    "OPENAI_API_KEY",
    "OPENROUTER_API_KEY",
    "GROQ_API_KEY",
    "MISTRAL_API_KEY",
    "XAI_API_KEY",
    "DEEPSEEK_API_KEY",
    "DEEPSEEK_MODEL",
    "DEEPSEEK_VISION_MODEL",
    "ANTHROPIC_API_KEY",
    "TECHOPS_API_TOKEN",
  ] as const;
  const savedEnv: Record<string, string | undefined> = {};
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    vi.restoreAllMocks();
  });

  it("enables supportsVision for DeepSeek V4.1-Flash preset", () => {
    const preset = getAiProviderPreset("deepseek");
    expect(preset.supportsVision).toBe(true);
    expect(preset.defaultModel).toBe("deepseek-flash");
  });

  it("getServerFallbackAiConfig supports DEEPSEEK_API_KEY for both Copilot and Vision", () => {
    process.env.DEEPSEEK_API_KEY = "sk-ds-server-test";
    const textCfg = getServerFallbackAiConfig();
    expect(textCfg?.provider).toBe("deepseek");
    expect(textCfg?.model).toBe("deepseek-flash");

    const visionCfg = getServerFallbackAiConfig({ requireVision: true });
    expect(visionCfg?.provider).toBe("deepseek");
    expect(visionCfg?.model).toBe("deepseek-flash");
  });

  it("callUniversalCopilot handles non-JSON upstream response cleanly without throwing", async () => {
    globalThis.fetch = vi.fn(
      async () => new Response("<html>Bad Gateway</html>", { status: 200, headers: { "Content-Type": "text/html" } }),
    ) as typeof fetch;

    const res = await callUniversalCopilot(
      { question: "Kiểm tra thông số P-LQL5?" },
      { enabled: true, provider: "deepseek", apiKey: "sk-test", model: "deepseek-flash", baseUrl: "" },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain("JSON");
    }
  });
});

describe("Wave 2 P1 — UserAiConfig Storage & Event Subscription", () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    const target = new EventTarget();
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", {
      localStorage: storage,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves, loads, notifies subscribers, and clears user AI config", () => {
    const listener = vi.fn();
    const unsub = subscribeUserAiConfig(listener);

    expect(hasActiveUserAiConfig(loadUserAiConfig())).toBe(false);

    saveUserAiConfig({
      enabled: true,
      provider: "deepseek",
      apiKey: "  sk-ds-12345  ",
      model: "deepseek-flash",
      baseUrl: "",
    });
    expect(listener).toHaveBeenCalledTimes(1);

    const loaded = loadUserAiConfig();
    expect(loaded.enabled).toBe(true);
    expect(loaded.apiKey).toBe("sk-ds-12345");
    expect(hasActiveUserAiConfig(loaded)).toBe(true);

    clearUserAiConfig();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(hasActiveUserAiConfig(loadUserAiConfig())).toBe(false);

    unsub();
  });
});

describe("Wave 2 P1 — Vietnamese Text Utilities & True Memory Count", () => {
  it("normalizeVi strips diacritics, handles đ/Đ, and round avoids float error", () => {
    expect(normalizeVi("  Xuất   Luôn — Đậu Đen  ")).toBe("xuat luon — dau den");
    expect(round(1.005, 2)).toBe(1.01);
    expect(formatDateVi("2026-12-04T12:00:00.000Z")).toMatch(/^\d{2}\/12\/2026$/);
  });

  it("getAiMemoryStats reports full total & researchedTopicIds beyond display limit", async () => {
    const db = getDb();
    await db.knowledgeChunks.clear();

    const now = new Date().toISOString();
    const bulk = Array.from({ length: 45 }, (_, idx) => ({
      id: `ai-research:topic-${idx}:0`,
      hash: `hash-${idx}`,
      title: `Chủ đề ${idx}`,
      content: `Nội dung nghiên cứu ${idx}`,
      sourceUrl: null,
      origin: "web-harvest" as const,
      trust: "reference" as const,
      machineCodes: ["P-LQL5"],
      fetchedAt: now,
      updatedAt: new Date(Date.now() + idx * 1000).toISOString(),
    }));
    await db.knowledgeChunks.bulkPut(bulk);

    const stats = await getAiMemoryStats(db, 10);
    expect(stats.total).toBe(45);
    expect(stats.researchedTopicIds.length).toBe(45);
    expect(stats.recent.length).toBe(10);

    await db.knowledgeChunks.clear();
  });
});

describe("Wave 2 P1 — AI Route Handlers (/api/ai/vision, /api/ai/research, /api/ai/test)", () => {
  const origFetch = globalThis.fetch;
  const origAnthropic = process.env.ANTHROPIC_API_KEY;
  const origGemini = process.env.GEMINI_API_KEY;
  const origDeepSeek = process.env.DEEPSEEK_API_KEY;

  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.TECHOPS_API_TOKEN;
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    if (origAnthropic === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = origAnthropic;
    if (origGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGemini;
    if (origDeepSeek === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = origDeepSeek;
    vi.restoreAllMocks();
  });

  it("/api/ai/vision rejects invalid base64 (400) and maps upstream 429 to HTTP 429", async () => {
    const badReq = new Request("http://localhost:3000/api/ai/vision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64: "%%%not-base64%%%",
        mediaType: "image/jpeg",
        task: "hmi-screen",
      }),
    });
    expect((await visionPost(badReq)).status).toBe(400);

    globalThis.fetch = vi.fn(async () => new Response('{"error":"too many"}', { status: 429 })) as typeof fetch;
    const rateLimitedReq = new Request("http://localhost:3000/api/ai/vision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64: "AAAAAAAAAAAAAAAAAAAAAAAA",
        mediaType: "image/jpeg",
        task: "hmi-screen",
        providerConfig: {
          enabled: true,
          provider: "deepseek",
          apiKey: "sk-test",
          model: "deepseek-flash",
          baseUrl: "",
        },
      }),
    });
    const rlRes = await visionPost(rateLimitedReq);
    expect(rlRes.status).toBe(429);
  });

  it("/api/ai/research validates prompt length and returns 400 when unconfigured", async () => {
    const shortReq = new Request("http://localhost:3000/api/ai/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "ab" }),
    });
    expect((await researchPost(shortReq)).status).toBe(400);

    const noKeyReq = new Request("http://localhost:3000/api/ai/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Nghiên cứu quang phổ NIR tách vỏ lụa hạt điều" }),
    });
    const noKeyRes = await researchPost(noKeyReq);
    expect(noKeyRes.status).toBe(400);
  });

  it("/api/ai/test rejects invalid payload cleanly", async () => {
    const badReq = new Request("http://localhost:3000/api/ai/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "invalid-vendor" }),
    });
    expect((await testAiPost(badReq)).status).toBe(400);
  });
});
