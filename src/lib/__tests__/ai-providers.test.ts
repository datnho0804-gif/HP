import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AI_PROVIDER_PRESETS,
  buildOpenAiCompletionsUrl,
  callUniversalCopilot,
  callUniversalVision,
  detectProviderFromKey,
  resolveEffectiveAiConfig,
  testUniversalAiConnection,
} from "../ai/providers";

describe("Universal Multi-Provider AI Adapter (Mọi hãng AI)", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("hỗ trợ đầy đủ 12 nhà cung cấp lớn (gồm Google Vertex AI AQ.) & chuẩn OpenAI tùy chỉnh", () => {
    const ids = AI_PROVIDER_PRESETS.map((p) => p.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "gemini",
        "vertex",
        "openai",
        "anthropic",
        "openrouter",
        "deepseek",
        "groq",
        "xai",
        "mistral",
        "perplexity",
        "ollama",
        "custom",
      ]),
    );
  });

  it("tự động nhận diện chính xác hãng AI qua tiền tố API Key (gồm AQ. Vertex AI)", () => {
    expect(detectProviderFromKey("AQ.Ab8RN6Lh0DVQTMap1CLlNfIl")).toBe("vertex");
    expect(detectProviderFromKey("AIzaSyD-example-gemini-key")).toBe("gemini");
    expect(detectProviderFromKey("sk-ant-api03-example-claude-key")).toBe("anthropic");
    expect(detectProviderFromKey("sk-or-v1-example-openrouter-key")).toBe("openrouter");
    expect(detectProviderFromKey("gsk_example_groq_key")).toBe("groq");
    expect(detectProviderFromKey("xai-example-grok-key")).toBe("xai");
    expect(detectProviderFromKey("pplx-example-perplexity-key")).toBe("perplexity");
    expect(detectProviderFromKey("sk-proj-example-openai-key")).toBe("openai");
    expect(detectProviderFromKey("")).toBeNull();
  });

  it("tự chuyển đúng endpoint Vertex AI Express Mode khi dùng key AQ.", async () => {
    const resolved = resolveEffectiveAiConfig({
      enabled: true,
      provider: "auto",
      apiKey: "AQ.Ab8RNTestVertexKey",
      model: "",
      baseUrl: "",
    });
    expect(resolved.provider).toBe("vertex");
    expect(resolved.baseUrl).toBe("https://aiplatform.googleapis.com/v1/publishers/google");
    expect(resolved.model).toBe("gemini-3.8-flash");

    // Ngay cả khi người dùng lỡ chọn "gemini" nhưng dán key AQ., vẫn tự route về Vertex AI!
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "KẾT NỐI THÀNH CÔNG" }] } }],
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const ping = await testUniversalAiConnection({
      enabled: true,
      provider: "gemini",
      apiKey: "AQ.Ab8RNTestVertexKey",
      model: "gemini-3.8-flash",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    });
    expect(ping.ok).toBe(true);
    expect(ping.provider).toBe("vertex");
    const calledUrl = String(mockFetch.mock.calls[0]?.[0] ?? "");
    expect(calledUrl).toBe(
      "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.8-flash:generateContent?key=AQ.Ab8RNTestVertexKey",
    );
  });

  it("chuẩn hoá đúng endpoint /chat/completions cho mọi Base URL OpenAI-compatible", () => {
    expect(buildOpenAiCompletionsUrl("https://api.openai.com/v1")).toBe("https://api.openai.com/v1/chat/completions");
    expect(buildOpenAiCompletionsUrl("https://api.deepseek.com/v1/")).toBe("https://api.deepseek.com/v1/chat/completions");
    expect(buildOpenAiCompletionsUrl("http://192.168.1.50:11434/v1/chat/completions")).toBe(
      "http://192.168.1.50:11434/v1/chat/completions",
    );
  });

  it("tự resolve model & baseUrl mặc định gemini-3.8-flash và deepseek-flash", () => {
    const resolved = resolveEffectiveAiConfig({
      enabled: true,
      provider: "auto",
      apiKey: "AIzaSyTestKey123",
      model: "",
      baseUrl: "",
    });
    expect(resolved.provider).toBe("gemini");
    expect(resolved.model).toBe("gemini-3.8-flash");
    expect(resolved.baseUrl).toContain("generativelanguage.googleapis.com");

    const resolvedDeepSeek = resolveEffectiveAiConfig({
      enabled: true,
      provider: "deepseek",
      apiKey: "sk-deepseek-key",
      model: "",
      baseUrl: "",
    });
    expect(resolvedDeepSeek.provider).toBe("deepseek");
    expect(resolvedDeepSeek.model).toBe("deepseek-flash");
  });

  it("gọi đúng giao thức Google Gemini cho cả Copilot và Vision (tự gắn enrichVision)", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Kiểm tra dây cấp nguồn biến tần Err04." }] } }],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45 },
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const copilot = await callUniversalCopilot(
      { question: "Lỗi Err04 là gì?" },
      { enabled: true, provider: "gemini", apiKey: "AIzaTest", model: "gemini-3.8-flash", baseUrl: "" },
    );
    expect(copilot.ok).toBe(true);
    if (copilot.ok) {
      expect(copilot.answer).toContain("Err04");
      expect(copilot.model).toBe("gemini:gemini-3.8-flash");
    }
    const calledUrl = String(mockFetch.mock.calls[0]?.[0] ?? "");
    expect(calledUrl).toContain("gemini-3.8-flash:generateContent?key=AIzaTest");

    // Vision test on Gemini
    const mockVisionFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detectedType: "alarm-screen",
                      hmiSystem: "windows",
                      screenTitle: "Biến tần Inovance",
                      readings: [{ label: "Mã lỗi", value: "Err04", unit: null, confidence: "high" }],
                      alarmCodes: ["Err04"],
                      nameplate: null,
                      uncertainties: [],
                      summary: "Biến tần báo lỗi quá áp Err04.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = mockVisionFetch as unknown as typeof fetch;

    const vision = await callUniversalVision(
      { imageBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB", mediaType: "image/png", task: "alarm" },
      { enabled: true, provider: "gemini", apiKey: "AIzaTest", model: "gemini-3.8-flash", baseUrl: "" },
    );
    expect(vision.ok).toBe(true);
    if (vision.ok) {
      expect(vision.analysis.alarmCodes).toContain("Err04");
      expect(vision.enrichment.inverterFaults.some((f) => f.code === "Err04")).toBe(true);
    }
  });

  it("gọi đúng giao thức OpenAI-compatible (OpenRouter / DeepSeek / Ollama) & Anthropic Claude", async () => {
    const mockOpenAi = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          model: "deepseek-flash",
          choices: [{ message: { content: "KẾT NỐI THÀNH CÔNG" } }],
          usage: { prompt_tokens: 10, completion_tokens: 4 },
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = mockOpenAi as unknown as typeof fetch;

    const ping = await testUniversalAiConnection({
      enabled: true,
      provider: "deepseek",
      apiKey: "sk-deepseek-test",
      model: "",
      baseUrl: "",
    });
    expect(ping.ok).toBe(true);
    expect(ping.provider).toBe("deepseek");
    expect(ping.model).toBe("deepseek:deepseek-flash");
    expect(ping.reply).toContain("KẾT NỐI THÀNH CÔNG");

    // Anthropic direct call test
    const mockClaude = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          model: "claude-sonnet-4-20250514",
          content: [{ type: "text", text: "Kiểm tra sóng nền 64–192 trên HMI Windows." }],
          usage: { input_tokens: 50, output_tokens: 20 },
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = mockClaude as unknown as typeof fetch;

    const claudeRes = await callUniversalCopilot(
      { question: "Sóng nền chuẩn bao nhiêu?" },
      { enabled: true, provider: "anthropic", apiKey: "sk-ant-test", model: "", baseUrl: "" },
    );
    expect(claudeRes.ok).toBe(true);
    const claudeInit = mockClaude.mock.calls[0]?.[1] as { headers: Record<string, string> };
    expect(claudeInit.headers["x-api-key"]).toBe("sk-ant-test");
    expect(claudeInit.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
  });

  it("trả lỗi rõ ràng tiếng Việt khi API Key sai (HTTP 401)", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "Incorrect API key provided" } }), { status: 401 }),
    ) as unknown as typeof fetch;

    const res = await testUniversalAiConnection({
      enabled: true,
      provider: "openai",
      apiKey: "sk-wrong-key",
      model: "gpt-4o-mini",
      baseUrl: "",
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("API Key không hợp lệ");
  });
});
