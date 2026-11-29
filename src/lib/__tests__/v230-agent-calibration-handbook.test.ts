import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildInitialCalibrationRound,
  getAllCalibrationModels,
  recalibrateFromFeedback,
} from "@/lib/calibration-advisor";
import { runHopphatAgent } from "@/lib/ai/hopphat-agent";
import {
  COLOR_MODES_14,
  DEEP_LEARNING_LABELS,
  FIELD_6_TROUBLES,
  FLOW_1_LAYER_8_PASSES,
  FLOW_2_LAYER_8_PASSES,
  PRESTART_7_CHECKLIST,
} from "@/data/calibration-handbook";

describe("Full 30-Model Calibration Advisor & Closed-Loop Iterative Reasoning", () => {
  it("bao phủ đủ 30 model Hợp Phát và mọi model đều sinh được bảng thông số + các bước nhập máy Vòng 1", () => {
    const models = getAllCalibrationModels();
    expect(models.length).toBeGreaterThanOrEqual(30);

    for (const m of models) {
      const r1 = buildInitialCalibrationRound({
        modelCode: m.code,
        material: m.defaultMaterial,
        targetDefect: m.defaultTarget,
      });
      expect(r1.roundNo).toBe(1);
      expect(r1.params.length, `Model ${m.code} thiếu bảng thông số`).toBeGreaterThanOrEqual(5);
      expect(r1.steps.length, `Model ${m.code} thiếu hướng dẫn từng bước`).toBeGreaterThanOrEqual(2);
      expect(r1.nextQuestion.length).toBeGreaterThan(20);
    }
  });

  it("suy luận chính xác Vòng 2 khi báo còn sót phế 3,5% (tăng độ nhạy, giảm điểm lỗi & rung)", () => {
    const r1 = buildInitialCalibrationRound({
      modelCode: "P-LQL5",
      material: "Nhân điều trắng W240",
      targetDefect: "Sâu chấm, lụa lưng",
    });
    const oldSens = Number(r1.params.find((p) => p.id === "sensitivity_main")?.value);

    const r2 = recalibrateFromFeedback(r1, {
      symptoms: ["defect_escape"],
      defectEscapePct: 3.5,
    });

    const newSens = Number(r2.params.find((p) => p.id === "sensitivity_main")?.value);
    expect(r2.roundNo).toBe(2);
    expect(newSens).toBeGreaterThan(oldSens);
    expect(r2.changes.length).toBeGreaterThanOrEqual(2);
    expect(r2.reasoningSteps[0]).toContain("3.5%");
  });

  it("xử lý chuẩn trường hợp mâu thuẫn VỪA sót phế VỪA bắn nhầm hạt tốt (giảm cấp liệu & xung thổi thay vì đẩy độ nhạy)", () => {
    const r1 = buildInitialCalibrationRound({
      modelCode: "LMS4",
      material: "Nhân điều trắng W320",
      targetDefect: "Lụa kim, sâu chấm",
    });
    const oldFeeder = Number(r1.params.find((p) => p.id === "feeder_vib")?.value);
    const oldSens = Number(r1.params.find((p) => p.id === "sensitivity_main")?.value);

    const r2 = recalibrateFromFeedback(r1, {
      symptoms: ["defect_escape", "good_reject"],
    });

    const newFeeder = Number(r2.params.find((p) => p.id === "feeder_vib")?.value);
    const newSens = Number(r2.params.find((p) => p.id === "sensitivity_main")?.value);
    expect(newFeeder).toBeLessThan(oldFeeder);
    expect(newSens).toBe(oldSens);
    expect(r2.reasoningSteps[0]).toContain("chồng lớp");
  });

  it("tính đúng mức bù rơi tự do (In-flight Drop) khi máy cân CS-AP3/S bị dư +40 g", () => {
    const r1 = buildInitialCalibrationRound({
      modelCode: "CS-AP3/S",
      material: "Nhân điều xuất khẩu",
      targetDefect: "Đóng bao 22,68 kg",
      bagTargetKg: 22.68,
    });
    const oldDrop = Number(r1.params.find((p) => p.id === "inflight_drop_g")?.value);

    const r2 = recalibrateFromFeedback(r1, {
      symptoms: ["weight_drift"],
      weightErrorG: 40,
    });

    const newDrop = Number(r2.params.find((p) => p.id === "inflight_drop_g")?.value);
    expect(newDrop).toBe(oldDrop + 30);
  });

  it("đề xuất đúng hiệu chỉnh cho X-Ray KIX640 Pro báo giả và máy nén khí ACOMP nóng dầu", () => {
    const xray1 = buildInitialCalibrationRound({ modelCode: "KIX640 Pro", material: "Nhân điều", targetDefect: "Đá, cao su" });
    const xray2 = recalibrateFromFeedback(xray1, { symptoms: ["xray_false_alarm"] });
    expect(xray2.physicalChecks.join(" ")).toContain("Empty Belt");

    const comp1 = buildInitialCalibrationRound({ modelCode: "ACOMP", material: "Khí nén", targetDefect: "Ổn định 0,7 MPa" });
    const comp2 = recalibrateFromFeedback(comp1, { symptoms: ["high_oil_temp"] });
    expect(comp2.changes.some((c) => c.paramId === "unload_pressure_bar")).toBe(true);
  });
});

