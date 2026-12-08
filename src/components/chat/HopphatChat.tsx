"use client";

/**
 * Khung chat "Hỏi đáp" kiểu trợ lý hội thoại hiện đại: lịch sử nhiều cuộc trò chuyện, đính kèm ảnh / video / tệp,
 * suy luận hiển thị trực tiếp, tìm web có trích nguồn, dừng / tạo lại / sửa câu hỏi, đọc to, nhập giọng nói.
 * Không mạng hoặc chưa gắn API Key ⇒ Hopphat AI Agent nội bộ trả lời (offline-first).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import type { ChatAttachment, CopilotCitation, ThinkingEffort } from "@/types/contracts";
import { MarkdownText } from "@/components/ui/MarkdownText";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import { AnswerFeedback } from "@/components/ai/CopilotLearning";
import { AgentActionCardList } from "@/components/chat/AgentActionCard";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { runCopilotTurn } from "@/lib/copilot-api-client";
import { runLocalAgentTurn } from "@/lib/ai/local-agent-turn";
import { agentKernel, executeAgentToolCall, hasActionableIntent } from "@/lib/ai/agent-kernel";
import { extractMentionedModels } from "@/lib/ai/hopphat-agent";
import { hasActiveUserAiConfig, loadUserAiConfig, subscribeUserAiConfig } from "@/lib/ai/user-config";
import { resolveEffectiveAiConfig } from "@/lib/ai/providers";
import {
  CHAT_ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS_PER_MESSAGE,
  classifyAttachment,
  formatBytes,
  prepareChatAttachment,
} from "@/lib/chat-attachments";
import { IMAGE_INPUT_ACCEPT } from "@/lib/image-decode";
import {
  type AgentActionCardState,
  type ChatConversation,
  type ChatUiMessage,
  deleteConversation,
  deriveChatTitle,
  getChatDb,
  listConversations,
  newChatId,
  renameConversation,
  saveConversation,
  setConversationPinned,
} from "@/lib/chat-history-db";
import { DEFAULT_TECHNICIAN_NAME } from "@/lib/db";
import { detectVoiceBackend, startVoiceInput, type VoiceBackend, type VoiceSession } from "@/lib/voice-input";

type ChatMode = "web" | "deep" | "local";

const MODE_META: Record<ChatMode, { label: string; desc: string }> = {
  web: { label: "Tra cứu web", desc: "AI tìm trên web & trích nguồn · không dùng bộ nhớ app" },
  deep: { label: "Chuyên sâu", desc: "Tra cứu web + suy luận dài cho sự cố khó, nhiều bước" },
  local: { label: "Nội bộ (offline)", desc: "Hopphat AI Agent trả lời từ bộ nhớ app · không cần mạng" },
};

const SUGGESTIONS: { title: string; prompt: string }[] = [
  { title: "Đặt lịch bảo dưỡng", prompt: "Tạo lịch bảo dưỡng máy P-LQL5 xưởng Minh Hưng ngày 15/12" },
  { title: "Lập phiếu Base 2.0", prompt: "Lập phiếu khắc phục sự cố máy RC7 áp khí 0.35 MPa lỗi sót lụa" },
  { title: "Xử lý sót phế", prompt: "Máy LMS4 vẫn còn sót hạt sâu 3%, nên chỉnh thông số nào trước?" },
  { title: "Tra mã lỗi biến tần", prompt: "Biến tần băng tải báo Err04 khi chạy ổn định, xử lý thế nào?" },
];

interface PendingAttachment {
  localId: string;
  name: string;
  sizeBytes: number;
  route: ReturnType<typeof classifyAttachment>;
  status: "processing" | "ready" | "error";
  att?: ChatAttachment;
  error?: string;
}

interface Props {
  modelCode: string;
  onModelChange: (code: string) => void;
  modelOptions: string[];
  /** Câu hỏi gửi từ tab khác (Hiệu chuẩn / Vision) — đổi `nonce` để gửi */
  externalPrompt?: { text: string; nonce: number } | null;
  onOpenApiSettings?: () => void;
  /** Tự tìm & nạp tài liệu cho máy đang chọn vào Kho tri thức; trả về thông báo kết quả */
  onDiscoverDocs?: () => Promise<string>;
}

function greetingName(): string {
  const last = DEFAULT_TECHNICIAN_NAME.trim().split(/\s+/).pop() ?? "";
  return last ? `Ks. ${last}` : "bạn";
}

function nowIso(): string {
  return new Date().toISOString();
}

/* ---------- Biểu tượng (SVG nội tuyến, không phụ thuộc thư viện) ---------- */
function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const I = {
  plus: "M12 5v14M5 12h14",
  send: "M5 12h13M13 6l6 6-6 6",
  stop: "M7 7h10v10H7z",
  menu: "M4 6h16M4 12h16M4 18h10",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4",
  newChat: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z",
  copy: "M9 9h10v10H9zM5 15V5h10",
  check: "M5 13l4 4L19 7",
  speaker: "M11 5L6 9H3v6h3l5 4V5zM16 9a4 4 0 010 6M19 6a8 8 0 010 12",
  redo: "M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5",
  image: "M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z",
  video: "M4 6h11v12H4zM15 10l5-3v10l-5-3",
  file: "M7 3h7l5 5v13H7zM14 3v5h5",
  globe: "M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z",
  mic: "M12 4a3 3 0 013 3v5a3 3 0 01-6 0V7a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3",
  x: "M6 6l12 12M18 6L6 18",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  pin: "M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7",
  chevron: "M6 9l6 6 6-6",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4",
};

