import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectSourceUrls, documentsToChunks, pickHarvestTargets } from "@/lib/ai/harvest";
import { runLocalVisionFallback } from "@/lib/ai/local-rule-engine";
import { appendSourcesSection, buildKnowledgeBlock, mergeSnippets, withLocalKnowledge } from "@/lib/ai/rag";
import { checkServerProviderUrl, isPrivateHost } from "@/lib/ai/url-guard";
import type { KnowledgeSnippet } from "@/types/contracts";

const snip = (title: string, content: string, trust: KnowledgeSnippet["trust"] = "field-verified"): KnowledgeSnippet => ({
  title,
  content,
  sourceUrl: trust === "reference" ? "https://hopphattech.vn/x" : null,
  origin: trust === "reference" ? "web-harvest" : "field-case",
  trust,
});

describe("chặn SSRF khi máy chủ chuyển tiếp API AI", () => {
  it("nhận diện host nội bộ", () => {
    for (const h of ["localhost", "127.0.0.1", "10.1.2.3", "192.168.1.100", "172.20.0.1", "169.254.169.254", "::1", "fd00::1", "db.internal"]) {
      expect(isPrivateHost(h), h).toBe(true);
    }
    for (const h of ["api.openai.com", "8.8.8.8", "172.32.0.1", "generativelanguage.googleapis.com"]) expect(isPrivateHost(h), h).toBe(false);
  });

  it("chỉ cho host mặc định của hãng qua HTTPS", () => {
    expect(checkServerProviderUrl("https://api.openai.com/v1", "https://api.openai.com/v1", {})).toBeNull();
    expect(checkServerProviderUrl("https://us-central1-aiplatform.googleapis.com/v1", "https://aiplatform.googleapis.com/v1", {})).toBeNull();
    expect(checkServerProviderUrl("https://evil.example/v1", "https://api.openai.com/v1", {})).toMatch(/địa chỉ mặc định/);
    expect(checkServerProviderUrl("http://api.openai.com/v1", "https://api.openai.com/v1", {})).toMatch(/HTTPS/);
    expect(checkServerProviderUrl("http://169.254.169.254/latest", "https://api.openai.com/v1", { AI_ALLOW_CUSTOM_BASE_URL: "1" })).toMatch(/nội bộ/);
    expect(checkServerProviderUrl("http://127.0.0.1:11434/v1", "http://127.0.0.1:11434/v1", {})).toMatch(/nội bộ/);
    expect(checkServerProviderUrl("http://127.0.0.1:11434/v1", "http://127.0.0.1:11434/v1", { AI_ALLOW_PRIVATE_PROVIDER: "1" })).toBeNull();
    expect(checkServerProviderUrl("https://my-proxy.example/v1", "https://api.openai.com/v1", { AI_ALLOW_CUSTOM_BASE_URL: "1" })).toBeNull();
    expect(checkServerProviderUrl("https://user:pw@api.openai.com/v1", "https://api.openai.com/v1", {})).toMatch(/đăng nhập/);
  });
});

describe("RAG helpers", () => {
  it("khối tri thức đánh số, ghi mức tin cậy", () => {
    const block = buildKnowledgeBlock([snip("Ca Err04", "Thay cáp motor"), snip("Web RC6", "Catalogue", "reference")]);
    expect(block).toContain("[1] Ca Err04 — Thực tế hiện trường");
    expect(block).toContain("[2] Web RC6 — Tham chiếu, chưa xác minh — https://hopphattech.vn/x");
    expect(buildKnowledgeBlock([])).toBe("");
  });

  it("gộp không trùng, giới hạn số đoạn", () => {
    const a = snip("A", "x");
    expect(mergeSnippets([a, a], [snip("B", "y")], 8).map((s) => s.title)).toEqual(["A", "B"]);
    expect(mergeSnippets(Array.from({ length: 10 }, (_, i) => snip(`S${i}`, `${i}`)), [], 8)).toHaveLength(8);
  });

  it("thêm mục nguồn vào câu trả lời; trả lời nội bộ kèm trích đoạn", () => {
    const out = appendSourcesSection("Trả lời.", [{ title: "Trang web", url: "https://a.vn", origin: "web-live", trust: "reference" }]);
    expect(out).toBe("Trả lời.\n\nNguồn tham khảo:\n[1] Trang web — tra cứu web, chưa xác minh (https://a.vn)");
    const local = withLocalKnowledge(
      { ok: true, answer: "Gợi ý nội bộ.", model: "hopphat-local-rule-engine-v2", stopReason: "end_turn", usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: null } },
      [snip("Ca Err04", "Cáp motor chạm vỏ, thay cáp.")],
    );
    expect(local.answer).toContain("Tài liệu liên quan trong kho tri thức của máy");
    expect(local.sources?.[0]).toMatchObject({ title: "Ca Err04", origin: "field-case" });
  });
});

