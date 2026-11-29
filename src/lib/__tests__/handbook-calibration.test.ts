import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  createHandbookBookmark,
  detectSizeSorting,
  generateCalibrationStep2,
  guideToPlainText,
  isAiRecommended,
  proposeCalibrationStep1,
  resolveHandbookMachine,
} from "@/lib/handbook-calibration";
import { TechOpsDB } from "@/lib/db";

describe("Cẩm nang 2 bước — nhận biết yêu cầu", () => {
  it("chỉ bật phân size khi lỗi cần loại có cỡ hạt, không bật chỉ vì thành phẩm là W320", () => {
    expect(detectSizeSorting("W320", "Lụa kim, Sâu")).toBe(false);
    expect(detectSizeSorting("W320", "W450, LP, SP")).toBe(true);
    expect(detectSizeSorting("W240", "hạt vỡ")).toBe(true);
    expect(detectSizeSorting("Phân size W240", "Đen")).toBe(true);
  });

  it("phân biệt 'vỏ' (vỏ lụa) với 'vỡ' (hạt bể)", () => {
    expect(detectSizeSorting("Nhân sống", "Vỏ / 50-50 / Sọ khỉ")).toBe(false);
    expect(detectSizeSorting("Nhân sống", "Vỡ")).toBe(true);
  });

  it("gợi ý Thông minh – AI cho lỗi phức tạp", () => {
    expect(isAiRecommended("Lụa lưng")).toBe(true);
    expect(isAiRecommended("Sọ khỉ")).toBe(true);
    expect(isAiRecommended("Đen")).toBe(false);
  });
});

describe("Cẩm nang 2 bước — hồ sơ máy", () => {
  it("BS1200DY-2FX là băng tải 2 tầng 4 máng, có ghi chú bảng kênh", () => {
    const { profile } = resolveHandbookMachine("bs1200dy-2fx");
    expect(profile).toMatchObject({ code: "BS1200DY-2FX", structure: "bang-tai", decks: 2, chutes: 4, hmiSystem: "windows" });
    expect(profile.channelNote).toContain("16 camera");
  });

  it("RC7 là máng trượt 1 tầng 7 máng", () => {
    const { profile } = resolveHandbookMachine("RC7");
    expect(profile).toMatchObject({ structure: "mang-truot", decks: 1, chutes: 7, known: true });
  });

  it("mã lạ: không bịa cấu hình, có cảnh báo", () => {
    const { profile, warnings } = resolveHandbookMachine("ZZ999");
    expect(profile.known).toBe(false);
    expect(profile.chutes).toBeNull();
    expect(warnings.join(" ")).toContain("Chưa có mã máy");
  });

  it("máy không phải máy bắn màu ⇒ cảnh báo", () => {
    const { warnings } = resolveHandbookMachine("LZB-120-M3");
    expect(warnings.join(" ")).toContain("không phải máy bắn màu");
  });
});

describe("Cẩm nang 2 bước — Bước 1 & Bước 2", () => {
  it("phân size ⇒ bắt buộc nền Xanh lam (mã A) và nước Bắn Size", () => {
    const p = proposeCalibrationStep1({ modelCode: "LQ4", goodProduct: "W320", defectToReject: "W450, LP" });
    expect(p.backgroundPlate).toBe("Xanh lam");
    expect(p.backgroundCode).toBe("A");
    expect(p.backgroundReason).toContain("phân size");
    expect(p.recommendedPass).toBe("Bắn Size");
    expect(p.sortingModes.some((m) => m.includes("Bắn nhỏ"))).toBe(true);
    expect(p.confirmationQuestions.length).toBeLessThanOrEqual(3);
  });

  it("máy 2 tầng + sâu ⇒ Bắn Sâu Sâu, có phế/thành phẩm theo Cẩm nang và năng suất ước tính", () => {
    const p = proposeCalibrationStep1({ modelCode: "BS1200DY-2FX", goodProduct: "W320", defectToReject: "Sâu, Đen" });
    expect(p.recommendedPass).toBe("Bắn Sâu Sâu");
    expect(p.passDetail).not.toBeNull();
    expect(p.throughputHint).toMatch(/500–650 kg\/h\/máng/);
    expect(p.throughputHint).toContain("4 máng");
    expect(p.aiRecommended).toBe(true);
  });

  it("chỉ lỗi đen trên máy 1 tầng ⇒ nền Trắng (mã B), Bắn Trắng 1", () => {
    const p = proposeCalibrationStep1({ modelCode: "RC5", goodProduct: "WS", defectToReject: "Đen" });
    expect(p.backgroundPlate).toBe("Trắng");
    expect(p.backgroundCode).toBe("B");
    expect(p.recommendedPass).toBe("Bắn Trắng 1");
  });

  it("xuất luôn (không xác nhận) vs có xác nhận", () => {
    const input = { modelCode: "BS1200DY-2FX", goodProduct: "W320", defectToReject: "Lụa kim, Sâu" };
    const p = proposeCalibrationStep1(input);
    const quick = generateCalibrationStep2(input, p);
    expect(quick.bypassedConfirmation).toBe(true);
    expect(quick.sections.map((s) => s.id)).toEqual(["pre-checks", "modes", "sensitivity", "delay-memory", "factory-tuning"]);

    const confirmed = generateCalibrationStep2(input, p, { inputDefectLevel: "cao", priority: "sach_toi_da", extraNotes: "Lô hàng ẩm" });
    expect(confirmed.bypassedConfirmation).toBe(false);
    const tuning = confirmed.sections.find((s) => s.id === "factory-tuning")!;
    expect(tuning.steps.join(" ")).toContain("sạch tối đa");
    expect(tuning.steps.join(" ")).toContain("Lô hàng ẩm");
  });

  it("giữ nguyên tên nút HMI và có cảnh báo mốc khởi điểm", () => {
    const input = { modelCode: "RC7", goodProduct: "W240", defectToReject: "Lụa lưng" };
    const guide = generateCalibrationStep2(input, proposeCalibrationStep1(input));
    const text = guideToPlainText(guide);
    for (const label of ["Cđ nền", "Cđ c. liệu", "Cđ bộ nhớ", "Độ trễ mới", "Mở mới", "Giữ mới", "Svm Ana"]) {
      expect(text).toContain(label);
    }
    expect(guide.disclaimer).toContain("mốc khởi điểm");
  });
});

describe("Cẩm nang 2 bước — lưu hướng dẫn (Dexie v5)", () => {
  it("lưu và đọc lại bookmark", async () => {
    const db = new TechOpsDB(`hb-test-${Math.random()}`);
    const input = { modelCode: "lq4", goodProduct: " W320 ", defectToReject: "Lụa kim" };
    const guide = generateCalibrationStep2(input, proposeCalibrationStep1(input));
    const bm = createHandbookBookmark(input, guide, { id: "bm-1", now: "2026-11-29T00:00:00.000Z", notes: " ca sáng " });
    await db.handbookBookmarks.put(bm);
    const back = await db.handbookBookmarks.where("modelCode").equals("LQ4").first();
    expect(back?.goodProduct).toBe("W320");
    expect(back?.notes).toBe("ca sáng");
    expect(back?.guide.sections.length).toBe(5);
    db.close();
  });
});
