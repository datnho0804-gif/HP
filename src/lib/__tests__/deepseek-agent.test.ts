import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEEPSEEK_MODEL,
  buildDeepSeekChatBody,
  buildExtractCaseBody,
  describeToolEvent,
  mapMessagesForDeepSeek,
  parseCaseDraft,
  pumpDeepSeekStream,
} from "@/lib/ai/deepseek-agent";
import { handleDeepSeekAgent, handleExtractCase } from "@/lib/ai/deepseek-server";
import { buildOfflineAnswer } from "@/lib/copilot-api-client";
import { sanitizeImportedCases } from "@/lib/learned-cases-db";
import { knowledgeChunksToKbDocs, retrieveLocalContext } from "@/lib/local-rag";
import { CORE_HOPPHAT_KB, PENDING, VERIFY_TAG } from "@/data";
import type { CopilotMessage, CopilotStreamEvent, KnowledgeChunk, LearnedCase } from "@/types/contracts";

const now = "2026-11-29T00:00:00.000Z";

function msg(p: Partial<CopilotMessage> & Pick<CopilotMessage, "role" | "content">): CopilotMessage {
  return { id: Math.random().toString(36).slice(2), createdAt: now, ...p };
}

function sse(chunks: unknown[], opts: { done?: boolean; keepAlive?: boolean } = {}): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const text =
    (opts.keepAlive ? ": keep-alive\n\n" : "") +
    chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") +
    (opts.done === false ? "" : "data: [DONE]\n\n");
  // Cắt thành mảnh nhỏ để thử ghép dòng qua nhiều lần read()
  const bytes = enc.encode(text);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 37) controller.enqueue(bytes.slice(i, i + 37));
      controller.close();
    },
  });
}

const STREAM = [
  { choices: [{ index: 0, delta: { reasoning_content: "Cần tra Err04. " } }] },
  { choices: [{ index: 0, delta: {}, server_tool_event: { type: "step_reasoning_done", step: 0 } }] },
  {
    choices: [
      {
        index: 0,
        delta: {},
        server_tool_event: { type: "call_started", step: 0, call: { index: 0, action: { type: "search", queries: ["Inovance Err04"] } } },
      },
    ],
  },
  { choices: [{ index: 0, delta: {}, server_tool_event: { type: "call_completed", step: 0, call: { index: 0, status: "completed" } } }] },
  { choices: [{ index: 0, delta: { content: "Err04 là quá dòng " } }] },
  {
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        delta: {
          content: "khi chạy ổn định.",
          server_tool_calls: [{ index: 0, reasoning_content: "", calls: [{ id: "srvtoolu_1", signature: "sig" }] }],
          annotations: [{ type: "url_citation", url_citation: { url: "https://example.com/md", title: "Manual MD", start_index: 0, end_index: 5 } }],
        },
      },
    ],
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("DeepSeek request body", () => {
  it("bật thinking + reasoning_effort, chỉ 2 web tool, không tool khác / response_format", () => {
    const body = buildDeepSeekChatBody({
      messages: [msg({ role: "user", content: "Err04?" })],
      localContext: "ctx",
      effort: "max",
      enableWebSearch: true,
    });
    expect(body.model).toBe(DEEPSEEK_MODEL);
    expect(body.model).toBe("deepseek-flash");
    expect(body.thinking).toEqual({ type: "enabled" });
    expect(body.reasoning_effort).toBe("max");
    expect(body.stream).toBe(true);
    expect(body.tools).toEqual([{ type: "deepseek_web_search" }, { type: "deepseek_read_url" }]);
    expect(body).not.toHaveProperty("tool_choice");
    expect(body).not.toHaveProperty("response_format");
    const off = buildDeepSeekChatBody({ messages: [msg({ role: "user", content: "x" })], localContext: "", effort: "high", enableWebSearch: false });
    expect(off).not.toHaveProperty("tools");
    expect(off.reasoning_effort).toBe("high");
  });

  it("gửi lại reasoning_content + server_tool_calls; bỏ trả lời offline; chỉ giữ ảnh tin cuối; gộp user liền nhau", () => {
    const calls = [{ index: 0, reasoning_content: "", calls: [{ id: "a", signature: "s" }] }];
    const out = mapMessagesForDeepSeek([
      msg({ role: "user", content: "Ảnh tủ điện", imageBase64: "data:image/jpeg;base64,AAA" }),
      msg({ role: "assistant", content: "Trả lời 1", reasoningContent: "suy luận 1", serverToolCalls: calls }),
      msg({ role: "user", content: "Hỏi tiếp" }),
      msg({ role: "assistant", content: "offline", isOfflineFallback: true }),
      msg({ role: "assistant", content: "Trả lời 2" }),
      msg({ role: "user", content: "Câu A" }),
      msg({ role: "assistant", content: "offline 2", isOfflineFallback: true }),
      msg({ role: "user", content: "Câu B", imageBase64: "data:image/png;base64,BBB" }),
    ]);
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    expect(out[0]?.content).toContain("đã được lược bớt");
    expect(out[1]).toMatchObject({ reasoning_content: "suy luận 1", server_tool_calls: calls });
    expect(out[3]).toMatchObject({ content: "Trả lời 2", reasoning_content: "" });
    const last = out[4];
    expect(Array.isArray(last?.content)).toBe(true);
    const parts = last?.content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    expect(parts[0]?.text).toContain("Câu A");
    expect(parts[0]?.text).toContain("Câu B");
    expect(parts[1]?.image_url?.url).toBe("data:image/png;base64,BBB");
  });

  it("extract-case: JSON Output, thinking tắt, không tools", () => {
    const b = buildExtractCaseBody({ question: "q", answer: "a" });
    expect(b.thinking).toEqual({ type: "disabled" });
    expect(b.response_format).toEqual({ type: "json_object" });
    expect(b).not.toHaveProperty("tools");
    expect(JSON.stringify(b.messages)).toContain("JSON");
  });
});

