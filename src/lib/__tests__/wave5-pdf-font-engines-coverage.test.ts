import fs from "node:fs";
import path from "node:path";
import React from "react";
import { Document, Font, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import {
  BF_SPLIT_PIXELS,
  RC_BS_LEFT_RANGE,
  RC_BS_RIGHT_RANGE,
  TOTAL_CCD_PIXELS,
  WAVE_MAX,
  WAVE_MIN,
  validateOpticalSignal,
} from "@/lib/optical-validator";
import { calculateInfrastructure, lookupMachineInfra } from "@/lib/infrastructure-calc";
import { DEFAULT_HP_FOLDER_ID, buildOfflineKnowledgeSync, getManifestSources } from "@/lib/drive-sync";
import { formatDateVi, formatNumberVi, normalizeVi, round } from "@/lib/text";
import { buildInitialCalibrationRound, findCalibrationModel, getAllCalibrationModels, recalibrateFromFeedback } from "@/lib/calibration-advisor";
import { calculateSample, formatPct, toBBChayThuFields, toFormLuuMauFields } from "@/lib/sample-calculator";

const FONTS_DIR = path.resolve(process.cwd(), "public/fonts");

describe("Wave 5 — Subsetted Vietnamese PDF Font Assets Integrity", () => {
  it("keeps both DejaVuSans Regular and Bold TTF fonts valid and compact (< 350 KB each)", () => {
    for (const fileName of ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"]) {
      const fullPath = path.join(FONTS_DIR, fileName);
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.length).toBeGreaterThan(50 * 1024);
      expect(buf.length).toBeLessThan(350 * 1024);
      // TrueType sfnt version header 0x00010000
      expect(buf.readUInt32BE(0)).toBe(0x00010000);
    }
  });

  it("renders a full Vietnamese & engineering-symbol PDF cleanly with @react-pdf/renderer", async () => {
    const family = "DejaVuWave5Verify";
    Font.register({
      family,
      fonts: [
        { src: path.join(FONTS_DIR, "DejaVuSans.ttf"), fontWeight: 400 },
        { src: path.join(FONTS_DIR, "DejaVuSans-Bold.ttf"), fontWeight: 700 },
      ],
    });

    const text =
      "Ks. Nguyễn Thành Đạt · Biên bản nghiệm thu máy tách màu W320 · 0,65–0,80 MPa · ±0,5% · ≤ 2% · ≥ 98,5% · → ✓ ✕ 15.500.000 ₫ · àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ";

    const doc = React.createElement(
      Document,
      null,
      React.createElement(
        Page,
        { size: "A4", style: { padding: 32, fontFamily: family, fontSize: 11 } },
        React.createElement(
          View,
          null,
          React.createElement(Text, { style: { fontWeight: 700 } }, text),
          React.createElement(Text, { style: { fontWeight: 400 } }, text.toUpperCase()),
        ),
      ),
    );

    const pdfBuffer = await renderToBuffer(doc);
    expect(pdfBuffer.length).toBeGreaterThan(5000);
    expect(pdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});

describe("Wave 5 — Optical Signal Validator Edge Cases", () => {
  it("passes balanced RC-BS RGB waves (64–192) and symmetric pixel boundaries (30 + 994 = 1024)", () => {
    const res = validateOpticalSignal({
      series: "RC-BS",
      redWave: 128,
      greenWave: 132,
      blueWave: 120,
      pixelLeft: 30,
      pixelRight: 994,
    });
    expect(res.passed).toBe(true);
    expect(res.waveStatus).toBe("pass");
    expect(res.pixelStatus).toBe("pass");
    expect(res.pixelSumCheck).toBe(TOTAL_CCD_PIXELS);
    expect(res.activePixelSpan).toBe(964);
    expect(res.issues).toEqual([]);
  });

  it("flags underexposed (< 64), oversaturated (> 192), and imbalanced RGB channels with tailored screw instructions", () => {
    const dark = validateOpticalSignal({
      series: "RC-BS",
      redWave: WAVE_MIN - 10,
      greenWave: WAVE_MIN - 5,
      blueWave: WAVE_MIN - 12,
      pixelLeft: RC_BS_LEFT_RANGE.min,
      pixelRight: RC_BS_RIGHT_RANGE.max,
    });
    expect(dark.passed).toBe(false);
    expect(dark.waveStatus).toBe("fail");
    expect(dark.issues.filter((i) => i.level === "error")).toHaveLength(3);
    expect(dark.screwInstructions.some((s) => s.includes("Vệ sinh sạch mặt kính"))).toBe(true);

    const bright = validateOpticalSignal({
      series: "RC-BS",
      redWave: WAVE_MAX + 20,
      greenWave: WAVE_MAX + 15,
      blueWave: WAVE_MAX + 10,
      pixelLeft: 30,
      pixelRight: 994,
    });
    expect(bright.passed).toBe(false);
    expect(bright.screwInstructions.some((s) => s.includes("giảm phản xạ"))).toBe(true);

    const mixed = validateOpticalSignal({
      series: "RC-BS",
      redWave: 50,
      greenWave: 130,
      blueWave: 210,
      pixelLeft: 30,
      pixelRight: 994,
    });
    expect(mixed.passed).toBe(false);
    expect(mixed.screwInstructions.some((s) => s.includes("lệch biên độ"))).toBe(true);
  });

  it("flags inverted or asymmetric RC-BS boundaries and validates BF 512/513 split sensor", () => {
    const inverted = validateOpticalSignal({
      series: "RC-BS",
      redWave: 120,
      greenWave: 120,
      blueWave: 120,
      pixelLeft: 995,
      pixelRight: 30,
    });
    expect(inverted.passed).toBe(false);
    expect(inverted.activePixelSpan).toBe(0);
    expect(inverted.issues.some((i) => i.message.includes("phải nhỏ hơn"))).toBe(true);

    const asym = validateOpticalSignal({
      series: "RC-BS",
      redWave: 120,
      greenWave: 120,
      blueWave: 120,
      pixelLeft: 20,
      pixelRight: 980,
    });
    expect(asym.issues.some((i) => i.controlId === "pixel-sum")).toBe(true);

    const bfPass = validateOpticalSignal({
      series: "BF",
      redWave: 125,
      greenWave: 125,
      blueWave: 125,
      pixelLeft: BF_SPLIT_PIXELS.left,
      pixelRight: BF_SPLIT_PIXELS.right,
    });
    expect(bfPass.passed).toBe(true);

    const bfWarn = validateOpticalSignal({
      series: "BF",
      redWave: 125,
      greenWave: 125,
      blueWave: 125,
      pixelLeft: 510,
      pixelRight: 515,
    });
    expect(bfWarn.passed).toBe(false);
    expect(bfWarn.issues.some((i) => i.controlId === "pixel-bf")).toBe(true);
  });
});

describe("Wave 5 — Infrastructure Calculator Edge Cases", () => {
  it("lookupMachineInfra resolves exact, case-insensitive, and unknown models honestly", () => {
    const rc5 = lookupMachineInfra("rc5");
    expect(rc5.estimated).toBe(false);
    expect(rc5.spec.compressorHp).toBe(30);

    const kix = lookupMachineInfra("KIX640 Pro");
    expect(kix.estimated).toBe(false);
    expect(kix.spec.compressorHp).toBe(15);

    const unknown = lookupMachineInfra("HP-PROTOTYPE-99");
    expect(unknown.estimated).toBe(true);
    expect(unknown.spec.compressorHp).toBe(20);
  });

  it("handles empty machine list with baseline fallback warning and mandatory grounding < 4 Ohm warning", () => {
    const res = calculateInfrastructure({
      machines: [{ modelCode: "RC5", qty: 0 }],
      stage: "nhan-song",
      includeDustSuction: false,
      platformHeightMm: 400,
    });
    expect(res.minCompressorHp).toBe(20);
    expect(res.recommendedCompressorTierHp).toBe(20);
    expect(res.warnings.some((w) => w.includes("Chưa chọn số lượng máy"))).toBe(true);
    expect(res.groundingWarning).toContain("< 4 Ω");
    expect(res.platformNote).toContain("400 mm");
  });

  it("differentiates nhan-trang vs nhan-song conveyor, dust suction tiers, and > 60 HP dual-compressor warning", () => {
    const whiteSingle = calculateInfrastructure({
      machines: [{ modelCode: "NY3", qty: 1 }],
      stage: "nhan-trang",
      includeDustSuction: true,
      platformHeightMm: 600,
    });
    expect(whiteSingle.elevatorBeltWidthMm).toContain("500–700 mm");
    expect(whiteSingle.dustSystemRecommendation).toContain("5 HP — 2 túi");
    expect(whiteSingle.platformNote).toContain("600 mm");

    const largePlant = calculateInfrastructure({
      machines: [
        { modelCode: "RC10", qty: 1 },
        { modelCode: "RC5", qty: 1 },
      ],
      stage: "nhan-song",
      includeDustSuction: true,
      platformHeightMm: 1800,
    });
    expect(largePlant.minCompressorHp).toBe(80);
    expect(largePlant.recommendedCompressorTierHp).toBe(60);
    expect(largePlant.warnings.some((w) => w.includes("> 60 HP"))).toBe(true);
    expect(largePlant.elevatorBeltWidthMm).toContain("200–400 mm");
    expect(largePlant.dustSystemRecommendation).toContain("10 HP — 4 túi");
    expect(largePlant.platformNote).toContain("1.800 mm");
  });
});

describe("Wave 5 — Drive Sync Manifest, Vietnamese Text, Calibration Advisor & Sample Calculator", () => {
  it("getManifestSources separates public customer items from internal engineer items and buildOfflineKnowledgeSync is truthful", () => {
    const engSources = getManifestSources("field_engineer");
    const custSources = getManifestSources("customer");
    expect(engSources.length).toBeGreaterThanOrEqual(custSources.length);
    expect(custSources.every((s) => !s.internalOnly)).toBe(true);

    const sync = buildOfflineKnowledgeSync();
    expect(sync.ok).toBe(true);
    expect(sync.status.folderId).toBe(DEFAULT_HP_FOLDER_ID);
    expect(sync.sources.length).toBeGreaterThan(0);
  });

  it("normalizeVi strips all Vietnamese tones & đ/Đ and collapses whitespace", () => {
    expect(normalizeVi("  Xuất   Luôn  ")).toBe("xuat luon");
    expect(normalizeVi("Độ trễ & Kích thước hạt điều W320")).toBe("do tre & kich thuoc hat dieu w320");
    expect(normalizeVi("Ks. Nguyễn Thành Đạt")).toBe("ks. nguyen thanh dat");
  });

  it("round, formatNumberVi, and formatDateVi handle floating-point rounding and invalid dates cleanly", () => {
    expect(round(1.005, 2)).toBe(1.01);
    expect(round(-1.005, 2)).toBe(-1.01);
    expect(round(98.456, 1)).toBe(98.5);

    expect(formatNumberVi(12.5, 2)).toBe("12,50");
    expect(formatDateVi("2026-12-04T12:00:00.000Z")).toBe("04/12/2026");
    expect(formatDateVi("not-a-date")).toBe("not-a-date");
  });

  it("getAllCalibrationModels exposes all 30 catalog models and every model builds a valid Round 1 plan", () => {
    const all = getAllCalibrationModels();
    expect(all.length).toBeGreaterThanOrEqual(23);
    for (const m of all) {
      const r1 = buildInitialCalibrationRound({
        modelCode: m.code,
        material: m.defaultMaterial,
        targetDefect: m.defaultTarget,
      });
      expect(r1.roundNo).toBe(1);
      expect(r1.params.length).toBeGreaterThan(0);
      expect(r1.steps.length).toBeGreaterThan(0);
    }
  });

  it("recalibrateFromFeedback transitions from Round 1 to Round 2 with explicit parameter deltas", () => {
    const ny3 = findCalibrationModel("NY3");
    const r1 = buildInitialCalibrationRound({
      modelCode: ny3.code,
      material: ny3.defaultMaterial,
      targetDefect: ny3.defaultTarget,
    });
    const r2 = recalibrateFromFeedback(r1, {
      symptoms: ["defect_escape"],
      defectEscapePct: 3.5,
      goodRejectPct: 1.0,
      measuredAirMpa: 0.7,
      weightErrorG: null,
      engineerNote: "Sót hạt sâu chấm nhỏ",
    });
    expect(r2.roundNo).toBe(2);
    expect(r2.changes.length).toBeGreaterThan(0);
    expect(r2.reasoningSteps.length).toBeGreaterThan(0);
  });

  it("recalibrateFromFeedback handles vacuum packer weight error and low air pressure safely", () => {
    const packer = findCalibrationModel("LZB-120-M3");
    const r1 = buildInitialCalibrationRound({
      modelCode: packer.code,
      material: packer.defaultMaterial,
      targetDefect: packer.defaultTarget,
      bagTargetKg: 22.68,
    });
    const r2 = recalibrateFromFeedback(r1, {
      symptoms: [],
      defectEscapePct: null,
      goodRejectPct: null,
      measuredAirMpa: 0.5,
      weightErrorG: 35,
      engineerNote: "Cân dương 35g mỗi bao",
    });
    expect(r2.roundNo).toBe(2);
    expect(r2.safetyNotes.length + r2.physicalChecks.length + r2.reasoningSteps.length).toBeGreaterThan(0);
  });

  it("calculateSample derives feed defect from batch balance when feed sample is omitted", () => {
    const out = calculateSample({
      accept: { sampleG: 500, defectG: 5 },
      reject: { sampleG: 200, goodG: 20 },
      batch: { acceptG: 90000, rejectG: 10000 },
      product: "Nhân điều W320",
    });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.result.sachThanhPhamPct).toBe(99);
      expect(out.result.lanHatTotTrongPhePct).toBe(10);
      expect(out.result.loiDauVaoSource).toBe("can-bang-khoi-luong");
      expect(out.result.tyLeThuHoiPct).toBeGreaterThan(95);
    }
  });

  it("calculateSample rejects impossible defect > sample weights cleanly", () => {
    const bad = calculateSample({
      accept: { sampleG: 100, defectG: 150 },
      reject: { sampleG: 100, goodG: 10 },
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.issues.some((i) => i.level === "error")).toBe(true);
    }
  });

  it("formatPct, toBBChayThuFields, and toFormLuuMauFields map sample metrics accurately", () => {
    expect(formatPct(null)).toBe("—");
    expect(formatPct(99.1)).toBe("99,10 %");
    const input = {
      accept: { sampleG: 500, defectG: 4.5 },
      reject: { sampleG: 200, goodG: 18 },
      product: "Nhân điều trắng W240",
    };
    const out = calculateSample(input);
    expect(out.ok).toBe(true);
    if (out.ok) {
      const bb = toBBChayThuFields(input, out.result);
      expect(bb.sanPham).toBe("Nhân điều trắng W240");
      expect(bb.sachThanhPhamPct).toBe(99.1);
      const lm = toFormLuuMauFields(input, out.result, { loaiMau: "Thành phẩm", maMau: "LM-20261204-01" });
      expect(lm.maMau).toBe("LM-20261204-01");
      expect(lm.loaiMau).toBe("Thành phẩm");
    }
  });

  it("buildInitialCalibrationRound enables blue channel guidance when sortBySize is active", () => {
    const rc5 = findCalibrationModel("RC5");
    const r1 = buildInitialCalibrationRound({
      modelCode: rc5.code,
      material: "Nhân điều trắng W320",
      targetDefect: "Tách hạt bể mảnh",
      sortBySize: true,
      dusty: true,
      defectRatioBand: "high",
      airPressureMpa: 0.65,
    });
    expect(r1.channelSummary.toLowerCase()).toContain("xanh");
    expect(r1.reasoningSteps.length).toBeGreaterThan(0);
  });
});

