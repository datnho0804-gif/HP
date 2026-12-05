import { describe, expect, it } from "vitest";
import { buildInitialCalibrationRound, noteHasTerm, recalibrateFromFeedback } from "@/lib/calibration-advisor";
import { compressorPlan } from "@/lib/infrastructure-calc";
import { extractTargetDefect, runHopphatAgent } from "@/lib/ai/hopphat-agent";
import { normalizeVi } from "@/lib/text";

const has = (note: string, term: string) => noteHasTerm(note.toLowerCase(), normalizeVi(note), term);

describe("Chạy thử AI Kỹ sư 05/12 — nhận diện triệu chứng theo nguyên từ", () => {
  it("không nhầm 'chấm' (sâu chấm kim) với 'chậm', 'thành' với 'hàn', 'vỏ' với 'vỡ'", () => {
    expect(has("Hạt sâu chấm nhỏ vẫn lọt", "chậm")).toBe(false);
    expect(has("Thành phẩm còn vỏ lụa", "vỡ")).toBe(false);
    expect(has("Thành phẩm còn vỏ lụa", "mối hàn")).toBe(false);
    expect(has("Máy chạy ổn", "cháy")).toBe(false);
    expect(has("Hạt sâu chấm nhỏ vẫn lọt", "lọt")).toBe(true);
    expect(has("may chay cham qua", "chay cham")).toBe(true);
  });

  it("ghi chú 'Hạt sâu chấm nhỏ vẫn lọt' chỉ sinh triệu chứng sót phế — không tự thêm năng suất thấp / bắn lệch", () => {
    const r1 = buildInitialCalibrationRound({ modelCode: "P-LQL5", material: "Nhân điều trắng W320", targetDefect: "Sâu chấm kim" });
    const r2 = recalibrateFromFeedback(r1, {
      symptoms: [],
      defectEscapePct: 3,
      goodRejectPct: null,
      engineerNote: "Hạt sâu chấm nhỏ vẫn lọt",
    });
    const feeder = r2.changes.find((c) => c.paramId === "feeder_vib");
    expect(feeder).toBeDefined();
    expect(Number(feeder!.newValue)).toBeLessThan(Number(feeder!.oldValue));
    expect(feeder!.reason).not.toMatch(/Tăng mức rung/);
    expect(r2.reasoningSteps.join(" ")).not.toMatch(/Năng suất thấp/);
    expect(r2.reasoningSteps.join(" ")).not.toMatch(/lệch nhịp/);
  });
});

