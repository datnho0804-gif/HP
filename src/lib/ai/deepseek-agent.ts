/**
 * DeepSeek V4.1-Flash Agent — phần dùng chung cho máy chủ (/api/ai/copilot) và gọi thẳng từ APK (BYOK).
 * Không import module Node ⇒ chạy được cả trên trình duyệt / WebView.
 *
 * Chuẩn API (đối chiếu api-docs.deepseek.com ngày 29/11/2026):
 *  - model `deepseek-flash` (DeepSeek-V4.1-Flash-1017, có Vision), base `https://api.deepseek.com`.
 *  - Thinking: `thinking: { type: "enabled" }` + `reasoning_effort: "high" | "max"`.
 *  - Web tools: `tools: [{type:"deepseek_web_search"},{type:"deepseek_read_url"}]` — KHÔNG khai báo thêm tool khác
 *    (400 "other tools cannot be used together"), không ép `tool_choice`, không `response_format` khác text.
 *  - Request có `tools`: `reasoning_content` của MỌI lượt assistant trước phải gửi lại (thiếu ⇒ 400);
 *    `server_tool_calls` (kèm `signature`) gửi lại nguyên vẹn để trang đã đọc được khôi phục.
 *  - Stream: `delta.reasoning_content`, `delta.content`, `choice.server_tool_event`
 *    (step_reasoning_done / call_started / call_completed); chunk cuối mang `delta.server_tool_calls`,
 *    `delta.annotations` (url_citation) và `finish_reason`. Lỗi giữa chừng: chunk cuối có `error`, không có [DONE].
 */
import { attachmentImages, attachmentsToPromptText } from "../chat-attachment-prompt";
import type {
  CopilotCitation,
  CopilotMessage,
  CopilotStreamEvent,
  LearnedCaseDraft,
  MachineSubsystem,
  ThinkingEffort,
} from "@/types/contracts";

export const DEEPSEEK_CHAT_URL = "https://api.deepseek.com/chat/completions";
export const DEEPSEEK_MODEL = "deepseek-flash";
export const DEEPSEEK_WEB_TOOLS = [{ type: "deepseek_web_search" }, { type: "deepseek_read_url" }] as const;

/**
 * Cổng OpenRouter cho cùng model DeepSeek V4.1-Flash (snapshot 17/10/2026).
 * Khác DeepSeek gốc: suy luận qua `reasoning.effort`, stream `delta.reasoning`, tìm web bằng server tool
 * `openrouter:web_search` (model tự quyết khi nào tra), trích nguồn qua `annotations[].url_citation`.
 */
export const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
export const OPENROUTER_DEEPSEEK_MODEL = "deepseek/deepseek-v4.1-flash-1017";

export type DeepSeekGatewayKind = "deepseek" | "openrouter";
export interface DeepSeekGateway {
  kind: DeepSeekGatewayKind;
  url: string;
  model: string;
}

export const DEEPSEEK_DIRECT_GATEWAY: DeepSeekGateway = { kind: "deepseek", url: DEEPSEEK_CHAT_URL, model: DEEPSEEK_MODEL };

/** Key OpenRouter có tiền tố `sk-or-`. */
export function isOpenRouterKey(key?: string | null): boolean {
  return Boolean(key && key.trim().startsWith("sk-or-"));
}

