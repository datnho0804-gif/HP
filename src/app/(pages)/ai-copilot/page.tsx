"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { ChatTurn, VisionResponse, VisionTask } from "@/types/contracts";
import { analyzeImage, askCopilot, blobToBase64, isApiError } from "@/lib/api/client";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { AnswerFeedback, CopilotCloudOptions } from "@/components/ai/CopilotLearning";
import { hasActiveUserAiConfig, loadUserAiConfig } from "@/lib/ai/user-config";
import {
  buildAgentGroundingContext,
  runHopphatAgent,
  type AgentToolExecution,
} from "@/lib/ai/hopphat-agent";
import { findCalibrationModel } from "@/lib/calibration-advisor";
import { discoverMachineDocs, type AutoDiscoverResult } from "@/lib/knowledge/auto-discover-client";
import { AiProviderSettingsPanel } from "@/components/ai/AiProviderSettingsPanel";
import { IterativeCalibrationWorkbench } from "@/components/ai/IterativeCalibrationWorkbench";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface AgentChatMessage extends ChatTurn {
  model?: string;
  latencyMs?: number;
  toolsUsed?: AgentToolExecution[];
  followUps?: string[];
  sources?: Array<{ title: string; url: string | null }>;
  /** Nhật ký hỏi đáp (aiInteractions) để kỹ sư đánh giá / sửa câu trả lời */
  interactionId?: string;
}

type AgentViewTab = "agent" | "calibration" | "vision";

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
  "Thông số kỹ thuật máy P-LQL5 và CS-AP3/S?",
  "So sánh LQ4 và LMS4",
  "Hướng dẫn hiệu chuẩn KIX640 Pro",
  "Chưa được, máy LMS4 vẫn còn sót hạt sâu 3%",
  "Quy trình dò Độ trễ mới / Mở mới / Giữ mới?",
  "Biến tần băng tải báo Err04 xử lý thế nào?",
];

