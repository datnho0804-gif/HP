/**
 * Anthropic client (server-side only). Model mặc định: claude-opus-5-5 (ghi đè bằng ANTHROPIC_MODEL).
 * Bật server-side fallback ("default") để khi model từ chối vì chính sách, API tự chạy lại trên model dự phòng.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { ApiErrorCode, AiUsage } from "@/types/contracts";

export const DEFAULT_AI_MODEL = "claude-opus-5-5";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export function getAiModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_AI_MODEL;
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());
}

let client: Anthropic | null = null;

export function getAnthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
}

export function toUsage(usage: {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
}): AiUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? null,
  };
}

/** Ánh xạ lỗi SDK → mã lỗi API của app (cụ thể trước, tổng quát sau). */
export function mapAnthropicError(err: unknown): { status: number; error: ApiErrorCode; message: string } {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return { status: 502, error: "UPSTREAM_ERROR", message: "Khoá Anthropic không hợp lệ hoặc không đủ quyền." };
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { status: 429, error: "RATE_LIMITED", message: "AI đang quá tải hạn mức — thử lại sau ít phút." };
  }
  if (err instanceof Anthropic.BadRequestError) {
    return { status: 502, error: "UPSTREAM_ERROR", message: `Yêu cầu AI không hợp lệ: ${err.message}` };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { status: 503, error: "UPSTREAM_ERROR", message: "Không kết nối được dịch vụ AI — kiểm tra mạng." };
  }
  if (err instanceof Anthropic.APIError) {
    return { status: 502, error: "UPSTREAM_ERROR", message: `Dịch vụ AI lỗi (${err.status ?? "?"}).` };
  }
  return { status: 500, error: "UPSTREAM_ERROR", message: "Lỗi không xác định khi gọi AI." };
}