/** Chọn cổng theo key: `sk-or-…` ⇒ OpenRouter (model `deepseek/…` tuỳ chọn), còn lại ⇒ DeepSeek gốc. */
export function resolveDeepSeekGateway(key?: string | null, openRouterModel?: string | null): DeepSeekGateway {
  if (!isOpenRouterKey(key)) return DEEPSEEK_DIRECT_GATEWAY;
  const m = openRouterModel?.trim();
  return { kind: "openrouter", url: OPENROUTER_CHAT_URL, model: m && /^deepseek\//.test(m) ? m : OPENROUTER_DEEPSEEK_MODEL };
}

export const MACHINE_SUBSYSTEMS: readonly MachineSubsystem[] = [
  "optical",
  "vfd",
  "pneumatic",
  "hmi",
  "electrical",
  "mechanical",
  "ejector",
  "software",
  "general",
  "other",
];

/** Số ảnh tối đa gửi trong 1 lượt (ảnh + khung hình video + trang PDF scan). */
export const MAX_IMAGES_PER_TURN = 16;
/** Văn bản tệp đính kèm ở các lượt cũ được rút gọn để giữ body nhỏ. */
const OLDER_ATTACHMENT_TEXT_CHARS = 6000;

const OMITTED_IMAGE_NOTE = "[Ảnh đính kèm ở lượt này đã được lược bớt khỏi lịch sử để giảm dung lượng]";

/** Chỉ dẫn chế độ "Tra cứu web": không dùng bộ nhớ / kho tri thức của app, bắt buộc tra web và trích nguồn. */
export const WEB_ONLY_RULES = [
  "CHẾ ĐỘ TRA CỨU WEB: trả lời dựa trên kết quả tra cứu web của lượt này (và nội dung tệp người dùng đính kèm, nếu có), KHÔNG dựa vào bộ nhớ hay kho tri thức nội bộ của ứng dụng.",
  "Luôn tìm kiếm web trước khi trả lời, ưu tiên tài liệu hãng (manual, catalogue, trang hỗ trợ chính thức), tiêu chuẩn IEC/TCVN và diễn đàn kỹ thuật uy tín; đối chiếu ít nhất 2 nguồn khi nêu thông số.",
  "Ghi nguồn (tên trang hoặc đường link) ngay sau ý lấy từ nguồn đó. Không tìm được nguồn xác thực thì nói rõ \"Chưa tìm thấy nguồn xác thực trên web\" và hướng dẫn bước đo kiểm an toàn, không tự đoán thông số.",
].join("\n");

export function buildDeepSeekSystemPrompt(localContext: string, modelCodeHint?: string, opts: { webOnly?: boolean } = {}): string {
  if (opts.webOnly) {
    return [
      "Bạn là Kỹ sư Trưởng hỗ trợ kỹ thuật hiện trường (máy tách màu quang học, máy X-Ray, cân đóng gói, biến tần, PLC, khí nén, điện công nghiệp). Trả lời bằng tiếng Việt.",
      modelCodeHint ? `Thiết bị người dùng đang xử lý: ${modelCodeHint}.` : "",
      WEB_ONLY_RULES,
      "Tên nút / menu HMI giữ nguyên văn như trên máy. Trả lời đi thẳng vào chẩn đoán từ kiểm tra nhanh đến đo sâu, kèm cảnh báo an toàn điện/khí nén (LOTO). Đơn vị theo SI (MPa, kW, V, A, s).",
    ]
      .filter(Boolean)
      .join("\n");
  }
  return [
    "Bạn là Kỹ sư Trưởng hỗ trợ kỹ thuật hiện trường cho máy tách màu hạt điều AMD / Hợp Phát, máy X-Ray, cân đóng gói LZB và biến tần Inovance. Trả lời bằng tiếng Việt.",
    modelCodeHint ? `Thiết bị đang xử lý: ${modelCodeHint}.` : "",
    "QUY TẮC SUY LUẬN & CHỐNG BỊA THÔNG SỐ:",
    "1. Thứ tự ưu tiên nguồn tuyệt đối: (1) Kinh nghiệm thực chiến đã xác nhận bên dưới -> (2) Tài liệu kỹ thuật nội bộ Hợp Phát bên dưới -> (3) Tài liệu hãng tra cứu từ web.",
    "2. Với máy đời mới (như Hopphat NY3), ưu tiên thuật ngữ giao diện Linux HMI thay vì menu Windows 2021 cũ. Tên nút / menu HMI giữ nguyên văn như trên máy.",
    '3. Tuyệt đối KHÔNG tự đoán số chân mạch, mã cầu chì, thông số biến tần hoặc mật khẩu khi cả nguồn nội bộ lẫn nguồn web không xác nhận; nếu thiếu dữ liệu, nêu rõ "Chưa có dữ liệu xác thực" và hướng dẫn bước đo kiểm an toàn (LOTO).',
    '4. Thông số ghi "Đang cập nhật từ Kỹ sư trưởng", "[CẦN XÁC NHẬN]" hoặc "[DISCREPANCY]" phải giữ nguyên trạng thái đó, không tự chọn một giá trị.',
    "5. Trả lời đi thẳng vào chẩn đoán từ kiểm tra nhanh tại chỗ đến đo sâu, kèm giá trị tiêu chuẩn và cảnh báo an toàn điện/khí nén. Đơn vị theo SI (MPa, kW, V, A, s).",
    localContext
      ? `\n=== TÀI LIỆU NỘI BỘ & CA ĐÃ HỌC ===\n${localContext}`
      : "\n(Chưa có đoạn tài liệu nội bộ khớp trực tiếp; hãy tra cứu web nếu cần xác minh thông số hãng.)",
  ]
    .filter(Boolean)
    .join("\n");
}

type DeepSeekUserContent = string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;

export type DeepSeekChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: DeepSeekUserContent }
  | { role: "assistant"; content: string; reasoning_content: string; server_tool_calls?: unknown[] };

