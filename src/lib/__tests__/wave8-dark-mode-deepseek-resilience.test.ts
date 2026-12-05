import "fake-indexeddb/auto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEEPSEEK_CHAT_URL } from "@/lib/ai/deepseek-agent";
import { handleDeepSeekAgent, handleExtractCase } from "@/lib/ai/deepseek-server";
import {
  extractLearnedCaseFromTurn,
  formatDeepSeekHttpError,
  resolveDeepSeekChatUrl,
  runCopilotTurn,
} from "@/lib/copilot-api-client";
import type { CopilotCitation, CopilotMessage } from "@/types/contracts";

function makeMsg(content: string): CopilotMessage {
  return {
    id: `m-${Math.random().toString(36).slice(2)}`,
    role: "user",
    content,
    createdAt: "2026-12-04T00:00:00.000Z",
  };
}

function makeSseStream(events: unknown[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
  return new ReadableStream({
    start(ctrl) {
      ctrl.enqueue(enc.encode(body));
      ctrl.close();
    },
  });
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function contrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const l1 = lum(hexA);
  const l2 = lum(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Wave 8 — DeepSeek BYOK Endpoint & Error Formatting", () => {
  it("resolveDeepSeekChatUrl: chuẩn hoá HTTPS và chặn HTTP thuần", () => {
    expect(resolveDeepSeekChatUrl("")).toBe(DEEPSEEK_CHAT_URL);
    expect(resolveDeepSeekChatUrl(null)).toBe(DEEPSEEK_CHAT_URL);
    expect(resolveDeepSeekChatUrl("https://api.deepseek.com")).toBe("https://api.deepseek.com/chat/completions");
    expect(resolveDeepSeekChatUrl("https://proxy.hopphattech.vn/v1/")).toBe("https://proxy.hopphattech.vn/v1/chat/completions");
    expect(resolveDeepSeekChatUrl("https://proxy.hopphattech.vn/v1/chat/completions")).toBe("https://proxy.hopphattech.vn/v1/chat/completions");
    // Chặn HTTP thuần để không rò API key
    expect(resolveDeepSeekChatUrl("http://insecure.example.com/v1")).toBe(DEEPSEEK_CHAT_URL);
    expect(resolveDeepSeekChatUrl("not-a-url")).toBe(DEEPSEEK_CHAT_URL);
  });

  it("formatDeepSeekHttpError: trích JSON error và thêm gợi ý tiếng Việt cho 401/402/429", () => {
    const e401 = formatDeepSeekHttpError(401, JSON.stringify({ error: { message: "Invalid API key" } }));
    expect(e401).toContain("API key DeepSeek sai hoặc đã thu hồi");
    expect(e401).toContain("Invalid API key");
    expect(e401).not.toContain('{"error"');

    const e402 = formatDeepSeekHttpError(402, JSON.stringify({ error: { message: "Insufficient Balance" } }));
    expect(e402).toContain("tài khoản DeepSeek hết số dư");

    const e429 = formatDeepSeekHttpError(429, JSON.stringify({ error: { message: "Too Many Requests" } }));
    expect(e429).toContain("vượt hạn mức gọi DeepSeek");

    const e500 = formatDeepSeekHttpError(500, "upstream failure");
    expect(e500).toBe("DeepSeek API lỗi 500: upstream failure");
  });
});

describe("Wave 8 — runCopilotTurn & extractLearnedCaseFromTurn Resilience", () => {
  it("ngoại tuyến (navigator.onLine=false) → tự hạ cánh RAG offline kèm trích dẫn", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    let text = "";
    let donePayload: { citations: CopilotCitation[]; isOfflineFallback: boolean } | null = null;
    await runCopilotTurn(
      { messages: [makeMsg("Biến tần Inovance Err04 là lỗi gì?")], effort: "high", enableWebSearch: true, modelCodeHint: "NY3" },
      {
        onText: (d) => {
          text += d;
        },
        onDone: (res) => {
          donePayload = res;
        },
      },
    );
    expect(text).toContain("Chế độ Offline");
    expect(text).toContain("Err04");
    expect(donePayload).not.toBeNull();
    expect(donePayload!.isOfflineFallback).toBe(true);
  });

  it("máy chủ trả cổng mạng 502 HTML (không JSON) → tự chuyển sang Offline RAG", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubEnv("NEXT_PUBLIC_BUILD_TARGET", "");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html><body>502 Bad Gateway</body></html>", {
          status: 502,
          headers: { "Content-Type": "text/html" },
        }),
      ),
    );
    let text = "";
    let errMsg = "";
    let isOffline = false;
    await runCopilotTurn(
      { messages: [makeMsg("Lỗi Err02 biến tần Inovance")], effort: "high", enableWebSearch: false },
      {
        onText: (d) => {
          text += d;
        },
        onError: (m) => {
          errMsg = m;
        },
        onDone: (res) => {
          isOffline = res.isOfflineFallback;
        },
      },
    );
    expect(errMsg).toBe("");
    expect(isOffline).toBe(true);
    expect(text).toContain("HTTP 502");
  });

  it("chế độ APK serverless BYOK: dùng custom HTTPS proxy, stream SSE, báo lỗi 402 rõ ràng và fallback 503", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubEnv("NEXT_PUBLIC_BUILD_TARGET", "capacitor");
    const store = new Map<string, string>([
      [
        "hp.userAiConfig.v1",
        JSON.stringify({
          enabled: true,
          provider: "deepseek",
          apiKey: "sk-test-deepseek-key",
          model: "deepseek-flash",
          baseUrl: "https://proxy.hopphattech.vn/v1",
        }),
      ],
    ]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      dispatchEvent: () => true,
    });

    // 1. Stream thành công qua custom proxy
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        makeSseStream([
          { choices: [{ index: 0, delta: { reasoning_content: "Phân tích Err04." } }] },
          { choices: [{ index: 0, finish_reason: "stop", delta: { content: "Kiểm tra tải băng tải và dây motor." } }] },
        ]),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    let thinking = "";
    let answer = "";
    let offline = true;
    await runCopilotTurn(
      { messages: [makeMsg("Cách xử lý Err04")], effort: "high", enableWebSearch: false },
      {
        onThinking: (d) => {
          thinking += d;
        },
        onText: (d) => {
          answer += d;
        },
        onDone: (r) => {
          offline = r.isOfflineFallback;
        },
      },
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://proxy.hopphattech.vn/v1/chat/completions");
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit)?.signal).toBeDefined();
    expect(thinking).toContain("Phân tích Err04");
    expect(answer).toContain("Kiểm tra tải băng tải");
    expect(offline).toBe(false);

    // 2. HTTP 402 → thông điệp tiếng Việt sạch
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "Insufficient Balance" } }), { status: 402 }),
      ),
    );
    // (05/12) Không bỏ trống câu trả lời: báo lý do ở đầu + trả lời bằng tri thức trên máy.
    let text402 = "";
    let offline402 = false;
    await runCopilotTurn(
      { messages: [makeMsg("Err04")], effort: "high", enableWebSearch: false },
      {
        onText: (t) => {
          text402 += t;
        },
        onDone: (r) => {
          offline402 = r.isOfflineFallback;
        },
      },
    );
    expect(text402).toContain("tài khoản DeepSeek hết số dư");
    expect(offline402).toBe(true);

    // 3. HTTP 503 → tự hạ cánh offline RAG
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Service Unavailable", { status: 503 })));
    let offline503 = false;
    await runCopilotTurn(
      { messages: [makeMsg("Err04")], effort: "high", enableWebSearch: false },
      {
        onDone: (r) => {
          offline503 = r.isOfflineFallback;
        },
      },
    );
    expect(offline503).toBe(true);
  });

  it("extractLearnedCaseFromTurn: gắn AbortSignal timeout và tự fallback khi timeout", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubEnv("NEXT_PUBLIC_BUILD_TARGET", "");
    const fetchOk = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          draft: {
            modelCode: "NY3",
            subsystem: "optical",
            symptom: "Sót hạt sâu",
            rootCause: "Độ nhạy thấp",
            verifiedFix: "Tăng độ nhạy kênh sâu thêm 3 bước",
            parameters: "Độ nhạy +3",
            tags: ["NY3", "sâu"],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchOk);

    const draft = await extractLearnedCaseFromTurn({
      question: "NY3 sót hạt sâu",
      answer: "Tăng độ nhạy kênh sâu thêm 3 bước",
      modelCodeHint: "NY3",
    });
    expect(fetchOk).toHaveBeenCalledTimes(1);
    expect((fetchOk.mock.calls[0]?.[1] as RequestInit)?.signal).toBeDefined();
    expect(draft.subsystem).toBe("optical");
    expect(draft.verifiedFix).toContain("Tăng độ nhạy");

    // Timeout → trả bản nháp dự phòng, không ném lỗi
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError")));
    const fb = await extractLearnedCaseFromTurn({
      question: "Máy rung mạnh",
      answer: "Siết lại chân cao su",
      modelCodeHint: "RC5",
    });
    expect(fb.modelCode).toBe("RC5");
    expect(fb.symptom).toContain("Máy rung mạnh");
  });
});

