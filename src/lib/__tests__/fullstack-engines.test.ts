import { describe, expect, it } from "vitest";
import { calculateInfrastructure } from "@/lib/infrastructure-calc";
import { validateOpticalSignal } from "@/lib/optical-validator";
import {
  buildStep2HmiGuide,
  computeVncAdvancedPassword,
  proposeStep1Calibration,
} from "@/lib/calibration-engine";
import { DEFAULT_HP_FOLDER_ID, getManifestSources } from "@/lib/drive-sync";
import { runLocalCopilotFallback } from "@/lib/ai/local-rule-engine";

describe("Infrastructure Calculator", () => {
  it("tính đúng công suất máy nén tối thiểu, ổn áp kVA, băng tải nhân trắng & tiếp địa", () => {
    const out = calculateInfrastructure({
      machines: [
        { modelCode: "LMS4", qty: 1 },
        { modelCode: "FX4805-BS", qty: 1 },
      ],
      stage: "nhan-trang",
      platformHeightMm: 1800,
      includeDustSuction: true,
    });
    expect(out.minCompressorHp).toBe(50);
    expect(out.recommendedCompressorTierHp).toBe(50);
    expect(out.stabilizerKva).toBeGreaterThanOrEqual(15);
    expect(out.elevatorBeltWidthMm).toContain("500–700 mm");
    expect(out.dustSystemRecommendation).toContain("10 HP — 4 túi");
    expect(out.groundingWarning).toContain("TIẾP ĐỊA");
  });

  it("chọn gàu tải 200–400 mm cho nhân sống và quạt 5 HP 2 túi cho 1 máy nhỏ", () => {
    const out = calculateInfrastructure({
      machines: [{ modelCode: "NY3", qty: 1 }],
      stage: "nhan-song",
      platformHeightMm: 600,
      includeDustSuction: true,
    });
    expect(out.minCompressorHp).toBe(20);
    expect(out.elevatorBeltWidthMm).toContain("200–400 mm");
    expect(out.dustSystemRecommendation).toContain("5 HP — 2 túi");
  });
});

describe("Optical Signal & Pixel Validator", () => {
  it("đạt chuẩn khi sóng R/G/B trong 64–192 và biên RC/BS đối xứng 30 / 994 (tổng 1024)", () => {
    const res = validateOpticalSignal({
      series: "RC-BS",
      redWave: 132,
      greenWave: 128,
      blueWave: 140,
      pixelLeft: 30,
      pixelRight: 994,
    });
    expect(res.passed).toBe(true);
    expect(res.pixelSumCheck).toBe(1024);
  });

  it("báo lỗi và hướng dẫn vít (1),(2),(3) khi sóng quá thấp hoặc biên lệch", () => {
    const res = validateOpticalSignal({
      series: "RC-BS",
      redWave: 45,
      greenWave: 50,
      blueWave: 48,
      pixelLeft: 12,
      pixelRight: 980,
    });
    expect(res.passed).toBe(false);
    expect(res.waveStatus).toBe("fail");
    expect(res.pixelStatus).toBe("fail");
    expect(res.screwInstructions.join(" ")).toContain("(1)");
  });

  it("kiểm đúng mốc ghép cảm biến 512 / 513 cho dòng BF", () => {
    const okBf = validateOpticalSignal({
      series: "BF",
      redWave: 120,
      greenWave: 120,
      blueWave: 120,
      pixelLeft: 512,
      pixelRight: 513,
    });
    expect(okBf.passed).toBe(true);
  });
});

describe("Strict 2-Step Calibration & VNC Password Helper", () => {
  it("bắt buộc chọn kênh Xanh lam khi bắn kích cỡ và giữ nguyên tên nút tiếng Việt ở Bước 2", () => {
    const input = {
      modelCode: "BS1200DY-FX",
      keepProduct: "Nhân điều W240",
      rejectDefect: "Hạt bể mảnh sai kích cỡ",
      sortBySize: true,
      xuatLuon: false,
    };
    const p1 = proposeStep1Calibration(input);
    expect(p1.colorChannel).toBe("Xanh lam");
    expect(p1.confirmQuestions).toHaveLength(3);

    const g2 = buildStep2HmiGuide(input, p1);
    const allButtons = g2.steps.flatMap((s) => s.buttonPath);
    expect(allButtons).toContain("Cài đặt thông số");
    expect(allButtons).toContain("Chế độ bắn");
    expect(allButtons).toContain("Kích cỡ: 16");
    expect(allButtons).toContain("Giới hạn độ sáng dưới: 10–20");
    expect(allButtons).toContain("Cđ bộ nhớ");
  });

  it("tính đúng mật khẩu kỹ thuật nâng cao 6010-0784-1291-0301 -> 0411", () => {
    const out = computeVncAdvancedPassword("6010-0784-1291-0301");
    expect(out.valid).toBe(true);
    expect(out.rawLast4).toBe("0301");
    expect(out.advancedPassword).toBe("0411");
  });
});

describe("HP Knowledge Manifest & Role Filtering + Local Copilot", () => {
  it("đủ 12 file Google Drive + 2 Web URLs cho kỹ sư và ẩn tài liệu nội bộ khi role = customer", () => {
    expect(DEFAULT_HP_FOLDER_ID).toBe("1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL");
    const staffSources = getManifestSources("field_engineer");
    expect(staffSources).toHaveLength(14);
    expect(staffSources.filter((s) => s.kind === "gdrive")).toHaveLength(12);
    expect(staffSources.filter((s) => s.kind === "web")).toHaveLength(2);

    const customerSources = getManifestSources("customer");
    expect(customerSources.every((s) => !s.internalOnly)).toBe(true);
    expect(customerSources.length).toBeLessThan(staffSources.length);
  });

  it("Local Rule Engine trả lời chính xác mã lỗi biến tần Err04 khi offline", () => {
    const res = runLocalCopilotFallback({ question: "Máy báo lỗi Err04 trên biến tần băng tải" });
    expect(res.ok).toBe(true);
    expect(res.answer).toContain("Err04");
  });
});
