import {
  BF_SPLIT_PIXELS,
  RC_BS_LEFT_RANGE,
  RC_BS_RIGHT_RANGE,
  TOTAL_CCD_PIXELS,
  WAVE_MAX,
  WAVE_MIN,
  validateOpticalSignal,
} from "@/lib/optical-validator";
import type { OpticalCheckResult } from "@/types/contracts";

export type FieldLabStatus = "urgent" | "warning" | "stable";

export type OpticalSeriesMode = "RC_BS" | "BF";

export type EjectorLayoutMode = "linear" | "u_shape";

export type ElectricalBlockId =
  | "psu_24_48"
  | "ejector_board"
  | "relay_k4_wiper"
  | "inverter_inovance"
  | "pressure_sensor";

export const RED_WAVE_PRESETS = [64, 96, 128, 160, 192] as const;

export const OPTICAL_SPECS = {
  startMin: RC_BS_LEFT_RANGE.min,
  startMax: RC_BS_LEFT_RANGE.max,
  endMin: RC_BS_RIGHT_RANGE.min,
  endMax: RC_BS_RIGHT_RANGE.max,
  targetSum: TOTAL_CCD_PIXELS,
  bfLeftTarget: BF_SPLIT_PIXELS.left,
  bfRightTarget: BF_SPLIT_PIXELS.right,
} as const;

export interface OpticalEvaluationInput {
  mode: OpticalSeriesMode;
  redWave: number;
  startPixel: number;
  endPixel: number;
  bfLeft: number;
  bfRight: number;
}

export interface OpticalEvaluationResult {
  pixelSum: number;
  sumDelta: number;
  startInRange: boolean;
  endInRange: boolean;
  bfAligned: boolean;
  redWaveValid: boolean;
  status: FieldLabStatus;
  headline: string;
  guidance: string;
  validator: OpticalCheckResult;
}

export function evaluateOpticalCalibration(
  input: OpticalEvaluationInput,
): OpticalEvaluationResult {
  const redWaveValid = input.redWave >= WAVE_MIN && input.redWave <= WAVE_MAX;
  const validator = validateOpticalSignal({
    series: input.mode === "BF" ? "BF" : "RC-BS",
    redWave: input.redWave,
    greenWave: input.redWave,
    blueWave: input.redWave,
    pixelLeft: input.mode === "BF" ? input.bfLeft : input.startPixel,
    pixelRight: input.mode === "BF" ? input.bfRight : input.endPixel,
  });

  if (input.mode === "BF") {
    const leftDiff = input.bfLeft - OPTICAL_SPECS.bfLeftTarget;
    const rightDiff = input.bfRight - OPTICAL_SPECS.bfRightTarget;
    const maxDiff = Math.max(Math.abs(leftDiff), Math.abs(rightDiff));
    const bfAligned = leftDiff === 0 && rightDiff === 0;
    const pixelSum = input.bfLeft + input.bfRight;

    let status: FieldLabStatus = "stable";
    let headline = "Đạt chuẩn cân bằng 2 nhánh BF (L=512 · R=513)";
    let guidance =
      validator.screwInstructions[0] ||
      "Sóng xanh dương nhô cao cân đối ở giữa, sẵn sàng lưu vào Base.vn.";

    if (!bfAligned || !redWaveValid) {
      if (maxDiff <= 3 && redWaveValid) {
        status = "warning";
        headline = `Lệch nhẹ tâm BF (L=${input.bfLeft} · R=${input.bfRight})`;
        guidance =
          validator.screwInstructions[validator.screwInstructions.length - 1] ||
          "Chỉnh lại giá trị L về 512 và R về 513 trong mục Sóng đầu → Sửa đổi.";
      } else {
        status = "urgent";
        headline = `Lệch tâm nghiêm trọng BF (L=${input.bfLeft} · R=${input.bfRight})`;
        guidance =
          validator.screwInstructions[validator.screwInstructions.length - 1] ||
          "Kiểm tra lại kính quang học, đèn nền và đưa tâm L=512, R=513 trước khi chạy tải.";
      }
    }

    return {
      pixelSum,
      sumDelta: pixelSum - (OPTICAL_SPECS.bfLeftTarget + OPTICAL_SPECS.bfRightTarget),
      startInRange: leftDiff === 0,
      endInRange: rightDiff === 0,
      bfAligned,
      redWaveValid,
      status,
      headline,
      guidance,
      validator,
    };
  }

  const pixelSum = input.startPixel + input.endPixel;
  const sumDelta = pixelSum - OPTICAL_SPECS.targetSum;
  const startInRange =
    input.startPixel >= OPTICAL_SPECS.startMin &&
    input.startPixel <= OPTICAL_SPECS.startMax;
  const endInRange =
    input.endPixel >= OPTICAL_SPECS.endMin &&
    input.endPixel <= OPTICAL_SPECS.endMax;

  let status: FieldLabStatus = "stable";
  let headline = "Đạt chuẩn Pixel RC / BS (Tổng = 1024)";
  let guidance =
    "Điểm đầu (25–35), Điểm cuối (989–999) và sóng Xanh dương nhô cao ở giữa đạt chuẩn.";

  if (sumDelta !== 0 || !startInRange || !endInRange || !redWaveValid) {
    if (Math.abs(sumDelta) <= 4 && redWaveValid) {
      status = "warning";
      headline = `Lệch nhẹ Pixel (Tổng = ${pixelSum}, lệch ${sumDelta > 0 ? `+${sumDelta}` : sumDelta})`;
      guidance =
        validator.screwInstructions[validator.screwInstructions.length - 1] ||
        "Điều chỉnh nhẹ Điểm đầu (25–35) hoặc Điểm cuối (989–999) để đưa Tổng về đúng 1024.";
    } else {
      status = "urgent";
      headline = `Sai lệch Pixel ngoài ngưỡng (Tổng = ${pixelSum})`;
      guidance =
        validator.screwInstructions[validator.screwInstructions.length - 1] ||
        "Vào Sóng đầu → Sửa đổi, cân lại Điểm đầu/Cuối về Tổng = 1024 và đặt Sóng đỏ ở mốc chuẩn.";
    }
  }

  return {
    pixelSum,
    sumDelta,
    startInRange,
    endInRange,
    bfAligned: false,
    redWaveValid,
    status,
    headline,
    guidance,
    validator,
  };
}