describe("Hopphat Field AI Agent & Uploaded Calibration Handbook Integration", () => {
  it("trả lời nhanh & chính xác thông số máy, so sánh 2 máy, tính mật khẩu VNC, mã lỗi biến tần và phản hồi hiệu chỉnh", () => {
    const resSpec = runHopphatAgent({ question: "Thông số kỹ thuật máy P-LQL5?" });
    expect(resSpec.ok).toBe(true);
    expect(resSpec.latencyMs).toBeLessThan(150);
    expect(resSpec.answer).toContain("6.357");
    expect(resSpec.answer).toContain("2.550 kg");

    const resCmp = runHopphatAgent({ question: "So sánh LQ4 và LMS4" });
    expect(resCmp.answer).toContain("LQ4");
    expect(resCmp.answer).toContain("LMS4");
    expect(resCmp.toolsUsed.some((t) => t.tool === "compare_machines")).toBe(true);

    const resVnc = runHopphatAgent({ question: "Mật khẩu VNC cho mã 6010-0784-1291-0301" });
    expect(resVnc.answer).toContain("0411");

    const resFeedback = runHopphatAgent({ question: "Chưa được, máy LMS4 vẫn còn sót hạt sâu 3%" });
    expect(resFeedback.toolsUsed.some((t) => t.tool === "feedback_recalibrator")).toBe(true);
    expect(resFeedback.answer).toContain("Vòng 2");
  });

  it("trả lời chuẩn nội dung Cẩm nang Canh chỉnh Hợp Phát (Dò Độ trễ, 14 chế độ màu HSV, Deep Learning P-LQS4, nước bắn & AFI)", () => {
    const resDelay = runHopphatAgent({ question: "Quy trình dò Độ trễ mới Mở mới Giữ mới?" });
    expect(resDelay.answer).toContain("1 van hơi");

    const resHsv = runHopphatAgent({ question: "Giải thích 14 chế độ bắn màu và quy tắc HSV" });
    expect(resHsv.answer).toContain("blue-l");
    expect(resHsv.answer).toContain("Màu đậm");

    const resDl = runHopphatAgent({ question: "Cách phân tầng Deep Learning trên P-LQS4 tách LUA KIM?" });
    expect(resDl.answer).toContain("xopi_smallskin");
    expect(resDl.answer).toContain("64 đèn/ô");

    const resPass = runHopphatAgent({ question: "Quy trình nước bắn 1 tầng và chuẩn lỗ sàng AFI?" });
    expect(resPass.answer).toContain("600–750 kg/h/máng");
    expect(resPass.answer).toContain("7,5 mm");
  });

  it("dữ liệu Cẩm nang Canh chỉnh đầy đủ cấu trúc và TUYỆT ĐỐI không chứa số điện thoại SOS", () => {
    expect(COLOR_MODES_14).toHaveLength(14);
    expect(DEEP_LEARNING_LABELS).toHaveLength(6);
    expect(FLOW_1_LAYER_8_PASSES).toHaveLength(8);
    expect(FLOW_2_LAYER_8_PASSES).toHaveLength(8);
    expect(PRESTART_7_CHECKLIST).toHaveLength(7);
    expect(FIELD_6_TROUBLES).toHaveLength(6);

    const rawFile = fs.readFileSync(
      path.resolve(process.cwd(), "src/data/calibration-handbook.ts"),
      "utf8",
    );
    expect(rawFile).not.toContain("0832 093 093");
    expect(rawFile).not.toContain("0832093093");
  });
});
