"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { ChatTurn, VisionResponse, VisionTask } from "@/types/contracts";
import { analyzeImage, askCopilot, blobToBase64, isApiError } from "@/lib/api/client";
import { buildStep2HmiGuide, proposeStep1Calibration } from "@/lib/calibration-engine";
import { AiProviderSettingsPanel } from "@/components/ai/AiProviderSettingsPanel";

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

function speakVietnamese(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/[#*`]/g, "");
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = "vi-VN";
  utter.rate = 1.02;
  window.speechSynthesis.speak(utter);
}

function AiCopilotWorkbench() {
  const searchParams = useSearchParams();
  const initialModel = searchParams.get("model")?.trim() || "BS1200DY-FX";

  // 2-Step Wizard state
  const [modelCode, setModelCode] = useState(initialModel);
  const [keepProduct, setKeepProduct] = useState("Nhân điều trắng W320");
  const [rejectDefect, setRejectDefect] = useState("Hạt chấm đen, xém vỏ lụa, bể mảnh sai cỡ");
  const [sortBySize, setSortBySize] = useState(true);
  const [xuatLuon, setXuatLuon] = useState(false);
  const [stepStage, setStepStage] = useState<1 | 2>(1);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  // Copilot Chat + Voice state
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [asking, setAsking] = useState(false);
  const [voiceReadout, setVoiceReadout] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  // Vision Diagnostics state
  const [visionPreset, setVisionPreset] = useState<{ label: string; task: VisionTask }>({
    label: "Màn hình HMI",
    task: "hmi-screen",
  });
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<VisionResponse | null>(null);
  const [visionError, setVisionError] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get("model")?.trim()) {
      setModelCode(searchParams.get("model")!.trim());
    }
  }, [searchParams]);

  const step1Input = useMemo(
    () => ({
      modelCode,
      keepProduct,
      rejectDefect,
      sortBySize,
      xuatLuon,
    }),
    [modelCode, keepProduct, rejectDefect, sortBySize, xuatLuon],
  );

  const proposal = useMemo(() => proposeStep1Calibration(step1Input), [step1Input]);
  const guide = useMemo(() => buildStep2HmiGuide(step1Input, proposal, answers), [step1Input, proposal, answers]);

  const effectiveStep: 1 | 2 = xuatLuon ? 2 : stepStage;

  function startVoiceInput() {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceStatus("Trình duyệt hiện tại không hỗ trợ nhận giọng nói trực tiếp — hãy gõ câu hỏi bên dưới.");
      return;
    }

    const rec = new Ctor();
    rec.lang = "vi-VN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    setVoiceStatus("🎙 Đang nghe tiếng Việt (vi-VN)... Hãy nói mã lỗi hoặc yêu cầu canh chỉnh.");

    rec.onresult = (ev) => {
      const text = ev.results[0]?.[0]?.transcript ?? "";
      if (text) {
        setQuestion(text);
        if (text.toLowerCase().includes("xuất luôn")) {
          setXuatLuon(true);
        }
      }
      setVoiceStatus(text ? `Đã nhận giọng nói: "${text}"` : null);
    };
    rec.onerror = () => {
      setListening(false);
      setVoiceStatus("Không thu được âm thanh micro — kiểm tra quyền cấp phép micro.");
    };
    rec.onend = () => {
      setListening(false);
    };
    rec.start();
  }

  async function handleAskCopilot(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setAsking(true);
    const nextHistory: ChatTurn[] = [...history, { role: "user", content: q }];
    setHistory(nextHistory);
    setQuestion("");

    const res = await askCopilot({
      question: q,
      history: history.slice(-10),
      context: { modelCode, hmiSystem: proposal.hmiSystem },
    });
    setAsking(false);

    if (isApiError(res)) {
      setHistory([...nextHistory, { role: "assistant", content: `Thông báo: ${res.message}` }]);
      return;
    }

    setHistory([...nextHistory, { role: "assistant", content: res.answer }]);
    if (voiceReadout) {
      speakVietnamese(res.answer);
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
        hint: { modelCode, hmiSystem: proposal.hmiSystem },
      });
      if (isApiError(res)) {
        setVisionError(res.message);
      } else {
        setVisionResult(res);
      }
    } finally {
      setVisionLoading(false);
    }
  }

  async function runPresetQuickCheck() {
    setVisionLoading(true);
    setVisionError(null);
    // Minimal 1x1 PNG base64 to trigger Vision Guide (or offline rule-engine preset check)
    const tinyPng =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const res = await analyzeImage({
      imageBase64: tinyPng,
      mediaType: "image/png",
      task: visionPreset.task,
      hint: { modelCode, hmiSystem: proposal.hmiSystem },
    });
    setVisionLoading(false);
    if (isApiError(res)) setVisionError(res.message);
    else setVisionResult(res);
  }

  return (
    <div className="space-y-6">
      {/* Sub-Nav */}
      <div className="hp-panel p-2 flex flex-wrap gap-2">
        <span className="hp-touch flex flex-1 items-center justify-center rounded-md bg-[#0b4ea2] px-3 py-2 text-sm font-bold text-white">
          AI Kỹ sư 2 Bước · Vision · Giọng nói
        </span>
        <Link
          href={`/hieu-chinh?model=${encodeURIComponent(modelCode)}`}
          className="hp-touch flex flex-1 items-center justify-center rounded-md bg-[var(--hp-subpanel)] px-3 py-2 text-sm font-bold hover:border-[#0b4ea2]"
        >
          Bảng thông số Dual-HMI &amp; 40 ô Cđ bộ nhớ →
        </Link>
      </div>

      {/* Header */}
      <div className="border-b border-[var(--hp-border)] pb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">AI Kỹ sư Hợp Phát (Copilot &amp; Vision)</h1>
          <p className="mt-1 text-base text-[var(--hp-muted)]">
            Quy trình hiệu chỉnh 2 bước nghiêm ngặt (lệnh tắt &ldquo;Xuất luôn&rdquo;), chẩn đoán ảnh và điều khiển giọng nói rảnh tay.
          </p>
        </div>

        <button
          type="button"
          id="btn-toggle-tts"
          onClick={() => setVoiceReadout((v) => !v)}
          className={`hp-touch rounded-md border px-3.5 py-2 text-sm font-bold ${
            voiceReadout
              ? "border-[#10b981] bg-[#10b981]/15 text-[#047857] dark:text-[#34d399]"
              : "border-[var(--hp-border-strong)] bg-[var(--hp-panel)]"
          }`}
        >
          {voiceReadout ? "🔊 Đọc giọng nói vi-VN: BẬT" : "🔈 Đọc giọng nói vi-VN: TẮT"}
        </button>
      </div>

      {/* UNIVERSAL MULTI-PROVIDER AI API CONNECTOR (BYOK) */}
      <AiProviderSettingsPanel />

      {/* STRICT 2-STEP CALIBRATION WIZARD */}
      <section aria-labelledby="strict-2step-heading" className="hp-panel p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hp-border)] pb-3">
          <div>
            <h2 id="strict-2step-heading" className="text-xl font-bold">
              Wizard Hiệu chỉnh 2 Bước (Chuẩn nút bấm HMI Tiếng Việt)
            </h2>
            <p className="text-sm text-[var(--hp-muted)]">
              Bước 1: Đề xuất Nước bắn &amp; Kênh màu (Xanh lam / Trắng) → Bước 2: 5 bước thao tác nút HMI thực tế.
            </p>
          </div>

          <label className="hp-touch flex items-center gap-2.5 rounded-md border-2 border-[#f59e0b] bg-[#f59e0b]/15 px-3.5 py-2 text-sm font-bold text-[#92400e] dark:text-[#fcd34d] cursor-pointer">
            <input
              id="toggle-xuat-luon"
              type="checkbox"
              checked={xuatLuon}
              onChange={(e) => {
                setXuatLuon(e.target.checked);
                if (e.target.checked) setStepStage(2);
              }}
              className="h-5 w-5 accent-[#d97706]"
            />
            <span>⚡ Chế độ &ldquo;Xuất luôn&rdquo; (Vào thẳng Bước 2)</span>
          </label>
        </div>

        {/* Inputs */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label htmlFor="ai-model-code" className="mb-1 block text-sm font-bold">
              Mã máy hiện trường:
            </label>
            <input
              id="ai-model-code"
              type="text"
              value={modelCode}
              onChange={(e) => setModelCode(e.target.value)}
              placeholder="VD: BS1200DY-FX, RC6, NY3"
              className="hp-touch hp-mono w-full rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-base font-bold"
            />
          </div>

          <div>
            <label htmlFor="ai-keep-product" className="mb-1 block text-sm font-bold">
              Thành phẩm cần giữ:
            </label>
            <input
              id="ai-keep-product"
              type="text"
              value={keepProduct}
              onChange={(e) => setKeepProduct(e.target.value)}
              className="hp-touch w-full rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-base"
            />
          </div>

          <div>
            <label htmlFor="ai-reject-defect" className="mb-1 block text-sm font-bold">
              Phế phẩm cần loại:
            </label>
            <input
              id="ai-reject-defect"
              type="text"
              value={rejectDefect}
              onChange={(e) => setRejectDefect(e.target.value)}
              className="hp-touch w-full rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-base"
            />
          </div>
        </div>

        <label className="hp-touch hp-subpanel flex items-center gap-3 p-3 text-sm font-semibold cursor-pointer">
          <input
            id="chk-sort-by-size"
            type="checkbox"
            checked={sortBySize}
            onChange={(e) => setSortBySize(e.target.checked)}
            className="h-5 w-5 accent-[#0b4ea2]"
          />
          <span>
            Có yêu cầu tách theo <strong>kích cỡ / hạt bể mảnh</strong> (bắt buộc kích hoạt kênh <strong>Xanh lam</strong>)
          </span>
        </label>

        {/* Step Indicator */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            id="btn-step1-tab"
            onClick={() => {
              setXuatLuon(false);
              setStepStage(1);
            }}
            className={`hp-touch rounded-md border px-3 py-2 text-sm font-bold ${
              effectiveStep === 1
                ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
            }`}
          >
            Bước 1: Đề xuất &amp; 3 Câu hỏi xác nhận
          </button>
          <button
            type="button"
            id="btn-step2-tab"
            onClick={() => setStepStage(2)}
            className={`hp-touch rounded-md border px-3 py-2 text-sm font-bold ${
              effectiveStep === 2
                ? "border-[#10b981] bg-[#047857] text-white"
                : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
            }`}
          >
            Bước 2: Hướng dẫn 5 bước nút bấm HMI
          </button>
        </div>

        {effectiveStep === 1 ? (
          <div className="hp-subpanel p-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3">
                <span className="block text-xs font-bold text-[var(--hp-muted)]">Đề xuất Nước bắn:</span>
                <strong className="mt-1 block text-base">{proposal.nuocBan}</strong>
              </div>
              <div className="rounded-md border-2 border-[#0b4ea2] bg-[#0b4ea2]/10 p-3">
                <span className="block text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">Kênh ánh sáng / màu chủ đạo:</span>
                <strong className="mt-1 block text-base">{proposal.colorChannel}</strong>
                <span className="mt-1 block text-xs text-[var(--hp-ink-secondary)]">{proposal.colorChannelReason}</span>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold">Xác nhận nhanh 3 điều kiện hiện trường trước khi xuất lệnh HMI:</h3>
              {proposal.confirmQuestions.map((q) => {
                const chosen = answers[q.id] ?? q.defaultAnswer;
                return (
                  <div key={q.id} className="rounded-md border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3 space-y-2">
                    <p className="text-sm font-bold">{q.question}</p>
                    <div className="flex flex-wrap gap-2">
                      {q.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          className={`hp-touch rounded-md border px-3 py-1.5 text-xs font-bold ${
                            chosen === opt
                              ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                              : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              id="btn-confirm-to-step2"
              onClick={() => setStepStage(2)}
              className="hp-touch w-full rounded-md bg-[#0b4ea2] px-5 py-3 text-base font-bold text-white hover:bg-[#083a7a] sm:w-auto"
            >
              Xác nhận &amp; Mở hướng dẫn 5 bước HMI →
            </button>
          </div>
        ) : (
          <div id="step2-hmi-guide-box" className="hp-subpanel p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#10b981]">
                ✓ Quy trình 5 bước thao tác trực tiếp trên màn hình HMI ({guide.hmiSystem === "linux" ? "Linux AMD NY3" : "Windows RC/BS/BF"}):
              </span>
              <button
                type="button"
                onClick={() =>
                  speakVietnamese(
                    guide.steps.map((s) => `Bước ${s.stepNo}: ${s.buttonPath.join(", ")}. ${s.parameterSummary}.`).join(" "),
                  )
                }
                className="hp-touch rounded-md border border-[#0b4ea2] px-3 py-1.5 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
              >
                🔊 Nghe đọc 5 bước HMI
              </button>
            </div>

            <ol className="space-y-3">
              {guide.steps.map((step) => (
                <li key={step.stepNo} className="rounded-md border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="hp-num inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0b4ea2] text-xs font-bold text-white">
                      {step.stepNo}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {step.buttonPath.map((btn, i) => (
                        <span key={btn} className="inline-flex items-center gap-1.5">
                          {i > 0 ? <span className="text-xs text-[var(--hp-muted)]">→</span> : null}
                          <code className="rounded border border-[#0b4ea2] bg-[#0b4ea2]/10 px-2 py-0.5 font-sans text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                            {btn}
                          </code>
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className="text-sm font-bold">{step.parameterSummary}</p>
                  <p className="text-sm text-[var(--hp-ink-secondary)]">{step.detail}</p>
                </li>
              ))}
            </ol>

            {guide.safetyNotes.length > 0 ? (
              <ul className="space-y-1.5">
                {guide.safetyNotes.map((n, i) => (
                  <li
                    key={i}
                    className="rounded border border-[#f59e0b] bg-[#f59e0b]/15 px-3 py-2 text-xs font-semibold text-[#92400e] dark:text-[#fcd34d]"
                  >
                    ▲ {n}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </section>

      {/* AI COPILOT CHAT + HANDS-FREE VOICE + VISION */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Copilot Chat + Voice */}
        <section aria-labelledby="copilot-chat-heading" className="hp-panel p-4 sm:p-5 space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 id="copilot-chat-heading" className="text-lg font-bold">
              Hỏi đáp AI Kỹ sư &amp; Giọng nói rảnh tay (vi-VN)
            </h2>
            <button
              type="button"
              id="btn-voice-mic"
              onClick={startVoiceInput}
              className={`hp-touch rounded-md border px-3.5 py-2 text-xs font-bold ${
                listening
                  ? "border-[#ef4444] bg-[#ef4444] text-white"
                  : "border-[#0b4ea2] bg-[#0b4ea2]/10 text-[#0b4ea2] dark:text-[#60a5fa]"
              }`}
            >
              {listening ? "🎙 Đang thu..." : "🎙 Nói câu hỏi"}
            </button>
          </div>

          {voiceStatus ? (
            <p className="rounded border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2 text-xs font-medium">
              {voiceStatus}
            </p>
          ) : null}

          <div className="hp-subpanel max-h-80 overflow-y-auto p-3 space-y-3">
            {history.length === 0 ? (
              <div className="space-y-2 text-sm text-[var(--hp-muted)]">
                <p>Hỏi trực tiếp mã lỗi hoặc cách chỉnh thông số (hoạt động cả khi Offline qua Engine nội bộ):</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    "Biến tần băng tải báo Err04 xử lý thế nào?",
                    "Cách canh Sóng nền 64–192 và biên Pixel RC6?",
                    "Cách lấy mật khẩu VNC Htrợ từ xa?",
                  ].map((sampleQ) => (
                    <button
                      key={sampleQ}
                      type="button"
                      onClick={() => setQuestion(sampleQ)}
                      className="hp-touch rounded border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 py-1.5 text-left text-xs font-semibold hover:border-[#0b4ea2]"
                    >
                      {sampleQ}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              history.map((turn, idx) => (
                <div
                  key={idx}
                  className={`rounded-md p-3 text-sm whitespace-pre-wrap ${
                    turn.role === "user"
                      ? "bg-[#0b4ea2] text-white font-semibold"
                      : "border border-[var(--hp-border)] bg-[var(--hp-panel)]"
                  }`}
                >
                  {turn.content}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAskCopilot} className="flex gap-2">
            <input
              id="copilot-question-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Nhập câu hỏi kỹ thuật (VD: Err14, sóng thấp, bắn sót hạt sâu...)"
              className="hp-touch flex-1 rounded-md border border-[var(--hp-border-strong)] px-3 py-2 text-base"
            />
            <button
              type="submit"
              id="btn-send-copilot"
              disabled={asking}
              className="hp-touch shrink-0 rounded-md bg-[#0b4ea2] px-4 py-2 text-sm font-bold text-white hover:bg-[#083a7a]"
            >
              {asking ? "Đang phân tích…" : "Hỏi AI"}
            </button>
          </form>
        </section>

        {/* Right: AI Vision Diagnostics (3 Presets) */}
        <section aria-labelledby="vision-diag-heading" className="hp-panel p-4 sm:p-5 space-y-4 lg:col-span-5">
          <h2 id="vision-diag-heading" className="text-lg font-bold">
            Chẩn đoán hình ảnh AI Vision (3 Chế độ)
          </h2>

          <div className="grid grid-cols-1 gap-2">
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
                  className={`hp-touch rounded-md border px-3 py-2 text-left text-sm font-bold ${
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

          <div className="flex flex-col gap-2">
            <label className="hp-touch flex cursor-pointer items-center justify-center rounded-md bg-[#0b4ea2] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#083a7a]">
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
              className="hp-touch rounded-md border border-[var(--hp-border-strong)] px-3.5 py-2 text-xs font-bold"
            >
              {visionLoading ? "Đang chẩn đoán…" : "Chạy bộ đối chiếu chuẩn cho chế độ đang chọn"}
            </button>
          </div>

          {visionError ? (
            <div className="rounded border border-[#ef4444] bg-[#ef4444]/10 p-3 text-sm font-semibold text-[#b91c1c]">
              {visionError}
            </div>
          ) : null}

          {visionResult ? (
            <div className="hp-subpanel p-3.5 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <strong className="font-bold">{visionResult.analysis.screenTitle ?? "Kết quả phân tích"}</strong>
                <span className="rounded bg-[#10b981]/15 px-2 py-0.5 text-[11px] font-bold text-[#047857] dark:text-[#34d399]">
                  {visionResult.model.includes("local") ? "Offline Guide" : "AI Vision"}
                </span>
              </div>
              <p className="text-[var(--hp-ink-secondary)]">{visionResult.analysis.summary}</p>
              {visionResult.enrichment.inverterFaults.map((f) => (
                <div key={f.code} className="rounded border border-[#f59e0b] bg-[#f59e0b]/15 p-2 text-xs font-semibold">
                  <strong>{f.code}:</strong> {f.name} — {f.checks.join("; ")}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export default function AiCopilotPage() {
  return (
    <Suspense fallback={<div className="hp-panel p-6 text-base">Đang tải AI Kỹ sư…</div>}>
      <AiCopilotWorkbench />
    </Suspense>
  );
}
