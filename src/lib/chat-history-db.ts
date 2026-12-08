/**
 * Lịch sử hội thoại khung chat "Hỏi đáp" — IndexedDB RIÊNG `HopphatChatDB` (không đụng version schema DB chính).
 * Lưu trên máy, chạy offline; không đồng bộ lên mạng và không đi vào bản sao lưu.
 */
import Dexie, { type EntityTable } from "dexie";
import type { CopilotMessage } from "@/types/contracts";
import type { AgentToolCall } from "@/lib/ai/agent-kernel";

export const CHAT_DB_NAME = "HopphatChatDB";
/** Giữ tối đa N hội thoại gần nhất (xoá bớt cũ nhất để không phình bộ nhớ máy). */
export const MAX_CONVERSATIONS = 200;

export interface AgentActionCardState {
  call: AgentToolCall;
  status: "pending" | "executed" | "cancelled" | "error";
  resultMessage?: string;
  route?: string;
  executedAt?: string;
}

/** Tin nhắn trong khung chat = CopilotMessage + thông tin hiển thị. */
export interface ChatUiMessage extends CopilotMessage {
  /** Nhãn công cụ đã dùng (Hopphat Agent nội bộ) */
  toolsUsed?: { tool: string; label: string }[];
  /** Thẻ Hành động đề xuất bởi AgentKernel (chỉ thực thi sau khi kỹ sư xác nhận 2 chạm) */
  agentActions?: AgentActionCardState[];
  followUps?: string[];
  model?: string;
  latencyMs?: number;
  interactionId?: string;
  /** Lỗi của lượt trả lời (hiện nút "Thử lại") */
  error?: string;
  /** Lượt trả lời bị người dùng dừng giữa chừng */
  stopped?: boolean;
}

export interface ChatConversation {
  id: string;
  title: string;
  modelCode: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
  messages: ChatUiMessage[];
}

class HopphatChatDB extends Dexie {
  conversations!: EntityTable<ChatConversation, "id">;

  constructor() {
    super(CHAT_DB_NAME);
    this.version(1).stores({ conversations: "id, updatedAt, pinned" });
  }
}

let instance: HopphatChatDB | null = null;

/** Chỉ gọi phía trình duyệt. */
export function getChatDb(): HopphatChatDB {
  if (!instance) instance = new HopphatChatDB();
  return instance;
}

export function newChatId(prefix = "c"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}_${crypto.randomUUID()}`;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Tiêu đề hội thoại từ câu hỏi đầu tiên (pure). */
export function deriveChatTitle(messages: readonly CopilotMessage[]): string {
  const first = messages.find((m) => m.role === "user");
  if (!first) return "Cuộc trò chuyện mới";
  const text = first.content.replace(/\s+/g, " ").trim();
  if (text) return text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text;
  const att = first.attachments?.[0];
  return att ? `Phân tích ${att.name}` : "Cuộc trò chuyện mới";
}

export async function listConversations(): Promise<ChatConversation[]> {
  const all = await getChatDb().conversations.orderBy("updatedAt").reverse().toArray();
  return all.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

export async function saveConversation(c: ChatConversation): Promise<void> {
  const db = getChatDb();
  await db.conversations.put(c);
  const count = await db.conversations.count();
  if (count > MAX_CONVERSATIONS) {
    const old = await db.conversations.orderBy("updatedAt").limit(count - MAX_CONVERSATIONS).toArray();
    await db.conversations.bulkDelete(old.filter((x) => !x.pinned).map((x) => x.id));
  }
}

export async function deleteConversation(id: string): Promise<void> {
  await getChatDb().conversations.delete(id);
}

export async function setConversationPinned(id: string, pinned: boolean): Promise<void> {
  await getChatDb().conversations.update(id, { pinned });
}

export async function renameConversation(id: string, title: string): Promise<void> {
  await getChatDb().conversations.update(id, { title: title.trim().slice(0, 120) || "Cuộc trò chuyện" });
}
