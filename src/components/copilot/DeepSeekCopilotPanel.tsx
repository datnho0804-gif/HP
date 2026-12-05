"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { MACHINES } from "@/data";
import type { CopilotCitation, CopilotMessage, LearnedCase, LearnedCaseDraft, LocalKbDocument, MachineSubsystem, ThinkingEffort } from "@/types/contracts";
import { resolveEffectiveAiConfig } from "@/lib/ai/providers";
import { hasActiveUserAiConfig, loadUserAiConfig, subscribeUserAiConfig } from "@/lib/ai/user-config";
import { extractLearnedCaseFromTurn, runCopilotTurn } from "@/lib/copilot-api-client";
import {
  addLearnedCase,
  deleteLearnedCase,
  exportLearnedCasesJson,
  importLearnedCasesJson,
  isPoisonedLearnedCaseText,
  listLearnedCases,
  purgePoisonedLearnedCases,
} from "@/lib/learned-cases-db";
import { prepareVisionImage } from "@/lib/image";
import { saveTextFile } from "@/lib/save-text-file";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { DeepSeekKnowledgeImporter } from "@/components/ai/DeepSeekKnowledgeModule";
import { getDb } from "@/lib/db";
import { knowledgeChunksToKbDocs } from "@/lib/local-rag";

const SUBSYSTEM_LABELS: Record<MachineSubsystem, string> = {
  optical: "Quang học / Camera / Đèn",
  vfd: "Biến tần / Băng tải",
  pneumatic: "Khí nén / Súng hơi",
  hmi: "Màn hình HMI / Phần mềm",
  electrical: "Tủ điện / Nguồn / Relay",
  mechanical: "Cơ khí / Bộ rung / Máng",
  other: "Khác",
};

const EXTRA_MODELS = ["Inovance VFD", "X-Ray FX/IX", "LZB-120-M3"];

const SAMPLE_PROMPTS = [
  "Biến tần băng tải báo Err04 khi chạy ổn định, xử lý thế nào?",
  "Hiệu chỉnh tách hạt dầu giữ hạt LP trên máy đang chọn",
  "Sóng nền camera số 3 chỉ còn 40, nên chỉnh gì?",
];

const CITATION_STYLE: Record<CopilotCitation["type"], { label: string; cls: string }> = {
  learned_case: { label: "Đã học", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200" },
  local_kb: { label: "Nội bộ", cls: "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200" },
  web: { label: "Web", cls: "border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200" },
};

interface Props {
  /** Tài liệu Kho tri thức trên máy (knowledgeChunks) để RAG tìm gộp với tri thức lõi */
  extraKbDocs?: LocalKbDocument[];
  modelCode?: string;
  onModelChange?: (code: string) => void;
}

function newMsgId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Hiển thị markdown tối giản an toàn (không innerHTML): **đậm**, *nghiêng*, `mã`, tiêu đề #, trích dẫn >, gạch đầu dòng, đánh số. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|_\([^)]*\)_|\*[^*\n]+\*)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(part)) return <code key={i} className="rounded bg-[var(--hp-blue-soft)] px-1 font-mono text-[0.92em]">{part.slice(1, -1)}</code>;
    if (/^_\(.*\)_$/.test(part)) return <em key={i} className="text-[var(--hp-muted)]">{part.slice(1, -1)}</em>;
    if (/^\*[^*\n]+\*$/.test(part)) return <em key={i} className="text-[var(--hp-ink-secondary)]">{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function RichText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[15px] leading-relaxed sm:text-base">
      {lines.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <div key={i} className="h-1" aria-hidden />;
        const h = /^(#{1,4})\s+(.*)$/.exec(line);
        if (h) return <p key={i} className="pt-1 font-bold">{inline(h[2] ?? "")}</p>;
        const quote = /^\s*>\s+(.*)$/.exec(line);
        if (quote) {
          return (
            <p key={i} className="rounded-lg border-l-2 border-[var(--hp-blue)] bg-[var(--hp-subpanel)] px-2.5 py-1.5 text-sm">
              {inline(quote[1] ?? "")}
            </p>
          );
        }
        const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
        if (bullet) return <p key={i} className="flex gap-2 pl-1"><span aria-hidden>•</span><span>{inline(bullet[1] ?? "")}</span></p>;
        const num = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
        if (num) return <p key={i} className="flex gap-2 pl-1"><span className="hp-num font-semibold">{num[1]}.</span><span>{inline(num[2] ?? "")}</span></p>;
        return <p key={i}>{inline(line)}</p>;
      })}
    </div>
  );
}

