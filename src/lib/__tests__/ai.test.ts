import { describe, expect, it } from "vitest";
import { buildHmiLabelHints, buildKnowledgeBase } from "@/lib/ai/knowledge";
import { enrichVision } from "@/lib/ai/vision";
import type { VisionAnalysis } from "@/types/contracts";

describe("knowledge base", () => {
  it("tất định (cho prompt caching) và chứa cờ dữ liệu", () => {
    const kb = buildKnowledgeBase();
    expect(buildKnowledgeBase()).toBe(kb);
    expect(kb).toContain("[DISCREPANCY] 128 vs 64 súng");
    expect(kb).toContain("[DISCREPANCY] 70–120 vs 80–120 túi/h");
    expect(kb).toContain("Đang cập nhật từ Kỹ sư trưởng");
    expect(kb).toContain('"Lây nhiễm" [number] dải 0–16');
    expect(kb).toContain("192.168.1.100");
    expect(kb).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/); // không có timestamp
  });

  it("gợi ý nhãn có cả 2 hệ", () => {
    const hints = buildHmiLabelHints();
    expect(hints).toContain("Phân tích thông minh");
    expect(hints).toContain("Kiểm tra van khí đơn");
  });
});

describe("enrichVision", () => {
  const analysis: VisionAnalysis = {
    detectedType: "alarm-screen",
    hmiSystem: "windows",
    screenTitle: null,
    readings: [{ label: "Sóng nền", value: "250", unit: null, confidence: "high" }],
    nameplate: { brand: null, model: "rc6", serial: null, voltage: null, power: null, manufactureDate: null },
    alarmCodes: ["ERR 4", "Err14"],
    summary: "Biến tần hiển thị Err04.",
    uncertainties: [],
  };

  it("tra mã lỗi Inovance, khớp model, kiểm dải đọc được", () => {
    const e = enrichVision(analysis);
    expect(e.inverterFaults.map((f) => f.code)).toEqual(["Err04", "Err14"]);
    expect(e.matchedModel?.code).toBe("RC6");
    expect(e.readingIssues[0]).toMatchObject({ controlId: "song-nen", level: "warning" });
  });
});