/**
 * Chuyển lịch sử app → messages DeepSeek.
 * - Bỏ câu trả lời "Chế độ Offline" (không do model sinh ra).
 * - Chỉ giữ ảnh của tin nhắn người dùng CUỐI (ảnh cũ thay bằng ghi chú) — body nhỏ, không vượt giới hạn máy chủ.
 * - Gộp tin nhắn người dùng liền nhau (sau khi bỏ câu trả lời offline).
 * - Assistant luôn có `reasoning_content` (chuỗi rỗng nếu thiếu) + `server_tool_calls` nguyên vẹn.
 */
export function mapMessagesForDeepSeek(messages: readonly CopilotMessage[]): DeepSeekChatMessage[] {
  const kept = messages.filter((m) => !(m.role === "assistant" && (m.isOfflineFallback || !m.content.trim())));
  const lastUserIdx = kept.map((m) => m.role).lastIndexOf("user");
  const out: DeepSeekChatMessage[] = [];

  kept.forEach((msg, idx) => {
    if (msg.role === "assistant") {
      const a: DeepSeekChatMessage = { role: "assistant", content: msg.content, reasoning_content: msg.reasoningContent ?? "" };
      if (Array.isArray(msg.serverToolCalls) && msg.serverToolCalls.length > 0) a.server_tool_calls = msg.serverToolCalls;
      out.push(a);
      return;
    }
    const isLast = idx === lastUserIdx;
    const attText = attachmentsToPromptText(msg.attachments, isLast ? undefined : OLDER_ATTACHMENT_TEXT_CHARS);
    const images = [...(msg.imageBase64 ? [msg.imageBase64] : []), ...attachmentImages(msg.attachments)];
    const fallbackAsk = images.length ? "Hãy phân tích hình ảnh / video hiện trường đính kèm." : "Hãy phân tích tệp đính kèm.";
    const text = [msg.content.trim() || (attText ? fallbackAsk : "Hãy phân tích hình ảnh hiện trường này."), attText].filter(Boolean).join("\n\n");
    let content: DeepSeekUserContent;
    if (images.length > 0 && isLast) {
      content = [{ type: "text", text }, ...images.slice(0, MAX_IMAGES_PER_TURN).map((url) => ({ type: "image_url" as const, image_url: { url } }))];
    } else {
      content = images.length > 0 ? `${text}\n${OMITTED_IMAGE_NOTE}` : text;
    }
    const prev = out[out.length - 1];
    if (prev && prev.role === "user") {
      const prevText = typeof prev.content === "string" ? prev.content : prev.content.map((p) => (p.type === "text" ? p.text : "")).join("\n");
      if (typeof content === "string") prev.content = `${prevText}\n\n${content}`;
      else {
        const [first, ...rest] = content;
        prev.content = [{ type: "text", text: `${prevText}\n\n${first && first.type === "text" ? first.text : ""}` }, ...rest];
      }
      return;
    }
    out.push({ role: "user", content });
  });
  return out;
}

