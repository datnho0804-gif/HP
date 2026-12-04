import { NextRequest } from "next/server";
import { checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";

// ============================================================================
// 1. TypeScript Contracts (Request & Structured JSON Output)
// ============================================================================

export type ColorSorterTaskType =
  | "operation"
  | "troubleshooting"
  | "calibration"
  | "maintenance";

export interface ColorSorterRequest {
  task_type: ColorSorterTaskType;
  machine_type: string;
  material: string;
  symptom_or_goal: string;
  air_pressure_mpa?: number;
  led_status?: string;
  /** Optional: Ảnh chụp màn hình HMI, dải LED hoặc khay mẫu (URL hoặc data:image/jpeg;base64,...) */
  image_url?: string;
  /** Mặc định tự chọn 'deepseek' nếu có DEEPSEEK_API_KEY, ngược lại dùng 'openrouter' */
  provider?: "deepseek" | "openrouter";
  /** Ghi đè model ID nếu cần (mặc định: 'deepseek-flash' hoặc 'deepseek/deepseek-v4.1-flash') */
  model?: string;
}

export interface DiagnosisBlock {
  fault_name: string;
  probable_causes: string[];
  verification_checks: string[];
}

export interface ActionStep {
  step_number: number;
  title: string;
  instruction: string;
  target_parameter: string;
}

export interface ColorSorterTechResponse {
  task_category: ColorSorterTaskType;
  safety_warnings: string[];
  diagnosis: DiagnosisBlock;
  action_steps: ActionStep[];
  calibration_tips: string[];
  clarifying_questions: string[];
  escalate_to_engineer: boolean;
}

// ============================================================================
// 2. System Prompt (DeepSeek-V4.1-Flash JSON Mode)
// ============================================================================

const SYSTEM_PROMPT = `Bạn là Kỹ sư trưởng chuyên vận hành, chẩn đoán sửa chữa, bảo dưỡng và hiệu chỉnh máy tách màu (máy bắn màu) công nghiệp. Luôn trả lời ngắn gọn, thực chiến bằng tiếng Việt và CHỈ xuất ra một đối tượng JSON hợp lệ (không bọc markdown, không thêm văn bản ngoài JSON).

[QUY TRÌNH VẬN HÀNH CHUẨN]
- Khởi động: (1) Mở máy sấy khí trước -> (2) Mở máy nén khí đợi bình tích áp 0.65-0.70 MPa (ngắt ~0.8 MPa là bình thường) -> (3) Mở van hơi cấp, xả nước 3 bộ lọc khí rồi đóng van xả -> (4) Xịt vệ sinh phễu, máng, cụm súng -> (5) Kiểm tra van điều áp đầu vào đạt 0.25-0.30 MPa -> (6) Kiểm tra ổn áp đúng 220V, bật nguồn, nhấn nút xanh khởi động máy -> (7) Mở quạt hút bụi, gàu tải, băng tải -> (8) Bật trạng thái Cấp liệu (đèn đỏ).
- Tắt máy: (1) Tắt cấp liệu & thiết bị phụ -> (2) Bấm biểu tượng tắt máy trên màn hình (không ngắt CB đột ngột) -> (3) Xịt vệ sinh phễu/máng/bộ rung -> (4) Xả nước lọc khí -> (5) Tắt máy sấy, máy nén, ngắt CB.

[MA TRẬN BẮT BỆNH & SỬA CHỮA]
1. Kính buồng quang học dơ: Dấu hiệu LED dính đèn (chế độ vàng hư) hoặc mất đoạn (chế độ vàng bạc bụng), kính có mảng bám. Khắc phục: tăng tạm thời gian lau kính lên 240 chống kẹp tay -> xịt sạch cụm súng, nam châm, thanh cao su -> chèn khăn giấy ướt xịt nước rửa kính dưới cao su lau kính -> nhấn giữ nút đỏ van solenoid chạy hết hành trình đến khi sạch -> đổi khăn giấy khô chạy 2-3 lần -> trả chu kỳ lau kính về 10 phút.
2. Van điện từ (solenoid) lau kính hỏng/xì hơi: Kiểm tra đèn cuộn coil; kiểm tra đúng điện áp AC/DC trước khi thay tránh cháy nổ; tháo van (giữ lò xo, nhớ chiều) kiểm tra ron cao su phải bằng mép rãnh, nếu rách/chai hoặc còn xì khí thì thay mới.
3. Lỗi cụm súng hơi (Ejector): Chạy Ejector Test trên HMI để khoanh vùng; khi thay cụm (16 lỗ/cụm), ngắt khí, nhấn vòng nhựa đen rút ống nhanh, tháo 4 ốc, lắp cụm mới và cắm lại ống đúng thứ tự trái->phải, trên->dưới (1->16).
4. Khí nén & van điều áp: Xoay tay nắm van điều áp kiểm tra độ nhạy đồng hồ; khóa khí, tháo van bằng kìm phe lau gạc sạch & bôi mỡ mỏng; tháo 4 ốc lục giác cốc lọc kiểm tra lõi lọc (filter sponge) và van xả đáy.
5. Lỗi Wi-Fi / sai IP (0.0.0.0) trên màn hình Android: Thoát app -> Settings -> WLAN -> chọn đúng Wi-Fi máy (TP-LINK_...) -> nhấn giữ -> Modify network -> Advanced options -> đổi IPv4 sang Static (VD: 192.168.0.2, Subnet Mask 255.255.255.0) -> Save -> mở lại app.

[HIỆU CHỈNH & AN TOÀN]
- Chỉnh bộ rung từng máng (mốc tham chiếu 30-40) cho liệu chảy mỏng đều; tách độ nhạy theo nhóm lỗi & từng pass, đặt Giới hạn dưới (~10) lọc bụi; luôn hứng mẫu tay kiểm tra đồng thời Thành phẩm, Phế pass 1 và Phế pass 2.
- Tuyệt đối không hướng dẫn người vận hành tự sửa Factory Setting / Optical Setting. Luôn cảnh báo ngắt điện/xả khí trước khi tháo lắp. Nếu thiếu thông tin (dòng máy, nguyên liệu, áp suất), xuất hướng dẫn kiểm tra chung và hỏi tối đa 2 câu ngắn trong clarifying_questions.

[ĐỊNH DẠNG JSON BẮT BUỘC]
{
  "task_category": "operation | troubleshooting | calibration | maintenance",
  "safety_warnings": ["string"],
  "diagnosis": {
    "fault_name": "string",
    "probable_causes": ["string"],
    "verification_checks": ["string"]
  },
  "action_steps": [
    {
      "step_number": 1,
      "title": "string",
      "instruction": "string",
      "target_parameter": "string (VD: 0.25-0.30 MPa, 240, 10 phút hoặc N/A)"
    }
  ],
  "calibration_tips": ["string"],
  "clarifying_questions": ["string"],
  "escalate_to_engineer": false
}`;

// ============================================================================
// 3. DeepSeek V4.1 Flash Caller (Direct API & OpenRouter)
// ============================================================================

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

const MAX_REQUEST_BYTES = 7 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 30_000;

const ALLOWED_MODELS: Record<"deepseek" | "openrouter", ReadonlySet<string>> = {
  deepseek: new Set(["deepseek-flash", "deepseek-chat", "deepseek-reasoner"]),
  openrouter: new Set(["deepseek/deepseek-v4.1-flash", "deepseek/deepseek-chat", "deepseek/deepseek-r1"]),
};

class UpstreamApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isSafeImageUrl(raw: string): boolean {
  if (/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) {
    return raw.length <= 6_800_000;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|::1|\[::1\])/.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parseJsonSafely(raw: string): ColorSorterTechResponse {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const parsed = JSON.parse(cleaned) as ColorSorterTechResponse;
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray(parsed.action_steps) ||
    !parsed.diagnosis
  ) {
    throw new UpstreamApiError(502, "Phản hồi JSON từ DeepSeek không đúng cấu trúc yêu cầu.");
  }
  return parsed;
}

async function callDeepSeekV41Flash(params: {
  provider: "deepseek" | "openrouter";
  model: string;
  userText: string;
  imageUrl?: string;
}): Promise<ColorSorterTechResponse> {
  const isDirect = params.provider === "deepseek";
  const apiKey = isDirect
    ? process.env.DEEPSEEK_API_KEY
    : process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new UpstreamApiError(
      503,
      isDirect
        ? "Thiếu biến môi trường DEEPSEEK_API_KEY."
        : "Thiếu biến môi trường OPENROUTER_API_KEY.",
    );
  }

  const endpoint = isDirect
    ? "https://api.deepseek.com/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";

  const userContent: string | ChatContentPart[] = params.imageUrl
    ? [
        { type: "text", text: params.userText },
        { type: "image_url", image_url: { url: params.imageUrl } },
      ]
    : params.userText;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    redirect: "error",
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    body: JSON.stringify({
      model: params.model,
      temperature: 0.2,
      max_tokens: 2048,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
    }),
  });

  if (!res.ok) {
    const errText = (await res.text()).slice(0, 400);
    throw new UpstreamApiError(
      res.status === 429 ? 429 : 502,
      res.status === 429
        ? "DeepSeek API đang vượt giới hạn tốc độ (HTTP 429). Vui lòng thử lại sau ít phút."
        : `DeepSeek API error (${res.status}): ${errText}`,
    );
  }

  const data = (await res.json().catch(() => null)) as {
    choices?: Array<{ message?: { content?: string } }>;
  } | null;
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new UpstreamApiError(502, "DeepSeek API trả về nội dung rỗng.");
  }

  return parseJsonSafely(content);
}