describe("harvester (phần thuần)", () => {
  const all = ["A", "B", "C", "D", "E"].map((code) => ({ code, familyLabel: "Máng trượt" }));

  it("xoay vòng đều qua danh mục theo ngày", () => {
    const d0 = new Date("2026-11-28T00:00:00Z");
    const d1 = new Date("2026-11-29T00:00:00Z");
    const today = pickHarvestTargets(all, d0, 2).map((t) => t.code);
    const tomorrow = pickHarvestTargets(all, d1, 2).map((t) => t.code);
    expect(today).toHaveLength(2);
    expect(tomorrow).not.toEqual(today);
    expect(pickHarvestTargets(all, d0, 99)).toHaveLength(5);
    expect(pickHarvestTargets([], d0, 2)).toEqual([]);
  });

  it("chỉ nhận URL thật từ kết quả web search / trích dẫn / web fetch", () => {
    const urls = collectSourceUrls([
      { type: "web_search_tool_result", tool_use_id: "t1", content: [{ type: "web_search_result", url: "https://hopphattech.vn/rc6", title: "RC6", encrypted_content: "", page_age: null }] },
      { type: "text", text: "RC6 dùng van LT.", citations: [{ type: "web_search_result_location", url: "https://hang.example/manual", title: "Manual", cited_text: "", encrypted_index: "" }] },
      { type: "web_search_tool_result", tool_use_id: "t2", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } },
    ] as never);
    expect([...urls.keys()]).toEqual(["https://hopphattech.vn/rc6", "https://hang.example/manual"]);
  });

  it("tài liệu → đoạn tri thức trust reference, gắn mã máy & nguồn", async () => {
    const chunks = await documentsToChunks(
      "RC6",
      [{ title: "Catalogue RC6", url: "https://hopphattech.vn/rc6", publisher: "Hợp Phát", summary: "Máy tách màu máng trượt.", facts: [{ label: "Số máng", value: "6" }], relevance: "high" }],
      "2026-11-28T20:17:00.000Z",
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ origin: "web-harvest", trust: "reference", machineCodes: ["RC6"], sourceUrl: "https://hopphattech.vn/rc6" });
    expect(chunks[0]!.content).toContain("CHƯA được Kỹ sư trưởng xác minh");
    expect(chunks[0]!.id).toMatch(/^web:RC6:[0-9a-f]{16}:0$/);
  });
});

describe("Vision nội bộ không bịa số đọc", () => {
  it.each(["auto", "alarm", "product-sample"] as const)("task %s: không readings / nameplate / mã lỗi giả", (task) => {
    const r = runLocalVisionFallback({ imageBase64: "x", mediaType: "image/jpeg", task, hint: { modelCode: "RC6" } });
    expect(r.analysis.readings).toEqual([]);
    expect(r.analysis.nameplate).toBeNull();
    expect(r.analysis.alarmCodes).toEqual([]);
    expect(r.analysis.uncertainties[0]).toContain("Chưa phân tích ảnh");
    expect(r.analysis.summary).not.toContain("độ sáng dưới");
  });
});

// ---------------------------------------------------------------------------
// Route /api/ai/copilot với client Anthropic giả lập
// ---------------------------------------------------------------------------