function AiAgentHub() {
  const searchParams = useSearchParams();
  const initialModel = searchParams.get("model")?.trim() || "P-LQL5";

  const [activeTab, setActiveTab] = useState<AgentViewTab>(() =>
    searchParams.get("model") ? "calibration" : "agent",
  );
  const [modelCode, setModelCode] = useState(initialModel);
  const [enginePreference, setEnginePreference] = useState<"auto" | "local-fast">("auto");
  const [hasByokKey, setHasByokKey] = useState(false);

  // Agent Chat state
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [asking, setAsking] = useState(false);
  const [voiceReadout, setVoiceReadout] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  // Auto-discover machine docs right from Agent bar
  const [discovering, setDiscovering] = useState(false);
  const [discoverStatus, setDiscoverStatus] = useState<AutoDiscoverResult | null>(null);

  // Vision Diagnostics state
  const [visionPreset, setVisionPreset] = useState<{ label: string; task: VisionTask }>({
    label: "1. Màn hình HMI (Đọc thông số & sóng)",
    task: "hmi-screen",
  });
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<VisionResponse | null>(null);
  const [visionError, setVisionError] = useState<string | null>(null);

  useEffect(() => {
    const paramModel = searchParams.get("model")?.trim();
    if (paramModel) {
      setModelCode(paramModel);
      setActiveTab("calibration");
    }
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setHasByokKey(hasActiveUserAiConfig(loadUserAiConfig()));
  }, [activeTab]);

  const activeCalModel = findCalibrationModel(modelCode);
  const activeHmiSystem: "windows" | "linux" = activeCalModel.family === "chute-linux-ai" ? "linux" : "windows";

  function startVoiceInput() {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceStatus("Trình duyệt hiện tại không hỗ trợ thu giọng nói — hãy nhập trực tiếp bên dưới.");
      return;
    }

    const rec = new Ctor();
    rec.lang = "vi-VN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    setVoiceStatus("Đang nghe tiếng Việt (vi-VN)... Hãy đọc mã máy, triệu chứng hoặc câu hỏi.");

    rec.onresult = (ev) => {
      const text = ev.results[0]?.[0]?.transcript ?? "";
      if (text) setQuestion(text);
      setVoiceStatus(text ? `Đã nhận giọng nói: "${text}"` : null);
    };
    rec.onerror = () => {
      setListening(false);
      setVoiceStatus("Không thu được âm thanh micro — kiểm tra quyền micro.");
    };
    rec.onend = () => setListening(false);
    rec.start();
  }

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

      // Also fetch IndexedDB harvested knowledge snippets via askCopilot if needed, or merge instantaneously
      let finalAnswer = localRes.answer;
      let sources = localRes.sources ?? [];
      let interactionId: string | undefined;
      try {
        const { getDb } = await import("@/lib/db");
        const { retrieveForQuestion } = await import("@/lib/knowledge/store");
        const { recordInteraction } = await import("@/lib/knowledge/learning");
        const db = getDb();
        const rag = await retrieveForQuestion(db, q, { machineCode: localRes.detectedModels[0] ?? modelCode, k: 3 });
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
      if (voiceReadout) speakVietnamese(finalAnswer);
      return;
    }

    // Cloud BYOK path grounded with exact verified Hopphat facts from Hopphat AI Agent!
    const grounding = buildAgentGroundingContext(q, modelCode);
    const res = await askCopilot({
      question: q,
      history: prevTurns,
      context: {
        modelCode,
        hmiSystem: activeHmiSystem,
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
    if (voiceReadout) speakVietnamese(res.answer);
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

  async function handleVisionUpload(file: File | null) {
    if (!file) return;
    setVisionLoading(true);
    setVisionError(null);
    try {
      const encoded = await blobToBase64(file);
      const res = await analyzeImage({
        ...encoded,
        task: visionPreset.task,
        hint: { modelCode, hmiSystem: activeHmiSystem },
      });
      if (isApiError(res)) setVisionError(res.message);
      else setVisionResult(res);
    } finally {
      setVisionLoading(false);
    }
  }

  async function runPresetQuickCheck() {
    setVisionLoading(true);
    setVisionError(null);
    const tinyPng =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const res = await analyzeImage({
      imageBase64: tinyPng,
      mediaType: "image/png",
      task: visionPreset.task,
      hint: { modelCode, hmiSystem: activeHmiSystem },
    });
    setVisionLoading(false);
    if (isApiError(res)) setVisionError(res.message);
    else setVisionResult(res);
  }

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hp-page-kicker">AI Kỹ sư</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
            Hopphat AI Agent &amp; Hiệu chuẩn thông minh
          </h1>
          <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
            Trả lời kỹ thuật chính xác &lt; 15 ms, tự tìm tài liệu máy và suy luận hiệu chuẩn vòng lặp đóng cho đủ 30 model Hợp Phát.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-toggle-tts"
            onClick={() => setVoiceReadout((v) => !v)}
            className={`inline-flex min-h-[38px] items-center rounded-xl border px-3 py-1.5 text-xs font-semibold ${
              voiceReadout
                ? "border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                : "border-[var(--hp-border-strong)] bg-[var(--hp-panel)] text-[var(--hp-ink-secondary)]"
            }`}
          >
            {voiceReadout ? "🔊 Đọc giọng nói: BẬT" : "🔈 Đọc giọng nói: TẮT"}
          </button>
          <Link
            href="/field-lab"
            className="inline-flex min-h-[38px] items-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-1.5 text-xs font-semibold text-[var(--hp-blue)] hover:border-[var(--hp-blue)]"
          >
            Cẩm nang Canh chỉnh &amp; C.kim →
          </Link>
        </div>
      </div>

      {/* 3-tab switcher */}
      <SegmentedNav
        ariaLabel="Chức năng AI Kỹ sư"
        items={[
          { id: "agent", label: "AI Agent hỏi đáp nhanh", shortLabel: "Hỏi đáp nhanh" },
          { id: "calibration", label: "Hiệu chuẩn 30 máy (suy luận lặp)", shortLabel: "Hiệu chuẩn 30 máy" },
          { id: "vision", label: "AI Vision & Gắn API AI", shortLabel: "Vision & API" },
        ] as const}
        activeId={activeTab}
        onSelect={setActiveTab}
        idPrefix="btn-ai-tab"
      />

      {/* TAB 1: HOPPHAT FIELD AI AGENT CHAT */}
      {activeTab === "agent" ? (
        <section aria-labelledby="copilot-chat-heading" className="hp-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-col gap-3 border-b border-[var(--hp-border)] pb-3.5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 id="copilot-chat-heading" className="text-base font-bold sm:text-lg">
                Hopphat Field AI Agent (7 công cụ chuyên ngành)
              </h2>
              <p className="text-xs text-[var(--hp-muted)]">
                Hỏi thông số, so sánh máy, mã lỗi biến tần, tính hạ tầng, HSTT hoặc báo kết quả chạy thử (&ldquo;còn sót phế 3%&rdquo;) để AI suy luận chỉnh máy ngay.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="btn-agent-discover-docs"
                disabled={discovering}
                onClick={handleAutoDiscoverCurrentModel}
                className="inline-flex min-h-[38px] items-center rounded-xl border border-[var(--hp-blue)] bg-[var(--hp-blue-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--hp-blue)] hover:bg-[#0b4ea2] hover:text-white disabled:opacity-60"
              >
                {discovering ? `Đang quét ${modelCode}...` : `Tự tìm tài liệu ${modelCode}`}
              </button>

              <button
                type="button"
                id="btn-voice-mic"
                onClick={startVoiceInput}
                className={`inline-flex min-h-[38px] items-center rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  listening
                    ? "border-red-500 bg-red-600 text-white"
                    : "border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)]"
                }`}
              >
                {listening ? "🎙 Đang nghe..." : "🎙 Nói câu hỏi"}
              </button>
            </div>
          </div>

          {/* Fast Engine Selector + Auto-Discovery Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[var(--hp-muted)]">Chế độ phản hồi:</span>
              <button
                type="button"
                onClick={() => setEnginePreference("local-fast")}
                className={`rounded-lg px-2.5 py-1 font-semibold ${
                  enginePreference === "local-fast" || !hasByokKey
                    ? "bg-[#0b4ea2] text-white"
                    : "bg-[var(--hp-subpanel)] text-[var(--hp-ink-secondary)]"
                }`}
              >
                Siêu tốc nội bộ (&lt; 15 ms · Offline)
              </button>
              <button
                type="button"
                onClick={() => setEnginePreference("auto")}
                className={`rounded-lg px-2.5 py-1 font-semibold ${
                  enginePreference === "auto" && hasByokKey
                    ? "bg-emerald-600 text-white"
                    : "bg-[var(--hp-subpanel)] text-[var(--hp-ink-secondary)]"
                }`}
              >
                {hasByokKey ? "AI Cloud (BYOK) + Tri thức HP" : "AI Cloud (Chưa gắn API Key)"}
              </button>
            </div>

            <span className="hp-mono text-[var(--hp-muted)]">
              Ngữ cảnh máy: <strong className="text-[var(--hp-ink)]">{modelCode}</strong>
            </span>
          </div>

          {enginePreference === "auto" && hasByokKey ? (
            <div className="hp-subpanel p-3">
              <CopilotCloudOptions />
            </div>
          ) : null}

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

          {voiceStatus ? (
            <p className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2 text-xs font-medium">
              {voiceStatus}
            </p>
          ) : null}

          {/* Conversation Feed */}
          <div id="agent-chat-feed" className="hp-subpanel max-h-[460px] overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-3 text-xs sm:text-sm text-[var(--hp-muted)]">
                <p className="font-medium text-[var(--hp-ink)]">
                  Bấm thử câu hỏi mẫu hoặc gõ bất kỳ thắc mắc nào về thiết bị Hợp Phát:
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SAMPLE_AGENT_PROMPTS.map((sampleQ) => (
                    <button
                      key={sampleQ}
                      type="button"
                      onClick={() => submitQuestion(sampleQ)}
                      className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 py-2.5 text-left text-xs font-semibold text-[var(--hp-ink)] transition-colors hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)]"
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
                      ? "ml-auto max-w-[90%] bg-[#0b4ea2] text-white font-semibold"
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
                        <span className="hp-mono ml-auto text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          {turn.latencyMs} ms · {turn.model}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="whitespace-pre-wrap leading-relaxed">{turn.content}</div>

                  {turn.role === "assistant" && turn.followUps && turn.followUps.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {turn.followUps.map((fu) => (
                        <button
                          key={fu}
                          type="button"
                          onClick={() => submitQuestion(fu)}
                          className="rounded-lg border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--hp-blue)] hover:bg-[#0b4ea2] hover:text-white"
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
              className="h-11 flex-1 rounded-xl border border-[var(--hp-border-strong)] px-3.5 text-sm"
            />
            <button
              type="submit"
              id="btn-send-copilot"
              disabled={asking}
              className="h-11 shrink-0 rounded-xl bg-[#0b4ea2] px-5 text-sm font-semibold text-white hover:bg-[#083b7c] disabled:opacity-60"
            >
              {asking ? "Đang xử lý..." : "Gửi AI"}
            </button>
          </form>
        </section>
      ) : null}

      {/* TAB 2: FULL 30-MACHINE ITERATIVE CLOSED-LOOP CALIBRATION WORKBENCH */}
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

      {/* TAB 3: AI VISION + UNIVERSAL BYOK API CONNECTOR */}
      {activeTab === "vision" ? (
        <div className="space-y-5">
          <AiProviderSettingsPanel defaultExpanded />

          <section aria-labelledby="vision-diag-heading" className="hp-panel p-4 sm:p-5 space-y-4">
            <h2 id="vision-diag-heading" className="text-lg font-bold">
              Chẩn đoán hình ảnh AI Vision (3 Chế độ)
            </h2>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  { label: "1. Màn hình HMI (Đọc thông số & sóng)", task: "hmi-screen" as const },
                  { label: "2. Tủ điện / Bo mạch (Đèn LED & ErrXX)", task: "alarm" as const },
                  { label: "3. Khay hạt lỗi (Đánh giá sót / lẫn)", task: "product-sample" as const },
                ]
              ).map((preset) => {
                const active = visionPreset.task === preset.task;
                return (
                  <button
                    key={preset.task}
                    type="button"
                    onClick={() => setVisionPreset(preset)}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold ${
                      active
                        ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                        : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-[#0b4ea2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#083b7c]">
                <span>📷 Chụp / Tải ảnh ({visionPreset.label.split("(")[0]?.trim()})</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handleVisionUpload(e.target.files?.[0] ?? null)}
                />
              </label>

              <button
                type="button"
                id="btn-vision-quick-demo"
                onClick={runPresetQuickCheck}
                disabled={visionLoading}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 py-2 text-xs font-semibold"
              >
                {visionLoading ? "Đang chẩn đoán..." : "Chạy bộ đối chiếu chuẩn"}
              </button>
            </div>

            {visionError ? (
              <div className="rounded-xl border border-red-400/50 bg-red-500/10 p-3 text-xs font-semibold text-red-700 dark:text-red-300">
                {visionError}
              </div>
            ) : null}

            {visionResult ? (
              <div className="hp-subpanel p-4 space-y-2 text-xs sm:text-sm">
                <div className="font-bold text-[var(--hp-blue)]">{visionResult.analysis.screenTitle}</div>
                <p className="leading-relaxed text-[var(--hp-ink)]">{visionResult.analysis.summary}</p>
                {visionResult.analysis.uncertainties.length > 0 ? (
                  <ul className="list-disc pl-4 text-xs text-[var(--hp-muted)] space-y-0.5">
                    {visionResult.analysis.uncertainties.map((u, i) => (
                      <li key={i}>{u}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </section>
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