// ============================================================================
// 4. Next.js App Router Handler (OPTIONS + POST /api/color-sorter-assistant)
// ============================================================================

const VALID_TASK_TYPES = new Set<ColorSorterTaskType>([
  "operation",
  "troubleshooting",
  "calibration",
  "maintenance",
]);

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function POST(req: NextRequest) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;

  const read = await readJsonBody(req, MAX_REQUEST_BYTES);
  if (!read.ok) return read.response;

  const body = (read.data && typeof read.data === "object" ? read.data : {}) as Partial<ColorSorterRequest>;

  if (
    !body.task_type ||
    !VALID_TASK_TYPES.has(body.task_type) ||
    typeof body.machine_type !== "string" ||
    !body.machine_type.trim() ||
    body.machine_type.trim().length > 120 ||
    typeof body.material !== "string" ||
    !body.material.trim() ||
    body.material.trim().length > 120 ||
    typeof body.symptom_or_goal !== "string" ||
    !body.symptom_or_goal.trim() ||
    body.symptom_or_goal.trim().length > 2000
  ) {
    return json(
      req,
      {
        error:
          "Thiếu hoặc sai dữ liệu đầu vào. Cần có: task_type, machine_type, material và symptom_or_goal.",
      },
      400,
    );
  }

  const imageUrl = typeof body.image_url === "string" ? body.image_url.trim() : "";
  if (imageUrl && !isSafeImageUrl(imageUrl)) {
    return json(
      req,
      {
        error: "image_url không hợp lệ — chỉ chấp nhận ảnh data:image/* (base64) hoặc đường dẫn HTTPS công khai.",
      },
      400,
    );
  }

  const provider: "deepseek" | "openrouter" =
    body.provider === "openrouter" || body.provider === "deepseek"
      ? body.provider
      : process.env.DEEPSEEK_API_KEY
        ? "deepseek"
        : "openrouter";

  const defaultModel =
    provider === "deepseek"
      ? "deepseek-flash"
      : "deepseek/deepseek-v4.1-flash";

  const requestedModel = typeof body.model === "string" ? body.model.trim() : "";
  if (requestedModel && !ALLOWED_MODELS[provider].has(requestedModel)) {
    return json(
      req,
      {
        error: `Model "${requestedModel}" không nằm trong danh sách cho phép của ${provider}.`,
      },
      400,
    );
  }

  const userText = JSON.stringify({
    task_type: body.task_type,
    machine_type: body.machine_type.trim(),
    material: body.material.trim(),
    symptom_or_goal: body.symptom_or_goal.trim(),
    ...(typeof body.air_pressure_mpa === "number" && Number.isFinite(body.air_pressure_mpa)
      ? { air_pressure_mpa: body.air_pressure_mpa }
      : {}),
    ...(typeof body.led_status === "string" && body.led_status.trim()
      ? { led_status: body.led_status.trim().slice(0, 200) }
      : {}),
  });

  try {
    const result = await callDeepSeekV41Flash({
      provider,
      model: requestedModel || defaultModel,
      userText,
      imageUrl: imageUrl || undefined,
    });

    return json(req, result, 200);
  } catch (err) {
    if (err instanceof UpstreamApiError) {
      return json(req, { error: err.message }, err.status);
    }
    const message =
      err instanceof Error
        ? err.message
        : "Lỗi không xác định khi gọi DeepSeek V4.1 Flash API.";
    return json(req, { error: message }, 502);
  }
}
