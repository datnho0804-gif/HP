import { describe, expect, it } from "vitest";
import {
  buildSorter3dAiPrompt,
  computeDynamicPressureMpa,
  computeKpiSnapshot,
  computeThroughputTph,
  createInitialHmiState,
  evaluateAirJetTiming,
  evaluateParticleDetection,
  getPurityTone,
  isColorSorterModelCode,
  resolveSorterModelIdFromCode,
  SORTER_MACHINE_PRESETS,
  SORTER_MODEL_ORDER,
} from "@/lib/sorter3d-model";

describe("sorter3d-model — 3D Industrial Color Sorter & HMI engine", () => {
  it("All 6 representative AMD machine presets match Hopphat specs", () => {
    expect(SORTER_MODEL_ORDER).toHaveLength(6);
    expect(SORTER_MACHINE_PRESETS.AMD_RC5.chuteCount).toBe(5);
    expect(SORTER_MACHINE_PRESETS.AMD_RC5.valveCount).toBe(320);
    expect(SORTER_MACHINE_PRESETS.AMD_NY3E.chuteCount).toBe(3);
    expect(SORTER_MACHINE_PRESETS.AMD_NY3E.hasHsvControl).toBe(true);
    expect(SORTER_MACHINE_PRESETS.AMD_BS1200.architecture).toBe("belt");
    expect(SORTER_MACHINE_PRESETS.AMD_BS1200.defaultSizeThreshold).toBe(16);
    expect(SORTER_MACHINE_PRESETS.AMD_BF1200.defaultPixelStart).toBe(512);
    expect(SORTER_MACHINE_PRESETS.AMD_BF1200.defaultPixelEnd).toBe(513);
    expect(SORTER_MACHINE_PRESETS.AMD_BF1200.defaultHeavyMode).toBe(true);
    expect(SORTER_MACHINE_PRESETS.AMD_PLQL5.isDualStage).toBe(true);
    expect(SORTER_MACHINE_PRESETS.AMD_LM2.chuteCount).toBe(2);
  });

  it("Maps HP catalog machine codes to the closest 3D preset and filters non-sorters", () => {
    expect(resolveSorterModelIdFromCode("P-LQL5")).toBe("AMD_PLQL5");
    expect(resolveSorterModelIdFromCode("P-LQS4")).toBe("AMD_PLQL5");
    expect(resolveSorterModelIdFromCode("NY3")).toBe("AMD_NY3E");
    expect(resolveSorterModelIdFromCode("BS1200DY-FX")).toBe("AMD_BS1200");
    expect(resolveSorterModelIdFromCode("BF1200CJ-2FX")).toBe("AMD_BF1200");
    expect(resolveSorterModelIdFromCode("LM2")).toBe("AMD_LM2");
    expect(resolveSorterModelIdFromCode("RC7")).toBe("AMD_RC5");

    expect(isColorSorterModelCode("P-LQL5", "bang-tai-nhan-trang")).toBe(true);
    expect(isColorSorterModelCode("NY3", "mang-truot")).toBe(true);
    expect(isColorSorterModelCode("KIX640 Pro", "x-ray")).toBe(false);
    expect(isColorSorterModelCode("LZB-120-M3", "can-chan-khong")).toBe(false);
    expect(isColorSorterModelCode("ACOMP", "may-nen-khi")).toBe(false);
  });

  it("Optical detection responds to sensitivity, glass dust, and reverse mode", () => {
    const hmi = createInitialHmiState("AMD_RC5");
    const normalHit = evaluateParticleDetection({
      isDefect: true,
      defectCode: "DEN_TO",
      defectIntensity: 0.9,
      randomSample: 0.4,
      hmi,
      glassDustPct: 0,
      stage: 1,
    });
    expect(normalHit.matchedDefect).toBe(true);
    expect(normalHit.shouldFire).toBe(true);

    const overSensHmi = {
      ...hmi,
      channels: hmi.channels.map((c) => ({ ...c, sensitivity: 95 })),
    };
    const falsePos = evaluateParticleDetection({
      isDefect: false,
      defectCode: null,
      defectIntensity: 0,
      randomSample: 0.05,
      hmi: overSensHmi,
      glassDustPct: 0,
      stage: 1,
    });
    expect(falsePos.falsePositiveGood).toBe(true);
    expect(falsePos.shouldFire).toBe(true);

    const reverseHmi = { ...hmi, reverseMode: true };
    const revGood = evaluateParticleDetection({
      isDefect: false,
      defectCode: null,
      defectIntensity: 0,
      randomSample: 0.5,
      hmi: reverseHmi,
      glassDustPct: 0,
      stage: 1,
    });
    const revDefect = evaluateParticleDetection({
      isDefect: true,
      defectCode: "DEN_TO",
      defectIntensity: 0.95,
      randomSample: 0.2,
      hmi: reverseHmi,
      glassDustPct: 0,
      stage: 1,
    });
    expect(revGood.shouldFire).toBe(true);
    expect(revDefect.shouldFire).toBe(false);
  });

  it("Air-jet timing hits near 2.2ms and misses when too early (<1.6ms) or too late (>2.8ms)", () => {
    const optimal = evaluateAirJetTiming({
      delayMs: 2.2,
      blowTimeMs: 1.8,
      contamination: 2,
      heavyMode: false,
    });
    expect(optimal.willHit).toBe(true);
    expect(optimal.timingStatus).toBe("optimal");

    const early = evaluateAirJetTiming({
      delayMs: 1.2,
      blowTimeMs: 1.8,
      contamination: 2,
      heavyMode: false,
    });
    expect(early.willHit).toBe(false);
    expect(early.timingStatus).toBe("early");
    expect(early.verticalOffset).toBeGreaterThan(0);

    const late = evaluateAirJetTiming({
      delayMs: 3.3,
      blowTimeMs: 1.8,
      contamination: 2,
      heavyMode: false,
    });
    expect(late.willHit).toBe(false);
    expect(late.timingStatus).toBe("late");
    expect(late.verticalOffset).toBeLessThan(0);
  });

  it("Dynamic pneumatic pressure drops under high fire rate and dust cleaning", () => {
    const idle = computeDynamicPressureMpa({
      fireRateHz: 0,
      blowTimeMs: 1.8,
      heavyMode: false,
      isDustCleaning: false,
      running: false,
    });
    const heavy = computeDynamicPressureMpa({
      fireRateHz: 55,
      blowTimeMs: 3.2,
      heavyMode: true,
      isDustCleaning: true,
      running: true,
    });
    expect(idle).toBe(0.705);
    expect(heavy).toBeLessThan(0.65);
    expect(heavy).toBeGreaterThanOrEqual(0.56);
  });

  it("Throughput, KPI snapshot, and AI prompt builder produce valid structured telemetry", () => {
    const hmi = createInitialHmiState("AMD_PLQL5");
    const tph = computeThroughputTph(SORTER_MACHINE_PRESETS.AMD_PLQL5, hmi);
    expect(tph).toBeGreaterThanOrEqual(3.0);
    expect(tph).toBeLessThanOrEqual(6.2);

    const stoppedTph = computeThroughputTph(SORTER_MACHINE_PRESETS.AMD_PLQL5, {
      ...hmi,
      feederOn: false,
    });
    expect(stoppedTph).toBe(0);

    const kpi = computeKpiSnapshot(
      {
        goodToGood: 985,
        defectToGood: 5,
        goodToReject: 15,
        defectToReject: 195,
        stage2RecoveredGood: 12,
      },
      {
        fireRateHz: 34,
        pressureMpa: 0.684,
        glassDustPct: 6,
        throughputTph: tph,
      },
    );
    expect(kpi.purityPct).toBe(99.5);
    expect(kpi.carryoverPct).toBe(1.5);
    expect(kpi.defectRemovalPct).toBe(97.5);
    expect(getPurityTone(kpi.purityPct)).toBe("stable");
    expect(getPurityTone(96.0)).toBe("warning");
    expect(getPurityTone(91.2)).toBe("urgent");

    const prompt = buildSorter3dAiPrompt(hmi, kpi);
    expect(prompt).toContain("AMD P-LQL5");
    expect(prompt).toContain("99.5%");
    expect(prompt).toContain("2.2 ms");
  });
});

