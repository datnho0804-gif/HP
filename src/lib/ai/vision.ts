/** Schema đầu ra có cấu trúc cho /api/ai/vision + làm giàu kết quả bằng dữ liệu nội bộ. */
import { z } from "zod";
import { extractInverterCodes, findInverterFault, findMachine, inferHmiSystem, normalizeInverterCode } from "@/data";
import type { HmiSystem, InverterFault, VisionAnalysis, VisionEnrichment, VisionRequest } from "@/types/contracts";
import { matchReadingsToControls } from "../calibration-engine";
import { buildCashewVisionGuide } from "../knowledge/cashew-kb-seed";

export const VisionAnalysisSchema = z.object({
  detectedType: z.enum(["hmi-windows", "hmi-linux", "nameplate", "alarm-screen", "product-sample", "other"]),
  hmiSystem: z.enum(["windows", "linux"]).nullable(),
  screenTitle: z.string().nullable(),
  readings: z.array(
    z.object({
      label: z.string(),
      value: z.string(),
      unit: z.string().nullable(),
      confidence: z.enum(["high", "medium", "low"]),
    }),
  ),
  nameplate: z
    .object({
      brand: z.string().nullable(),
      model: z.string().nullable(),
      serial: z.string().nullable(),
      voltage: z.string().nullable(),
      power: z.string().nullable(),
      manufactureDate: z.string().nullable(),
    })
    .nullable(),
  alarmCodes: z.array(z.string()),
  summary: z.string(),
  uncertainties: z.array(z.string()),
});

// Bảo đảm schema zod khớp đúng contract VisionAnalysis.
type SchemaOut = z.infer<typeof VisionAnalysisSchema>;
const _assertSame: (a: SchemaOut) => VisionAnalysis = (a) => a;
void _assertSame;

export const TASK_PROMPTS: Record<NonNullable<VisionRequest["task"]>, string> = {
  auto: "Xác định loại ảnh và trích xuất mọi thông tin hữu ích theo schema.",
  "hmi-screen": "Đây là ảnh màn hình HMI máy phân loại. Xác định hệ HMI, tên màn hình/menu, và chép mọi cặp nhãn–giá trị nhìn thấy.",
  nameplate: "Đây là ảnh nhãn thông số thiết bị. Đọc hãng, model, số serial, điện áp, công suất, ngày sản xuất.",
  alarm: "Đây là ảnh màn hình báo lỗi (HMI hoặc biến tần). Chép mã lỗi và nội dung cảnh báo nhìn thấy.",
  "product-sample": [
    "Đây là ảnh mẫu sản phẩm (thường là khay nhân hạt điều). Mô tả loại hạt và các khuyết tật nhìn thấy; không ước lượng phần trăm nếu không đếm được rõ.",
    "Gọi tên lỗi đúng theo bảng dưới, đếm số hạt mỗi lỗi nếu đếm được (ghi vào readings: label = tên lỗi, value = số hạt), nêu cấp vỡ (W/WS/B/LP/SP/B-B) và cỡ hạt ước lượng kèm độ tin cậy.",
    buildCashewVisionGuide(),
  ].join("\n"),
};

export function enrichVision(analysis: VisionAnalysis, hint?: VisionRequest["hint"]): VisionEnrichment {
  const codes = new Set<string>();
  for (const raw of analysis.alarmCodes) {
    const c = normalizeInverterCode(raw);
    if (c) codes.add(c);
    for (const x of extractInverterCodes(raw)) codes.add(x);
  }
  for (const x of extractInverterCodes(analysis.summary)) codes.add(x);
  const inverterFaults = [...codes]
    .map((c) => findInverterFault(c))
    .filter((f): f is InverterFault => f !== null);

  const matchedModel = findMachine(analysis.nameplate?.model) ?? findMachine(hint?.modelCode) ?? null;
  const modelCode = matchedModel?.code ?? hint?.modelCode ?? null;
  const system: HmiSystem | null = analysis.hmiSystem ?? hint?.hmiSystem ?? inferHmiSystem(modelCode);
  const readingIssues = system ? matchReadingsToControls(system, analysis.readings, { modelCode }).issues : [];

  return { matchedModel, inverterFaults, readingIssues };
}
