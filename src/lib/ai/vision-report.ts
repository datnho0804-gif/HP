/**
 * Hàm thuần cho giao diện AI Vision: danh sách chế độ chụp, nhãn hiển thị,
 * báo cáo văn bản (sao chép / lưu nhật ký / hỏi tiếp AI Kỹ sư).
 * Không đọc DB, không gọi mạng — UI gọi trực tiếp, test được trên Node.
 */
import type { HmiSystem, IssueLevel, VisionAnalysis, VisionReading, VisionResponse, VisionTask } from "@/types/contracts";

export interface VisionTaskOption {
  task: VisionTask;
  title: string;
  hint: string;
  icon: string;
}

/** Thứ tự = tần suất dùng ngoài hiện trường. */
export const VISION_TASK_OPTIONS: readonly VisionTaskOption[] = [
  { task: "hmi-screen", title: "Màn hình HMI", hint: "Đọc nhãn – giá trị, so với dải chuẩn của máy", icon: "🖥️" },
  { task: "alarm", title: "Báo lỗi / Biến tần", hint: "Đọc mã ErrXX, đèn LED tủ điện", icon: "⚠️" },
  { task: "nameplate", title: "Nhãn thông số", hint: "Hãng, model, serial, điện áp, công suất", icon: "🏷️" },
  { task: "product-sample", title: "Khay hạt mẫu", hint: "Mô tả khuyết tật, hạt sót / lẫn", icon: "🌰" },
  { task: "auto", title: "Tự nhận dạng", hint: "AI tự xác định loại ảnh", icon: "✨" },
];

export function visionTaskOption(task: VisionTask): VisionTaskOption {
  return VISION_TASK_OPTIONS.find((o) => o.task === task) ?? VISION_TASK_OPTIONS[VISION_TASK_OPTIONS.length - 1]!;
}

export const DETECTED_TYPE_LABELS: Record<VisionAnalysis["detectedType"], string> = {
  "hmi-windows": "Màn hình HMI Windows",
  "hmi-linux": "Màn hình HMI Linux",
  nameplate: "Nhãn thông số thiết bị",
  "alarm-screen": "Màn hình báo lỗi",
  "product-sample": "Mẫu sản phẩm",
  other: "Ảnh khác",
};

export const CONFIDENCE_LABELS: Record<VisionReading["confidence"], string> = {
  high: "Rõ",
  medium: "Tương đối",
  low: "Mờ — cần đọc lại",
};

export const ISSUE_LEVEL_LABELS: Record<IssueLevel, string> = {
  error: "Lệch chuẩn",
  warning: "Cần kiểm tra",
  info: "Lưu ý",
};

export const NAMEPLATE_FIELDS: ReadonlyArray<{ key: keyof NonNullable<VisionAnalysis["nameplate"]>; label: string }> = [
  { key: "brand", label: "Hãng" },
  { key: "model", label: "Model" },
  { key: "serial", label: "Số serial" },
  { key: "voltage", label: "Điện áp" },
  { key: "power", label: "Công suất" },
  { key: "manufactureDate", label: "Ngày sản xuất" },
];

export function hmiSystemLabel(system: HmiSystem | null | undefined): string {
  if (system === "windows") return "HMI Windows";
  if (system === "linux") return "HMI Linux";
  return "Chưa rõ hệ HMI";
}

/** Engine nội bộ (offline / chưa gắn API AI) chỉ đưa mốc chuẩn — KHÔNG đọc số từ ảnh. */
export function isVisionGuideOnly(res: Pick<VisionResponse, "model">): boolean {
  return res.model.startsWith("hopphat-local");
}

