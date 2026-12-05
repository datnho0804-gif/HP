"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MACHINES, inferHmiSystem } from "@/data";
import type { ChatTurn } from "@/types/contracts";
import { askCopilot, isApiError } from "@/lib/api/client";
import { MarkdownText } from "@/components/ui/MarkdownText";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { AnswerFeedback, CopilotCloudOptions } from "@/components/ai/CopilotLearning";
import { useContinuousAi } from "@/components/providers/ContinuousAiProvider";
import { hasActiveUserAiConfig, loadUserAiConfig, subscribeUserAiConfig } from "@/lib/ai/user-config";
import { purgePoisonedLearnedCases } from "@/lib/learned-cases-db";
import {
  buildAgentGroundingContext,
  extractMentionedModels,
  runHopphatAgent,
  type AgentToolExecution,
} from "@/lib/ai/hopphat-agent";
import { discoverMachineDocs, type AutoDiscoverResult } from "@/lib/knowledge/auto-discover-client";

const LazyPanelFallback = () => (
  <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang tải mô-đun kỹ thuật…</div>
);

const AiProviderSettingsPanel = dynamic(
  () => import("@/components/ai/AiProviderSettingsPanel").then((m) => m.AiProviderSettingsPanel),
  { ssr: false, loading: LazyPanelFallback },
);

const VisionDiagnosisPanel = dynamic(
  () => import("@/components/ai/VisionDiagnosisPanel").then((m) => m.VisionDiagnosisPanel),
  { ssr: false, loading: LazyPanelFallback },
);

