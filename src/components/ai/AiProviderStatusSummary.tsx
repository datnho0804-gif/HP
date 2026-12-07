"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { UserAiConfig } from "@/types/contracts";
import { detectProviderFromKey, getAiProviderPreset, resolveEffectiveAiConfig } from "@/lib/ai/providers";
import { hasActiveUserAiConfig, loadUserAiConfig, subscribeUserAiConfig } from "@/lib/ai/user-config";

/**
 * Thẻ tóm tắt trạng thái cấu hình AI ở tab Vision (#028 T7).
 * Chỉ hiển thị hãng, model và trạng thái key ("Đã gắn" / "Chưa gắn") — TUYỆT ĐỐI không hiển thị chuỗi API Key.
 */
export function AiProviderStatusSummary() {
  const [config, setConfig] = useState<UserAiConfig>({
    enabled: false,
    provider: "auto",
    apiKey: "",
    model: "",
    baseUrl: "",
  });

  useEffect(() => {
    setConfig(loadUserAiConfig());
    return subscribeUserAiConfig(() => {
      setConfig(loadUserAiConfig());
    });
  }, []);

  const resolved = resolveEffectiveAiConfig(config);
  const detectedFromKey = detectProviderFromKey(config.apiKey);
  const preset = getAiProviderPreset(resolved.provider);
  const isActive = hasActiveUserAiConfig(config);
  const providerDisplay =
    config.provider === "auto" && !detectedFromKey ? "Tự nhận diện (chưa cấu hình)" : preset.label;
  const modelDisplay = resolved.model || preset.defaultModel;
  const keyStatusLabel = isActive
    ? preset.requiresKey
      ? "Đã gắn"
      : "Đã bật (không cần key)"
    : "Chưa gắn";

  return (
    <section
      id="vision-ai-config-summary"
      aria-labelledby="vision-ai-config-heading"
      className="hp-panel p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="hp-kicker">Cấu hình AI Cloud</div>
          <h2 id="vision-ai-config-heading" className="text-base font-bold text-[var(--hp-ink)]">
            Trạng thái nhà cung cấp AI đang dùng cho Vision &amp; Hỏi đáp
          </h2>
          <p className="text-xs text-[var(--hp-muted)]">
            Mọi thay đổi hãng AI, model và API Key được quản lý tập trung tại một nơi duy nhất trong Cài đặt thiết bị.
          </p>
        </div>

        <Link
          id="btn-change-ai-settings"
          href="/cai-dat#ai"
          className="hp-btn-primary inline-flex min-h-[44px] shrink-0 items-center justify-center px-4 text-xs font-semibold sm:text-sm"
        >
          Đổi trong Cài đặt
        </Link>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="hp-subpanel px-3.5 py-2.5">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">Hãng AI</dt>
          <dd id="vision-summary-provider" className="mt-1 text-sm font-bold text-[var(--hp-ink)]">
            {providerDisplay}
          </dd>
        </div>
        <div className="hp-subpanel px-3.5 py-2.5">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">Model đang dùng</dt>
          <dd id="vision-summary-model" className="hp-mono mt-1 truncate text-sm font-bold text-[var(--hp-ink)]">
            {modelDisplay}
          </dd>
        </div>
        <div className="hp-subpanel px-3.5 py-2.5">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">API Key</dt>
          <dd id="vision-summary-key-status" className="mt-1">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                isActive
                  ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
                  : "border-amber-400/60 bg-amber-500/12 text-amber-900 dark:text-amber-200"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${isActive ? "bg-emerald-500" : "bg-amber-500"}`}
              />
              {keyStatusLabel}
            </span>
          </dd>
        </div>
      </dl>
    </section>
  );
}
