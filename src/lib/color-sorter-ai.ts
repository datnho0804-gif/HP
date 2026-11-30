import type {
  ColorSorterRequest,
  ColorSorterTechResponse,
} from "@/app/api/color-sorter-assistant/route";

export type { ColorSorterRequest, ColorSorterTechResponse };

const CLIENT_SYSTEM_PROMPT = `Bạn là Kỹ sư trưởng chuyên vận hành, chẩn đoán sửa chữa, bảo dưỡng và hiệu chỉnh máy tách màu (máy bắn màu) công nghiệp. Luôn trả lời ngắn gọn, thực chiến bằng tiếng Việt và CHỈ xuất ra một đối tượng JSON hợp lệ theo cấu trúc:
{"task_category":"operation|troubleshooting|calibration|maintenance","safety_warnings":["string"],"diagnosis":{"fault_name":"string","probable_causes":["string"],"verification_checks":["string"]},"action_steps":[{"step_number":1,"title":"string","instruction":"string","target_parameter":"string"}],"calibration_tips":["string"],"clarifying_questions":["string"],"escalate_to_engineer":false}
Quy chuẩn: Khởi động máy sấy khí -> máy nén khí (0.65-0.70 MPa) -> xả nước 3 lọc -> áp đầu vào 0.25-0.30 MPa -> ổn áp 220V -> bật máy -> bật phụ trợ. Tắt máy trên màn hình trước khi ngắt CB. Kính dơ: tăng tạm lau kính 240 -> lau khăn ướt + nước rửa kính bằng nút đỏ solenoid -> lau khăn khô 2-3 lần -> trả về 10 phút. Van điện từ: kiểm tra đèn coil, đúng AC/DC, kiểm tra ron cao su. Súng hơi: chạy Ejector Test, thay cụm 16 lỗ phải cắm ống đúng thứ tự 1->16 trái->phải, trên->dưới. Lỗi IP 0.0.0.0 Android: Settings -> WLAN -> Static IP. Không tự sửa Factory/Optical Setting.`;

function parseJsonSafely(raw: string): ColorSorterTechResponse {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  return JSON.parse(cleaned) as ColorSorterTechResponse;
}

function getClientApiConfig(overrideKey?: string): {
  provider: "deepseek" | "openrouter";
  apiKey: string;
  endpoint: string;
  model: string;
} | null {
  const lsDeepSeek =
    typeof window !== "undefined"
      ? window.localStorage.getItem("hp_deepseek_api_key")
      : null;
  const lsOpenRouter =
    typeof window !== "undefined"
      ? window.localStorage.getItem("hp_openrouter_api_key")
      : null;

  const deepseekKey =
    overrideKey || lsDeepSeek || process.env.NEXT_PUBLIC_DEEPSEEK_API_KEY || "";
  if (deepseekKey) {
    return {
      provider: "deepseek",
      apiKey: deepseekKey,
      endpoint: "https://api.deepseek.com/chat/completions",
      model: "deepseek-flash",
    };
  }

  const openrouterKey =
    lsOpenRouter || process.env.NEXT_PUBLIC_OPENROUTER_API_KEY || "";
  if (openrouterKey) {
    return {
      provider: "openrouter",
      apiKey: openrouterKey,
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      model: "deepseek/deepseek-v4.1-flash",
    };
  }

  return null;
}

export async function askColorSorterAI(
  payload: ColorSorterRequest,
  options?: { apiBaseUrl?: string; clientApiKey?: string }
): Promise<ColorSorterTechResponse> {
  const baseUrl = options?.apiBaseUrl?.replace(/\/$/, "") ?? "";
  const routeUrl = `${baseUrl}/api/color-sorter-assistant`;

  try {
    const serverRes = await fetch(routeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (serverRes.ok) {
      return (await serverRes.json()) as ColorSorterTechResponse;
    }

    if (serverRes.status === 400) {
      const errBody = await serverRes.json().catch(() => ({}));
      throw new Error(errBody?.error || "Dữ liệu gửi lên không hợp lệ.");
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("không hợp lệ")) {
      throw err;
    }
  }

  const cfg = getClientApiConfig(options?.clientApiKey);
  if (!cfg) {
    throw new Error(
      "Chưa cấu hình API Key. Hãy thêm DEEPSEEK_API_KEY trên server hoặc lưu 'hp_deepseek_api_key' trong localStorage."
    );
  }

  const userText = JSON.stringify({
    task_type: payload.task_type,
    machine_type: payload.machine_type,
    material: payload.material,
    symptom_or_goal: payload.symptom_or_goal,
    ...(typeof payload.air_pressure_mpa === "number"
      ? { air_pressure_mpa: payload.air_pressure_mpa }
      : {}),
    ...(payload.led_status ? { led_status: payload.led_status } : {}),
  });

  const userContent = payload.image_url
    ? [
        { type: "text", text: userText },
        { type: "image_url", image_url: { url: payload.image_url } },
      ]
    : userText;

  const directRes = await fetch(cfg.endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: payload.model ?? cfg.model,
      temperature: 0.2,
      max_tokens: 2048,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: CLIENT_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
    }),
  });

  if (!directRes.ok) {
    const errText = await directRes.text();
    throw new Error(`DeepSeek API error (${directRes.status}): ${errText}`);
  }

  const data = await directRes.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("DeepSeek API trả về nội dung rỗng.");
  }

  return parseJsonSafely(content);
}
