import { describe, expect, it } from "vitest";
import type { ChatAttachment, CopilotMessage } from "@/types/contracts";
import {
  CHAT_ATTACHMENT_ACCEPT,
  classifyAttachment,
  clampText,
  formatDuration,
  parseSharedStrings,
  pickFrameTimes,
  sheetXmlToTsv,
  wordprocessingXmlToText,
} from "@/lib/chat-attachments";
import { attachmentImages, attachmentsToPromptText, compactMessagesForTransport } from "@/lib/chat-attachment-prompt";
import { deriveChatTitle } from "@/lib/chat-history-db";
import { MAX_IMAGES_PER_TURN, mapMessagesForDeepSeek } from "@/lib/ai/deepseek-agent";

const img = (n: number) => `data:image/jpeg;base64,AAA${n}`;

describe("Phân loại tệp đính kèm khung chat", () => {
  it("nhận diện ảnh / video / PDF / Office / văn bản theo MIME và đuôi", () => {
    expect(classifyAttachment({ name: "IMG_0012.HEIC", type: "" })).toBe("image");
    expect(classifyAttachment({ name: "hmi.png", type: "image/png" })).toBe("image");
    expect(classifyAttachment({ name: "may-chay.mp4", type: "video/mp4" })).toBe("video");
    expect(classifyAttachment({ name: "clip.MOV", type: "" })).toBe("video");
    expect(classifyAttachment({ name: "manual.pdf", type: "application/octet-stream" })).toBe("pdf");
    expect(classifyAttachment({ name: "thong-so.xlsx", type: "" })).toBe("office");
    expect(classifyAttachment({ name: "bien-ban.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })).toBe("office");
    expect(classifyAttachment({ name: "log.csv", type: "text/csv" })).toBe("text");
    expect(classifyAttachment({ name: "plc.scl", type: "" })).toBe("text");
    expect(classifyAttachment({ name: "setup.exe", type: "application/x-msdownload" })).toBe("unsupported");
  });

  it("accept của ô chọn tệp gồm ảnh, video, PDF và Office", () => {
    for (const t of ["image/*", "video/*", ".pdf", ".heic", ".docx", ".xlsx", ".csv"]) expect(CHAT_ATTACHMENT_ACCEPT).toContain(t);
  });
});

describe("Video ⇒ khung hình", () => {
  it("chia đều mốc thời gian, tối đa 8 khung, tránh đầu/cuối", () => {
    const t = pickFrameTimes(60);
    expect(t).toHaveLength(8);
    expect(t[0]).toBeGreaterThan(0);
    expect(t[t.length - 1]).toBeLessThan(60);
    expect(pickFrameTimes(3)).toHaveLength(2);
    expect(pickFrameTimes(Number.NaN)).toEqual([0]);
  });

  it("định dạng thời lượng", () => {
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(3725)).toBe("1:02:05");
  });
});

describe("Trích văn bản Office (pure)", () => {
  it("Word: đoạn, tab, ô bảng và thực thể XML", () => {
    const xml =
      '<w:document><w:body><w:p><w:r><w:t>Áp suất khí</w:t></w:r><w:r><w:tab/><w:t>0,6 MPa</w:t></w:r></w:p>' +
      "<w:p><w:r><w:t>A &amp; B &lt;OK&gt;</w:t></w:r></w:p></w:body></w:document>";
    expect(wordprocessingXmlToText(xml)).toBe("Áp suất khí\t0,6 MPa\nA & B <OK>");
  });

  it("Excel: sharedStrings + ô số + ô trống giữ đúng cột", () => {
    const shared = parseSharedStrings("<sst><si><t>Máy</t></si><si><r><t>Công </t></r><r><t>suất</t></r></si><si><t>P-LQL5</t></si></sst>");
    expect(shared).toEqual(["Máy", "Công suất", "P-LQL5"]);
    const sheet =
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>5.5</v></c></row></sheetData></worksheet>';
    expect(sheetXmlToTsv(sheet, shared)).toBe("Máy\t\tCông suất\nP-LQL5\t\t5.5");
  });

  it("cắt văn bản quá dài", () => {
    const r = clampText("x".repeat(50), 10);
    expect(r.truncated).toBe(true);
    expect(r.text.startsWith("x".repeat(10))).toBe(true);
  });
});

const videoAtt: ChatAttachment = {
  id: "v1",
  kind: "video",
  name: "bang-tai.mp4",
  mimeType: "video/mp4",
  sizeBytes: 1000,
  images: [img(1), img(2), img(3)],
  summary: "Video 0:12 · 3 khung hình",
};
const docAtt: ChatAttachment = {
  id: "d1",
  kind: "document",
  name: "thong-so.xlsx",
  mimeType: "",
  sizeBytes: 2000,
  text: "Máy\tCông suất\n" + "P-LQL5\t5.5\n".repeat(1000),
  summary: "Excel · 1 trang tính",
};

describe("Ghép tệp đính kèm vào câu hỏi gửi model", () => {
  it("văn bản tệp nằm trong khối <<< >>>, video ghi chú số khung hình", () => {
    const t = attachmentsToPromptText([videoAtt, docAtt], 100);
    expect(t).toContain("[Tệp đính kèm: bang-tai.mp4 — Video 0:12 · 3 khung hình]");
    expect(t).toContain("3 khung hình trích đều");
    expect(t).toContain("[Tệp đính kèm: thong-so.xlsx — Excel · 1 trang tính]\n<<<\nMáy\tCông suất");
    expect(attachmentImages([videoAtt, docAtt])).toHaveLength(3);
  });

  it("chỉ tin người dùng cuối giữ ảnh; tin cũ bỏ ảnh và rút gọn văn bản", () => {
    const msgs: CopilotMessage[] = [
      { id: "1", role: "user", content: "Xem video", attachments: [videoAtt, docAtt], createdAt: "" },
      { id: "2", role: "assistant", content: "Băng tải lệch", createdAt: "" },
      { id: "3", role: "user", content: "Còn ảnh này?", attachments: [{ ...videoAtt, id: "v2" }], createdAt: "" },
    ];
    const out = compactMessagesForTransport(msgs, 50);
    expect(out[0]!.attachments![0]!.images).toBeUndefined();
    expect(out[0]!.attachments![0]!.summary).toContain("đã lược 3 ảnh");
    expect(out[0]!.attachments![1]!.text!.length).toBeLessThan(60);
    expect(out[2]!.attachments![0]!.images).toHaveLength(3);
  });

  it("DeepSeek: ảnh chỉ gửi ở lượt cuối, tối đa MAX_IMAGES_PER_TURN", () => {
    const many: ChatAttachment = { ...videoAtt, id: "m", images: Array.from({ length: 30 }, (_, i) => img(i)) };
    const mapped = mapMessagesForDeepSeek([
      { id: "1", role: "user", content: "Cũ", attachments: [videoAtt], createdAt: "" },
      { id: "2", role: "assistant", content: "OK", createdAt: "" },
      { id: "3", role: "user", content: "", attachments: [many], createdAt: "" },
    ]);
    expect(typeof mapped[0]!.content).toBe("string");
    expect(mapped[0]!.content as string).toContain("lược bớt");
    const last = mapped[2]!.content;
    expect(Array.isArray(last)).toBe(true);
    const parts = last as { type: string }[];
    expect(parts.filter((p) => p.type === "image_url")).toHaveLength(MAX_IMAGES_PER_TURN);
    expect(parts[0]!.type).toBe("text");
  });
});

describe("Tiêu đề cuộc trò chuyện", () => {
  it("lấy từ câu hỏi đầu, cắt 60 ký tự; chỉ có tệp ⇒ tên tệp", () => {
    expect(deriveChatTitle([])).toBe("Cuộc trò chuyện mới");
    expect(deriveChatTitle([{ id: "1", role: "user", content: "  Máy LMS4   sót hạt  ", createdAt: "" }])).toBe("Máy LMS4 sót hạt");
    expect(deriveChatTitle([{ id: "1", role: "user", content: "a".repeat(80), createdAt: "" }])).toHaveLength(58);
    expect(deriveChatTitle([{ id: "1", role: "user", content: "", attachments: [docAtt], createdAt: "" }])).toBe("Phân tích thong-so.xlsx");
  });
});
