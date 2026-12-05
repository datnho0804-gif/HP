import { afterEach, describe, expect, it, vi } from "vitest";
import type { CopilotMessage } from "@/types/contracts";
import { buildDeepSeekChatBody, resolveDeepSeekGateway } from "@/lib/ai/deepseek-agent";
import { voiceErrorMessage, detectVoiceBackend } from "@/lib/voice-input";

const msgs: CopilotMessage[] = [{ id: "u1", role: "user", content: "Biến tần MD290 báo Err04?", createdAt: "" }];
const LOCAL = "=== KB NỘI BỘ: P-LQL5 7.3 kW ===";

describe("Hỏi đáp chế độ Tra cứu web (không dùng bộ nhớ app)", () => {
  it("OpenRouter: bắt buộc plugin web, không gửi tài liệu nội bộ", () => {
    const gw = resolveDeepSeekGateway("sk-or-test");
    const body = buildDeepSeekChatBody({ messages: msgs, localContext: LOCAL, effort: "high", enableWebSearch: true, webOnly: true }, gw);
    expect(body.plugins).toEqual([{ id: "web", max_results: 5 }]);
    expect(body.tools).toBeUndefined();
    const sys = (body.messages as Array<{ role: string; content: string }>)[0]!.content;
    expect(sys).toContain("CHẾ ĐỘ TRA CỨU WEB");
    expect(sys).not.toContain(LOCAL);
    expect(sys).not.toContain("TÀI LIỆU NỘI BỘ");
  });

  it("DeepSeek trực tiếp: luôn bật công cụ web kể cả khi enableWebSearch=false", () => {
    const body = buildDeepSeekChatBody({ messages: msgs, localContext: LOCAL, effort: "max", enableWebSearch: false, webOnly: true });
    expect(Array.isArray(body.tools)).toBe(true);
    expect(JSON.stringify(body.messages)).not.toContain(LOCAL);
  });

  it("chế độ thường (không webOnly) vẫn ghép tài liệu nội bộ như cũ", () => {
    const gw = resolveDeepSeekGateway("sk-or-test");
    const body = buildDeepSeekChatBody({ messages: msgs, localContext: LOCAL, effort: "high", enableWebSearch: true }, gw);
    expect(body.plugins).toBeUndefined();
    expect(JSON.stringify(body.messages)).toContain(LOCAL);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("mất mạng ⇒ báo lỗi, KHÔNG trả lời bằng bộ não offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const { runCopilotTurn } = await import("@/lib/copilot-api-client");
    const onText = vi.fn();
    const onError = vi.fn();
    await runCopilotTurn({ messages: msgs, effort: "high", enableWebSearch: true, webOnly: true }, { onText, onError });
    expect(onText).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(String(onError.mock.calls[0]![0])).toContain("Tra cứu web");
  });
});

describe("Nhập giọng nói", () => {
  it("thông báo lỗi tiếng Việt cho mã lỗi Web Speech & Android", () => {
    expect(voiceErrorMessage("not-allowed")).toContain("quyền dùng micro");
    expect(voiceErrorMessage("Insufficient permissions")).toContain("quyền dùng micro");
    expect(voiceErrorMessage("no-speech")).toContain("Không nghe rõ");
    expect(voiceErrorMessage("No match")).toContain("Không nghe rõ");
    expect(voiceErrorMessage("network")).toContain("cần mạng");
    expect(voiceErrorMessage("aborted")).toBe("");
  });

  it("không có Web Speech và không phải APK ⇒ none", () => {
    expect(detectVoiceBackend()).toBe("none");
  });
});
