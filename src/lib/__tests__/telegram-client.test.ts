import { describe, expect, it, vi } from "vitest";
import {
  TELEGRAM_CHUNK_LIMIT,
  sendTelegramReport,
  splitTelegramText,
} from "@/lib/telegram-client";

describe("splitTelegramText", () => {
  it("trả về mảng rỗng khi văn bản rỗng", () => {
    expect(splitTelegramText("   \n  ")).toEqual([]);
  });

  it("giữ nguyên 1 đoạn nếu ngắn hơn giới hạn 3900 ký tự", () => {
    const text = "Báo cáo hiện trường\nMáy: P-LQL5\nKhách: Điều Bình Phước";
    expect(splitTelegramText(text)).toEqual([text]);
  });

  it("chia nhiều đoạn <= 3900 ký tự theo ranh giới dòng", () => {
    const line = "Hạng mục kiểm tra kênh quang RGB và van súng thổi khí 1234567890";
    const text = Array.from({ length: 120 }, (_, i) => `${i + 1}. ${line}`).join("\n");
    const chunks = splitTelegramText(text, TELEGRAM_CHUNK_LIMIT);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(TELEGRAM_CHUNK_LIMIT);
    }
    expect(chunks.join("\n")).toBe(text);
  });

  it("cắt được 1 dòng đơn cực dài vượt quá giới hạn", () => {
    const longLine = "A".repeat(4500);
    const chunks = splitTelegramText(longLine, 1000);
    expect(chunks.length).toBe(5);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(1000);
    }
    expect(chunks.join("")).toBe(longLine);
  });
});

describe("sendTelegramReport", () => {
  it("báo lỗi rõ ràng khi chưa cấu hình Bot Token hoặc Chat ID", async () => {
    const res = await sendTelegramReport("Test report", { botToken: "", chatId: "" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("unconfigured");
      expect(res.canShareFallback).toBe(true);
    }
  });

  it("báo lỗi rõ ràng khi đang offline", async () => {
    const fetchMock = vi.fn();
    const res = await sendTelegramReport("Test report", {
      botToken: "123:ABC",
      chatId: "999",
      isOnline: false,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("offline");
      expect(res.canShareFallback).toBe(true);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gửi văn bản thuần (không parse_mode) và chia nhiều request khi vượt 3900 ký tự", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const longReport = Array.from({ length: 100 }, (_, i) => `Dòng ${i + 1}: kiểm tra ký tự đặc biệt _ * [ ] \` ~`).join("\n");
    const res = await sendTelegramReport(longReport, {
      botToken: "12345:TEST_TOKEN",
      chatId: "-100123456",
      isOnline: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.chunksSent).toBeGreaterThan(1);
    }
    expect(calls.length).toBeGreaterThan(1);
    for (const c of calls) {
      expect(c.url).toBe("https://api.telegram.org/bot12345:TEST_TOKEN/sendMessage");
      expect(c.body.chat_id).toBe("-100123456");
      expect("parse_mode" in c.body).toBe(false);
      expect(String(c.body.text).length).toBeLessThanOrEqual(TELEGRAM_CHUNK_LIMIT);
    }
  });

  it("trả lỗi api_error khi Telegram trả về 401", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ ok: false, description: "Unauthorized" }), { status: 401 });
    });

    const res = await sendTelegramReport("Ping", {
      botToken: "bad-token",
      chatId: "123",
      isOnline: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("api_error");
      expect(res.statusCode).toBe(401);
      expect(res.message).toContain("Unauthorized");
    }
  });
});