/**
 * Generates SVG path points for the industrial W-shaped optical waveform.
 * When calibrated, the central blue peak rises symmetrically in the middle;
 * when drifted, the center peak shifts horizontally and dips proportionally.
 */
export function buildOpticalWaveformPaths(input: OpticalEvaluationInput): {
  bluePath: string;
  redPath: string;
  centerX: number;
  centerY: number;
} {
  const width = 320;
  const height = 148;
  const padX = 16;
  const usableW = width - padX * 2;
  const evalRes = evaluateOpticalCalibration(input);

  const rawShift =
    input.mode === "BF"
      ? (input.bfLeft - OPTICAL_SPECS.bfLeftTarget) * 2.2 -
        (input.bfRight - OPTICAL_SPECS.bfRightTarget) * 2.2
      : evalRes.sumDelta * 1.8;
  const shiftX = Math.max(-30, Math.min(30, rawShift));

  const redNorm = Math.max(0, Math.min(1, (input.redWave - 32) / 192));
  const redBaselineY = height - 22 - redNorm * 92;

  const penalty =
    evalRes.status === "stable" ? 0 : evalRes.status === "warning" ? 20 : 40;
  const centerPeakY = Math.max(18, 22 + penalty);
  const valleyY = Math.min(height - 20, 114);
  const shoulderY = Math.max(36, 48 + penalty * 0.45);

  const x0 = padX;
  const x1 = padX + usableW * 0.14;
  const x2 = padX + usableW * 0.3 + shiftX * 0.5;
  const xMid = padX + usableW * 0.5 + shiftX;
  const x4 = padX + usableW * 0.7 + shiftX * 0.5;
  const x5 = padX + usableW * 0.86;
  const x6 = width - padX;

  const bluePath = [
    `M ${x0.toFixed(1)} ${shoulderY.toFixed(1)}`,
    `C ${(x0 + 18).toFixed(1)} ${shoulderY.toFixed(1)}, ${(x1 - 12).toFixed(1)} ${valleyY.toFixed(1)}, ${x2.toFixed(1)} ${valleyY.toFixed(1)}`,
    `C ${(x2 + 24).toFixed(1)} ${valleyY.toFixed(1)}, ${(xMid - 28).toFixed(1)} ${centerPeakY.toFixed(1)}, ${xMid.toFixed(1)} ${centerPeakY.toFixed(1)}`,
    `C ${(xMid + 28).toFixed(1)} ${centerPeakY.toFixed(1)}, ${(x4 - 24).toFixed(1)} ${valleyY.toFixed(1)}, ${x4.toFixed(1)} ${valleyY.toFixed(1)}`,
    `C ${(x5 + 12).toFixed(1)} ${valleyY.toFixed(1)}, ${(x6 - 18).toFixed(1)} ${shoulderY.toFixed(1)}, ${x6.toFixed(1)} ${shoulderY.toFixed(1)}`,
  ].join(" ");

  const redPath = [
    `M ${x0.toFixed(1)} ${(redBaselineY + 8).toFixed(1)}`,
    `C ${(x0 + usableW * 0.25).toFixed(1)} ${(redBaselineY - 6).toFixed(1)}, ${(x0 + usableW * 0.35).toFixed(1)} ${(redBaselineY + 10).toFixed(1)}, ${xMid.toFixed(1)} ${(redBaselineY - 4).toFixed(1)}`,
    `C ${(x0 + usableW * 0.65).toFixed(1)} ${(redBaselineY + 10).toFixed(1)}, ${(x0 + usableW * 0.75).toFixed(1)} ${(redBaselineY - 6).toFixed(1)}, ${x6.toFixed(1)} ${(redBaselineY + 8).toFixed(1)}`,
  ].join(" ");

  return {
    bluePath,
    redPath,
    centerX: Number(xMid.toFixed(1)),
    centerY: Number(centerPeakY.toFixed(1)),
  };
}