export function formatReadingValue(r: Pick<VisionReading, "value" | "unit">): string {
  const unit = r.unit?.trim();
  return unit ? `${r.value} ${unit}` : r.value;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export interface VisionReportContext {
  task: VisionTask;
  modelCode?: string | null;
  note?: string | null;
}

/** Câu "hỏi" ghi vào nhật ký aiInteractions (kind "vision") — kỹ sư sửa kết quả ⇒ thành tri thức. */
export function visionQuestionText(ctx: VisionReportContext): string {
  const parts = [`[Ảnh] ${visionTaskOption(ctx.task).title}`];
  if (ctx.modelCode?.trim()) parts.push(ctx.modelCode.trim());
  if (ctx.note?.trim()) parts.push(ctx.note.trim());
  return parts.join(" · ");
}

/** Báo cáo văn bản đầy đủ: dùng để sao chép, gửi Zalo, lưu nhật ký. */
export function visionReportText(res: VisionResponse, ctx: VisionReportContext): string {
  const a = res.analysis;
  const e = res.enrichment;
  const lines: string[] = [];
  lines.push(`CHẨN ĐOÁN ẢNH — ${visionTaskOption(ctx.task).title.toUpperCase()}`);
  const machine = e.matchedModel?.code ?? ctx.modelCode ?? null;
  lines.push(`Máy: ${machine ?? "Chưa xác định"} · ${hmiSystemLabel(a.hmiSystem)} · Loại ảnh: ${DETECTED_TYPE_LABELS[a.detectedType]}`);
  if (ctx.note?.trim()) lines.push(`Ghi chú: ${ctx.note.trim()}`);
  if (isVisionGuideOnly(res)) lines.push("Chế độ nội bộ: chưa đọc số từ ảnh — chỉ là mốc chuẩn để đối chiếu.");
  if (a.screenTitle) lines.push(`Màn hình: ${a.screenTitle}`);
  lines.push(`Tóm tắt: ${a.summary}`);

  if (a.readings.length) {
    lines.push("", "Số đọc trên ảnh:");
    for (const r of a.readings) lines.push(`- ${r.label}: ${formatReadingValue(r)} (${CONFIDENCE_LABELS[r.confidence]})`);
  }
  if (e.readingIssues.length) {
    lines.push("", "Đối chiếu dải chuẩn:");
    for (const i of e.readingIssues) lines.push(`- [${ISSUE_LEVEL_LABELS[i.level]}] ${i.message}`);
  }
  if (a.nameplate) {
    const np = NAMEPLATE_FIELDS.filter((f) => a.nameplate?.[f.key]).map((f) => `${f.label}: ${a.nameplate?.[f.key]}`);
    if (np.length) lines.push("", "Nhãn thông số:", ...np.map((x) => `- ${x}`));
  }
  if (e.inverterFaults.length) {
    lines.push("", "Mã lỗi biến tần:");
    for (const f of e.inverterFaults) {
      lines.push(`- ${f.code} — ${f.name}`);
      if (f.checks.length) lines.push(`  Kiểm tra: ${f.checks.join("; ")}`);
    }
  } else if (a.alarmCodes.length) {
    lines.push("", `Mã lỗi đọc được: ${a.alarmCodes.join(", ")}`);
  }
  if (a.uncertainties.length) {
    lines.push("", "Điểm chưa chắc chắn:");
    for (const u of a.uncertainties) lines.push(`- ${u}`);
  }
  lines.push("", `Nguồn phân tích: ${res.model}`);
  return lines.join("\n");
}

const FOLLOW_UP_MAX = 6000;

/** Câu hỏi gửi sang tab Hỏi đáp để AI Kỹ sư suy luận tiếp từ kết quả ảnh. */
export function buildVisionFollowUpPrompt(res: VisionResponse, ctx: VisionReportContext): string {
  const report = visionReportText(res, ctx);
  const ask =
    "Dựa trên kết quả đọc ảnh trên, hãy chẩn đoán nguyên nhân và hướng xử lý từng bước theo dữ liệu Hợp Phát. " +
    "Chỉ rõ số đọc nào lệch dải chuẩn; thông số chưa có nguồn thì ghi đúng trạng thái, không tự đặt số.";
  const head = report.length + ask.length + 2 > FOLLOW_UP_MAX ? `${report.slice(0, FOLLOW_UP_MAX - ask.length - 4)}…` : report;
  return `${head}\n\n${ask}`;
}
