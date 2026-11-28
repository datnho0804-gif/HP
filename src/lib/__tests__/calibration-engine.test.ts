import { describe, expect, it } from "vitest";
import {
  buildWindowsMemoryMap,
  createWizard,
  createWizardForModel,
  describePoint,
  extractVncCode,
  findFreeMemorySlot,
  getDefaultValues,
  getLanRemoteDefaults,
  isReverseEject,
  linuxModelNames,
  matchReadingsToControls,
  parseWizardCommand,
  quickTestSequence,
  recipeFromWizard,
  summarizeCalibration,
  validateRecipe,
  validateValues,
  validateValveNumber,
  wizardReducer,
} from "@/lib/calibration-engine";
import type { Recipe } from "@/types/contracts";

const recipe = (over: Partial<Recipe>): Recipe => ({
  id: over.id ?? "r1",
  passportId: "p1",
  hmiSystem: "windows",
  slot: 1,
  name: "Ô nhớ 1",
  values: {},
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...over,
});

describe("Windows wizard", () => {
  it("mặc định Kích cỡ: 16 và có 2 bước", () => {
    const s = createWizard("windows", { modelCode: "RC6" });
    expect(s.totalSteps).toBe(2);
    expect(s.values["kich-co"]).toBe(16);
    expect(getDefaultValues("windows")).toEqual({ "kich-co": 16 });
  });

  it('"xuất luôn" bỏ qua Bước 1 (kể cả gõ không dấu)', () => {
    for (const text of ["xuất luôn", "Xuat Luon", "  XUẤT LUÔN nhé "]) {
      const s = wizardReducer(createWizard("windows"), { type: "COMMAND", text });
      expect(s.currentStep).toBe(2);
      expect(s.skippedSteps).toEqual([1]);
    }
  });

  it("đi bình thường thì không đánh dấu bỏ qua", () => {
    let s = createWizard("windows");
    s = wizardReducer(s, { type: "NEXT" });
    s = wizardReducer(s, { type: "XUAT_LUON" });
    expect(s.skippedSteps).toEqual([]);
    expect(s.completedSteps).toEqual([1]);
  });

  it("FINISH bị chặn khi có lỗi (Cđ bộ nhớ 41), qua khi sửa", () => {
    let s = createWizard("windows", { modelCode: "RC6" });
    s = wizardReducer(s, { type: "XUAT_LUON" });
    s = wizardReducer(s, { type: "SET_VALUE", controlId: "cd-bo-nho", value: 41 });
    s = wizardReducer(s, { type: "FINISH" });
    expect(s.finished).toBe(false);
    expect(s.issues.some((i) => i.level === "error" && i.controlId === "cd-bo-nho")).toBe(true);
    s = wizardReducer(s, { type: "SET_VALUE", controlId: "cd-bo-nho", value: 12 });
    s = wizardReducer(s, { type: "FINISH" });
    expect(s.finished).toBe(true);
  });

  it("Sóng nền 64–192, Canh biên 25–35 / 989–999 (warning)", () => {
    const ok = validateValues("windows", { "song-nen": 128, "canh-bien-dau": 30, "canh-bien-cuoi": 994 }, { modelCode: "RC6" });
    expect(ok).toEqual([]);
    const bad = validateValues("windows", { "song-nen": 200, "canh-bien-dau": 40, "canh-bien-cuoi": 980 }, { modelCode: "BS300DY-FX" });
    expect(bad.filter((i) => i.level === "warning").map((i) => i.controlId).sort()).toEqual(["canh-bien-cuoi", "canh-bien-dau", "song-nen"]);
  });

  it("BF: tham chiếu Canh biên 512/513 (info, không cảnh báo dải RC/BS)", () => {
    expect(validateValues("windows", { "canh-bien-dau": 512, "canh-bien-cuoi": 513 }, { modelCode: "BF1200CJ-2FX" })).toEqual([]);
    const off = validateValues("windows", { "canh-bien-dau": 30, "canh-bien-cuoi": 513 }, { modelCode: "BF1200CJ-2FX" });
    expect(off).toHaveLength(1);
    expect(off[0]).toMatchObject({ level: "info", controlId: "canh-bien-dau" });
  });

  it("cảnh báo nhầm hệ HMI", () => {
    const issues = validateValues("windows", { "lay-nhiem": 3 }, { modelCode: "NY3" });
    expect(issues.some((i) => i.message.includes("Lây nhiễm"))).toBe(true);
    expect(issues.some((i) => i.message.includes("thuộc HMI linux"))).toBe(true);
  });

  it("VNC Htrợ từ xa: lấy 4 số cuối", () => {
    expect(extractVncCode("123 456 789").code).toBe("6789");
    expect(extractVncCode("12").code).toBeNull();
  });

  it("40 ô Cđ bộ nhớ", () => {
    const list = [recipe({ id: "a", slot: 1 }), recipe({ id: "b", slot: 40 }), recipe({ id: "c", slot: 2, passportId: "p2" })];
    const map = buildWindowsMemoryMap(list, "p1");
    expect(map).toHaveLength(40);
    expect(map[0]?.id).toBe("a");
    expect(map[39]?.id).toBe("b");
    expect(findFreeMemorySlot(list, "p1")).toBe(2);
    expect(validateRecipe(recipe({ id: "x", slot: 1 }), list).some((i) => i.message.includes("ghi đè"))).toBe(true);
    expect(validateRecipe(recipe({ id: "x", slot: 0 }), list).some((i) => i.level === "error")).toBe(true);
  });
});