function CitationChip({ cit }: { cit: CopilotCitation }) {
  const s = CITATION_STYLE[cit.type];
  const body = (
    <>
      <span className="font-bold">[{s.label}]</span>
      <span className="max-w-[220px] truncate">{cit.title}</span>
    </>
  );
  return cit.url ? (
    <a href={cit.url} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs underline-offset-2 hover:underline ${s.cls}`}>
      {body}
    </a>
  ) : (
    <span title={cit.snippet} className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-xs ${s.cls}`}>
      {body}
    </span>
  );
}

/** AI Agent DeepSeek V4.1-Flash (hỗ trợ mọi hãng BYOK + Hopphat AI Agent offline): suy luận sâu + tìm web + Sổ tay tự học. */
export function DeepSeekCopilotPanel({ extraKbDocs, modelCode, onModelChange }: Props) {
  const [tab, setTab] = useState<"chat" | "casebook">("chat");
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState("");
  const [localModel, setLocalModel] = useState(modelCode ?? "Chung");
  const [effort, setEffort] = useState<ThinkingEffort>("high");
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [toolStatus, setToolStatus] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [caseFilter, setCaseFilter] = useState("");
  const [draft, setDraft] = useState<LearnedCaseDraft | null>(null);
  const [tagsText, setTagsText] = useState("");
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [activeByokLabel, setActiveByokLabel] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const model = modelCode ?? localModel;
  const setModel = (code: string) => (onModelChange ? onModelChange(code) : setLocalModel(code));
  const modelHint = model === "Chung" ? undefined : model;

  const cases = useLiveQuery(() => listLearnedCases().catch(() => [] as LearnedCase[]), []) ?? [];

  // Tự động dọn các ca lỗi/thông báo Chế độ Offline từng bị lưu nhầm vào Sổ tay tự học
  useEffect(() => {
    void purgePoisonedLearnedCases();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncByok = () => {
      const cfg = loadUserAiConfig();
      if (hasActiveUserAiConfig(cfg)) {
        const eff = resolveEffectiveAiConfig(cfg);
        setActiveByokLabel(`${eff.preset.label} (${eff.model})`);
      } else {
        setActiveByokLabel(null);
      }
    };
    syncByok();
    return subscribeUserAiConfig(syncByok);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (isStreaming) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, isStreaming]);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    try {
      const prepared = await prepareVisionImage(file, { maxSide: 1280, quality: 0.8 });
      setPendingImage(`data:${prepared.mediaType};base64,${prepared.imageBase64}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Không đọc được ảnh đã chọn.");
    }
  }

  async function send(text?: string) {
    const trimmed = (text ?? input).trim();
    if ((!trimmed && !pendingImage) || isStreaming) return;
    setErrorBanner(null);
    const userMsg: CopilotMessage = {
      id: newMsgId("u"),
      role: "user",
      content: trimmed || "Phân tích hình ảnh hiện trường đính kèm.",
      ...(pendingImage ? { imageBase64: pendingImage } : {}),
      createdAt: new Date().toISOString(),
    };
    const assistantId = newMsgId("a");
    const history = [...messages, userMsg];
    setMessages([...history, { id: assistantId, role: "assistant", content: "", reasoningContent: "", citations: [], createdAt: new Date().toISOString() }]);
    setInput("");
    setPendingImage(null);
    setIsStreaming(true);
    setToolStatus("Đang đối chiếu tài liệu nội bộ & suy luận…");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patch = (fn: (m: CopilotMessage) => CopilotMessage) => setMessages((prev) => prev.map((m) => (m.id === assistantId ? fn(m) : m)));

    try {
      await runCopilotTurn(
        { messages: history, effort, enableWebSearch, modelCodeHint: modelHint, extraKbDocs, signal: ctrl.signal },
        {
          onThinking: (d) => patch((m) => ({ ...m, reasoningContent: (m.reasoningContent ?? "") + d })),
          onToolStatus: (label) => setToolStatus(label),
          onText: (d) => {
            setToolStatus(null);
            patch((m) => ({ ...m, content: m.content + d }));
          },
          onDone: ({ citations, serverToolCalls, isOfflineFallback }) =>
            patch((m) => ({ ...m, citations, ...(serverToolCalls ? { serverToolCalls } : {}), isOfflineFallback })),
          onError: (msg) => {
            setErrorBanner(msg);
            setMessages((prev) =>
              prev.filter((m) => !(m.id === assistantId && !m.content.trim() && !(m.reasoningContent ?? "").trim())),
            );
          },
        },
      );
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setToolStatus(null);
      setIsStreaming(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function openSaveCase(idx: number) {
    const a = messages[idx];
    if (!a) return;
    const q = [...messages.slice(0, idx)].reverse().find((m) => m.role === "user");
    setExtractingId(a.id);
    try {
      const d = await extractLearnedCaseFromTurn({ question: q?.content ?? "", answer: a.content, modelCodeHint: modelHint });
      setDraft(d);
      setTagsText(d.tags.join(", "));
    } finally {
      setExtractingId(null);
    }
  }

  async function confirmSaveCase() {
    if (!draft || !draft.symptom.trim() || !draft.verifiedFix.trim()) return;
    if (isPoisonedLearnedCaseText(draft.verifiedFix)) {
      setErrorBanner("Không lưu thông báo Chế độ Offline / lỗi kết nối — hãy nhập cách xử lý kỹ thuật thực tế.");
      return;
    }
    try {
      await addLearnedCase({ ...draft, tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean) });
      setDraft(null);
      setToast("Đã lưu ca vào Sổ tay tự học — AI sẽ ưu tiên kinh nghiệm này lần sau.");
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Không thể lưu ca vào Sổ tay tự học.");
    }
  }

  async function exportCases() {
    setErrorBanner(null);
    try {
      const saved = await saveTextFile(`hopphat-so-tay-tu-hoc-${new Date().toISOString().slice(0, 10)}.json`, await exportLearnedCasesJson());
      setToast(`Đã lưu Sổ tay vào ${saved.displayPath}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Không thể xuất tệp Sổ tay tự học.");
    }
  }

  async function importCases(file: File | undefined) {
    if (!file) return;
    try {
      const n = await importLearnedCasesJson(await file.text());
      setToast(`Đã nhập ${n} ca hiện trường.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Lỗi nhập tệp JSON.");
    }
  }

  async function removeCase(c: LearnedCase) {
    if (!window.confirm(`Xoá ca "${c.symptom.slice(0, 60)}"?`)) return;
    await deleteLearnedCase(c.id);
    setToast("Đã xoá ca.");
  }

  const q = caseFilter.trim().toLowerCase();
  const filteredCases = q
    ? cases.filter((c) => [c.modelCode, c.symptom, c.rootCause, c.verifiedFix, ...c.tags].some((s) => s.toLowerCase().includes(q)))
    : cases;
  const modelOptions = ["Chung", ...MACHINES.map((m) => m.code), ...EXTRA_MODELS];

  return (
    <section aria-labelledby="deepseek-title" className="hp-panel space-y-3 p-3.5 sm:space-y-4 sm:p-6">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="hp-kicker">DeepSeek &amp; Đa hãng AI</div>
            {activeByokLabel ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {activeByokLabel}
              </span>
            ) : (
              <Link
                href="/ai-copilot?tab=vision"
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 underline-offset-2 hover:underline dark:text-amber-200"
              >
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Offline nội bộ · Gắn API Key →
              </Link>
            )}
          </div>
          <h2 id="deepseek-title" className="text-base font-bold sm:text-lg">
            AI Agent suy luận sâu &amp; tìm web
          </h2>
          <p className="hidden max-w-2xl text-sm text-[var(--hp-muted)] sm:block">
            Hỗ trợ DeepSeek V4.1-Flash hoặc bất kỳ API Key nào (Gemini, OpenAI, Claude, OpenRouter…) đã gắn ở tab Vision &amp; API; khi mất mạng tự trả lời chuẩn bằng Hopphat AI Agent &amp; Sổ tay tự học.
          </p>
        </div>
        <SegmentedNav
          ariaLabel="Chế độ DeepSeek Agent"
          className="sm:min-w-[300px]"
          items={[
            { id: "chat", label: "Hỏi đáp AI" },
            { id: "casebook", label: `Sổ tay tự học (${cases.length})`, shortLabel: `Sổ tay (${cases.length})` },
          ] as const}
          activeId={tab}
          onSelect={setTab}
          idPrefix="btn-ds-tab"
        />
      </div>

      {toast ? (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
          {toast}
        </div>
      ) : null}
      {errorBanner ? (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-red-400/50 bg-red-500/10 px-3.5 py-2.5 text-sm font-semibold text-red-800 dark:text-red-200">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)} className="inline-flex min-h-[44px] shrink-0 items-center px-3 text-xs underline">
            Đóng
          </button>
        </div>
      ) : null}

      {tab === "chat" ? (
        <>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
            <label className="sr-only" htmlFor="ds-model">
              Máy đang xử lý
            </label>
            <select id="ds-model" value={model} onChange={(e) => setModel(e.target.value)} className="hp-input text-sm">
              {!modelOptions.includes(model) ? <option value={model}>Máy: {model}</option> : null}
              {modelOptions.map((m) => (
                <option key={m} value={m}>
                  Máy: {m}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 sm:contents">
              <button type="button" aria-pressed={enableWebSearch} onClick={() => setEnableWebSearch((v) => !v)} className="hp-chip justify-center px-3 text-xs sm:text-[13.5px]">
                {enableWebSearch ? "🌐 Tìm web: Bật" : "Tìm web: Tắt"}
              </button>
              <div className="hp-segment" role="radiogroup" aria-label="Mức suy luận">
                {(
                  [
                    { id: "high", label: "Suy luận cao", short: "Cao" },
                    { id: "max", label: "Tối đa", short: "Tối đa" },
                  ] as const
                ).map((o) => (
                  <button key={o.id} type="button" role="radio" aria-checked={effort === o.id} onClick={() => setEffort(o.id)} className="hp-segment-item">
                    <span className="sm:hidden">{o.short}</span>
                    <span className="hidden sm:inline">{o.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="max-h-[64vh] min-h-[240px] space-y-3 overflow-y-auto rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 sm:p-4" aria-live="polite">
            {messages.length === 0 ? (
              <div className="space-y-3 py-5 text-center">
                <p className="text-sm text-[var(--hp-muted)]">Nhập triệu chứng, mã lỗi biến tần, loại hạt cần tách hoặc đính kèm ảnh HMI.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {SAMPLE_PROMPTS.map((p) => (
                    <button key={p} type="button" onClick={() => void send(p)} className="hp-chip text-left">
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((msg, idx) => {
              const isLast = idx === messages.length - 1;
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="ml-6 space-y-2 rounded-2xl px-3.5 py-2.5 text-white [background-image:var(--hp-gradient-brand)] sm:ml-16">
                    {msg.imageBase64 ? <img src={msg.imageBase64} alt="Ảnh hiện trường đã gửi" className="max-h-48 rounded-lg object-contain" /> : null}
                    <p className="whitespace-pre-wrap text-[15px] sm:text-base">{msg.content}</p>
                  </div>
                );
              }
              const canSaveCase =
                Boolean(msg.content) &&
                !(isStreaming && isLast) &&
                !isPoisonedLearnedCaseText(msg.content) &&
                !msg.content.includes("Chưa có mục khớp trực tiếp trong bộ quy tắc offline");
              return (
                <article key={msg.id} className="mr-1 space-y-2.5 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3.5 py-3 sm:mr-10">
                  {msg.isOfflineFallback ? (
                    <span className="inline-block rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:text-amber-200">Hopphat AI Agent (Offline trên máy)</span>
                  ) : null}
                  {msg.reasoningContent ? (
                    <details className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2 text-sm">
                      <summary className="min-h-[32px] cursor-pointer font-semibold text-[var(--hp-ink-secondary)]">
                        {isStreaming && isLast && !msg.content ? "AI đang suy luận…" : "Xem quá trình suy luận"}
                      </summary>
                      <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-[var(--hp-muted)]">{msg.reasoningContent}</pre>
                    </details>
                  ) : null}
                  {msg.content ? <RichText text={msg.content} /> : isStreaming && isLast ? <p className="text-sm text-[var(--hp-muted)]">…</p> : null}
                  {msg.citations && msg.citations.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.citations.map((c, i) => (
                        <CitationChip key={`${c.url ?? c.sourceId ?? c.title}-${i}`} cit={c} />
                      ))}
                    </div>
                  ) : null}
                  {canSaveCase ? (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={extractingId !== null}
                        onClick={() => void openSaveCase(idx)}
                        className="min-h-[44px] rounded-xl border border-emerald-500/50 bg-emerald-500/10 px-3.5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200"
                      >
                        {extractingId === msg.id ? "Đang tóm tắt…" : "+ Lưu làm kinh nghiệm cho AI"}
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}

            {toolStatus ? (
              <div role="status" className="flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-900 dark:text-amber-200">
                <span aria-hidden className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-amber-500/40 border-t-amber-600" />
                <span className="min-w-0 break-words">{toolStatus}</span>
              </div>
            ) : null}
            <div ref={endRef} />
          </div>

          <div className="space-y-2">
            {pendingImage ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-2">
                <img src={pendingImage} alt="Ảnh chuẩn bị gửi" className="h-14 w-14 rounded-lg object-cover" />
                <span className="flex-1 text-sm text-[var(--hp-muted)]">Ảnh sẽ gửi kèm câu hỏi (DeepSeek đọc được ảnh)</span>
                <button type="button" onClick={() => setPendingImage(null)} className="hp-btn-ghost px-3 text-sm">
                  Bỏ ảnh
                </button>
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Đính kèm ảnh hiện trường"
                onChange={(e) => {
                  void pickImage(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={isStreaming} className="hp-btn-ghost shrink-0 px-3" aria-label="Đính kèm ảnh">
                📷
              </button>
              <label htmlFor="ds-input" className="sr-only">
                Câu hỏi kỹ thuật
              </label>
              <textarea
                id="ds-input"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder="Nhập triệu chứng lỗi, mã lỗi biến tần, hoặc câu hỏi kỹ thuật…"
                className="hp-input min-h-[52px] flex-1 resize-none py-2.5 text-[15px] sm:text-base"
              />
              {isStreaming ? (
                <button type="button" onClick={stop} className="hp-btn-ghost shrink-0 border-red-400/60 px-4 text-red-700 dark:text-red-300">
                  Dừng
                </button>
              ) : (
                <button type="button" onClick={() => void send()} disabled={!input.trim() && !pendingImage} className="hp-btn-primary shrink-0 px-5">
                  Gửi
                </button>
              )}
            </div>
            {messages.length > 0 && !isStreaming ? (
              <button type="button" onClick={() => setMessages([])} className="inline-flex min-h-[44px] items-center text-sm text-[var(--hp-muted)] underline-offset-2 hover:underline">
                Cuộc hội thoại mới
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="ds-case-filter" className="sr-only">
              Tìm ca
            </label>
            <input
              id="ds-case-filter"
              value={caseFilter}
              onChange={(e) => setCaseFilter(e.target.value)}
              placeholder="Tìm theo model, triệu chứng, từ khoá…"
              className="hp-input flex-1 text-sm"
            />
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button type="button" onClick={() => void exportCases()} disabled={!cases.length} className="hp-btn-ghost px-4 text-sm">
                Xuất JSON
              </button>
              <button type="button" onClick={() => importRef.current?.click()} className="hp-btn-ghost px-4 text-sm">
                Nhập JSON
              </button>
            </div>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Chọn tệp Sổ tay tự học"
              onChange={(e) => {
                void importCases(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <DeepSeekKnowledgeImporter />
          <p className="text-xs text-[var(--hp-muted)]">
            Sổ tay lưu trong DB riêng trên máy này (không nằm trong bản sao lưu JSON chính) — hãy “Xuất JSON” trước khi gỡ / cài lại app. Mỗi ca cũng được chép sang Kho tri thức để AI Kỹ sư dùng chung.
          </p>
          {filteredCases.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-[var(--hp-border-strong)] p-6 text-center text-sm text-[var(--hp-muted)]">
              {cases.length ? "Không có ca khớp từ khoá." : "Chưa có ca nào. Sau khi hỏi đáp xong, bấm “+ Lưu làm kinh nghiệm cho AI” để nạp tri thức mới."}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {filteredCases.map((c) => (
                <li key={c.id} className="space-y-1.5 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                      {c.modelCode} · {SUBSYSTEM_LABELS[c.subsystem]}
                    </span>
                    <button type="button" onClick={() => void removeCase(c)} className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-xs font-semibold text-red-700 hover:bg-red-500/10 dark:text-red-300">
                      Xoá
                    </button>
                  </div>
                  <p className="font-semibold">{c.symptom}</p>
                  {c.rootCause ? (
                    <p className="text-[var(--hp-ink-secondary)]">
                      <strong>Nguyên nhân:</strong> {c.rootCause}
                    </p>
                  ) : null}
                  <p>
                    <strong>Xử lý chuẩn:</strong> {c.verifiedFix}
                  </p>
                  {c.parameters ? (
                    <p className="text-amber-900 dark:text-amber-200">
                      <strong>Thông số:</strong> {c.parameters}
                    </p>
                  ) : null}
                  <p className="hp-num text-xs text-[var(--hp-muted)]">
                    {c.tags.length ? `${c.tags.join(" · ")} · ` : ""}
                    {new Date(c.updatedAt).toLocaleString("vi-VN")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {draft ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center" role="presentation" onClick={() => setDraft(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ds-draft-title"
            onClick={(e) => e.stopPropagation()}
            className="hp-panel max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto p-4 sm:p-5"
          >
            <h3 id="ds-draft-title" className="text-base font-bold">
              Xác nhận lưu kinh nghiệm cho AI
            </h3>
            <p className="text-xs text-[var(--hp-muted)]">AI đã tóm tắt sẵn — kiểm tra, sửa cho đúng thực tế rồi mới lưu. Chỉ lưu cách xử lý đã làm thành công.</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-semibold">
                Model máy
                <input value={draft.modelCode} onChange={(e) => setDraft({ ...draft, modelCode: e.target.value })} className="hp-input mt-1 text-sm" />
              </label>
              <label className="text-xs font-semibold">
                Hệ thống
                <select value={draft.subsystem} onChange={(e) => setDraft({ ...draft, subsystem: e.target.value as MachineSubsystem })} className="hp-input mt-1 text-sm">
                  {(Object.keys(SUBSYSTEM_LABELS) as MachineSubsystem[]).map((k) => (
                    <option key={k} value={k}>
                      {SUBSYSTEM_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {(
              [
                { key: "symptom", label: "Triệu chứng lỗi *", rows: 2 },
                { key: "rootCause", label: "Nguyên nhân gốc", rows: 2 },
                { key: "verifiedFix", label: "Cách xử lý đã xác minh thành công *", rows: 3 },
              ] as const
            ).map((f) => (
              <label key={f.key} className="block text-xs font-semibold">
                {f.label}
                <textarea rows={f.rows} value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} className="hp-input mt-1 py-2 text-sm" />
              </label>
            ))}
            <label className="block text-xs font-semibold">
              Thông số đã chỉnh (nếu có)
              <input value={draft.parameters ?? ""} onChange={(e) => setDraft({ ...draft, parameters: e.target.value })} className="hp-input mt-1 text-sm" />
            </label>
            <label className="block text-xs font-semibold">
              Từ khoá (cách nhau bằng dấu phẩy)
              <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} className="hp-input mt-1 text-sm" />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setDraft(null)} className="hp-btn-ghost px-4">
                Huỷ
              </button>
              <button type="button" onClick={() => void confirmSaveCase()} disabled={!draft.symptom.trim() || !draft.verifiedFix.trim()} className="hp-btn-primary px-5">
                Lưu cho AI học
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** Gắn sẵn Kho tri thức trên máy (knowledgeChunks) vào `extraKbDocs` để RAG tìm gộp tài liệu cũ + ca tự học mới. */
export function DeepSeekCopilotWithLocalKb(props: Omit<Props, "extraKbDocs">) {
  const kb = useLiveQuery(async () => knowledgeChunksToKbDocs(await getDb().knowledgeChunks.toArray()), []);
  return <DeepSeekCopilotPanel {...props} extraKbDocs={kb ?? []} />;
}
