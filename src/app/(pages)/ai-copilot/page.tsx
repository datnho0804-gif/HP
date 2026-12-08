"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { MACHINES, inferHmiSystem } from "@/data";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { AiProviderStatusSummary } from "@/components/ai/AiProviderStatusSummary";
import { purgePoisonedLearnedCases } from "@/lib/learned-cases-db";

const LazyPanelFallback = () => (
  <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang tải mô-đun kỹ thuật…</div>
);

const HopphatChat = dynamic(() => import("@/components/chat/HopphatChat").then((m) => m.HopphatChat), {
  ssr: false,
  loading: LazyPanelFallback,
});

const VisionDiagnosisPanel = dynamic(
  () => import("@/components/ai/VisionDiagnosisPanel").then((m) => m.VisionDiagnosisPanel),
  { ssr: false, loading: LazyPanelFallback },
);

const ContinuousResearchPanel = dynamic(
  () => import("@/components/ai/ContinuousResearchPanel").then((m) => m.ContinuousResearchPanel),
  { ssr: false, loading: LazyPanelFallback },
);

const VoiceQuickReportSheet = dynamic(
  () => import("@/components/base/VoiceQuickReportSheet").then((m) => m.VoiceQuickReportSheet),
  { ssr: false },
);

type AgentViewTab = "agent" | "vision" | "research";

function AiAgentHub() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramModel = searchParams.get("model")?.trim() || "";
  const paramTab = searchParams.get("tab")?.trim() || "";
  const paramPrompt = searchParams.get("prompt")?.trim() || "";

  const shouldRedirectToCalibration =
    paramTab === "calibration" ||
    (Boolean(paramModel) && paramTab !== "agent" && paramTab !== "vision" && paramTab !== "research");

  const [activeTab, setActiveTab] = useState<AgentViewTab>(() => {
    if (paramTab === "research") return "research";
    if (paramTab === "vision") return "vision";
    return "agent";
  });
  const [modelCode, setModelCode] = useState(paramModel || "P-LQL5");
  const [voiceQuickOpen, setVoiceQuickOpen] = useState(false);
  const [externalPrompt, setExternalPrompt] = useState<{ text: string; nonce: number } | null>(() =>
    paramPrompt ? { text: paramPrompt, nonce: Date.now() } : null,
  );

  // Chuyển hướng link cũ (?tab=calibration hoặc ?model=…) sang Canh chỉnh & Lỗi (#028 T6)
  useEffect(() => {
    if (shouldRedirectToCalibration) {
      const qs = paramModel ? `?tab=ai-calibration&model=${encodeURIComponent(paramModel)}` : "?tab=ai-calibration";
      router.replace(`/field-lab${qs}`);
      return;
    }
    if (paramModel) setModelCode(paramModel);
    if (paramTab === "deepseek" || paramTab === "agent") {
      setActiveTab("agent");
    } else if (paramTab === "research" || paramTab === "vision") {
      setActiveTab(paramTab);
    }
  }, [shouldRedirectToCalibration, paramModel, paramTab, router]);

  useEffect(() => {
    if (paramPrompt) {
      setActiveTab("agent");
      setExternalPrompt({ text: paramPrompt, nonce: Date.now() });
    }
  }, [paramPrompt]);

  useEffect(() => {
    void purgePoisonedLearnedCases();
  }, []);

  if (shouldRedirectToCalibration) {
    return (
      <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">
        Đang chuyển sang Canh chỉnh &amp; Lỗi · Hiệu chỉnh lặp (AI)…
      </div>
    );
  }

  const activeHmiSystem: "windows" | "linux" = inferHmiSystem(modelCode) === "linux" ? "linux" : "windows";
  const agentModelOptions = Array.from(
    new Set([...MACHINES.map((m) => m.code), "ZL_LS", "PA10-GV", "GI4 Pro", "KD4", "X4808-BS", "KIX640 Pro"]),
  );

  function askInChat(prompt: string) {
    setActiveTab("agent");
    setExternalPrompt({ text: prompt, nonce: Date.now() });
  }

  return (
    <div className="space-y-5">
      {/* Compact Header — ẩn trên điện thoại ở tab Hỏi đáp để khung chat chiếm trọn màn hình */}
      <div className={`flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${activeTab === "agent" ? "max-lg:hidden" : ""}`}>
        <div>
          <div className="hp-page-kicker">Trợ lý kỹ thuật</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">AI Kỹ sư</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            id="btn-ai-voice-quick-report"
            onClick={() => setVoiceQuickOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--hp-blue)] px-3.5 text-xs font-bold text-white shadow-sm transition active:scale-[0.98]"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 10a7 7 0 0 0 14 0M12 19v3M8 22h8" strokeLinecap="round" />
            </svg>
            <span>Nói nhanh 20s</span>
          </button>
          <Link
            href="/field-lab"
            className="hp-btn-ghost !min-h-[44px] px-3.5 text-xs text-[var(--hp-blue)]"
          >
            Canh chỉnh &amp; Lỗi →
          </Link>
        </div>
      </div>

      {/* 3 tab gọn trên 390 px (#028 T6, T7) + nút Nói nhanh 20s cho mobile */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <SegmentedNav
            ariaLabel="Chức năng AI Kỹ sư"
            items={[
              { id: "agent", label: "Hỏi đáp AI", shortLabel: "Hỏi đáp" },
              { id: "vision", label: "AI Vision", shortLabel: "Vision" },
              { id: "research", label: "Bộ nhớ & Tự học", shortLabel: "Bộ nhớ AI" },
            ] as const}
            activeId={activeTab}
            onSelect={setActiveTab}
            idPrefix="btn-ai-tab"
          />
        </div>
        <button
          type="button"
          onClick={() => setVoiceQuickOpen(true)}
          aria-label="Nói nhanh 20s lập phiếu hiện trường"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--hp-blue)] px-3 text-xs font-bold text-white shadow-sm transition active:scale-[0.98] lg:hidden"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="9" y="2" width="6" height="12" rx="3" />
            <path d="M5 10a7 7 0 0 0 14 0M12 19v3M8 22h8" strokeLinecap="round" />
          </svg>
          <span>Nói 20s</span>
        </button>
      </div>

      {/* TAB 1: KHUNG CHAT HỎI ĐÁP (ảnh / video / tệp, suy luận, lịch sử) */}
      {activeTab === "agent" ? (
        <HopphatChat
          modelCode={modelCode}
          onModelChange={setModelCode}
          modelOptions={agentModelOptions}
          externalPrompt={externalPrompt}
          onOpenApiSettings={() => router.push("/cai-dat#ai")}
        />
      ) : null}

      {/* TAB 2: AI VISION + THẺ TÓM TẮT CẤU HÌNH AI (Đổi trong /cai-dat#ai) */}
      {activeTab === "vision" ? (
        <div className="space-y-5">
          <VisionDiagnosisPanel
            modelCode={modelCode}
            hmiSystem={activeHmiSystem}
            onModelChange={setModelCode}
            onAskAgent={askInChat}
          />
          <AiProviderStatusSummary />
        </div>
      ) : null}

      {/* TAB 3: CONTINUOUS AUTONOMOUS AI RESEARCH & MEMORY */}
      {activeTab === "research" ? <ContinuousResearchPanel /> : null}

      <VoiceQuickReportSheet
        isOpen={voiceQuickOpen}
        onClose={() => setVoiceQuickOpen(false)}
      />
    </div>
  );
}

export default function AiCopilotPage() {
  return (
    <Suspense fallback={<div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang khởi tạo AI Kỹ sư Hợp Phát...</div>}>
      <AiAgentHub />
    </Suspense>
  );
}