const DeepSeekCopilotWithLocalKb = dynamic(
  () => import("@/components/copilot/DeepSeekCopilotPanel").then((m) => m.DeepSeekCopilotWithLocalKb),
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

interface AgentChatMessage extends ChatTurn {
  model?: string;
  latencyMs?: number;
  toolsUsed?: AgentToolExecution[];
  followUps?: string[];
  sources?: Array<{ title: string; url: string | null }>;
  /** Nhật ký hỏi đáp (aiInteractions) để kỹ sư đánh giá / sửa câu trả lời */
  interactionId?: string;
}

type AgentViewTab = "agent" | "research" | "deepseek" | "calibration" | "vision";

function speakVietnamese(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/[#*`>|_]/g, " ").replace(/\s+/g, " ");
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = "vi-VN";
  utter.rate = 1.02;
  window.speechSynthesis.speak(utter);
}

const SAMPLE_AGENT_PROMPTS = [
  "Tính dòng điện 3 pha cho 2 máy P-LQL5 và 1 máy LQ4 chạy 10 giờ/ngày",
  "Áp suất khí tụt 0,52 MPa ảnh hưởng gì và thời gian rơi tự do 120 mm là bao nhiêu ms?",
  "Chưa được, máy LMS4 vẫn còn sót hạt sâu 3%",
  "Thông số kỹ thuật máy P-LQL5 và CS-AP3/S?",
  "Hướng dẫn hiệu chuẩn KIX640 Pro",
  "Biến tần băng tải báo Err04 xử lý thế nào?",
];

function AiAgentHub() {
  const searchParams = useSearchParams();
  const initialModel = searchParams.get("model")?.trim() || "P-LQL5";
  const initialTabParam = searchParams.get("tab")?.trim();

  const [activeTab, setActiveTab] = useState<AgentViewTab>(() => {
    if (initialTabParam === "deepseek") return "deepseek";
    if (initialTabParam === "research") return "research";
    if (initialTabParam === "vision") return "vision";
    if (initialTabParam === "calibration" || searchParams.get("model")) return "calibration";
    return "agent";
  });
  const [modelCode, setModelCode] = useState(initialModel);
  const [enginePreference, setEnginePreference] = useState<"auto" | "local-fast">("auto");
  const [hasByokKey, setHasByokKey] = useState(false);

  const { runningNow: researchRunning, config: researchConfig } = useContinuousAi();

  // Agent Chat state
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [asking, setAsking] = useState(false);

  // Auto-discover machine docs right from Agent bar
  const [discovering, setDiscovering] = useState(false);
  const [discoverStatus, setDiscoverStatus] = useState<AutoDiscoverResult | null>(null);

  useEffect(() => {
    const paramModel = searchParams.get("model")?.trim();
    const paramTab = searchParams.get("tab")?.trim();
    if (paramModel) {
      setModelCode(paramModel);
      setActiveTab("calibration");
    } else if (
      paramTab === "deepseek" ||
      paramTab === "research" ||
      paramTab === "vision" ||
      paramTab === "calibration" ||
      paramTab === "agent"
    ) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    void purgePoisonedLearnedCases();
    const syncKey = () => setHasByokKey(hasActiveUserAiConfig(loadUserAiConfig()));
    syncKey();
    return subscribeUserAiConfig(syncKey);
  }, []);

  const activeHmiSystem: "windows" | "linux" = inferHmiSystem(modelCode) === "linux" ? "linux" : "windows";
  const agentModelOptions = Array.from(
    new Set([...MACHINES.map((m) => m.code), "ZL_LS", "PA10-GV", "GI4 Pro", "KD4", "X4808-BS", "KIX640 Pro"]),
  );

  async function submitQuestion(rawQuestion: string) {
    const q = rawQuestion.trim();
    if (!q || asking) return;
    setAsking(true);
    setActiveTab("agent");

    const userMsg: AgentChatMessage = { role: "user", content: q };
    const prevTurns: ChatTurn[] = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg]);
    setQuestion("");

    const t0 = performance.now();
    const useByokCloud = enginePreference === "auto" && hasActiveUserAiConfig(loadUserAiConfig());

    // Fast path: run local Hopphat AI Agent (< 15 ms) when no Cloud BYOK key OR user chose Local-Fast
    if (!useByokCloud) {
      const localRes = runHopphatAgent({
        question: q,
        history: prevTurns,
        context: { modelCode, hmiSystem: activeHmiSystem },
      });
      if (localRes.detectedModels[0] && localRes.detectedModels[0] !== modelCode) {
        setModelCode(localRes.detectedModels[0]);
      }

      // Chỉ ghép thêm đoạn tài liệu trong máy khi câu hỏi thuộc phạm vi kỹ thuật (không ghép đoạn yếu vào honest_guard)
      const isHonestGuardOnly =
        localRes.toolsUsed.length > 0 && localRes.toolsUsed.every((t) => t.tool === "honest_guard");
      let finalAnswer = localRes.answer;
      let sources = localRes.sources ?? [];
      let interactionId: string | undefined;
      try {
        const { getDb } = await import("@/lib/db");
        const { retrieveForQuestion } = await import("@/lib/knowledge/store");
        const { recordInteraction } = await import("@/lib/knowledge/learning");
        const db = getDb();
        if (!isHonestGuardOnly) {
          const rag = await retrieveForQuestion(db, q, {
            machineCode: localRes.detectedModels[0] ?? modelCode,
            k: 3,
            minScore: 1.8,
            requireAnchor: true,
          });
          if (rag.snippets.length > 0) {
            const ragBlock = [
              "",
              "---",
              `**Tài liệu tự động đã nạp trong máy (${rag.snippets.length} đoạn):**`,
              ...rag.snippets.map(
                (s) => `- **${s.title}:** ${s.content.slice(0, 220).replace(/\n+/g, " ")}${s.content.length > 220 ? "…" : ""}`,
              ),
            ].join("\n");
            finalAnswer = `${finalAnswer}\n${ragBlock}`;
            sources = [...sources, ...rag.sources];
          }
        }
        const rec = await recordInteraction(db, {
          kind: "copilot",
          question: q,
          answer: finalAnswer,
          machineCode: localRes.detectedModels[0] ?? modelCode,
          sources,
          model: localRes.model,
        });
        interactionId = rec.id;
      } catch {
        // Non-blocking IndexedDB enrichment
      }

      const elapsed = Math.max(1, Math.round(performance.now() - t0));
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: finalAnswer,
          model: "Hopphat AI Agent (Siêu tốc nội bộ)",
          latencyMs: elapsed,
          toolsUsed: localRes.toolsUsed,
          followUps: localRes.suggestedFollowUps,
          sources: sources.map((s) => ({ title: s.title, url: s.url })),
          interactionId,
        },
      ]);
      setAsking(false);
      return;
    }

    // Cloud BYOK path grounded with exact verified Hopphat facts from Hopphat AI Agent!
    // Câu hỏi nêu đúng 1 mã máy khác ngữ cảnh đang mở ⇒ dùng mã đó (tránh gửi passport sai máy cho AI).
    const asked = extractMentionedModels(q);
    const cloudModel = asked.length === 1 ? asked[0]! : modelCode;
    if (cloudModel !== modelCode) setModelCode(cloudModel);
    const grounding = buildAgentGroundingContext(q, cloudModel);
    const res = await askCopilot({
      question: q,
      history: prevTurns,
      context: {
        modelCode: cloudModel,
        hmiSystem: inferHmiSystem(cloudModel) === "linux" ? "linux" : "windows",
        passportSummary: grounding || undefined,
      },
    });
    const elapsed = Math.max(1, Math.round(performance.now() - t0));
    setAsking(false);

    if (isApiError(res)) {
      const fallback = runHopphatAgent({
        question: q,
        history: prevTurns,
        context: { modelCode, hmiSystem: activeHmiSystem },
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `${fallback.answer}\n\n*(Lưu ý: AI Cloud báo "${res.message}" — đã tự động trả lời ngay bằng Hopphat AI Agent nội bộ.)*`,
          model: "Hopphat AI Agent (Dự phòng tức thì)",
          latencyMs: elapsed,
          toolsUsed: fallback.toolsUsed,
          followUps: fallback.suggestedFollowUps,
        },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        role: "assistant",
        content: res.answer,
        model: res.model,
        latencyMs: elapsed,
        toolsUsed: grounding ? [{ tool: "grounding", label: "Đã nạp thông số chuẩn Hợp Phát" }] : undefined,
        sources: (res.sources ?? []).map((s) => ({ title: s.title, url: s.url })),
        interactionId: res.interactionId,
      },
    ]);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitQuestion(question);
  }

  async function handleAutoDiscoverCurrentModel() {
    setDiscovering(true);
    setDiscoverStatus(null);
    try {
      const res = await discoverMachineDocs(modelCode);
      setDiscoverStatus(res);
    } finally {
      setDiscovering(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hp-page-kicker">AI Kỹ sư</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
            Hopphat AI Agent, Tự học &amp; AI Vision
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            id="btn-header-research-status"
            onClick={() => setActiveTab("research")}
            className="hp-btn-ghost !min-h-[44px] gap-2 px-3.5 text-xs"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                researchRunning
                  ? "animate-pulse bg-[var(--hp-blue)]"
                  : hasByokKey && researchConfig.enabled
                    ? "bg-emerald-500"
                    : "bg-amber-500"
              }`}
            />
            <span>
              {researchRunning
                ? "AI đang nghiên cứu…"
                : hasByokKey && researchConfig.enabled
                  ? `Tự học nền (${researchConfig.intervalMinutes}p)`
                  : "Tự học & Bộ nhớ AI"}
            </span>
          </button>
          <Link
            href="/field-lab"
            className="hp-btn-ghost !min-h-[44px] px-3.5 text-xs text-[var(--hp-blue)]"
          >
            Cẩm nang Canh chỉnh →
          </Link>
        </div>
      </div>

      {/* 5-tab switcher */}
      <SegmentedNav
        ariaLabel="Chức năng AI Kỹ sư"
        items={[
          { id: "agent", label: "Hỏi đáp & Tính toán AI", shortLabel: "Hỏi đáp" },
          { id: "research", label: "Tự học & Bộ nhớ liên tục", shortLabel: "Tự học AI" },
          { id: "deepseek", label: "DeepSeek suy luận sâu", shortLabel: "DeepSeek" },
          { id: "calibration", label: "Hiệu chuẩn 30 máy", shortLabel: "Hiệu chuẩn" },
          { id: "vision", label: "AI Vision & Gắn API", shortLabel: "Vision & API" },
        ] as const}
        activeId={activeTab}
        onSelect={setActiveTab}
        idPrefix="btn-ai-tab"
      />

      {/* TAB 1: HOPPHAT FIELD AI AGENT CHAT */}
      {activeTab === "agent" ? (
        <section aria-labelledby="copilot-chat-heading" className="space-y-3">
          <h2 id="copilot-chat-heading" className="sr-only">
            Hỏi đáp AI Agent Hợp Phát
          </h2>

          {/* 1 thẻ nhóm phẳng: ngữ cảnh máy, chế độ phản hồi, tuỳ chọn AI Cloud */}
          <div className="divide-y divide-slate-100 rounded-[14px] border border-[#e5e9f0] bg-white px-4">
            <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <label htmlFor="agent-model-select" className="shrink-0 text-[13px] font-medium text-[var(--hp-muted)]">
                  Máy đang xử lý:
                </label>
                <select
                  id="agent-model-select"
                  value={modelCode}
                  onChange={(e) => setModelCode(e.target.value)}
                  className="hp-input hp-mono !min-h-[44px] min-w-[132px] flex-1 !py-1.5 text-[13px] font-semibold sm:max-w-[200px]"
                >
                  {!agentModelOptions.includes(modelCode) ? <option value={modelCode}>{modelCode}</option> : null}
                  {agentModelOptions.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                id="btn-agent-discover-docs"
                disabled={discovering}
                onClick={handleAutoDiscoverCurrentModel}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#d8dfe9] bg-white px-3.5 text-[13px] font-semibold text-[#0056b3] hover:border-[#0056b3] disabled:opacity-60 sm:w-auto"
              >
                {discovering ? `Đang quét ${modelCode}...` : `Tự tìm tài liệu ${modelCode}`}
              </button>
            </div>

            <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[13px] font-semibold text-[var(--hp-ink)]">Chế độ phản hồi</span>
              <div className="hp-segment w-full sm:w-auto" role="radiogroup" aria-label="Chế độ phản hồi AI">
                <button
                  type="button"
                  role="radio"
                  id="btn-engine-local"
                  aria-checked={enginePreference === "local-fast" || !hasByokKey}
                  onClick={() => setEnginePreference("local-fast")}
                  className="hp-segment-item min-h-[44px] flex-1 !px-2.5 text-xs sm:flex-none sm:!px-3"
                >
                  Nội bộ (&lt; 15 ms)
                </button>
                <button
                  type="button"
                  role="radio"
                  id="btn-engine-cloud"
                  aria-checked={enginePreference === "auto" && hasByokKey}
                  onClick={() => {
                    if (!hasByokKey) {
                      setActiveTab("vision");
                      return;
                    }
                    setEnginePreference("auto");
                  }}
                  className="hp-segment-item min-h-[44px] flex-1 !px-2.5 text-xs sm:flex-none sm:!px-3"
                >
                  {hasByokKey ? "AI Cloud" : "Gắn API Cloud →"}
                </button>
              </div>
            </div>

            {enginePreference === "auto" && hasByokKey ? <CopilotCloudOptions layout="rows" /> : null}
          </div>

          {discoverStatus ? (
            <div
              id="agent-discover-status"
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-0.5"
            >
              <div className="font-bold">
                ✓ Đã nạp tài liệu cho {discoverStatus.modelCode} ({discoverStatus.mode === "live-web" ? "Quét trực tuyến hopphattech.vn / AMD" : "Bộ chuẩn nội bộ"}):{" "}
                {discoverStatus.totalChunks} đoạn tri thức ({discoverStatus.inserted} mới, {discoverStatus.updated} cập nhật).
              </div>
              {discoverStatus.fetchedUrls.length > 0 ? (
                <div className="hp-mono truncate opacity-85">Nguồn web: {discoverStatus.fetchedUrls.join(" · ")}</div>
              ) : null}
            </div>
          ) : null}

          {/* Conversation Feed */}
          <div id="agent-chat-feed" className="max-h-[460px] space-y-3 overflow-y-auto rounded-[14px] border border-[#e5e9f0] bg-white p-3.5">
            {messages.length === 0 ? (
              <div className="space-y-3 text-xs sm:text-sm text-[var(--hp-muted)]">
                <p className="font-medium text-[var(--hp-ink)]">
                  Chọn nhanh câu hỏi mẫu hoặc gõ bất kỳ thắc mắc nào về thiết bị Hợp Phát:
                </p>
                <div className="flex flex-wrap gap-2">
                  {SAMPLE_AGENT_PROMPTS.map((sampleQ) => (
                    <button
                      key={sampleQ}
                      type="button"
                      onClick={() => submitQuestion(sampleQ)}
                      className="hp-chip min-h-[44px] text-left !rounded-2xl py-2 text-xs leading-snug"
                    >
                      {sampleQ}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((turn, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl p-3.5 text-xs sm:text-sm space-y-2 ${
                    turn.role === "user"
                      ? "ml-auto max-w-[90%] bg-[#0056b3] text-white font-semibold"
                      : "border border-[var(--hp-border)] bg-[var(--hp-panel)] text-[var(--hp-ink)]"
                  }`}
                >
                  {turn.role === "assistant" && (turn.toolsUsed?.length || turn.latencyMs) ? (
                    <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-[var(--hp-border)]/70">
                      {turn.toolsUsed?.map((t, i) => (
                        <span
                          key={`${t.tool}-${i}`}
                          className="rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--hp-blue)]"
                        >
                          {t.label}
                        </span>
                      ))}
                      {turn.latencyMs ? (
                        <span className="hp-mono ml-auto text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {turn.latencyMs} ms · {turn.model}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {turn.role === "assistant" ? (
                    <MarkdownText text={turn.content} />
                  ) : (
                    <div className="whitespace-pre-wrap leading-relaxed">{turn.content}</div>
                  )}

                  {turn.role === "assistant" && turn.followUps && turn.followUps.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {turn.followUps.map((fu) => (
                        <button
                          key={fu}
                          type="button"
                          onClick={() => submitQuestion(fu)}
                          className="hp-chip !min-h-[44px] !px-3 text-xs text-[var(--hp-blue)] border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)]"
                        >
                          {fu}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {turn.role === "assistant" && turn.sources?.length && !turn.content.includes("Nguồn tham khảo") ? (
                    <div className="pt-1">
                      <div className="text-[11px] font-semibold text-[var(--hp-muted)]">Nguồn tham khảo</div>
                      <ul className="mt-1 flex flex-wrap gap-1.5">
                        {turn.sources.slice(0, 6).map((src, i) => (
                          <li key={`${src.title}-${i}`}>
                            {src.url ? (
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex max-w-[260px] items-center gap-1 truncate rounded-full bg-[var(--hp-subpanel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--hp-blue)] ring-1 ring-[var(--hp-border)] hover:underline"
                              >
                                <span className="truncate">{src.title}</span>
                                <span aria-hidden="true">↗</span>
                              </a>
                            ) : (
                              <span className="inline-flex max-w-[260px] truncate rounded-full bg-[var(--hp-subpanel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--hp-ink-secondary)] ring-1 ring-[var(--hp-border)]">
                                {src.title}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {turn.role === "assistant" && turn.interactionId ? <AnswerFeedback interactionId={turn.interactionId} /> : null}
                </div>
              ))
            )}
          </div>

          {/* Input Bar */}
          <form onSubmit={handleFormSubmit} className="flex gap-2">
            <input
              id="copilot-question-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Hỏi AI Agent: thông số máy, so sánh, hiệu chuẩn, báo sót phế %, lỗi Err04..."
              className="hp-input flex-1 text-sm"
            />
            <button
              type="submit"
              id="btn-send-copilot"
              disabled={asking}
              className="hp-btn-primary shrink-0 px-5 text-sm"
            >
              {asking ? "Đang xử lý..." : "Gửi AI"}
            </button>
          </form>
        </section>
      ) : null}

      {/* TAB 2: CONTINUOUS AUTONOMOUS AI RESEARCH & MEMORY */}
      {activeTab === "research" ? <ContinuousResearchPanel /> : null}

      {/* TAB 3: DEEPSEEK V4.1-FLASH AGENT (thinking + web tools + Sổ tay tự học) */}
      {activeTab === "deepseek" ? <DeepSeekCopilotWithLocalKb modelCode={modelCode} onModelChange={setModelCode} /> : null}

      {/* TAB 4: FULL 30-MACHINE ITERATIVE CLOSED-LOOP CALIBRATION WORKBENCH */}
      {activeTab === "calibration" ? (
        <IterativeCalibrationWorkbench
          modelCode={modelCode}
          onModelChange={setModelCode}
          onSpeak={speakVietnamese}
          onAskCloudAboutRound={(prompt) => {
            setActiveTab("agent");
            void submitQuestion(prompt);
          }}
        />
      ) : null}

      {/* TAB 5: AI VISION + UNIVERSAL BYOK API CONNECTOR */}
      {activeTab === "vision" ? (
        <div className="space-y-5">
          <VisionDiagnosisPanel
            modelCode={modelCode}
            hmiSystem={activeHmiSystem}
            onModelChange={setModelCode}
            onAskAgent={(prompt) => {
              setActiveTab("agent");
              void submitQuestion(prompt);
            }}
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
