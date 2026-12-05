/** Phần thuần (không DOM) của tệp đính kèm chat — dùng chung trình duyệt & máy chủ. */
import type { ChatAttachment, CopilotMessage } from "@/types/contracts";

export const MAX_ATTACHMENT_TEXT_CHARS = 60_000;

/** Khối văn bản mô tả tệp đính kèm để ghép vào nội dung gửi model (pure). */
export function attachmentsToPromptText(atts: readonly ChatAttachment[] | undefined, maxCharsEach = MAX_ATTACHMENT_TEXT_CHARS): string {
  if (!atts?.length) return "";
  return atts
    .map((a) => {
      const head = `[Tệp đính kèm: ${a.name} — ${a.summary ?? a.kind}${a.truncated ? ", đã cắt bớt" : ""}]`;
      if (a.kind === "video") {
        return `${head}\n(${a.images?.length ?? 0} khung hình trích đều theo thời gian được gửi kèm dạng ảnh, theo thứ tự từ đầu đến cuối video.)`;
      }
      if (a.text) {
        const body = a.text.length > maxCharsEach ? `${a.text.slice(0, maxCharsEach)}\n…` : a.text;
        return `${head}\n<<<\n${body}\n>>>`;
      }
      return head;
    })
    .join("\n\n");
}

/** Tất cả ảnh (ảnh, khung hình video, trang PDF scan) của các tệp đính kèm, theo thứ tự. */
export function attachmentImages(atts: readonly ChatAttachment[] | undefined): string[] {
  return (atts ?? []).flatMap((a) => a.images ?? []);
}

/**
 * Gọn lịch sử trước khi gửi đi: chỉ tin nhắn người dùng CUỐI giữ ảnh / khung hình; tin cũ bỏ ảnh và rút gọn văn bản tệp.
 * Giữ body nhỏ (giới hạn máy chủ ~4 MB) mà model vẫn biết các tệp đã gửi trước đó.
 */
export function compactMessagesForTransport(messages: readonly CopilotMessage[], olderTextChars = 6000): CopilotMessage[] {
  const lastUserIdx = messages.map((m) => m.role).lastIndexOf("user");
  return messages.map((m, i) => {
    if (i === lastUserIdx || !m.attachments?.length) return m;
    return {
      ...m,
      imageBase64: undefined,
      attachments: m.attachments.map((a) => {
        const { images, ...rest } = a;
        const imgNote = images?.length ? `${a.summary ?? a.kind} (đã lược ${images.length} ảnh khỏi lịch sử)` : a.summary;
        return {
          ...rest,
          summary: imgNote,
          ...(a.text && a.text.length > olderTextChars ? { text: `${a.text.slice(0, olderTextChars)}\n…`, truncated: true } : {}),
        };
      }),
    };
  });
}