describe("Linux (AMD NY3)", () => {
  it("mặc định Kích thước 16, Chu kỳ thổi 15 s, Thời gian cách 8 phút, van 192", () => {
    const s = createWizardForModel("NY3")!;
    expect(s.system).toBe("linux");
    expect(s.totalSteps).toBe(4);
    expect(s.context.valveCount).toBe(192);
    expect(s.values).toMatchObject({ "kich-thuoc": 16, "chu-ky-thoi": 15, "thoi-gian-cach": 8 });
  });

  it("Lây nhiễm 0–16 là lỗi cứng", () => {
    expect(validateValues("linux", { "lay-nhiem": 16 })).toEqual([]);
    expect(validateValues("linux", { "lay-nhiem": 17 })[0]?.level).toBe("error");
    expect(validateValues("linux", { "lay-nhiem": 2.5 })[0]?.level).toBe("error");
  });

  it("Sáng = bắn ngược; enum ngoài danh sách bị chặn", () => {
    expect(isReverseEject({ "toi-sang": "sang" })).toBe(true);
    expect(isReverseEject({ "toi-sang": "toi" })).toBe(false);
    expect(validateValues("linux", { "toc-do": "nhanh" })[0]?.level).toBe("error");
    expect(validateValues("linux", { "toc-do": "doc-lap" })).toEqual([]);
  });

  it("Điểm: 100 ≈ hạt tiêu, 240 ≈ hạt điều", () => {
    expect(describePoint(110)).toMatchObject({ nearest: 100, label: "≈ hạt tiêu" });
    expect(describePoint(230)).toMatchObject({ nearest: 240, label: "≈ hạt điều" });
  });

  it("Kiểm tra nhanh 1→192, van đơn 1–192", () => {
    const seq = quickTestSequence();
    expect(seq[0]).toBe(1);
    expect(seq.at(-1)).toBe(192);
    expect(seq).toHaveLength(192);
    expect(validateValveNumber(192)).toBeNull();
    expect(validateValveNumber(193)?.level).toBe("error");
  });

  it("ĐK từ xa mặc định 192.168.1.100 / 0000", () => {
    expect(getLanRemoteDefaults()).toEqual({ ip: "192.168.1.100", password: "0000", menuLabel: "ĐK từ xa" });
  });

  it("không có lệnh xuất luôn trên Linux", () => {
    const s = wizardReducer(createWizard("linux"), { type: "XUAT_LUON" });
    expect(s.currentStep).toBe(1);
    expect(s.issues.some((i) => i.field === "command")).toBe(true);
  });

  it("recipe Linux lấy tên Cấu hình (Add Model), kiểm tên trùng", () => {
    let s = createWizard("linux", { modelCode: "NY3" });
    s = wizardReducer(s, { type: "SET_VALUE", controlId: "cau-hinh", value: "Điều W320" });
    const r = recipeFromWizard(s, { passportId: "p1" });
    expect(r).toMatchObject({ hmiSystem: "linux", slot: null, name: "Điều W320" });
    const existing = [recipe({ id: "o", hmiSystem: "linux", slot: null, name: "dieu w320" })];
    expect(validateRecipe({ ...r, id: "n", createdAt: "", updatedAt: "" }, existing).some((i) => i.message.includes("đã tồn tại"))).toBe(true);
    expect(linuxModelNames([...existing, recipe({ id: "z", hmiSystem: "linux", slot: null, name: "Bột" })], "p1")).toEqual(["Bột", "dieu w320"]);
  });
});

describe("Tiện ích", () => {
  it("parse lệnh", () => {
    expect(parseWizardCommand("windows", "tiếp")).toEqual({ type: "NEXT" });
    expect(parseWizardCommand("windows", "Bước 2")).toEqual({ type: "GOTO", step: 2 });
    expect(parseWizardCommand("windows", "abc")).toBeNull();
  });

  it("tóm tắt dùng nhãn HMI nguyên văn", () => {
    const text = summarizeCalibration("linux", { "lay-nhiem": 4, "toi-sang": "sang", "chu-ky-thoi": 15 });
    expect(text).toContain("Súng hơi › Lây nhiễm: 4");
    expect(text).toContain("Độ nhạy › Tối / Sáng: Sáng (Bắn ngược)");
    expect(text).toContain("Thổi bụi › Chu kỳ thổi: 15 s");
  });

  it("ghép nhãn Vision với control và kiểm dải", () => {
    const { matched, issues } = matchReadingsToControls("windows", [
      { label: "Sóng nền:", value: "210", unit: null, confidence: "high" },
      { label: "Không liên quan", value: "1", unit: null, confidence: "low" },
    ]);
    expect(matched).toHaveLength(1);
    expect(matched[0]?.value).toBe(210);
    expect(issues[0]).toMatchObject({ level: "warning", controlId: "song-nen" });
  });
});