function AssistantAvatar({ busy }: { busy?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--hp-blue)] text-[13px] font-extrabold text-white shadow-sm ${busy ? "animate-pulse" : ""}`}
    >
      H
    </span>
  );
}

const CIT_LABEL: Record<CopilotCitation["type"], string> = { learned_case: "Đã học", local_kb: "Nội bộ", web: "Web" };

function hostOf(url?: string): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function Citations({ items }: { items: CopilotCitation[] }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const shown = open ? items : items.slice(0, 4);
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">Nguồn ({items.length})</div>
      <div className="flex flex-wrap gap-1.5">
        {shown.map((c, i) =>
          c.url ? (
            <a
              key={`${c.url}-${i}`}
              href={c.url}
              target="_blank"
              rel="noopener noreferrer"
              title={c.title}
              className="inline-flex max-w-[240px] items-center gap-1.5 rounded-full border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--hp-ink-secondary)] hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)]"
            >
              <span className="rounded bg-[var(--hp-blue-soft)] px-1 text-[10px] text-[var(--hp-blue)]">{i + 1}</span>
              <span className="truncate">{hostOf(c.url) || c.title}</span>
            </a>
          ) : (
            <span
              key={`${c.title}-${i}`}
              title={c.snippet ?? c.title}
              className="inline-flex max-w-[240px] items-center gap-1.5 rounded-full border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--hp-ink-secondary)]"
            >
              <span className="text-[10px] text-[var(--hp-muted)]">{CIT_LABEL[c.type]}</span>
              <span className="truncate">{c.title}</span>
            </span>
          ),
        )}
        {items.length > 4 ? (
          <button type="button" onClick={() => setOpen((v) => !v)} className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--hp-blue)] hover:underline">
            {open ? "Thu gọn" : `+${items.length - 4} nguồn`}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function AttachmentView({ a, compact }: { a: ChatAttachment; compact?: boolean }) {
  const thumb = a.images?.[0];
  if ((a.kind === "image" || a.kind === "video") && thumb) {
    return (
      <figure className={`relative overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] ${compact ? "h-16 w-16" : "h-28 w-28 sm:h-32 sm:w-32"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumb} alt={a.name} className="h-full w-full object-cover" />
        {a.kind === "video" ? (
          <figcaption className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            <Icon d={I.video} className="h-3 w-3" />
            <span className="truncate">{(a.summary ?? "").replace(/^Video\s*/, "").split(" · ")[0]}</span>
          </figcaption>
        ) : null}
      </figure>
    );
  }
  return (
    <div className={`flex items-center gap-2.5 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2 ${compact ? "max-w-[220px]" : "max-w-[280px]"}`}>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]">
        <Icon d={I.file} className="h-4.5 w-4.5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-[var(--hp-ink)]">{a.name}</span>
        <span className="block truncate text-[11px] text-[var(--hp-muted)]">
          {a.summary ?? "Tệp"} · {formatBytes(a.sizeBytes)}
        </span>
      </span>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  d,
  active,
  disabled,
}: {
  label: string;
  onClick: () => void;
  d: string;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full text-[var(--hp-muted)] transition hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)] disabled:opacity-40 ${active ? "text-[var(--hp-blue)]" : ""}`}
    >
      <Icon d={d} className="h-[18px] w-[18px]" />
    </button>
  );
}

function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[#*`>|_]/g, " ").replace(/\s+/g, " "));
  u.lang = "vi-VN";
  u.rate = 1.02;
  window.speechSynthesis.speak(u);
}

