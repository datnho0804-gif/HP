"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MACHINES, inferHmiSystem } from "@/data";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { purgePoisonedLearnedCases } from "@/lib/learned-cases-db";

const LazyPanelFallback = () => (
  <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang tải mô-đun kỹ thuật…</div>
);

const HopphatChat = dynamic(() => import("@/components/chat/HopphatChat").then((m) => m.HopphatChat), {
  ssr: false,
  loading: LazyPanelFallback,
});

const AiProviderSettingsPanel = dynamic(
  () => import("@/components/ai/AiProviderSettingsPanel").then((m) => m.AiProviderSettingsPanel),
  { ssr: false, loading: LazyPanelFallback },
);

const VisionDiagnosisPanel = dynamic(
  () => import("@/components/ai/VisionDiagnosisPanel").then((m) => m.VisionDiagnosisPanel),
  { ssr: false, loading: LazyPanelFallback },
);

const IterativeCalibrationWorkbench = dynamic(
  () => import("@/components/ai/IterativeCalibrationWorkbench").then((m) => m.IterativeCalibrationWorkbench),
  { ssr: false, loading: LazyPanelFallback },
);

const ContinuousResearchPanel = dynamic(
  () => import("@/components/ai/ContinuousResearchPanel").then((m) => m.ContinuousResearchPanel),
  { ssr: false, loading: LazyPanelFallback },
);

type AgentViewTab = "agent" | "research" | "calibration" | "vision";

function speakVietnamese(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/[#*`>|_]/g, " ").replace(/\s+/g, " ");
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = "vi-VN";
  utter.rate = 1.02;
  window.speechSynthesis.speak(utter);
}

function AiAgentHub() {
  const searchParams = useSearchParams();
  const initialModel = searchParams.get("model")?.trim() || "P-LQL5";
  const initialTabParam = searchParams.get("tab")?.trim();

  const [activeTab, setActiveTab] = useState<AgentViewTab>(() => {
    if (initialTabParam === "research") return "research";
    if (initialTabParam === "vision") return "vision";
    if (initialTabParam === "calibration" || searchParams.get("model")) return "calibration";
    return "agent";
  });
  const [modelCode, setModelCode] = useState(initialModel);

  // Đồng bộ tab / máy theo URL (?tab=…, ?model=…). Tab DeepSeek cũ đã gộp vào khung chat Hỏi đáp.
  useEffect(() => {
    const paramModel = searchParams.get("model")?.trim();
    const paramTab = searchParams.get("tab")?.trim();
    if (paramModel) {
      setModelCode(paramModel);
      setActiveTab("calibration");
    } else if (paramTab === "deepseek" || paramTab === "agent") {
      setActiveTab("agent");
    } else if (paramTab === "research" || paramTab === "vision" || paramTab === "calibration") {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  useEffect(() => {
    void purgePoisonedLearnedCases();
  }, []);

  const activeHmiSystem: "windows" | "linux" = inferHmiSystem(modelCode) === "linux" ? "linux" : "windows";
  const agentModelOptions = Array.from(
    new Set([...MACHINES.map((m) => m.code), "ZL_LS", "PA10-GV", "GI4 Pro", "KD4", "X4808-BS", "KIX640 Pro"]),
  );

  // Câu hỏi chuyển từ tab Hiệu chuẩn / Vision sang khung chat Hỏi đáp
  const [externalPrompt, setExternalPrompt] = useState<{ text: string; nonce: number } | null>(null);

  function askInChat(prompt: string) {
    setActiveTab("agent");
    setExternalPrompt({ text: prompt, nonce: Date.now() });
  }

  return (
    <div className="space-y-5">
      {/* Compact Header — ẩn trên điện thoại ở tab Hỏi đáp để khung chat chiếm trọn màn hình */}
      <div className={`flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${activeTab === "agent" ? "max-lg:hidden" : ""}`}>
        <div>
          <div className="hp-page-kicker">AI Kỹ sư</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
            Hỏi đáp, Hiệu chuẩn &amp; AI Vision
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/field-lab"
            className="hp-btn-ghost !min-h-[44px] px-3.5 text-xs text-[var(--hp-blue)]"
          >
            Cẩm nang Canh chỉnh →
          </Link>
        </div>
      </div>

      {/* 4 tab: DeepSeek cũ đã gộp vào Hỏi đáp */}
      <SegmentedNav
        ariaLabel="Chức năng AI Kỹ sư"
        items={[
          { id: "agent", label: "Hỏi đáp AI", shortLabel: "Hỏi đáp" },
          { id: "calibration", label: "Hiệu chuẩn 30 máy", shortLabel: "Hiệu chuẩn" },
          { id: "vision", label: "AI Vision & Gắn API", shortLabel: "Vision & API" },
          { id: "research", label: "Bộ nhớ & Tự học", shortLabel: "Bộ nhớ AI" },
        ] as const}
        activeId={activeTab}
        onSelect={setActiveTab}
        idPrefix="btn-ai-tab"
      />

      {/* TAB 1: KHUNG CHAT HỎI ĐÁP (ảnh / video / tệp, suy luận, lịch sử) */}
      {activeTab === "agent" ? (
        <HopphatChat
          modelCode={modelCode}
          onModelChange={setModelCode}
          modelOptions={agentModelOptions}
          externalPrompt={externalPrompt}
          onOpenApiSettings={() => setActiveTab("vision")}
        />
      ) : null}

      {/* TAB 2: CONTINUOUS AUTONOMOUS AI RESEARCH & MEMORY */}
      {activeTab === "research" ? <ContinuousResearchPanel /> : null}

      {/* TAB 4: FULL 30-MACHINE ITERATIVE CLOSED-LOOP CALIBRATION WORKBENCH */}
      {activeTab === "calibration" ? (
        <IterativeCalibrationWorkbench
          modelCode={modelCode}
          onModelChange={setModelCode}
          onSpeak={speakVietnamese}
          onAskCloudAboutRound={askInChat}
        />
      ) : null}

      {/* TAB 5: AI VISION + UNIVERSAL BYOK API CONNECTOR */}
      {activeTab === "vision" ? (
        <div className="space-y-5">
          <VisionDiagnosisPanel
            modelCode={modelCode}
            hmiSystem={activeHmiSystem}
            onModelChange={setModelCode}
            onAskAgent={askInChat}
          />
          <AiProviderSettingsPanel defaultExpanded />
        </div>
      ) : null}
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