describe("Wave 8 — deepseek-server Timeout & Rate-Limit Hardening", () => {
  it("handleExtractCase ánh xạ TimeoutError → HTTP 504 và 429 → gợi ý quá tải", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-server-test");

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("timed out", "TimeoutError")));
    const req1 = new Request("http://localhost/api/ai/extract-case", { method: "POST" });
    const res1 = await handleExtractCase(req1, { question: "q", answer: "a" });
    expect(res1.status).toBe(504);
    const body1 = (await res1.json()) as { message: string };
    expect(body1.message).toContain("quá thời gian chờ");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Rate limit reached" } }), { status: 429 })),
    );
    const req2 = new Request("http://localhost/api/ai/extract-case", { method: "POST" });
    const res2 = await handleExtractCase(req2, { question: "q", answer: "a" });
    expect(res2.status).toBe(429);
    const body2 = (await res2.json()) as { error: string; message: string };
    expect(body2.error).toBe("RATE_LIMITED");
    expect(body2.message).toContain("vượt hạn mức gọi DeepSeek");
  });

  it("handleDeepSeekAgent ánh xạ TimeoutError → HTTP 504", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-server-test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("timed out", "TimeoutError")));
    const req = new Request("http://localhost/api/ai/copilot", { method: "POST" });
    const res = await handleDeepSeekAgent(req, {
      engine: "deepseek",
      messages: [makeMsg("Err04")],
      effort: "high",
      enableWebSearch: false,
    });
    expect(res.status).toBe(504);
  });
});