export function HopphatChat({ modelCode, onModelChange, modelOptions, externalPrompt, onOpenApiSettings, onDiscoverDocs }: Props) {
  const baseConfirm = useBaseActionConfirm();
  const [convId, setConvId] = useState<string | null>(null);
  const [convCreatedAt, setConvCreatedAt] = useState<string>(nowIso());
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [mode, setMode] = useState<ChatMode>("web");
  const [hasKey, setHasKey] = useState(false);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [toolStatus, setToolStatus] = useState<string | null>(null);
  const [busyActionCallId, setBusyActionCallId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState<null | "attach" | "mode">(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pendingDeleteConv, setPendingDeleteConv] = useState<ChatConversation | null>(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [discovering, setDiscovering] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const voiceRef = useRef<VoiceSession | null>(null);
  const stickToBottom = useRef(true);
  const lastExternalNonce = useRef<number | null>(null);

  const conversations = useLiveQuery(() => listConversations().catch(() => [] as ChatConversation[]), []) ?? [];
  const [voiceBackend, setVoiceBackend] = useState<VoiceBackend>("none");
  useEffect(() => setVoiceBackend(detectVoiceBackend()), []);

  useEffect(() => {
    const sync = () => {
      const cfg = loadUserAiConfig();
      const active = hasActiveUserAiConfig(cfg);
      setHasKey(active);
      if (active) {
        const eff = resolveEffectiveAiConfig(cfg);
        setProviderLabel(`${eff.preset.label} · ${eff.model}`);
      } else setProviderLabel(null);
    };
    sync();
    return subscribeUserAiConfig(sync);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  // Tự cuộn theo câu trả lời đang chạy, trừ khi người dùng đã cuộn lên đọc.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, toolStatus]);

  // Textarea tự giãn theo nội dung (tối đa ~8 dòng).
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
  }, [input]);

  const isBusy = streamingId !== null;
  const processing = pending.some((p) => p.status === "processing");
  const readyAtts = pending.filter((p) => p.status === "ready" && p.att).map((p) => p.att!);

  const persist = useCallback(
    async (id: string, msgs: ChatUiMessage[], createdAt: string) => {
      const clean = msgs.filter((m) => m.role === "user" || m.content.trim() || m.error);
      if (clean.length === 0) return;
      const existing = await getChatDb().conversations.get(id).catch(() => undefined);
      await saveConversation({
        id,
        title: existing?.title && existing.title !== "Cuộc trò chuyện mới" ? existing.title : deriveChatTitle(clean),
        modelCode,
        pinned: existing?.pinned,
        createdAt,
        updatedAt: nowIso(),
        messages: clean,
      }).catch(() => undefined);
    },
    [modelCode],
  );

  /* ---------- Tệp đính kèm ---------- */
  const addFiles = useCallback(
    (files: FileList | File[] | null | undefined) => {
      const list = Array.from(files ?? []);
      if (list.length === 0) return;
      setMenuOpen(null);
      const room = MAX_ATTACHMENTS_PER_MESSAGE - pending.length;
      if (room <= 0) {
        setNotice(`Tối đa ${MAX_ATTACHMENTS_PER_MESSAGE} tệp mỗi tin nhắn.`);
        return;
      }
      if (list.length > room) setNotice(`Chỉ nhận thêm ${room} tệp (tối đa ${MAX_ATTACHMENTS_PER_MESSAGE} tệp mỗi tin nhắn).`);
      for (const file of list.slice(0, room)) {
        const localId = newChatId("p");
        const route = classifyAttachment(file);
        setPending((prev) => [...prev, { localId, name: file.name, sizeBytes: file.size, route, status: "processing" }]);
        prepareChatAttachment(file)
          .then((att) => setPending((prev) => prev.map((p) => (p.localId === localId ? { ...p, status: "ready", att } : p))))
          .catch((err: unknown) =>
            setPending((prev) =>
              prev.map((p) => (p.localId === localId ? { ...p, status: "error", error: err instanceof Error ? err.message : "Không xử lý được tệp." } : p)),
            ),
          );
      }
    },
    [pending.length],
  );

  /* ---------- Gửi & trả lời ---------- */
  const respond = useCallback(
    async (history: ChatUiMessage[], id: string, createdAt: string) => {
      const lastUser = [...history].reverse().find((m) => m.role === "user");
      if (!lastUser) return;
      const q = lastUser.content.trim();
      const hasAtts = (lastUser.attachments?.length ?? 0) > 0;
      // Câu hỏi nêu đúng 1 mã máy ⇒ đổi ngữ cảnh máy theo câu hỏi.
      const asked = q ? extractMentionedModels(q) : [];
      const machine = asked.length === 1 ? asked[0]! : modelCode;
      if (machine !== modelCode) onModelChange(machine);

      const assistantId = newChatId("a");
      const base: ChatUiMessage = { id: assistantId, role: "assistant", content: "", reasoningContent: "", citations: [], createdAt: nowIso() };
      let current: ChatUiMessage[] = [...history, base];
      setMessages(current);
      setStreamingId(assistantId);
      stickToBottom.current = true;
      const patch = (fn: (m: ChatUiMessage) => ChatUiMessage) => {
        current = current.map((m) => (m.id === assistantId ? fn(m) : m));
        setMessages(current);
      };

      const useLocal = mode === "local";
      const t0 = performance.now();
      try {
        // Yêu cầu hành động tự nhiên (tạo lịch bảo dưỡng, lập phiếu Base, điền biên bản PDF, lưu công thức, lưu ca tự học, gửi Telegram)
        if (q && hasActionableIntent(q)) {
          setToolStatus("AI Kỹ sư đang phân tích lệnh & chuẩn bị Thẻ Hành động…");
          const prevTurns = history
            .slice(0, -1)
            .filter((m) => m.content.trim() && !m.error)
            .slice(-6)
            .map((m) => ({ role: m.role, content: m.content }));
          const plan = await agentKernel.planTurn({
            prompt: q,
            modelCodeHint: machine,
            history: prevTurns,
            userConfig: loadUserAiConfig(),
            forceOffline: useLocal,
          });
          if (plan.toolCalls.length > 0) {
            const agentActions: AgentActionCardState[] = plan.toolCalls.map((call) => ({
              call,
              status: "pending",
            }));
            patch((m) => ({
              ...m,
              content: plan.reply,
              agentActions,
              toolsUsed: plan.toolCalls.map((tc) => ({ tool: tc.name, label: tc.title })),
              model: plan.fallbackUsed ? `${plan.model} (offline)` : `${plan.provider} · ${plan.model}`,
              latencyMs: plan.latencyMs,
              isOfflineFallback: plan.fallbackUsed,
            }));
            return;
          }
        }

        if (useLocal) {
          setToolStatus("Hopphat AI Agent đang tra dữ liệu nội bộ…");
          const prevTurns = history
            .slice(0, -1)
            .filter((m) => m.content.trim() && !m.error)
            .slice(-10)
            .map((m) => ({ role: m.role, content: m.content }));
          const r = await runLocalAgentTurn(q || "Phân tích tệp đính kèm", prevTurns, machine);
          if (r.detectedModel && r.detectedModel !== machine) onModelChange(r.detectedModel);
          const attNote = hasAtts
            ? `\n\n> Chế độ **Nội bộ (offline)** chưa đọc được nội dung tệp đính kèm — chọn **Tra cứu web** (cần mạng & API Key AI Cloud) để AI phân tích ảnh / video / tệp.`
            : "";
          patch((m) => ({
            ...m,
            content: r.answer + attNote,
            citations: r.citations,
            toolsUsed: r.toolsUsed,
            followUps: r.followUps,
            model: r.model,
            latencyMs: r.latencyMs,
            interactionId: r.interactionId,
            isOfflineFallback: true,
          }));
        } else {
          setToolStatus("Đang tra cứu web…");
          const ctrl = new AbortController();
          abortRef.current = ctrl;
          const { getDb } = await import("@/lib/db");
          const sendable = history.filter((m) => !(m.role === "assistant" && (m.error || !m.content.trim())));
          let errorMsg: string | null = null;
          await runCopilotTurn(
            {
              messages: sendable,
              effort: (mode === "deep" ? "max" : "high") as ThinkingEffort,
              enableWebSearch: true,
              // Hỏi đáp mặc định: chỉ tra cứu web, không trả lời từ bộ nhớ app.
              webOnly: true,
              modelCodeHint: machine,
              signal: ctrl.signal,
            },
            {
              onThinking: (d) => patch((m) => ({ ...m, reasoningContent: (m.reasoningContent ?? "") + d })),
              onToolStatus: (label) => setToolStatus(label),
              onText: (d) => {
                setToolStatus(null);
                patch((m) => ({ ...m, content: m.content + d }));
              },
              onDone: ({ citations, serverToolCalls, isOfflineFallback }) =>
                patch((m) => ({
                  ...m,
                  citations,
                  ...(serverToolCalls ? { serverToolCalls } : {}),
                  isOfflineFallback,
                  model: isOfflineFallback ? "Hopphat AI Agent (offline)" : (providerLabel ?? "AI Cloud"),
                  latencyMs: Math.round(performance.now() - t0),
                })),
              onError: (msg) => {
                errorMsg = msg;
              },
            },
          );
          if (ctrl.signal.aborted) patch((m) => ({ ...m, stopped: true }));
          if (errorMsg) patch((m) => ({ ...m, error: errorMsg ?? undefined }));
          // Ghi nhận tương tác để chấm Đúng / Sai và tự học.
          const done = current.find((m) => m.id === assistantId);
          if (done && done.content.trim() && !done.error) {
            try {
              const { recordInteraction } = await import("@/lib/knowledge/learning");
              const rec = await recordInteraction(getDb(), {
                kind: "copilot",
                question: q || deriveChatTitle([lastUser]),
                answer: done.content,
                machineCode: machine,
                sources: (done.citations ?? []).map((c) => ({ title: c.title, url: c.url ?? null, kind: c.type === "web" ? "web" : "kb" }) as never),
                model: done.model ?? null,
              });
              patch((m) => ({ ...m, interactionId: rec.id }));
            } catch {
              /* không chặn */
            }
          }
        }
      } catch (err) {
        patch((m) => ({ ...m, error: err instanceof Error ? err.message : "Lỗi không xác định khi gọi AI." }));
      } finally {
        abortRef.current = null;
        setToolStatus(null);
        setStreamingId(null);
        await persist(id, current, createdAt);
      }
    },
    [mode, modelCode, onModelChange, persist, providerLabel],
  );

  const handleExecuteAgentAction = useCallback(
    async (messageId: string, callId: string) => {
      const targetMsg = messages.find((m) => m.id === messageId);
      const targetAction = targetMsg?.agentActions?.find((a) => a.call.id === callId);
      if (!targetAction || busyActionCallId) return;

      setBusyActionCallId(callId);
      try {
        const result = await executeAgentToolCall(targetAction.call, baseConfirm);
        const nextStatus: AgentActionCardState["status"] = result.confirmed
          ? result.ok
            ? "executed"
            : "error"
          : "cancelled";
        const updated = messages.map((m) => {
          if (m.id !== messageId || !m.agentActions) return m;
          return {
            ...m,
            agentActions: m.agentActions.map((a) =>
              a.call.id === callId
                ? {
                    ...a,
                    status: nextStatus,
                    resultMessage: result.summary,
                    route: result.route,
                    executedAt: result.confirmed && result.ok ? nowIso() : a.executedAt,
                  }
                : a,
            ),
          };
        });
        setMessages(updated);
        if (convId) {
          await persist(convId, updated, convCreatedAt);
        }
        if (result.summary) setNotice(result.summary);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Không thể thực thi thao tác.";
        setNotice(msg);
      } finally {
        setBusyActionCallId(null);
      }
    },
    [baseConfirm, busyActionCallId, convCreatedAt, convId, messages, persist],
  );

  const send = useCallback(
    async (textArg?: string) => {
      const text = (textArg ?? input).trim();
      const atts = textArg !== undefined ? [] : readyAtts;
      if ((!text && atts.length === 0) || isBusy || processing) return;
      let id = convId;
      let createdAt = convCreatedAt;
      if (!id) {
        id = newChatId("c");
        createdAt = nowIso();
        setConvId(id);
        setConvCreatedAt(createdAt);
      }
      const userMsg: ChatUiMessage = {
        id: newChatId("u"),
        role: "user",
        content: text,
        ...(atts.length ? { attachments: atts } : {}),
        createdAt: nowIso(),
      };
      const history = [...messages, userMsg];
      if (textArg === undefined) {
        setInput("");
        setPending((prev) => prev.filter((p) => p.status === "error"));
      }
      setMenuOpen(null);
      await respond(history, id, createdAt);
    },
    [convCreatedAt, convId, input, isBusy, messages, processing, readyAtts, respond],
  );

  // Câu hỏi chuyển từ tab Hiệu chuẩn / Vision.
  useEffect(() => {
    if (!externalPrompt || externalPrompt.nonce === lastExternalNonce.current) return;
    lastExternalNonce.current = externalPrompt.nonce;
    void send(externalPrompt.text);
  }, [externalPrompt, send]);

  function stop() {
    abortRef.current?.abort();
  }

  async function regenerate() {
    if (isBusy || !convId) return;
    const lastUserIdx = messages.map((m) => m.role).lastIndexOf("user");
    if (lastUserIdx < 0) return;
    await respond(messages.slice(0, lastUserIdx + 1), convId, convCreatedAt);
  }

  function editMessage(idx: number) {
    if (isBusy) return;
    const m = messages[idx];
    if (!m || m.role !== "user") return;
    setInput(m.content);
    setPending(
      (m.attachments ?? []).map((att) => ({ localId: newChatId("p"), name: att.name, sizeBytes: att.sizeBytes, route: "image", status: "ready", att })),
    );
    setMessages(messages.slice(0, idx));
    textareaRef.current?.focus();
  }

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1600);
    } catch {
      setNotice("Không sao chép được trên thiết bị này.");
    }
  }

  function newConversation() {
    if (isBusy) stop();
    setConvId(null);
    setConvCreatedAt(nowIso());
    setMessages([]);
    setInput("");
    setPending([]);
    setHistoryOpen(false);
    textareaRef.current?.focus();
  }

  function openConversation(c: ChatConversation) {
    if (isBusy) stop();
    setConvId(c.id);
    setConvCreatedAt(c.createdAt);
    setMessages(c.messages);
    if (c.modelCode && c.modelCode !== modelCode) onModelChange(c.modelCode);
    setPending([]);
    setHistoryOpen(false);
    stickToBottom.current = true;
  }

  function removeConversation(c: ChatConversation) {
    setPendingDeleteConv(c);
  }

  async function confirmRemoveConversation() {
    if (!pendingDeleteConv) return;
    const target = pendingDeleteConv;
    setPendingDeleteConv(null);
    await deleteConversation(target.id);
    if (target.id === convId) newConversation();
  }

  async function renameCurrent(c: ChatConversation) {
    const t = window.prompt("Đổi tên cuộc trò chuyện", c.title);
    if (t !== null) await renameConversation(c.id, t);
  }

  async function toggleMic() {
    if (listening) {
      voiceRef.current?.stop();
      return;
    }
    if (voiceBackend === "none") {
      setNotice("Trình duyệt này chưa hỗ trợ nhập giọng nói — dùng Chrome / Edge, hoặc bản APK.");
      return;
    }
    const before = input ? `${input.trimEnd()} ` : "";
    setListening(true);
    setNotice(null);
    voiceRef.current = await startVoiceInput({
      onPartial: (t) => setInput(before + t),
      onFinal: (t) => {
        setInput(before + t);
        textareaRef.current?.focus();
      },
      onError: (msg) => setNotice(msg),
      onEnd: () => {
        setListening(false);
        voiceRef.current = null;
      },
    });
  }

  async function discoverDocs() {
    if (!onDiscoverDocs || discovering) return;
    setMenuOpen(null);
    setDiscovering(true);
    setNotice(`Đang tìm tài liệu ${modelCode}…`);
    try {
      setNotice(await onDiscoverDocs());
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Không nạp được tài liệu.");
    } finally {
      setDiscovering(false);
    }
  }

  const currentConv = conversations.find((c) => c.id === convId) ?? null;
  const hq = historyQuery.trim().toLowerCase();
  const filteredConvs = hq ? conversations.filter((c) => c.title.toLowerCase().includes(hq)) : conversations;
  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;
  const canSend = (input.trim().length > 0 || readyAtts.length > 0) && !processing && !isBusy;

  const historyPanel = (
    <nav aria-label="Lịch sử trò chuyện" className="flex h-full min-h-0 flex-col gap-2">
      <button
        type="button"
        id="btn-chat-new"
        onClick={newConversation}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--hp-blue-soft)] px-4 text-sm font-semibold text-[var(--hp-blue)] hover:brightness-95"
      >
        <Icon d={I.newChat} className="h-4 w-4" />
        Cuộc trò chuyện mới
      </button>
      <label className="relative block">
        <span className="sr-only">Tìm cuộc trò chuyện</span>
        <Icon d={I.search} className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--hp-muted)]" />
        <input
          value={historyQuery}
          onChange={(e) => setHistoryQuery(e.target.value)}
          placeholder="Tìm cuộc trò chuyện"
          className="hp-input !min-h-[44px] w-full !rounded-full !pl-9 text-sm"
        />
      </label>
      <div className="px-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--hp-muted)]">Gần đây</div>
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
        {filteredConvs.length === 0 ? (
          <li className="px-3 py-2 text-xs text-[var(--hp-muted)]">{hq ? "Không tìm thấy." : "Chưa có cuộc trò chuyện nào."}</li>
        ) : (
          filteredConvs.map((c) => (
            <li key={c.id} className="group relative">
              <button
                type="button"
                onClick={() => openConversation(c)}
                className={`flex min-h-[44px] w-full items-center gap-2 rounded-full px-3 pr-16 text-left text-[13px] ${
                  c.id === convId ? "bg-[var(--hp-blue-soft)] font-semibold text-[var(--hp-blue)]" : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)]"
                }`}
              >
                {c.pinned ? <Icon d={I.pin} className="h-3.5 w-3.5 shrink-0" /> : null}
                <span className="truncate">{c.title}</span>
              </button>
              <span className="absolute right-1 top-1/2 flex -translate-y-1/2 gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                <button
                  type="button"
                  aria-label={c.pinned ? "Bỏ ghim" : "Ghim"}
                  title={c.pinned ? "Bỏ ghim" : "Ghim"}
                  onClick={() => void setConversationPinned(c.id, !c.pinned)}
                  className="grid h-7 w-7 place-items-center rounded-full text-[var(--hp-muted)] hover:bg-[var(--hp-panel)]"
                >
                  <Icon d={I.pin} className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Đổi tên"
                  title="Đổi tên"
                  onClick={() => void renameCurrent(c)}
                  className="grid h-7 w-7 place-items-center rounded-full text-[var(--hp-muted)] hover:bg-[var(--hp-panel)]"
                >
                  <Icon d={I.edit} className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Xoá"
                  title="Xoá"
                  onClick={() => void removeConversation(c)}
                  className="grid h-7 w-7 place-items-center rounded-full text-[var(--hp-muted)] hover:bg-[var(--hp-panel)] hover:text-[var(--hp-red)]"
                >
                  <Icon d={I.trash} className="h-3.5 w-3.5" />
                </button>
              </span>
            </li>
          ))
        )}
      </ul>
      <p className="px-1 text-[11px] leading-snug text-[var(--hp-muted)]">Lịch sử lưu trên máy này, không gửi lên mạng.</p>
    </nav>
  );

  return (
    <section
      aria-labelledby="hp-chat-title"
      className="relative grid gap-3 lg:grid-cols-[250px_minmax(0,1fr)]"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          setDragOver(false);
          addFiles(e.dataTransfer.files);
        }
      }}
    >
      <h2 id="hp-chat-title" className="sr-only">
        Hỏi đáp AI Kỹ sư Hợp Phát
      </h2>

      {/* Lịch sử — cột trái trên máy tính */}
      <aside className="hidden h-[calc(100dvh-232px)] min-h-[440px] lg:h-[calc(100dvh-220px)] lg:min-h-[520px] rounded-[20px] border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3 lg:block">{historyPanel}</aside>

      {/* Lịch sử — ngăn kéo trên điện thoại */}
      {historyOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Lịch sử trò chuyện">
          <button type="button" aria-label="Đóng lịch sử" className="absolute inset-0 bg-black/40" onClick={() => setHistoryOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[86%] max-w-[320px] flex-col bg-[var(--hp-panel)] p-3 pt-[max(12px,env(safe-area-inset-top))] shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-bold">Lịch sử trò chuyện</span>
              <IconButton label="Đóng" d={I.x} onClick={() => setHistoryOpen(false)} />
            </div>
            {historyPanel}
          </div>
        </div>
      ) : null}

      {/* Khung chat */}
      <div className="flex h-[calc(100dvh-232px)] min-h-[440px] lg:h-[calc(100dvh-220px)] lg:min-h-[520px] flex-col overflow-hidden rounded-[20px] border border-[var(--hp-border)] bg-[var(--hp-panel)]">
        {/* Thanh trên */}
        <div className="flex items-center gap-1.5 border-b border-[var(--hp-border)] px-2 py-1.5 sm:px-3">
          <span className="lg:hidden">
            <IconButton label="Lịch sử trò chuyện" d={I.menu} onClick={() => setHistoryOpen(true)} />
          </span>
          <div className="min-w-0 flex-1 truncate px-1 text-sm font-semibold text-[var(--hp-ink)]">{currentConv?.title ?? (messages.length ? deriveChatTitle(messages) : "Hỏi đáp AI Kỹ sư")}</div>
          <label htmlFor="chat-model-select" className="sr-only">
            Máy đang xử lý
          </label>
          <select
            id="chat-model-select"
            value={modelCode}
            onChange={(e) => onModelChange(e.target.value)}
            className="hp-mono min-h-[44px] max-w-[132px] rounded-full border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-xs font-semibold text-[var(--hp-ink)]"
          >
            {!modelOptions.includes(modelCode) ? <option value={modelCode}>{modelCode}</option> : null}
            {modelOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <span className="lg:hidden">
            <IconButton label="Cuộc trò chuyện mới" d={I.newChat} onClick={newConversation} />
          </span>
        </div>

        {/* Tin nhắn */}
        <div
          ref={scrollRef}
          id="hp-chat-feed"
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6"
        >
          {messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col justify-center gap-6 py-6">
              <div>
                <p className="bg-gradient-to-r from-[var(--hp-blue)] to-[var(--hp-sky)] bg-clip-text text-[28px] font-bold leading-tight text-transparent sm:text-[34px]">
                  Xin chào, {greetingName()}
                </p>
                <p className="text-[22px] font-semibold leading-tight text-[var(--hp-muted)] sm:text-[28px]">Hôm nay cần hỗ trợ máy nào?</p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s.title}
                    type="button"
                    onClick={() => void send(s.prompt)}
                    className="min-h-[88px] rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 text-left transition hover:border-[var(--hp-blue-border)] hover:bg-[var(--hp-blue-soft)]"
                  >
                    <span className="block text-[13px] font-semibold text-[var(--hp-ink)]">{s.title}</span>
                    <span className="mt-1 line-clamp-2 block text-xs text-[var(--hp-muted)]">{s.prompt}</span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-[var(--hp-muted)]">
                Gửi kèm ảnh màn hình HMI, video máy chạy, PDF / Excel / Word thông số — kéo thả, dán hoặc bấm <strong>+</strong>.
              </p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6">
              {messages.map((m, idx) =>
                m.role === "user" ? (
                  <div key={m.id} className="group flex flex-col items-end gap-1.5">
                    {m.attachments?.length ? (
                      <div className="flex max-w-[90%] flex-wrap justify-end gap-2">
                        {m.attachments.map((a) => (
                          <AttachmentView key={a.id} a={a} />
                        ))}
                      </div>
                    ) : null}
                    {m.imageBase64 ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.imageBase64} alt="Ảnh đính kèm" className="h-32 w-32 rounded-2xl object-cover" />
                    ) : null}
                    {m.content ? (
                      <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-[22px] rounded-br-md bg-[var(--hp-blue-soft)] px-4 py-2.5 text-[15px] leading-relaxed text-[var(--hp-ink)]">
                        {m.content}
                      </div>
                    ) : null}
                    <div className="flex gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                      <IconButton label="Sửa câu hỏi" d={I.edit} disabled={isBusy} onClick={() => editMessage(idx)} />
                      <IconButton label="Sao chép" d={copiedId === m.id ? I.check : I.copy} onClick={() => void copyText(m.id, m.content)} />
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="flex gap-3">
                    <AssistantAvatar busy={streamingId === m.id} />
                    <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
                      {m.reasoningContent?.trim() ? (
                        <details className="group/think rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)]" open={streamingId === m.id && !m.content}>
                          <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-2 px-3.5 text-[13px] font-semibold text-[var(--hp-ink-secondary)]">
                            <Icon d={I.chevron} className="h-4 w-4 transition group-open/think:rotate-180" />
                            {streamingId === m.id && !m.content ? "Đang suy nghĩ…" : "Hiện quá trình suy nghĩ"}
                          </summary>
                          <div className="max-h-72 overflow-y-auto whitespace-pre-wrap border-t border-[var(--hp-border)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--hp-muted)]">
                            {m.reasoningContent}
                          </div>
                        </details>
                      ) : null}
                      {streamingId === m.id && !m.content ? (
                        <div role="status" className="flex items-center gap-2 text-[13px] text-[var(--hp-muted)]">
                          <span className="flex gap-1">
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--hp-blue)] [animation-delay:-0.3s]" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--hp-blue)] [animation-delay:-0.15s]" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--hp-blue)]" />
                          </span>
                          {toolStatus ?? "Đang suy nghĩ…"}
                        </div>
                      ) : null}
                      {m.toolsUsed?.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {m.toolsUsed.map((t, i) => (
                            <span key={`${t.tool}-${i}`} className="rounded-full bg-[var(--hp-blue-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--hp-blue)]">
                              {t.label}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {m.content ? (
                        <div className="text-[15px] leading-relaxed text-[var(--hp-ink)]">
                          <MarkdownText text={m.content} />
                          {streamingId === m.id ? <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-[var(--hp-blue)] align-middle" /> : null}
                        </div>
                      ) : null}
                      {m.agentActions?.length && streamingId !== m.id ? (
                        <AgentActionCardList
                          actions={m.agentActions}
                          busyCallId={busyActionCallId}
                          onExecute={(callId) => void handleExecuteAgentAction(m.id, callId)}
                        />
                      ) : null}
                      {m.stopped ? <p className="text-xs italic text-[var(--hp-muted)]">Đã dừng trả lời.</p> : null}
                      {m.error ? (
                        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-2xl border border-red-400/50 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-200">
                          <span className="min-w-0 flex-1">{m.error}</span>
                          {m.id === lastAssistantId ? (
                            <button type="button" onClick={() => void regenerate()} className="min-h-[36px] rounded-full border border-red-400/60 px-3 text-xs font-semibold">
                              Thử lại
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      {m.citations?.length && streamingId !== m.id ? <Citations items={m.citations} /> : null}
                      {m.followUps?.length && streamingId !== m.id ? (
                        <div className="flex flex-wrap gap-1.5">
                          {m.followUps.map((f) => (
                            <button
                              key={f}
                              type="button"
                              disabled={isBusy}
                              onClick={() => void send(f)}
                              className="min-h-[36px] rounded-full border border-[var(--hp-blue-border)] px-3 text-left text-xs font-semibold text-[var(--hp-blue)] hover:bg-[var(--hp-blue-soft)]"
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {streamingId !== m.id && (m.content || m.error) ? (
                        <div className="flex flex-wrap items-center gap-0.5">
                          {m.content ? <IconButton label="Sao chép" d={copiedId === m.id ? I.check : I.copy} onClick={() => void copyText(m.id, m.content)} /> : null}
                          {m.content ? <IconButton label="Đọc to" d={I.speaker} onClick={() => speak(m.content)} /> : null}
                          {m.id === lastAssistantId ? <IconButton label="Tạo lại câu trả lời" d={I.redo} disabled={isBusy} onClick={() => void regenerate()} /> : null}
                          {m.interactionId ? <AnswerFeedback interactionId={m.interactionId} /> : null}
                          {m.model ? (
                            <span className="hp-mono ml-auto text-[10px] text-[var(--hp-muted)]">
                              {m.model}
                              {m.latencyMs ? ` · ${m.latencyMs < 2000 ? `${m.latencyMs} ms` : `${(m.latencyMs / 1000).toFixed(1)} s`}` : ""}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ),
              )}
            </div>
          )}
        </div>

        {/* Ô soạn tin */}
        <div className="border-t border-[var(--hp-border)] bg-[var(--hp-panel)] px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 sm:px-4">
          {notice ? (
            <div role="status" className="mx-auto mb-2 max-w-3xl rounded-xl bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              {notice}
            </div>
          ) : null}
          <div
            className={`relative mx-auto max-w-3xl rounded-[26px] border bg-[var(--hp-subpanel)] transition ${
              dragOver ? "border-[var(--hp-blue)] ring-4 ring-[var(--hp-blue-soft)]" : "border-[var(--hp-border)] focus-within:border-[var(--hp-blue-border)]"
            }`}
          >
            {pending.length ? (
              <div className="flex gap-2 overflow-x-auto px-3 pt-3">
                {pending.map((p) => (
                  <div key={p.localId} className="relative shrink-0">
                    {p.status === "ready" && p.att ? (
                      <AttachmentView a={p.att} compact />
                    ) : (
                      <div
                        className={`flex h-16 w-[200px] items-center gap-2 rounded-2xl border px-3 text-xs ${
                          p.status === "error" ? "border-red-400/60 bg-red-500/10 text-red-800 dark:text-red-200" : "border-[var(--hp-border)] bg-[var(--hp-panel)] text-[var(--hp-muted)]"
                        }`}
                        title={p.error}
                      >
                        {p.status === "processing" ? (
                          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[var(--hp-blue)] border-t-transparent" />
                        ) : (
                          <Icon d={I.x} className="h-4 w-4 shrink-0" />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{p.name}</span>
                          <span className="line-clamp-2 block text-[10px] leading-tight">
                            {p.status === "processing" ? (p.route === "video" ? "Đang trích khung hình…" : "Đang xử lý…") : p.error}
                          </span>
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label={`Bỏ ${p.name}`}
                      onClick={() => setPending((prev) => prev.filter((x) => x.localId !== p.localId))}
                      className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-[var(--hp-ink)] text-white shadow"
                    >
                      <Icon d={I.x} className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <label htmlFor="hp-chat-input" className="sr-only">
              Nhập câu hỏi cho AI Kỹ sư
            </label>
            <textarea
              id="hp-chat-input"
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  void send();
                }
              }}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData.files ?? []);
                if (files.length) {
                  e.preventDefault();
                  addFiles(files);
                }
              }}
              placeholder={`Hỏi AI Kỹ sư về ${modelCode}…`}
              className="block max-h-[200px] w-full resize-none bg-transparent px-4 pb-1 pt-3 text-[15px] leading-relaxed text-[var(--hp-ink)] outline-none placeholder:text-[var(--hp-muted)]"
            />

            <div className="flex items-center gap-1 px-2 pb-2">
              {/* Đính kèm */}
              <div className="relative">
                <IconButton label="Thêm ảnh, video, tệp" d={I.plus} onClick={() => setMenuOpen((v) => (v === "attach" ? null : "attach"))} active={menuOpen === "attach"} />
                {menuOpen === "attach" ? (
                  <div role="menu" className="absolute bottom-11 left-0 z-20 w-56 overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] py-1.5 shadow-xl">
                    {[
                      { label: "Ảnh từ thư viện", d: I.image, ref: imageRef },
                      { label: "Chụp ảnh", d: I.camera, ref: cameraRef },
                      { label: "Video", d: I.video, ref: videoRef },
                      { label: "Tệp (PDF, Word, Excel…)", d: I.file, ref: fileRef },
                    ].map((it) => (
                      <button
                        key={it.label}
                        type="button"
                        role="menuitem"
                        onClick={() => it.ref.current?.click()}
                        className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-sm text-[var(--hp-ink)] hover:bg-[var(--hp-subpanel)]"
                      >
                        <Icon d={it.d} className="h-[18px] w-[18px] text-[var(--hp-muted)]" />
                        {it.label}
                      </button>
                    ))}
                    {onDiscoverDocs ? (
                      <button
                        type="button"
                        role="menuitem"
                        id="btn-chat-discover-docs"
                        disabled={discovering}
                        onClick={() => void discoverDocs()}
                        className="flex min-h-[44px] w-full items-center gap-3 border-t border-[var(--hp-border)] px-4 text-left text-sm text-[var(--hp-ink)] hover:bg-[var(--hp-subpanel)] disabled:opacity-50"
                      >
                        <Icon d={I.search} className="h-[18px] w-[18px] text-[var(--hp-muted)]" />
                        {discovering ? `Đang quét ${modelCode}…` : `Tự tìm tài liệu ${modelCode}`}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex-1" />

              {/* Chế độ */}
              <div className="relative">
                <button
                  type="button"
                  id="btn-chat-mode"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen === "mode"}
                  onClick={() => setMenuOpen((v) => (v === "mode" ? null : "mode"))}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-xs font-semibold text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-panel)]"
                >
                  {MODE_META[mode].label}
                  <Icon d={I.chevron} className="h-3.5 w-3.5" />
                </button>
                {menuOpen === "mode" ? (
                  <div role="menu" className="absolute bottom-11 right-0 z-20 w-72 overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] py-1.5 shadow-xl">
                    {(Object.keys(MODE_META) as ChatMode[]).map((k) => {
                      const needsKey = k !== "local" && !hasKey;
                      return (
                        <button
                          key={k}
                          type="button"
                          role="menuitemradio"
                          aria-checked={mode === k}
                          onClick={() => {
                            setMode(k);
                            setMenuOpen(null);
                            if (needsKey) setNotice("Chưa gắn API Key AI Cloud — chế độ này cần key để tra cứu web. Gắn key ở Cài đặt → API AI.");
                          }}
                          className="flex min-h-[52px] w-full items-start gap-3 px-4 py-2 text-left hover:bg-[var(--hp-subpanel)]"
                        >
                          <span className={`mt-1 grid h-4 w-4 place-items-center rounded-full border ${mode === k ? "border-[var(--hp-blue)]" : "border-[var(--hp-border-strong)]"}`}>
                            {mode === k ? <span className="h-2 w-2 rounded-full bg-[var(--hp-blue)]" /> : null}
                          </span>
                          <span>
                            <span className="block text-sm font-semibold text-[var(--hp-ink)]">{MODE_META[k].label}</span>
                            <span className="block text-xs text-[var(--hp-muted)]">{MODE_META[k].desc}</span>
                          </span>
                        </button>
                      );
                    })}
                    <div className="border-t border-[var(--hp-border)] px-4 py-2 text-[11px] text-[var(--hp-muted)]">
                      {providerLabel ? (
                        <>AI Cloud: {providerLabel}</>
                      ) : onOpenApiSettings ? (
                        <button type="button" onClick={onOpenApiSettings} className="inline-flex min-h-[44px] items-center font-semibold text-[var(--hp-blue)] underline-offset-2 hover:underline">
                          Gắn API Key AI Cloud →
                        </button>
                      ) : (
                        <Link href="/cai-dat#ai" className="inline-flex min-h-[44px] items-center font-semibold text-[var(--hp-blue)]">
                          Gắn API Key AI Cloud →
                        </Link>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                id="btn-chat-mic"
                aria-label={listening ? "Dừng ghi âm" : "Nói câu hỏi"}
                title={listening ? "Đang nghe… bấm để dừng" : "Nói câu hỏi (tiếng Việt)"}
                aria-pressed={listening}
                onClick={() => void toggleMic()}
                className={`grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full transition ${
                  listening ? "animate-pulse bg-red-500 text-white" : "text-[var(--hp-muted)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                }`}
              >
                <Icon d={I.mic} className="h-[18px] w-[18px]" />
              </button>

              {isBusy ? (
                <button
                  type="button"
                  id="btn-chat-stop"
                  aria-label="Dừng trả lời"
                  onClick={stop}
                  className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full bg-[var(--hp-ink)] text-white"
                >
                  <Icon d={I.stop} className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  id="btn-chat-send"
                  aria-label="Gửi"
                  disabled={!canSend}
                  onClick={() => void send()}
                  className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full bg-[var(--hp-blue)] text-white transition disabled:bg-[var(--hp-border-strong)] disabled:text-[var(--hp-muted)]"
                >
                  <Icon d={I.send} className="h-[18px] w-[18px]" />
                </button>
              )}
            </div>
            {dragOver ? (
              <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-[26px] bg-[var(--hp-blue-soft)]/90 text-sm font-semibold text-[var(--hp-blue)]">
                Thả tệp vào đây để đính kèm
              </div>
            ) : null}
          </div>
          <p className="mx-auto mt-1.5 max-w-3xl text-center text-[11px] text-[var(--hp-muted)]">
            {mode === "local"
              ? "Nội bộ (offline): trả lời từ bộ nhớ app."
              : hasKey
                ? `${MODE_META[mode].label} · ${providerLabel ?? "AI Cloud"}.`
                : "Tra cứu web cần API Key AI Cloud (Cài đặt → API AI)."} AI có thể sai — đối chiếu thông số trước khi chỉnh máy.
          </p>

          <input ref={imageRef} type="file" multiple accept={IMAGE_INPUT_ACCEPT} className="sr-only" aria-label="Chọn ảnh" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Chụp ảnh" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <input ref={videoRef} type="file" multiple accept="video/*,.mp4,.mov,.m4v,.webm,.mkv,.3gp" className="sr-only" aria-label="Chọn video" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <input ref={fileRef} type="file" multiple accept={CHAT_ATTACHMENT_ACCEPT} className="sr-only" aria-label="Chọn tệp" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        </div>
      </div>

      <ConfirmSheet
        open={pendingDeleteConv !== null}
        title={pendingDeleteConv ? `Xoá cuộc trò chuyện "${pendingDeleteConv.title}"?` : "Xoá cuộc trò chuyện?"}
        description="Toàn bộ tin nhắn trong cuộc trò chuyện này sẽ bị xoá khỏi thiết bị."
        confirmLabel="Xoá"
        onConfirm={confirmRemoveConversation}
        onCancel={() => setPendingDeleteConv(null)}
      />
    </section>
  );
}
