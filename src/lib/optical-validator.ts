/**
 * OPTICAL VALIDATOR — Kiểm tra sóng nền Đỏ/Lục/Lam (64–192) và canh biên Pixel
 * cho dòng RC/BS (25–35 & 989–999, tổng chuẩn 1024 pixel) và dòng BF (mép cảm biến 512/513).
 */
import type { OpticalCheckInput, OpticalCheckResult, ValidationIssue } from "@/types/contracts";

export const WAVE_MIN = 64;
export const WAVE_MAX = 192;
export const TOTAL_CCD_PIXELS = 1024;

export const RC_BS_LEFT_RANGE = { min: 25, max: 35 } as const;
export const RC_BS_RIGHT_RANGE = { min: 989, max: 999 } as const;
export const BF_SPLIT_PIXELS = { left: 512, right: 513 } as const;

export function validateOpticalSignal(input: OpticalCheckInput): OpticalCheckResult {
  const issues: ValidationIssue[] = [];
  const screwInstructions: string[] = [];

  const channels: { name: string; id: string; val: number }[] = [
    { name: "Sóng Đỏ (R)", id: "wave-red", val: input.redWave },
    { name: "Sóng Lục (G)", id: "wave-green", val: input.greenWave },
    { name: "Sóng Lam (B)", id: "wave-blue", val: input.blueWave },
  ];

  let waveOk = true;
  for (const ch of channels) {
    if (ch.val < WAVE_MIN) {
      waveOk = false;
      issues.push({
        level: "error",
        controlId: ch.id,
        message: `${ch.name} = ${ch.val} thấp hơn ngưỡng tối thiểu ${WAVE_MIN} — thiếu sáng nền hoặc bẩn kính.`,
      });
    } else if (ch.val > WAVE_MAX) {
      waveOk = false;
      issues.push({
        level: "error",
        controlId: ch.id,
        message: `${ch.name} = ${ch.val} vượt ngưỡng tối đa ${WAVE_MAX} — chói sáng bão hoà cảm biến.`,
      });
    }
  }

  if (!waveOk) {
    const avg = (input.redWave + input.greenWave + input.blueWave) / 3;
    if (avg < WAVE_MIN) {
      screwInstructions.push(
        "Vệ sinh sạch mặt kính buồng quang trước/sau; nới ốc hãm (1) và xoay vít chỉnh góc tấm nền (2) hướng đón sáng thanh LED để nâng biên độ 'Sóng đầu' lên vùng 110–150.",
      );
    } else if (avg > WAVE_MAX) {
      screwInstructions.push(
        "Nới nhẹ ốc hãm (1), xoay vít nghiêng tấm nền (2) giảm phản xạ trực tiếp vào ống kính CCD đến khi đỉnh sóng R/G/B lùi về dải an toàn 64–192, sau đó khoá chặt ốc cố định (3).",
      );
    } else {
      screwInstructions.push(
        "Các kênh màu R/G/B đang lệch biên độ: xoay tinh vít cân bằng góc nền (2) kết hợp kiểm tra thanh LED chiếu sáng rồi khoá vít cố định (3).",
      );
    }
  } else {
    screwInstructions.push(
      "Biên độ Sóng Đỏ / Lục / Lam đều nằm chuẩn trong dải 64–192 — giữ nguyên vị trí vít khoá tấm nền (3).",
    );
  }

  // Pixel boundary validation
  let pixelOk = true;
  const left = Math.round(input.pixelLeft);
  const right = Math.round(input.pixelRight);

  if (input.series === "RC-BS") {
    if (left < RC_BS_LEFT_RANGE.min || left > RC_BS_LEFT_RANGE.max) {
      pixelOk = false;
      issues.push({
        level: "error",
        controlId: "pixel-left",
        message: `Canh biên trái = ${left} nằm ngoài dải chuẩn RC/BS (${RC_BS_LEFT_RANGE.min}–${RC_BS_LEFT_RANGE.max}).`,
      });
    }
    if (right < RC_BS_RIGHT_RANGE.min || right > RC_BS_RIGHT_RANGE.max) {
      pixelOk = false;
      issues.push({
        level: "error",
        controlId: "pixel-right",
        message: `Canh biên phải = ${right} nằm ngoài dải chuẩn RC/BS (${RC_BS_RIGHT_RANGE.min}–${RC_BS_RIGHT_RANGE.max}).`,
      });
    }
    if (left >= right) {
      pixelOk = false;
      issues.push({
        level: "error",
        controlId: "pixel-right",
        message: `Biên trái (${left}) phải nhỏ hơn biên phải (${right}).`,
      });
    }
    const mirrorSum = left + right;
    if (Math.abs(mirrorSum - TOTAL_CCD_PIXELS) > 10) {
      issues.push({
        level: "warning",
        controlId: "pixel-sum",
        message: `Tổng đối xứng biên trái + biên phải = ${mirrorSum} lệch tâm chuẩn ${TOTAL_CCD_PIXELS} (ví dụ đối xứng chuẩn: 30 + 994 = 1024) — ống kính đang lệch tâm máng.`,
      });
      screwInstructions.push(
        `Chỉnh dịch ngang giá đỡ camera hoặc vạch tiêu cự để hai sườn chữ "W" đối xứng quanh tổng 1024 pixel (trái 25–35, phải 989–999).`,
      );
    } else if (!pixelOk) {
      screwInstructions.push(
        `Đưa vạch "Sóng đầu" chữ W vào đúng rãnh mép máng: biên trái 25–35 và biên phải 989–999 (tổng đối xứng = 1024).`,
      );
    }
  } else {
    // BF split-sensor mode (512 / 513)
    if (left !== BF_SPLIT_PIXELS.left || right !== BF_SPLIT_PIXELS.right) {
      pixelOk = false;
      issues.push({
        level: "warning",
        controlId: "pixel-bf",
        message: `Máy dòng BF tham chiếu cặp điểm ghép cảm biến chuẩn 512 / 513 (hiện tại: ${left} / ${right}).`,
      });
      screwInstructions.push(
        "Với dòng băng tải BF cảm biến kép: đưa điểm tiếp giáp về mốc tham chiếu 512 / 513 để không bỏ sót vệt ranh giới giữa hai nửa vùng quét.",
      );
    }
  }

  const activePixelSpan = Math.max(0, right - left);
  const pixelSumCheck = left + right;

  return {
    passed: waveOk && pixelOk,
    waveStatus: waveOk ? "pass" : "fail",
    pixelStatus: pixelOk ? "pass" : "fail",
    activePixelSpan,
    pixelSumCheck,
    issues,
    screwInstructions,
  };
}
