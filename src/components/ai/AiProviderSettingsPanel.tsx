"use client";

import { useEffect, useState } from "react";
import type { AiConnectionTestResult, AiProviderId, UserAiConfig } from "@/types/contracts";
import {
  AI_PROVIDER_PRESETS,
  detectProviderFromKey,
  getAiProviderPreset,
  resolveEffectiveAiConfig,
} from "@/lib/ai/providers";
import {
  clearUserAiConfig,
  hasActiveUserAiConfig,
  loadUserAiConfig,
  saveUserAiConfig,
  subscribeUserAiConfig,
} from "@/lib/ai/user-config";
import { testAiProviderConnection } from "@/lib/api/client";
import {
  IconChevronDown,
  IconChevronUp,
  IconExternalLink,
  IconKey,
  IconLock,
  IconSave,
  IconSettings,
  IconTrash,
  IconZap,
} from "@/components/ui/NativeIcons";

export function AiProviderSettingsPanel({ defaultExpanded = false }: { defaultExpanded?: boolean }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [config, setConfig] = useState<UserAiConfig>({
    enabled: false,
    provider: "auto",
    apiKey: "",
    model: "",
    baseUrl: "",
  });
  const [showKey, setShowKey] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiConnectionTestResult | null>(null);

  useEffect(() => {
    setConfig(loadUserAiConfig());
    return subscribeUserAiConfig(() => {
      setConfig(loadUserAiConfig());
    });
  }, []);

  const detectedFromKey = detectProviderFromKey(config.apiKey);
  const resolved = resolveEffectiveAiConfig(config);
  const activePreset = getAiProviderPreset(resolved.provider);
  const isActive = hasActiveUserAiConfig(config);

  function handleSelectProvider(nextProvider: AiProviderId) {
    setSavedBanner(null);
    setTestResult(null);
    if (nextProvider === "auto") {
      setConfig((prev) => ({
        ...prev,
        provider: "auto",
        model: "",
        baseUrl: "",
      }));
      return;
    }
    const preset = getAiProviderPreset(nextProvider);
    setConfig((prev) => ({
      ...prev,
      provider: nextProvider,
      enabled: prev.enabled || Boolean(prev.apiKey.trim()) || !preset.requiresKey,
      model: preset.defaultModel,
      baseUrl: preset.defaultBaseUrl,
    }));
  }

  function handleApiKeyChange(raw: string) {
    setSavedBanner(null);
    setTestResult(null);
    const detected = detectProviderFromKey(raw);
    setConfig((prev) => {
      if (prev.provider === "auto" && detected) {
        const preset = getAiProviderPreset(detected);
        return {
          ...prev,
          apiKey: raw,
          enabled: true,
          model: preset.defaultModel,
          baseUrl: preset.defaultBaseUrl,
        };
      }
      return {
        ...prev,
        apiKey: raw,
        enabled: raw.trim().length > 0 ? true : prev.enabled,
      };
    });
  }

  function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    const toSave: UserAiConfig = {
      ...config,
      enabled: activePreset.requiresKey ? Boolean(config.apiKey.trim()) : Boolean(config.baseUrl.trim() || activePreset.defaultBaseUrl),
      model: config.model.trim() || activePreset.defaultModel,
      baseUrl: config.baseUrl.trim() || activePreset.defaultBaseUrl,
    };
    const saved = saveUserAiConfig(toSave);
    setConfig(saved);
    setSavedBanner(
      hasActiveUserAiConfig(saved)
        ? `✓ Đã lưu API ${activePreset.label} (${saved.model || activePreset.defaultModel}) cục bộ trên máy.`
        : "Đã lưu ở chế độ Offline (chưa nhập API Key).",
    );
  }

  function handleClearConfig() {
    const cleared = clearUserAiConfig();
    setConfig(cleared);
    setTestResult(null);
    setSavedBanner("✓ Đã xoá API Key — ứng dụng quay về bộ máy AI nội bộ Offline (Local Rule-Engine).");
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    setSavedBanner(null);
    const draft: UserAiConfig = {
      ...config,
      enabled: true,
      model: config.model.trim() || activePreset.defaultModel,
      baseUrl: config.baseUrl.trim() || activePreset.defaultBaseUrl,
    };
    const res = await testAiProviderConnection(draft);
    setTestResult(res);
    setTesting(false);
    if (res.ok) {
      const saved = saveUserAiConfig(draft);
      setConfig(saved);
    }
  }

  return (
    <section
      id="ai-provider-connector-section"
      aria-labelledby="ai-provider-connector-heading"
      className="hp-panel p-4 sm:p-5 space-y-4"
    >
      {/* Header Summary Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="ai-provider-connector-heading" className="text-lg font-bold">
              Gắn API AI mọi hãng (BYOK)
            </h2>
            <span
              id="ai-active-provider-badge"
              className={`rounded px-2.5 py-0.5 text-xs font-bold ${
                isActive
                  ? "bg-[#10b981]/15 text-[#047857] dark:text-[#34d399]"
                  : "bg-[#0b4ea2]/15 text-[#0b4ea2] dark:text-[#60a5fa]"
              }`}
            >
              {isActive
                ? `● Đang dùng: ${activePreset.label} (${resolved.model})`
                : "○ Mặc định: AI nội bộ Offline"}
            </span>
          </div>
          <p className="text-sm text-[var(--hp-muted)]">
            Hỗ trợ <strong>Google Gemini (AIza), Google Vertex AI (AQ.), OpenAI (ChatGPT), Anthropic Claude, OpenRouter, DeepSeek, Groq, xAI Grok, Mistral, Perplexity, Ollama</strong> và mọi API chuẩn OpenAI.
          </p>
        </div>

        <button
          type="button"
          id="btn-toggle-ai-provider-panel"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3.5 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
        >
          {expanded ? (
            <>
              <span>Thu gọn cấu hình</span>
              <IconChevronUp size={16} />
            </>
          ) : isActive ? (
            <>
              <IconSettings size={16} />
              <span>Đổi hãng / API Key</span>
              <IconChevronDown size={16} />
            </>
          ) : (
            <>
              <IconKey size={16} />
              <span>Gắn API AI ngay</span>
              <IconChevronDown size={16} />
            </>
          )}
        </button>
      </div>

      {expanded ? (
        <form onSubmit={handleSaveConfig} className="space-y-4 border-t border-[var(--hp-border)] pt-4">
          {/* 1. Provider Selector */}
          <div className="space-y-2">
            <label htmlFor="select-ai-provider" className="block text-sm font-bold">
              1. Chọn hãng AI (hoặc để Tự động nhận diện theo API Key):
            </label>
            <select
              id="select-ai-provider"
              value={config.provider}
              onChange={(e) => handleSelectProvider(e.target.value as AiProviderId)}
              className="hp-touch w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm font-bold"
            >
              <option value="auto">
                Tự động nhận diện theo API Key {detectedFromKey ? `(Đang nhận: ${getAiProviderPreset(detectedFromKey).label})` : ""}
              </option>
              {AI_PROVIDER_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} {p.supportsVision ? "— Chat + Đọc ảnh Vision" : "— Chat kỹ thuật"}
                </option>
              ))}
            </select>

            {/* Quick vendor pills for top popular providers */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(["gemini", "vertex", "openai", "anthropic", "openrouter", "deepseek", "groq", "ollama", "custom"] as const).map((pid) => {
                const p = getAiProviderPreset(pid);
                const selected = resolved.provider === pid && config.provider !== "auto";
                return (
                  <button
                    key={pid}
                    type="button"
                    id={`quick-provider-${pid}`}
                    onClick={() => handleSelectProvider(pid)}
                    className={`hp-touch rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-transform active:scale-[0.98] ${
                      selected
                        ? "border-[#0056b3] bg-[#0056b3] text-white"
                        : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] hover:border-[var(--hp-blue)]"
                    }`}
                  >
                    {pid === "custom" ? "Chuẩn OpenAI khác" : p.label}
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-[var(--hp-muted)]">
              <strong>{activePreset.label}:</strong> {activePreset.note}
              {activePreset.docsUrl ? (
                <>
                  {" "}
                  <a
                    href={activePreset.docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1 font-bold text-[var(--hp-blue)] underline"
                  >
                    <span>Lấy API Key</span>
                    <IconExternalLink size={14} />
                  </a>
                </>
              ) : null}
            </p>
          </div>

          {/* 2. API Key Input */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="input-ai-api-key" className="text-sm font-bold">
                2. API Key {activePreset.requiresKey ? "(bắt buộc)" : "(tùy chọn — bỏ trống nếu dùng Ollama LAN)"}:
              </label>
              {detectedFromKey ? (
                <span className="rounded bg-[#10b981]/15 px-2 py-0.5 text-xs font-bold text-[#047857] dark:text-[#34d399]">
                  ✓ Nhận diện: {getAiProviderPreset(detectedFromKey).label}
                </span>
              ) : null}
            </div>
            <div className="flex gap-2">
              <input
                id="input-ai-api-key"
                type={showKey ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                value={config.apiKey}
                onChange={(e) => handleApiKeyChange(e.target.value)}
                placeholder={activePreset.keyPlaceholder}
                className="hp-touch hp-mono min-w-0 flex-1 rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
              />
              <button
                type="button"
                id="btn-toggle-key-visibility"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? "Ẩn API Key" : "Hiện API Key"}
                className="hp-touch shrink-0 rounded-md border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 py-2 text-xs font-bold"
              >
                {showKey ? "Ẩn" : "Hiện"}
              </button>
            </div>
          </div>

          {/* 3. Model & Base URL */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="input-ai-model" className="block text-sm font-bold">
                3. Tên Model AI:
              </label>
              <input
                id="input-ai-model"
                type="text"
                value={config.model}
                onChange={(e) => {
                  setSavedBanner(null);
                  setConfig((prev) => ({ ...prev, model: e.target.value }));
                }}
                placeholder={activePreset.defaultModel}
                className="hp-touch hp-mono w-full rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
              />
              <div className="flex flex-wrap gap-1.5">
                {activePreset.suggestedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, model: m }))}
                    className={`min-h-[44px] rounded-lg border px-3 py-2 hp-mono text-xs font-bold transition-colors ${
                      (config.model || activePreset.defaultModel) === m
                        ? "border-[#0056b3] bg-[#0056b3]/15 text-[#0056b3] dark:text-[#60a5fa]"
                        : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-muted)] hover:border-[#0056b3]"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="input-ai-base-url" className="block text-sm font-bold">
                4. Địa chỉ Endpoint (Base URL):
              </label>
              <input
                id="input-ai-base-url"
                type="url"
                value={config.baseUrl}
                onChange={(e) => {
                  setSavedBanner(null);
                  setConfig((prev) => ({ ...prev, baseUrl: e.target.value }));
                }}
                placeholder={activePreset.defaultBaseUrl}
                className="hp-touch hp-mono w-full rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-sm font-semibold"
              />
              <p className="text-xs text-[var(--hp-muted)] break-words">
                Để trống để dùng mặc định (<code className="hp-mono break-all">{activePreset.defaultBaseUrl}</code>). Hỗ trợ proxy nội bộ, Azure, Qwen, Ollama...
              </p>
            </div>
          </div>

          {/* Privacy Guarantee */}
          <div className="hp-subpanel flex items-start gap-2 px-3 py-2 text-xs text-[var(--hp-muted)]">
            <IconLock size={15} className="mt-0.5 text-[var(--hp-blue)]" />
            <span>
              <strong>Bảo mật thiết bị:</strong> API Key chỉ lưu cục bộ, <strong>không xuất vào tệp sao lưu JSON/QR</strong> và tự động lùi về AI nội bộ Offline khi mất mạng.
            </span>
          </div>

          {/* Feedback Banners */}
          {savedBanner ? (
            <div
              role="status"
              id="ai-provider-saved-banner"
              className="rounded-xl border border-[#10b981] bg-[#10b981]/10 px-3.5 py-2.5 text-sm font-semibold text-[#047857] dark:text-[#34d399] break-words [overflow-wrap:anywhere]"
            >
              {savedBanner}
            </div>
          ) : null}

          {testResult ? (
            <div
              role="status"
              id="ai-provider-test-result"
              className={`rounded-xl border px-3.5 py-2.5 text-sm font-semibold break-words [overflow-wrap:anywhere] ${
                testResult.ok
                  ? "border-[#10b981] bg-[#10b981]/10 text-[#047857] dark:text-[#34d399]"
                  : "border-[#ef4444] bg-[#ef4444]/10 text-[#b91c1c] dark:text-[#fca5a5]"
              }`}
            >
              {testResult.ok ? (
                <>
                  ✓ Kết nối <strong>{testResult.providerLabel}</strong> ({testResult.model}) thành công sau{" "}
                  <span className="hp-num">{testResult.latencyMs} ms</span>! Phản hồi: &ldquo;{testResult.reply}&rdquo; — Đã tự lưu cấu hình.
                </>
              ) : (
                <>✗ {testResult.error}</>
              )}
            </div>
          ) : null}

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="submit"
              id="btn-save-ai-provider"
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
            >
              <IconSave size={17} />
              <span>Lưu cấu hình API AI</span>
            </button>
            <button
              type="button"
              id="btn-test-ai-provider"
              disabled={testing}
              onClick={handleTestConnection}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
            >
              <IconZap size={17} />
              <span>{testing ? "Đang kiểm tra kết nối…" : "Kiểm tra kết nối API"}</span>
            </button>
            {isActive || config.apiKey ? (
              <button
                type="button"
                id="btn-clear-ai-provider"
                onClick={handleClearConfig}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-red-500/35 bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-red-700 transition-transform hover:bg-red-500/10 active:scale-[0.98] dark:text-red-300"
              >
                <IconTrash size={17} />
                <span>Xoá key</span>
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