const createMock = vi.fn();
vi.mock("@/lib/ai/anthropic", async (orig) => {
  const real = await orig<typeof import("@/lib/ai/anthropic")>();
  return { ...real, isAiConfigured: () => true, getAnthropic: () => ({ beta: { messages: { create: createMock } } }) };
});

const usage = { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 80 };

describe("/api/ai/copilot", () => {
  beforeEach(() => createMock.mockReset());
  afterEach(() => vi.unstubAllEnvs());

  async function post(body: unknown) {
    const { POST } = await import("@/app/api/ai/copilot/route");
    const res = await POST(new Request("http://localhost/api/ai/copilot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    return { status: res.status, json: await res.json() };
  }

  it("gửi tri thức truy xuất, bật web search, tiếp tục khi pause_turn, gắn nguồn", async () => {
    createMock
      .mockResolvedValueOnce({
        model: "claude-opus-5-5",
        stop_reason: "pause_turn",
        usage,
        content: [{ type: "web_search_tool_result", tool_use_id: "t", content: [{ type: "web_search_result", url: "https://hopphattech.vn/rc6", title: "RC6", encrypted_content: "", page_age: null }] }],
      })
      .mockResolvedValueOnce({ model: "claude-opus-5-5", stop_reason: "end_turn", usage, content: [{ type: "text", text: "Thay cáp motor [1]." }] });

    const { status, json } = await post({
      question: "RC6 báo Err04 xử lý sao?",
      context: { modelCode: "rc6" },
      knowledge: [snip("Ca Err04", "Cáp motor chạm vỏ.")],
      webSearch: true,
      mode: "fast",
    });
    expect(status).toBe(200);
    expect(createMock).toHaveBeenCalledTimes(2);
    const first = createMock.mock.calls[0]![0];
    expect(first.output_config).toEqual({ effort: "low" });
    expect(first.tools.map((t: { type: string }) => t.type)).toEqual(["web_search_20260209", "web_fetch_20260209"]);
    // mock giữ tham chiếu mảng messages — sau pause_turn route thêm lượt assistant vào cùng mảng
    const userTurn = first.messages.find((m: { role: string }) => m.role === "user");
    expect(userTurn.content).toContain("<tri_thuc_truy_xuat>");
    expect(userTurn.content).toContain("Cáp motor chạm vỏ.");
    expect(first.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    expect(json.answer).toContain("Thay cáp motor [1].");
    expect(json.answer).toContain("Nguồn tham khảo:");
    expect(json.sources.map((s: { origin: string }) => s.origin)).toEqual(["field-case", "web-live"]);
    expect(json.usage).toEqual({ inputTokens: 200, outputTokens: 40, cacheReadTokens: 160 });
  });

  it("không bật web search ⇒ không gửi tools; chế độ sâu dùng effort high", async () => {
    createMock.mockResolvedValueOnce({ model: "claude-opus-5-5", stop_reason: "end_turn", usage, content: [{ type: "text", text: "OK" }] });
    const { json } = await post({ question: "Sóng nền bao nhiêu?", mode: "deep" });
    const call = createMock.mock.calls[0]![0];
    expect(call.tools).toBeUndefined();
    expect(call.output_config).toEqual({ effort: "high" });
    expect(json.answer).toBe("OK");
  });

  it("từ chối khi AI refusal", async () => {
    createMock.mockResolvedValueOnce({ model: "claude-opus-5-5", stop_reason: "refusal", usage, content: [], stop_details: { explanation: "x" } });
    const { status, json } = await post({ question: "?" });
    expect(status).toBe(422);
    expect(json.error).toBe("REFUSED");
  });
});

describe("/api/knowledge/harvest bắt buộc bí mật", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("chưa đặt bí mật ⇒ 503; sai bí mật ⇒ 401", async () => {
    const { GET } = await import("@/app/api/knowledge/harvest/route");
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("TECHOPS_API_TOKEN", "");
    expect((await GET(new Request("http://localhost/api/knowledge/harvest"))).status).toBe(503);
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await GET(new Request("http://localhost/api/knowledge/harvest", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
  });
});