describe("DeepSeek stream", () => {
  it("chuyển SSE DeepSeek → sự kiện app, có trích nguồn web + server_tool_calls", async () => {
    const events: CopilotStreamEvent[] = [];
    const ok = await pumpDeepSeekStream(sse(STREAM, { keepAlive: true }), (e) => events.push(e), [{ type: "local_kb", title: "Nội bộ" }]);
    expect(ok).toBe(true);
    expect(events.filter((e) => e.type === "thinking").map((e) => (e as { delta: string }).delta).join("")).toBe("Cần tra Err04. ");
    expect(events.some((e) => e.type === "tool_status" && e.label.includes("Inovance Err04"))).toBe(true);
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toBe("Err04 là quá dòng khi chạy ổn định.");
    const done = events.at(-1);
    expect(done?.type).toBe("done");
    if (done?.type === "done") {
      expect(done.citations.map((c) => c.type)).toEqual(["local_kb", "web"]);
      expect(done.citations[1]?.url).toBe("https://example.com/md");
      expect(done.serverToolCalls).toEqual([{ index: 0, reasoning_content: "", calls: [{ id: "srvtoolu_1", signature: "sig" }] }]);
    }
  });

  it("lỗi giữa chừng (chunk cuối có error, không [DONE]) ⇒ error, không done", async () => {
    const events: CopilotStreamEvent[] = [];
    const ok = await pumpDeepSeekStream(
      sse([{ choices: [{ delta: { content: "Một phần" } }] }, { error: { message: "The model failed" }, choices: [] }], { done: false }),
      (e) => events.push(e),
    );
    expect(ok).toBe(false);
    expect(events.at(-1)).toEqual({ type: "error", message: "The model failed" });
    expect(events.some((e) => e.type === "done")).toBe(false);
  });

  it("nhãn tiến trình tra cứu", () => {
    expect(describeToolEvent({ type: "call_started", call: { action: { type: "find_in_page", pattern: "333" } } })).toContain("333");
    expect(describeToolEvent({ type: "call_started", call: { action: { type: "read_link", url: "https://a.vn" } } })).toContain("https://a.vn");
    expect(describeToolEvent({ type: "call_completed", call: { status: "failed" } })).toContain("không mở được");
    expect(describeToolEvent({ type: "lạ" })).toBeNull();
  });
});

describe("DeepSeek server handlers", () => {
  const payload = {
    engine: "deepseek",
    messages: [msg({ role: "user", content: "Err04?" })],
    localContext: "",
    localCitations: [],
    effort: "high",
    enableWebSearch: true,
  };
  const req = (body: unknown) =>
    new Request("http://localhost/api/ai/copilot", { method: "POST", headers: { origin: "https://localhost" }, body: JSON.stringify(body) });

  it("chưa có khoá ⇒ 503 AI_NOT_CONFIGURED", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    const res = await handleDeepSeekAgent(req(payload), payload);
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toBe("AI_NOT_CONFIGURED");
  });

  it("có khoá ⇒ gọi đúng endpoint, trả SSE app có CORS cho WebView", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test");
    const fetchMock = vi.fn(async () => new Response(sse(STREAM), { status: 200, headers: { "content-type": "text/event-stream" } }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await handleDeepSeekAgent(req(payload), payload);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("access-control-allow-origin")).toBe("https://localhost");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(sent.thinking).toEqual({ type: "enabled" });
    const text = await res.text();
    expect(text).toContain('"type":"text"');
    expect(text).toContain('"type":"done"');
  });

  it("payload sai ⇒ 400", async () => {
    const bad = { ...payload, effort: "ultra" };
    const res = await handleDeepSeekAgent(req(bad), bad);
    expect(res.status).toBe(400);
  });

  it("extract-case: làm sạch JSON model trả về", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "sk-test");
    const content = JSON.stringify({ modelCode: "RC6", subsystem: "vfd", symptom: "Err04", rootCause: "Kẹt băng tải", verifiedFix: "Vệ sinh con lăn", tags: ["err04", "err04", "băng tải"] });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ choices: [{ message: { content } }] })));
    const body = { question: "Err04?", answer: "Vệ sinh con lăn" };
    const res = await handleExtractCase(req(body), body);
    const data = (await res.json()) as { ok: boolean; draft: { subsystem: string; tags: string[] } };
    expect(data.ok).toBe(true);
    expect(data.draft.subsystem).toBe("vfd");
    expect(data.draft.tags).toEqual(["err04", "băng tải"]);
  });
});