export function buildDeepSeekChatBody(input: {
  messages: readonly CopilotMessage[];
  localContext: string;
  modelCodeHint?: string;
  effort: ThinkingEffort;
  enableWebSearch: boolean;
  /** Chỉ tra cứu web, không ghép bộ nhớ app (khung chat Hỏi đáp mặc định) */
  webOnly?: boolean;
}, gateway: DeepSeekGateway = DEEPSEEK_DIRECT_GATEWAY): Record<string, unknown> {
  const systemPrompt = buildDeepSeekSystemPrompt(input.webOnly ? "" : input.localContext, input.modelCodeHint, { webOnly: input.webOnly });
  if (gateway.kind === "openrouter") {
    const orBody: Record<string, unknown> = {
      model: gateway.model,
      reasoning: { effort: input.effort === "max" ? "xhigh" : "high" },
      messages: [
        { role: "system", content: systemPrompt },
        // OpenRouter không nhận reasoning_content / server_tool_calls của DeepSeek gốc ⇒ chỉ gửi nội dung.
        ...mapMessagesForDeepSeek(input.messages).map((m) => (m.role === "assistant" ? { role: "assistant", content: m.content } : m)),
      ],
      stream: true,
    };
    // Chế độ Tra cứu web: plugin `web` của OpenRouter BẮT BUỘC tìm web mỗi lượt; còn lại để model tự quyết.
    if (input.webOnly) orBody.plugins = [{ id: "web", max_results: 5 }];
    else if (input.enableWebSearch) orBody.tools = [{ type: "openrouter:web_search", parameters: { max_results: 5 } }];
    return orBody;
  }
  const body: Record<string, unknown> = {
    model: DEEPSEEK_MODEL,
    thinking: { type: "enabled" },
    reasoning_effort: input.effort === "max" ? "max" : "high",
    messages: [{ role: "system", content: systemPrompt }, ...mapMessagesForDeepSeek(input.messages)],
    stream: true,
  };
  // Không trộn custom function tool khác khi bật Web Tools (DeepSeek trả 400).
  if (input.enableWebSearch || input.webOnly) body.tools = DEEPSEEK_WEB_TOOLS.map((t) => ({ ...t }));
  return body;
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

/** Nhãn tiếng Việt cho `server_tool_event` (tiến trình tra cứu web). */
export function describeToolEvent(event: Record<string, unknown>): string | null {
  const type = event.type;
  if (type === "step_reasoning_done") return "Đã xong một bước suy luận, đang chuẩn bị tra cứu…";
  const call = asRecord(event.call);
  const action = asRecord(call.action);
  if (type === "call_started") {
    if (action.type === "search") {
      const queries = Array.isArray(action.queries) ? action.queries.map(String).filter(Boolean).join(", ") : "";
      return queries ? `Đang tìm trên mạng: ${queries}` : "Đang tìm kiếm tài liệu trên mạng…";
    }
    if (action.type === "open_page" || action.type === "read_link") return `Đang đọc trang: ${String(action.url ?? "")}`;
    if (action.type === "find_in_page") return `Đang dò "${String(action.pattern ?? "")}" trong trang…`;
    return "Đang tra cứu web…";
  }
  if (type === "call_completed") {
    if (call.status === "failed") return "Một trang không mở được — AI tiếp tục với nguồn khác…";
    return "Đã thu thập dữ liệu web, đang tổng hợp…";
  }
  return null;
}

/**
 * Đọc luồng SSE của DeepSeek Chat Completions và phát sự kiện app (thinking / tool_status / text / done / error).
 * Trả về `true` nếu luồng kết thúc bình thường.
 */
export async function pumpDeepSeekStream(
  body: ReadableStream<Uint8Array>,
  emit: (ev: CopilotStreamEvent) => void,
  localCitations: readonly CopilotCitation[] = [],
): Promise<boolean> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const web = new Map<string, CopilotCitation>();
  let serverToolCalls: unknown[] | undefined;
  let buffer = "";
  let failed = false;

  const handleLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":") || !line.startsWith("data:")) return;
    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === "[DONE]") return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(dataStr) as Record<string, unknown>;
    } catch {
      return;
    }
    if (parsed.error) {
      failed = true;
      emit({ type: "error", message: String(asRecord(parsed.error).message ?? "DeepSeek trả về lỗi trong luồng phản hồi.") });
      return;
    }
    const choice = asRecord((parsed.choices as unknown[] | undefined)?.[0]);
    if (!Object.keys(choice).length) return;

    if (choice.server_tool_event && typeof choice.server_tool_event === "object") {
      const label = describeToolEvent(choice.server_tool_event as Record<string, unknown>);
      if (label) emit({ type: "tool_status", label, raw: choice.server_tool_event });
    }
    const delta = asRecord(choice.delta);
    if (typeof delta.reasoning_content === "string" && delta.reasoning_content) emit({ type: "thinking", delta: delta.reasoning_content });
    else if (typeof delta.reasoning === "string" && delta.reasoning) emit({ type: "thinking", delta: delta.reasoning });
    if (typeof delta.content === "string" && delta.content) emit({ type: "text", delta: delta.content });
    if (Array.isArray(delta.server_tool_calls)) serverToolCalls = delta.server_tool_calls;
    if (Array.isArray(delta.annotations)) {
      for (const ann of delta.annotations) {
        const cit = asRecord(asRecord(ann).url_citation);
        if (typeof cit.url === "string" && cit.url) {
          web.set(cit.url, { type: "web", title: String(cit.title || cit.url), url: cit.url });
        }
      }
    }
    if (choice.finish_reason === "content_filter") {
      failed = true;
      emit({ type: "error", message: "Bộ lọc an toàn của DeepSeek từ chối câu trả lời này — hãy diễn đạt lại câu hỏi." });
    } else if (choice.finish_reason === "length") {
      emit({ type: "text", delta: "\n\n_(Câu trả lời bị cắt do quá dài — hỏi tiếp để AI trình bày phần còn lại.)_" });
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const l of lines) handleLine(l);
    }
    buffer += decoder.decode();
    if (buffer) handleLine(buffer);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    failed = true;
    emit({ type: "error", message: err instanceof Error ? err.message : "Lỗi đọc luồng phản hồi." });
  }

  if (!failed) emit({ type: "done", citations: [...localCitations, ...web.values()], serverToolCalls, isOfflineFallback: false });
  return !failed;
}