export function getEjectorNumberOrder(layout: EjectorLayoutMode): {
  topRow: number[];
  bottomRow: number[];
} {
  if (layout === "u_shape") {
    return {
      topRow: [1, 2, 3, 4],
      bottomRow: [8, 7, 6, 5],
    };
  }
  return {
    topRow: [1, 2, 3, 4, 5, 6, 7, 8],
    bottomRow: [],
  };
}

export function buildOpticalBaseSummary(input: OpticalEvaluationInput): string {
  const evalRes = evaluateOpticalCalibration(input);
  if (input.mode === "BF") {
    return [
      "[CANH SÓNG & PIXEL — FIELD LAB HỢP PHÁT]",
      "Chế độ dòng máy: BF (L=512 · R=513)",
      `Sóng đỏ: ${input.redWave} | Kênh L: ${input.bfLeft} | Kênh R: ${input.bfRight}`,
      `Đánh giá: ${evalRes.headline}`,
    ].join("\n");
  }

  return [
    "[CANH SÓNG & PIXEL — FIELD LAB HỢP PHÁT]",
    "Chế độ dòng máy: RC / BS",
    `Sóng đỏ: ${input.redWave} | Điểm đầu: ${input.startPixel} | Điểm cuối: ${input.endPixel} | Tổng: ${evalRes.pixelSum} (Chuẩn 1024)`,
    `Đánh giá: ${evalRes.headline}`,
  ].join("\n");
}

export interface ElectricalBlockSpec {
  id: ElectricalBlockId;
  shortLabel: string;
  title: string;
  nominalRating: string;
  statusNote: string;
  commonFaults: string[];
  safetyWarning: string;
}

