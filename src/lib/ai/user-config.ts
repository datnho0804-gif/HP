"use client";

/**
 * Lưu trữ cục bộ cấu hình API AI đa hãng của người dùng (BYOK) trong localStorage.
 * Cố tình KHÔNG lưu trong bảng Dexie `settings` để không bao giờ rò rỉ API Key
 * khi kỹ sư xuất/chia sẻ file sao lưu JSON hoặc mã QR cho đồng nghiệp.
 */
import type { UserAiConfig } from "@/types/contracts";
import { getAiProviderPreset, resolveEffectiveAiConfig } from "./providers";

const STORAGE_KEY = "hp.userAiConfig.v1";
const CHANGE_EVENT = "hp-ai-config-changed";

export const DEFAULT_USER_AI_CONFIG: UserAiConfig = {
  enabled: false,
  provider: "auto",
  apiKey: "",
  model: "",
  baseUrl: "",
};

export function loadUserAiConfig(): UserAiConfig {
  if (typeof window === "undefined") return { ...DEFAULT_USER_AI_CONFIG };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_USER_AI_CONFIG };
    const parsed = JSON.parse(raw) as Partial<UserAiConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      provider: parsed.provider ?? "auto",
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model: typeof parsed.model === "string" ? parsed.model : "",
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : "",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
    };
  } catch {
    return { ...DEFAULT_USER_AI_CONFIG };
  }
}

export function saveUserAiConfig(config: UserAiConfig): UserAiConfig {
  const next: UserAiConfig = {
    enabled: Boolean(config.enabled),
    provider: config.provider,
    apiKey: config.apiKey.trim(),
    model: config.model.trim(),
    baseUrl: config.baseUrl.trim(),
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
  return next;
}

export function clearUserAiConfig(): UserAiConfig {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
  return { ...DEFAULT_USER_AI_CONFIG };
}

export function subscribeUserAiConfig(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY || ev.key === null) listener();
  };
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function hasActiveUserAiConfig(cfg?: UserAiConfig | null): boolean {
  const target = cfg ?? loadUserAiConfig();
  if (!target.enabled) return false;
  const resolved = resolveEffectiveAiConfig(target);
  const preset = getAiProviderPreset(resolved.provider);
  return preset.requiresKey ? Boolean(resolved.apiKey) : Boolean(resolved.baseUrl);
}
