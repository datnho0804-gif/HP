import { describe, expect, it } from "vitest";
import {
  buildOpticalBaseSummary,
  buildOpticalWaveformPaths,
  ELECTRICAL_BLOCKS,
  evaluateOpticalCalibration,
  getEjectorNumberOrder,
  RED_WAVE_PRESETS,
} from "@/lib/field-lab-rules";

describe("Field Lab Rules (Optical, Ejector 1-8, Electrical Cabinet)", () => {
  it("validates RC / BS optical calibration (25-35 start, 989-999 end, exact sum 1024)", () => {
    const ok = evaluateOpticalCalibration({
      mode: "RC_BS",
      redWave: 128,
      startPixel: 30,
      endPixel: 994,
      bfLeft: 512,
      bfRight: 513,
    });
    expect(ok.pixelSum).toBe(1024);
    expect(ok.sumDelta).toBe(0);
    expect(ok.startInRange).toBe(true);
    expect(ok.endInRange).toBe(true);
    expect(ok.status).toBe("stable");

    const slightDrift = evaluateOpticalCalibration({
      mode: "RC_BS",
      redWave: 128,
      startPixel: 32,
      endPixel: 994,
      bfLeft: 512,
      bfRight: 513,
    });
    expect(slightDrift.pixelSum).toBe(1026);
    expect(slightDrift.sumDelta).toBe(2);
    expect(slightDrift.status).toBe("warning");

    const outOfRange = evaluateOpticalCalibration({
      mode: "RC_BS",
      redWave: 128,
      startPixel: 20,
      endPixel: 980,
      bfLeft: 512,
      bfRight: 513,
    });
    expect(outOfRange.pixelSum).toBe(1000);
    expect(outOfRange.status).toBe("urgent");
  });

  it("enforces BF optical calibration L=512 and R=513 alignment", () => {
    const aligned = evaluateOpticalCalibration({
      mode: "BF",
      redWave: 160,
      startPixel: 30,
      endPixel: 994,
      bfLeft: 512,
      bfRight: 513,
    });
    expect(aligned.bfAligned).toBe(true);
    expect(aligned.status).toBe("stable");

    const drifted = evaluateOpticalCalibration({
      mode: "BF",
      redWave: 160,
      startPixel: 30,
      endPixel: 994,
      bfLeft: 510,
      bfRight: 515,
    });
    expect(drifted.bfAligned).toBe(false);
    expect(drifted.status).toBe("warning");
  });

  it("renders W-waveform peak higher when calibrated than when drifted", () => {
    const calibrated = buildOpticalWaveformPaths({
      mode: "RC_BS",
      redWave: 128,
      startPixel: 30,
      endPixel: 994,
      bfLeft: 512,
      bfRight: 513,
    });
    const drifted = buildOpticalWaveformPaths({
      mode: "RC_BS",
      redWave: 128,
      startPixel: 20,
      endPixel: 980,
      bfLeft: 512,
      bfRight: 513,
    });
    expect(calibrated.centerY).toBeLessThan(drifted.centerY);
    expect(calibrated.bluePath.startsWith("M ")).toBe(true);
    expect([...RED_WAVE_PRESETS]).toEqual([64, 96, 128, 160, 192]);
  });

  it("returns exact 1-8 linear and U-shape ejector numbering", () => {
    const linear = getEjectorNumberOrder("linear");
    expect(linear.topRow).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(linear.bottomRow).toEqual([]);

    const uShape = getEjectorNumberOrder("u_shape");
    expect(uShape.topRow).toEqual([1, 2, 3, 4]);
    expect(uShape.bottomRow).toEqual([8, 7, 6, 5]);
  });

  it("includes all 5 Hopphat electrical cabinet blocks and builds clean Base summary", () => {
    expect(ELECTRICAL_BLOCKS).toHaveLength(5);
    const labels = ELECTRICAL_BLOCKS.map((b) => b.shortLabel).join(" | ");
    expect(labels).toContain("+24V / +48V");
    expect(labels).toContain("JZDCF64QDB-01A");
    expect(labels).toContain("Relay K4");
    expect(labels).toContain("Inovance");
    expect(labels).toContain("0,4 MPa");

    const summary = buildOpticalBaseSummary({
      mode: "RC_BS",
      redWave: 128,
      startPixel: 30,
      endPixel: 994,
      bfLeft: 512,
      bfRight: 513,
    });
    expect(summary).toContain("Tổng: 1024");
  });
});
