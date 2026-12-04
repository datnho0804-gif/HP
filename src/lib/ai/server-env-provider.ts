/**
 * Tự động phát hiện API AI tích hợp sẵn từ biến môi trường máy chủ (khi không có ANTHROPIC_API_KEY
 * và người dùng chưa gắn BYOK trên thiết bị), giúp AI Vision & AI Copilot hoạt động ngay lập tức
 * với bất kỳ khoá nào chủ dự án đặt trên Vercel / Node server.
 */
import type { UserAiConfig } from "@/types/contracts";

export function getServerFallbackAiConfig(opts: { requireVision?: boolean } = {}): UserAiConfig | null {
  const env = process.env;

  if (env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "gemini",
      apiKey: (env.GEMINI_API_KEY || env.GOOGLE_API_KEY)!.trim(),
      model: env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
      baseUrl: "",
    };
  }

  if (env.VERTEX_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "vertex",
      apiKey: env.VERTEX_API_KEY.trim(),
      model: env.VERTEX_MODEL?.trim() || "gemini-2.5-flash",
      baseUrl: "",
    };
  }

  if (env.OPENAI_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "openai",
      apiKey: env.OPENAI_API_KEY.trim(),
      model: env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
      baseUrl: "",
    };
  }

  if (env.OPENROUTER_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "openrouter",
      apiKey: env.OPENROUTER_API_KEY.trim(),
      model: env.OPENROUTER_MODEL?.trim() || "google/gemini-2.5-flash",
      baseUrl: "",
    };
  }

  if (env.GROQ_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "groq",
      apiKey: env.GROQ_API_KEY.trim(),
      model: opts.requireVision
        ? env.GROQ_VISION_MODEL?.trim() || "meta-llama/llama-4-scout-17b-16e-instruct"
        : env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
      baseUrl: "",
    };
  }

  if (env.MISTRAL_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "mistral",
      apiKey: env.MISTRAL_API_KEY.trim(),
      model: opts.requireVision
        ? env.MISTRAL_VISION_MODEL?.trim() || "pixtral-12b-2409"
        : env.MISTRAL_MODEL?.trim() || "mistral-small-latest",
      baseUrl: "",
    };
  }

  if (env.XAI_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "xai",
      apiKey: env.XAI_API_KEY.trim(),
      model: opts.requireVision ? "grok-2-vision-1212" : env.XAI_MODEL?.trim() || "grok-2-latest",
      baseUrl: "",
    };
  }

  if (env.DEEPSEEK_API_KEY?.trim()) {
    return {
      enabled: true,
      provider: "deepseek",
      apiKey: env.DEEPSEEK_API_KEY.trim(),
      model: opts.requireVision
        ? env.DEEPSEEK_VISION_MODEL?.trim() || env.DEEPSEEK_MODEL?.trim() || "deepseek-flash"
        : env.DEEPSEEK_MODEL?.trim() || "deepseek-flash",
      baseUrl: "",
    };
  }

  return null;
}