export const ELECTRICAL_BLOCKS: ElectricalBlockSpec[] = [
  {
    id: "psu_24_48",
    shortLabel: "Nguồn +24V / +48V",
    title: "Khối nguồn công nghiệp +24V / +48V DC",
    nominalRating: "+24V DC (Điều khiển) · +48V DC (Kích van súng)",
    statusNote: "Sai số điện áp cho phép ±5% · Kiểm tra tiếp địa độc lập",
    commonFaults: [
      "Sụt áp +48V khi van bắn liên tục khiến lực bắn yếu hoặc bắn sót hạt lỗi.",
      "Mất nguồn +24V làm tắt màn hình HMI, mất tín hiệu Relay K4 và cảm biến áp suất.",
      "Quá nhiệt bộ nguồn do quạt tủ điện bám bụi vỏ lụa hạt điều.",
    ],
    safetyWarning:
      "Cắt CB nguồn tổng và chờ tối thiểu 3 phút xả tụ trước khi đo kiểm hoặc siết lại cọc đấu dây +24V/+48V. Đảm bảo tiếp địa vỏ tủ đạt chuẩn.",
  },
  {
    id: "ejector_board",
    shortLabel: "Mạch súng JZDCF64QDB-01A",
    title: "Mạch điều khiển súng hơi JZDCF64QDB-01A",
    nominalRating: "Cấp nguồn kích van +48V DC · 64 kênh điều khiển",
    statusNote: "Đèn báo trạng thái kênh sáng đồng đều khi chạy test van",
    commonFaults: [
      "Chập cuộn coil 1 van súng làm cháy MOSFET tương ứng trên mạch JZDCF64QDB-01A.",
      "Lỏng cáp bus tín hiệu từ bo chủ gây mất cụm 8 lỗ súng liên tiếp.",
      "Bụi ẩm bám chân giắc khiến van tự xả khí liên tục dù máy đang dừng.",
    ],
    safetyWarning:
      "Tắt nguồn +48V trước khi rút/cắm giắc cáp mạch JZDCF64QDB-01A để tránh đánh lửa làm hỏng IC công suất. Xả áp khí nén về 0 MPa khi tháo cụm van.",
  },
  {
    id: "relay_k4_wiper",
    shortLabel: "Relay K4 Lau kính",
    title: "Relay K4 điều khiển chổi lau kính quang học",
    nominalRating: "Cuộn hút 24V DC · Tiếp điểm cấp xi-lanh khí lau kính",
    statusNote: "Chu kỳ lau tự động giữ kính buồng camera sạch bụi",
    commonFaults: [
      "Tiếp điểm Relay K4 dính hoặc cháy rỗ khiến thanh lau kính không tự hồi về vị trí chờ.",
      "Cuộn hút 24V không có lệnh từ bo điều khiển hoặc van điện từ lau kính kẹt hơi ẩm.",
      "Lưỡi gạt cao su mòn làm mờ vùng quét, gây tụt biên độ sóng xanh dương.",
    ],
    safetyWarning:
      "Ngắt nguồn khí nén trước khi đưa tay vệ sinh hoặc thay lưỡi cao su thanh lau kính — tránh xi-lanh kích hoạt bất ngờ gây kẹt tay.",
  },
  {
    id: "inverter_inovance",
    shortLabel: "Biến tần Inovance",
    title: "Biến tần Inovance điều tốc băng tải / cấp liệu",
    nominalRating:
      "Nguồn đầu vào 3 pha / 1 pha theo cấu hình tủ · Thông số chi tiết: Đang cập nhật từ Kỹ sư trưởng",
    statusNote: "Giữ tốc độ băng tải ổn định để đồng bộ thời điểm bắn van",
    commonFaults: [
      "Báo lỗi quá dòng (OC) hoặc quá áp (OV) do điện lưới xưởng dao động mạnh khi thiếu ổn áp.",
      "Lệch tần số chạy băng tải làm sai độ trễ (Delay) dẫn tới bắn hụt hạt trên dòng băng tải.",
      "Tắc quạt tản nhiệt biến tần gây báo quá nhiệt (OH) khi chạy ca dài.",
    ],
    safetyWarning:
      "Điện áp DC Bus trên biến tần Inovance rất nguy hiểm: sau khi ngắt nguồn tổng phải chờ tắt hẳn đèn Charge (tối thiểu 5 phút) và đo kiểm đồng hồ trước khi chạm mạch.",
  },
  {
    id: "pressure_sensor",
    shortLabel: "Cảm biến áp suất >= 0,4 MPa",
    title: "Cảm biến áp suất khí nén bảo vệ hệ thống",
    nominalRating:
      "Ngưỡng bảo vệ >= 0,4 MPa · Nguồn ACOMP chuẩn 0,6–0,8 MPa · Vận hành 0,25–0,4 MPa",
    statusNote: "Tự động cảnh báo khi áp khí đầu vào tụt dưới 0,4 MPa",
    commonFaults: [
      "Báo lỗi thiếu áp liên tục do máy nén khí ACOMP tụt tải hoặc nghẹt lõi lọc tinh.",
      "Nước đọng trong đường ống khí làm kẹt màng cảm biến áp suất báo sai trị số.",
      "Đứt dây tín hiệu 24V hoặc lỏng đầu nối nhanh khí nén tại cụm đồng hồ lọc.",
    ],
    safetyWarning:
      "Khóa van tổng đường khí nén và xả hết áp dư về 0 MPa trước khi tháo cảm biến hoặc xả lọc. Không dùng khí nén áp cao xịt trực tiếp vào cảm biến hay bo mạch.",
  },
];
