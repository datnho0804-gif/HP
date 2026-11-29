import { describe, expect, it } from "vitest";
import { findInverterFault, findMachine } from "@/data";
import { runLocalVisionFallback } from "@/lib/ai/local-rule-engine";
import {
  VISION_TASK_OPTIONS,
  buildVisionFollowUpPrompt,
  formatBytes,
  formatReadingValue,
  isVisionGuideOnly,
  visionQuestionText,
  visionReportText,
} from "@/lib/ai/vision-report";
import { base64ByteLength } from "@/lib/image";
import type { VisionResponse } from "@/types/contracts";

function cloudResult(): VisionResponse {
  const fault = findInverterFault("Err04");
  return {
    ok: true,
    model: "cloud-test-model",
    usage: { inputTokens: 1200, outputTokens: 300, cacheReadTokens: 0 },
    analysis: {
      detectedType: "alarm-screen",
      hmiSystem: "windows",
      screenTitle: "Biến tần băng tải",
      readings: [
        { label: "Tần số", value: "48,5", unit: "Hz", confidence: "high" },
        { label: "Dòng", value: "3.?", unit: null, confidence: "low" },
      ],
      nameplate: { brand: "Inovance", model: null, serial: "SN123", voltage: "380 V", power: null, manufactureDate: null },
      alarmCodes: ["Err04"],
      summary: "Biến tần báo Err04 khi chạy ổn định.",
      uncertainties: ["Chữ số cuối của dòng điện bị loá."],
    },
    enrichment: {
      matchedModel: null,
      inverterFaults: fault ? [fault] : [],
      readingIssues: [{ level: "warning", message: "Kích cỡ ngoài dải chuẩn" }],
    },
  };
}

describe("vision-report", () => {
  it("có đủ 5 chế độ, không trùng", () => {
    const tasks = VISION_TASK_OPTIONS.map((o) => o.task);
    expect(new Set(tasks).size).toBe(5);
    expect(tasks).toEqual(expect.arrayContaining(["auto", "hmi-screen", "nameplate", "alarm", "product-sample"]));
  });

  it("nhận ra kết quả engine nội bộ (không đọc ảnh)", () => {
    const local = runLocalVisionFallback({ imageBase64: "", mediaType: "image/png", task: "alarm", hint: { modelCode: "RC6" } });
    expect(isVisionGuideOnly(local)).toBe(true);
    expect(isVisionGuideOnly(cloudResult())).toBe(false);
    expect(visionReportText(local, { task: "alarm", modelCode: "RC6" })).toContain("chưa đọc số từ ảnh");
  });

  it("báo cáo chứa số đọc, độ tin cậy, nhãn, mã lỗi kèm bước kiểm tra, điểm chưa chắc", () => {
    const text = visionReportText(cloudResult(), { task: "alarm", modelCode: "RC6", note: "băng tải dừng" });
    expect(text).toContain("Máy: RC6 · HMI Windows");
    expect(text).toContain("Ghi chú: băng tải dừng");
    expect(text).toContain("- Tần số: 48,5 Hz (Rõ)");
    expect(text).toContain("- Dòng: 3.? (Mờ — cần đọc lại)");
    expect(text).toContain("[Cần kiểm tra] Kích cỡ ngoài dải chuẩn");
    expect(text).toContain("- Hãng: Inovance");
    expect(text).not.toContain("Model: null");
    expect(text).toMatch(/Err04 — .+/);
    expect(text).toContain("Kiểm tra:");
    expect(text).toContain("Chữ số cuối của dòng điện bị loá.");
    expect(text).toContain("Nguồn phân tích: cloud-test-model");
  });

  it("câu hỏi nhật ký gọn và có ngữ cảnh máy", () => {
    expect(visionQuestionText({ task: "nameplate", modelCode: " BS5 ", note: "" })).toBe("[Ảnh] Nhãn thông số · BS5");
  });

  it("câu hỏi tiếp cho AI Kỹ sư giữ trong giới hạn API và cấm tự đặt số", () => {
    const res = cloudResult();
    res.analysis.summary = "x".repeat(20000);
    const prompt = buildVisionFollowUpPrompt(res, { task: "alarm", modelCode: "RC6" });
    expect(prompt.length).toBeLessThanOrEqual(6000);
    expect(prompt).toContain("không tự đặt số");
  });

  it("định dạng giá trị và dung lượng", () => {
    expect(formatReadingValue({ value: "16", unit: " " })).toBe("16");
    expect(formatReadingValue({ value: "0,6", unit: "MPa" })).toBe("0,6 MPa");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(300 * 1024)).toBe("300 KB");
    expect(formatBytes(4.2 * 1024 * 1024)).toBe("4,2 MB");
  });

  it("base64ByteLength tính đúng phần đệm", () => {
    expect(base64ByteLength(Buffer.from("abc").toString("base64"))).toBe(3);
    expect(base64ByteLength(Buffer.from("abcd").toString("base64"))).toBe(4);
    expect(base64ByteLength(Buffer.from("abcde").toString("base64"))).toBe(5);
  });

  it("làm giàu: nhận model từ danh mục khi có", () => {
    expect(findMachine("RC6")?.code).toBe("RC6");
  });
});