describe("Máy nén khí > 60 HP tách nhiều máy thay vì đề xuất thiếu", () => {
  it("≤ 60 HP giữ 1 máy bậc chuẩn; 100 HP ⇒ 2 × 50 HP; 130 HP ⇒ 3 × 50 HP", () => {
    expect(compressorPlan(25).label).toBe("30 HP");
    expect(compressorPlan(60).label).toBe("60 HP");
    expect(compressorPlan(100)).toMatchObject({ units: 2, tierHp: 50, label: "2 × 50 HP" });
    const big = compressorPlan(130);
    expect(big.units).toBe(3);
    expect(big.totalHp).toBeGreaterThanOrEqual(130);
  });

  it("câu tính dòng 3 pha cho 2 P-LQL5 + 1 LQ4 không còn 'tối thiểu X HP → khuyến nghị 60 HP' khi X > 60", () => {
    const res = runHopphatAgent({ question: "Tính dòng điện 3 pha cho 2 máy P-LQL5 và 1 máy LQ4 chạy 10 giờ/ngày", context: { modelCode: "P-LQL5" } });
    const m = res.answer.match(/Máy nén khí tối thiểu: (\d+) HP → khuyến nghị ([^(]+)\(/);
    if (m && Number(m[1]) > 60) expect(m[2]).toMatch(/×/);
  });
});

describe("Nhãn tạp chất không lấy nguyên câu hỏi", () => {
  it("phản hồi 'Chưa được…' dùng tạp chất mặc định của máy, không chép câu hỏi vào bảng thông số", () => {
    const res = runHopphatAgent({ question: "Chưa được, máy LMS4 vẫn còn sót hạt sâu 3%", context: { modelCode: "LMS4" } });
    expect(res.answer).not.toMatch(/bắt sạch Chưa được/);
  });

  it("trích cụm tạp chất từ câu hỏi có 'loại …'", () => {
    expect(extractTargetDefect("Hiệu chuẩn RC7 loại hạt sâu, lụa kim")).toBe("hạt sâu, lụa kim");
    expect(extractTargetDefect("Hướng dẫn hiệu chuẩn KIX640 Pro")).toBeNull();
    expect(extractTargetDefect("Chỉnh máy tách màu RC5")).toBeNull();
  });
});

describe("DeepSeek V4.1-Flash qua OpenRouter", async () => {
  const { buildDeepSeekChatBody, buildExtractCaseBody, pumpDeepSeekStream, resolveDeepSeekGateway, OPENROUTER_CHAT_URL } = await import("@/lib/ai/deepseek-agent");
  const msgs = [
    { id: "1", role: "user" as const, content: "Err04?", createdAt: "2026-12-05" },
    { id: "2", role: "assistant" as const, content: "Quá dòng", reasoningContent: "r", serverToolCalls: [{ x: 1 }], createdAt: "2026-12-05" },
    { id: "3", role: "user" as const, content: "Còn cách nào khác?", createdAt: "2026-12-05" },
  ];

  it("key sk-or- ⇒ cổng OpenRouter, model deepseek/deepseek-v4.1-flash-1017; key thường ⇒ DeepSeek gốc", () => {
    expect(resolveDeepSeekGateway("sk-or-v1-abc")).toMatchObject({ kind: "openrouter", url: OPENROUTER_CHAT_URL, model: "deepseek/deepseek-v4.1-flash-1017" });
    expect(resolveDeepSeekGateway("sk-or-v1-abc", "deepseek/deepseek-v4.1-flash").model).toBe("deepseek/deepseek-v4.1-flash");
    expect(resolveDeepSeekGateway("sk-or-v1-abc", "openai/gpt-4o").model).toBe("deepseek/deepseek-v4.1-flash-1017");
    expect(resolveDeepSeekGateway("sk-abc").kind).toBe("deepseek");
  });

  it("body OpenRouter: reasoning.effort, server tool openrouter:web_search, không gửi reasoning_content", () => {
    const gw = resolveDeepSeekGateway("sk-or-v1-abc");
    const body = buildDeepSeekChatBody({ messages: msgs, localContext: "", effort: "max", enableWebSearch: true }, gw) as Record<string, unknown>;
    expect(body.reasoning).toEqual({ effort: "xhigh" });
    expect(body.tools).toEqual([{ type: "openrouter:web_search", parameters: { max_results: 5 } }]);
    expect(body).not.toHaveProperty("thinking");
    const assistant = (body.messages as Record<string, unknown>[]).find((m) => m.role === "assistant")!;
    expect(assistant).toEqual({ role: "assistant", content: "Quá dòng" });
    const noWeb = buildDeepSeekChatBody({ messages: msgs, localContext: "", effort: "high", enableWebSearch: false }, gw);
    expect(noWeb).not.toHaveProperty("tools");
    expect(buildExtractCaseBody({ question: "q", answer: "a" }, gw)).toMatchObject({ model: gw.model, reasoning: { effort: "low" } });
  });

  it("đọc stream OpenRouter: delta.reasoning ⇒ thinking, annotations url_citation ⇒ nguồn web", async () => {
    const sse = [
      { choices: [{ delta: { reasoning: "Suy luận…" } }] },
      { choices: [{ delta: { content: "Kiểm tra cách điện motor." } }] },
      { choices: [{ delta: { annotations: [{ type: "url_citation", url_citation: { url: "https://example.com/md", title: "Manual MD" } }] }, finish_reason: "stop" }] },
    ]
      .map((c) => `data: ${JSON.stringify(c)}\n\n`)
      .join("") + "data: [DONE]\n\n";
    const stream = new Response(sse).body!;
    const events: { type: string }[] = [];
    await pumpDeepSeekStream(stream, (e) => events.push(e));
    expect(events.map((e) => e.type)).toEqual(["thinking", "text", "done"]);
    const done = events[2] as unknown as { citations: { url?: string }[] };
    expect(done.citations[0].url).toBe("https://example.com/md");
  });
});