describe("Wave 8 — WCAG AA Light & Factory Dark Mode CSS Guard", () => {
  it("globals.css đảm bảo --hp-muted đạt WCAG AA >= 4.5:1 và đồng bộ Factory Dark Mode cho màu Bản 1", () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), "src/app/globals.css"), "utf8");
    const rootStart = css.indexOf(":root {");
    const rootEnd = css.indexOf('html[data-theme="dark"]', rootStart);
    const rootBlock = css.slice(rootStart, rootEnd);
    const canvasMatch = rootBlock.match(/--hp-canvas:\s*(#[0-9a-fA-F]{6})/);
    const mutedMatch = rootBlock.match(/--hp-muted:\s*(#[0-9a-fA-F]{6})/);
    expect(canvasMatch?.[1]).toBeTruthy();
    expect(mutedMatch?.[1]).toBeTruthy();
    const ratio = contrastRatio(mutedMatch![1]!, canvasMatch![1]!);
    expect(ratio).toBeGreaterThanOrEqual(4.5);

    // Đảm bảo màu Bản 1 đã có rule dark mode tương ứng
    expect(css).toContain('html[data-theme="dark"] .bg-\\[\\#ebf3fc\\]');
    expect(css).toContain('html[data-theme="dark"] .bg-\\[\\#f5faff\\]');
    expect(css).toContain('html[data-theme="dark"] .text-\\[\\#0056b3\\]');
    expect(css).toContain('html[data-theme="dark"] .text-\\[\\#004494\\]');
  });
});