// ---------------------------------------------------------------------------
// Trích xuất ca hiện trường (JSON Output, thinking tắt, không tools)
// ---------------------------------------------------------------------------

export function buildExtractCaseBody(
  input: { question: string; answer: string; modelCodeHint?: string },
  gateway: DeepSeekGateway = DEEPSEEK_DIRECT_GATEWAY,
): Record<string, unknown> {
  const prompt = `Trích xuất đoạn trao đổi kỹ thuật sau thành 1 object JSON duy nhất (không giải thích thêm) với đúng các khóa:
{
  "modelCode": "string (VD: NY3, P-LQL5, RC5, Inovance VFD...)",
  "subsystem": "optical | vfd | pneumatic | hmi | electrical | mechanical | other",
  "symptom": "string (triệu chứng ngắn gọn)",
  "rootCause": "string (nguyên nhân gốc)",
  "verifiedFix": "string (các bước xử lý chuẩn)",
  "parameters": "string (thông số đã chỉnh nếu có, hoặc chuỗi rỗng)",
  "tags": ["tối đa 5 từ khóa ngắn"]
}
Chỉ dùng thông tin có trong đoạn trao đổi, không tự thêm thông số.

Model gợi ý: ${input.modelCodeHint || "Không rõ"}
Câu hỏi hiện trường: ${input.question}
Kết quả xử lý / chẩn đoán: ${input.answer}`;
  return {
    model: gateway.model,
    ...(gateway.kind === "openrouter" ? { reasoning: { effort: "low" } } : { thinking: { type: "disabled" } }),
    response_format: { type: "json_object" },
    max_tokens: 2000,
    messages: [
      { role: "system", content: "Bạn chỉ xuất JSON hợp lệ tiếng Việt theo đúng schema yêu cầu." },
      { role: "user", content: prompt },
    ],
  };
}

export function fallbackCaseDraft(input: { question: string; answer: string; modelCodeHint?: string }): LearnedCaseDraft {
  return {
    modelCode: input.modelCodeHint || "Chung",
    subsystem: "other",
    symptom: input.question.trim().slice(0, 140),
    rootCause: "",
    verifiedFix: input.answer.trim().slice(0, 500),
    parameters: "",
    tags: input.modelCodeHint ? [input.modelCodeHint] : [],
  };
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Làm sạch JSON model trả về; thiếu trường ⇒ lấy từ bản nháp dự phòng. */
export function parseCaseDraft(raw: unknown, input: { question: string; answer: string; modelCodeHint?: string }): LearnedCaseDraft {
  const fb = fallbackCaseDraft(input);
  let obj: Record<string, unknown> = {};
  if (typeof raw === "string") {
    try {
      obj = asRecord(JSON.parse(raw));
    } catch {
      return fb;
    }
  } else obj = asRecord(raw);
  const subsystem = MACHINE_SUBSYSTEMS.includes(obj.subsystem as MachineSubsystem) ? (obj.subsystem as MachineSubsystem) : "other";
  const tags = Array.isArray(obj.tags) ? [...new Set(obj.tags.map((t) => str(t, 40)).filter(Boolean))].slice(0, 5) : fb.tags;
  return {
    modelCode: str(obj.modelCode, 60) || fb.modelCode,
    subsystem,
    symptom: str(obj.symptom, 500) || fb.symptom,
    rootCause: str(obj.rootCause, 1000),
    verifiedFix: str(obj.verifiedFix, 3000) || fb.verifiedFix,
    parameters: str(obj.parameters, 1000),
    tags,
  };
}