describe("Sổ tay tự học & RAG nội bộ", () => {
  const sample: LearnedCase = {
    id: "c1",
    modelCode: "RC6",
    subsystem: "vfd",
    symptom: "Biến tần băng tải báo Err04 khi chạy ổn định",
    rootCause: "Con lăn kẹt bụi điều",
    verifiedFix: "Vệ sinh con lăn, kiểm tra bạc đạn",
    tags: ["err04"],
    verifiedByUser: true,
    createdAt: now,
    updatedAt: now,
  };

  it("parseCaseDraft: subsystem lạ ⇒ other; JSON hỏng ⇒ bản nháp dự phòng", () => {
    expect(parseCaseDraft({ subsystem: "laser", symptom: "x", verifiedFix: "y" }, { question: "q", answer: "a" }).subsystem).toBe("other");
    expect(parseCaseDraft("{hỏng", { question: "Câu hỏi", answer: "Đáp án", modelCodeHint: "NY3" })).toMatchObject({ modelCode: "NY3", symptom: "Câu hỏi", verifiedFix: "Đáp án" });
  });

  it("nhập JSON: bỏ mục thiếu triệu chứng / cách xử lý, nhận cả mảng trần", () => {
    const list = sanitizeImportedCases({ cases: [{ symptom: "a", verifiedFix: "b", subsystem: "xx" }, { symptom: "", verifiedFix: "b" }, null] }, now);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ modelCode: "Chung", subsystem: "other", verifiedByUser: true });
    expect(sanitizeImportedCases([{ symptom: "s", verifiedFix: "f" }], now)).toHaveLength(1);
    expect(() => sanitizeImportedCases({ foo: 1 })).toThrow();
  });

  it("RAG: ưu tiên ca đã học, có dữ liệu chuẩn src/data cho mã lỗi, không trùng bản nhân trong Kho tri thức", async () => {
    const chunk = (id: string): KnowledgeChunk => ({
      id,
      hash: id,
      title: `Tài liệu ${id}`,
      content: "Err04 quá dòng khi chạy ổn định",
      sourceUrl: null,
      origin: "field-case",
      trust: "field-verified",
      machineCodes: ["RC6"],
      fetchedAt: now,
      updatedAt: now,
    });
    const extra = knowledgeChunksToKbDocs([chunk("learned-case:c1:0"), chunk("doc-1")]);
    expect(extra.map((d) => d.id)).toEqual(["kc:doc-1"]);
    const rag = await retrieveLocalContext("Biến tần báo Err04", { modelCodeHint: "RC6", extraKbDocs: extra, cases: [sample] });
    expect(rag.matchedCases[0]?.id).toBe("c1");
    expect(rag.groundTruth).toContain("[INVERTER Err04]");
    expect(rag.localContext.indexOf("NGUỒN 0")).toBeLessThan(rag.localContext.indexOf("NGUỒN 1"));
    expect(rag.localCitations[0]?.type).toBe("learned_case");
    expect(rag.matchedDocs.some((d) => d.id === "kc:doc-1")).toBe(true);
    const offline = buildOfflineAnswer(rag, "Thiết bị đang ngoại tuyến");
    expect(offline).toContain("Chế độ Offline");
    expect(offline).toContain("Vệ sinh con lăn");
  });

  it("tri thức lõi giữ cờ dữ liệu chưa xác nhận", () => {
    const all = CORE_HOPPHAT_KB.map((d) => d.content).join("\n");
    expect(all).toContain(PENDING);
    expect(CORE_HOPPHAT_KB.find((d) => d.id === "kb-power-map")?.content).toContain(VERIFY_TAG);
    expect(new Set(CORE_HOPPHAT_KB.map((d) => d.id)).size).toBe(CORE_HOPPHAT_KB.length);
  });
});
