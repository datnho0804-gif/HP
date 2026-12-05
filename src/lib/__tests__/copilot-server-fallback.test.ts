import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPENROUTER_CHAT_URL } from "@/lib/ai/deepseek-agent";
import { runCopilotTurn, serverHostLabel } from "@/lib/copilot-api-client";
import { SETTING_KEYS, getDb, setSetting } from "@/lib/db";
import type { CopilotMessage } from "@/types/contracts";

/**
 * Lỗi thực tế 05/12/2026 (APK v2.9.1): ô "Địa chỉ máy chủ API" có điền URL, máy chủ không với tới được,
 * key OpenRouter (model deepseek/…) gắn trên máy ⇒ Hỏi đáp báo "Không kết nối được máy chủ AI" ở mọi chế độ
 * thay vì gọi thẳng OpenRouter từ thiết bị.
 */
const SERVER = "https://hp-may-chu-hong.vercel.app";
const OR_MODEL = "deepseek/deepseek-v4.1-flash-1017";
const msgs: CopilotMessage[] = [{ id: "u1", role: "user", content: "Biến tần MD290 báo Err04?", createdAt: "" }];

function mockAiConfig(config: Record<string, unknown> | null) {
  const store = new Map<string, string>(config ? [["hp.userAiConfig.v1", JSON.stringify(config)]] : []);
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { localStorage: storage, dispatchEvent: () => true });
}

function openRouterSse(text: string): Response {
  const enc = new TextEncoder();
  const events = [
    { choices: [{ index: 0, delta: { reasoning_content: "Tra web Err04 MD290." } }] },
    { choices: [{ index: 0, finish_reason: "stop", delta: { content: text } }] },
  ];
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(
    new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(enc.encode(body));
        ctrl.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
}

async function ask(opts: { signal?: AbortSignal } = {}) {
  const out = { text: "", error: "", status: [] as string[], done: false };
  await runCopilotTurn(
    { messages: msgs, effort: "high", enableWebSearch: true, webOnly: true, signal: opts.signal },
    {
      onText: (d) => {
        out.text += d;
      },
      onError: (m) => {
        out.error = m;
      },
      onToolStatus: (s) => out.status.push(s),
      onDone: () => {
        out.done = true;
      },
    },
  );
  return out;
}

beforeEach(async () => {
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubEnv("NEXT_PUBLIC_BUILD_TARGET", "capacitor");
  await setSetting(getDb(), SETTING_KEYS.apiBaseUrl, SERVER);
});

afterEach(async () => {
  await setSetting(getDb(), SETTING_KEYS.apiBaseUrl, "");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Máy chủ API hỏng ⇒ gọi thẳng hãng AI bằng key trên máy", () => {
  it("serverHostLabel: lấy tên miền, URL trống là máy chủ cùng tên miền app", () => {
    expect(serverHostLabel("https://hp-x.vercel.app/")).toBe("hp-x.vercel.app");
    expect(serverHostLabel("")).toBe("máy chủ cùng tên miền app");
    expect(serverHostLabel("khong-phai-url")).toBe("khong-phai-url");
  });

  it("fetch máy chủ ném TypeError (URL sai / bị chặn) + key OpenRouter ⇒ gọi thẳng OpenRouter, trả lời bình thường", async () => {
    mockAiConfig({ enabled: true, provider: "openrouter", apiKey: "sk-or-v1-test", model: OR_MODEL });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(openRouterSse("Err04 là quá dòng khi giảm tốc — kiểm tra thời gian giảm tốc."));
    vi.stubGlobal("fetch", fetchMock);

    const out = await ask();

    expect(out.error).toBe("");
    expect(out.done).toBe(true);
    expect(out.text).toContain("Err04 là quá dòng");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]![0]).toBe(`${SERVER}/api/ai/copilot`);
    expect(fetchMock.mock.calls[1]![0]).toBe(OPENROUTER_CHAT_URL);
    const init = fetchMock.mock.calls[1]![1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-or-v1-test");
    const body = JSON.parse(String(init.body)) as { model: string; plugins?: unknown };
    expect(body.model).toBe(OR_MODEL);
    expect(body.plugins).toEqual([{ id: "web", max_results: 5 }]);
    expect(out.status.join(" ")).toContain("hp-may-chu-hong.vercel.app");
    expect(out.status.join(" ")).toContain("OpenRouter");
  });

  it("máy chủ trả trang 404 HTML (không phải API của app) ⇒ gọi thẳng OpenRouter", async () => {
    mockAiConfig({ enabled: true, provider: "openrouter", apiKey: "sk-or-v1-test", model: OR_MODEL });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("<html>404: NOT_FOUND</html>", { status: 404, headers: { "Content-Type": "text/html" } }))
      .mockResolvedValueOnce(openRouterSse("Kiểm tra thời gian giảm tốc P0-18."));
    vi.stubGlobal("fetch", fetchMock);

    const out = await ask();

    expect(out.error).toBe("");
    expect(out.text).toContain("P0-18");
    expect(fetchMock.mock.calls[1]![0]).toBe(OPENROUTER_CHAT_URL);
  });

  it("máy chủ báo 429 (hạn mức hãng) ⇒ không gọi lại hãng lần 2", async () => {
    mockAiConfig({ enabled: true, provider: "openrouter", apiKey: "sk-or-v1-test", model: OR_MODEL });
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error: "RATE_LIMITED", message: "Vượt hạn mức OpenRouter" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const out = await ask();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(out.error).toContain("Vượt hạn mức OpenRouter");
  });

  it("không gắn key + máy chủ hỏng ⇒ báo lỗi nêu tên miền máy chủ và chỗ sửa trong Cài đặt", async () => {
    mockAiConfig(null);
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    const out = await ask();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(out.text).toBe("");
    expect(out.error).toContain("Không kết nối được máy chủ AI (hp-may-chu-hong.vercel.app: Failed to fetch)");
    expect(out.error).toContain("Địa chỉ máy chủ API");
    expect(out.error).toContain("Tra cứu web");
  });

  it("người dùng bấm dừng ⇒ im lặng, không gọi thẳng hãng", async () => {
    mockAiConfig({ enabled: true, provider: "openrouter", apiKey: "sk-or-v1-test", model: OR_MODEL });
    const ctrl = new AbortController();
    ctrl.abort();
    const fetchMock = vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError"));
    vi.stubGlobal("fetch", fetchMock);

    const out = await ask({ signal: ctrl.signal });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(out.error).toBe("");
    expect(out.text).toBe("");
  });

  it("gọi thẳng cũng lỗi mạng ⇒ báo lỗi nêu đúng hãng OpenRouter", async () => {
    mockAiConfig({ enabled: true, provider: "openrouter", apiKey: "sk-or-v1-test", model: OR_MODEL });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const out = await ask();

    expect(out.error).toContain("Không kết nối được OpenRouter từ thiết bị");
    expect(out.error).not.toContain("DeepSeek từ thiết bị");
  });
});