import { evaluateFieldPressureAndXray } from "@/lib/infrastructure-calc";

describe("evaluateFieldPressureAndXray — Kiểm tra áp suất ACOMP & X-Ray", () => {
  it("Evaluates nominal, warning, and urgent thresholds accurately", () => {
    const nominal = evaluateFieldPressureAndXray({
      supplyPressureMpa: 0.7,
      operatingPressureMpa: 0.32,
      xrayLeakageUSvPerHour: 0.24,
    });
    expect(nominal.supplyStatus).toBe("stable");
    expect(nominal.operatingStatus).toBe("stable");
    expect(nominal.xrayStatus).toBe("stable");

    const urgent = evaluateFieldPressureAndXray({
      supplyPressureMpa: 0.52,
      operatingPressureMpa: 0.2,
      xrayLeakageUSvPerHour: 0.55,
    });
    expect(urgent.supplyStatus).toBe("urgent");
    expect(urgent.operatingStatus).toBe("urgent");
    expect(urgent.xrayStatus).toBe("urgent");

    const warn = evaluateFieldPressureAndXray({
      supplyPressureMpa: 0.88,
      operatingPressureMpa: 0.45,
      xrayLeakageUSvPerHour: 0.4,
    });
    expect(warn.supplyStatus).toBe("warning");
    expect(warn.operatingStatus).toBe("warning");
    expect(warn.xrayStatus).toBe("warning");
  });
});

