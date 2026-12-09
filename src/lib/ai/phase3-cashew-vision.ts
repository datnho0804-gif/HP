export type TrayBackgroundMode = "blue" | "white";

export type TrayCoverageStatus = "empty_tray" | "too_full" | "ok";

/** Tỷ lệ lỗi tối đa (%) để đạt chuẩn xuất khẩu AFI (bao gồm mốc 5.0%). */
export const AFI_PASS_MAX = 5;

/** Tỷ lệ lỗi tối đa (%) cho ngưỡng cần tinh chỉnh nhẹ (5–8%). */
export const AFI_ADJUST_MAX = 8;

/**
 * Cấu hình ngưỡng phân loại màu hạt điều AFI (offline 100%).
 * - H (Hue): độ 0–360
 * - S (Saturation), V (Value): 0–1
 * - Ngưỡng phần trăm (afiThresholds, coverageThresholds, unknownWarnMin): 0–100 (%)
 */
export const CASHEW_CONFIG = {
  /** Nền xanh lam (H: 180–265°, S >= 0.22, V >= 0.18) */
  blueBg: { hMin: 180, hMax: 265, sMin: 0.22, vMin: 0.18 },
  /** Nền trắng sáng (S < 0.08, V > 0.90) */
  whiteBg: { sMax: 0.08, vMin: 0.9 },
  /** Hạt đen / sâu nặng / vỏ cứng tối màu (V < 0.34) */
  dark: { vMax: 0.34 },
  /** Hạt vàng / vàng sém Scorched (H: 34–62°, S >= 0.38, V >= 0.55) */
  scorched: { hMin: 34, hMax: 62, sMin: 0.38, vMin: 0.55 },
  /** Hạt nâu / nám đậm / sót vỏ lụa (H: 0–34°, S >= 0.36, V < 0.68) */
  blemish: { hMin: 0, hMax: 34, sMin: 0.36, vMax: 0.68 },
  /** Nhân trắng kem đạt chuẩn W (S <= 0.36, V >= 0.62) */
  whiteOk: { sMax: 0.36, vMin: 0.62 },
  /** Ngưỡng đánh giá tỷ lệ lỗi AFI (phần trăm 0–100) */
  afiThresholds: { passMax: AFI_PASS_MAX, adjustMax: AFI_ADJUST_MAX },
  /** Ngưỡng độ phủ hạt trên khay (phần trăm 0–100) */
  coverageThresholds: { emptyMax: 3, fullMin: 95 },
  /** Ngưỡng cảnh báo tỷ lệ pixel không xác định (phần trăm 0–100) */
  unknownWarnMin: 15,
} as const;

export type CashewVisionConfig = typeof CASHEW_CONFIG;

export interface HsvHistogram {
  /** 16 bin cho Hue (0–360°, mỗi bin 22.5°) */
  hBuckets: number[];
  /** 16 bin cho Saturation (0–1) */
  sBuckets: number[];
  /** 16 bin cho Value (0–1) */
  vBuckets: number[];
}

export interface CashewGradeMetrics {
  background: TrayBackgroundMode;
  status: TrayCoverageStatus;
  totalKernelPixels: number;
  coveragePercent: number;
  whiteOkPercent: number;
  scorchedYellowPercent: number;
  blemishLinenPercent: number;
  darkDefectPercent: number;
  unknownPercent: number;
  totalDefectPercent: number;
  afiAssessment: "dat_xuat_khau" | "can_tinh_chinh" | "loi_cao";
  summaryLine: string;
  /** Phân bố HSV 16-bin của pixel hạt (dùng cho UI debug / tinh chỉnh theo lô hạt) */
  hsvHistogram: HsvHistogram;
}

export interface InovanceFaultAdvice {
  code: string;
  title: string;
  likelyCause: string;
  quickCheck: string;
}

export interface HmiOcrDiagnosis {
  redWave?: number;
  pixelStart?: number;
  pixelEnd?: number;
  operatingHours?: number;
  inovanceFault?: InovanceFaultAdvice;
  warnings: string[];
  recommendedSteps: string[];
}

const INOVANCE_FAULT_MAP: Record<string, InovanceFaultAdvice> = {
  ERR02: {
    code: "Err02",
    title: "Quá dòng khi tăng tốc",
    likelyCause: "Băng tải kẹt cơ khí, dây curoa quá căng, thời gian tăng tốc quá ngắn hoặc chạm pha motor.",
    quickCheck: "Ngắt điện, quay tay trục rulo băng tải kiểm tra độ trơn, đo cách điện cuộn dây motor.",
  },
  ERR03: {
    code: "Err03",
    title: "Quá dòng khi giảm tốc",
    likelyCause: "Thời gian giảm tốc quá ngắn hoặc tải quán tính băng tải lớn.",
    quickCheck: "Kiểm tra thông số thời gian giảm tốc trên biến tần và cơ cấu phanh/truyền động.",
  },
  ERR04: {
    code: "Err04",
    title: "Quá dòng khi chạy ổn định",
    likelyCause: "Kẹt bạc đạn băng tải, kẹt liệu dồn máng hoặc điện áp nguồn sụt thấp.",
    quickCheck: "Kiểm tra bạc đạn, căng chỉnh lại băng tải và đo điện áp đầu vào ổn áp (chuẩn 220V).",
  },
  ERR05: {
    code: "Err05",
    title: "Quá áp khi tăng tốc",
    likelyCause: "Điện áp lưới tăng đột biến hoặc ổn áp phản hồi chậm.",
    quickCheck: "Đo điện áp đầu ra ổn áp trước khi cấp lại nguồn cho máy.",
  },
  ERR09: {
    code: "Err09",
    title: "Thấp áp nguồn DC Bus",
    likelyCause: "Điện lưới xưởng yếu, sụt áp khi máy nén khí đề ba, hoặc lỏng CB/tiếp điểm tủ điện.",
    quickCheck: "Siết lại toàn bộ tiếp điểm CB/KM1 và kiểm tra công suất ổn áp (tối thiểu 1–10 kVA theo máy).",
  },
  ERR10: {
    code: "Err10",
    title: "Quá tải biến tần",
    likelyCause: "Băng tải nặng tải kéo dài hoặc sai thông số dòng định mức motor.",
    quickCheck: "Kiểm tra ma sát băng tải, vệ sinh bột/dầu điều bám rulo.",
  },
  ERR11: {
    code: "Err11",
    title: "Quá tải động cơ",
    likelyCause: "Bạc đạn kẹt, motor nóng hoặc mất pha đầu ra biến tần.",
    quickCheck: "Kiểm tra nhiệt độ vỏ motor, dòng 3 pha U-V-W và tình trạng bạc đạn.",
  },
  ERR14: {
    code: "Err14",
    title: "Quá nhiệt khối IGBT",
    likelyCause: "Quạt tản nhiệt biến tần chết/bám bụi điều dày hoặc tủ điện quá nóng.",
    quickCheck: "Thổi bụi két tản nhiệt biến tần, kiểm tra quạt làm mát tủ điện.",
  },
};

const HISTOGRAM_BINS = 16;

function createEmptyHistogram(): HsvHistogram {
  return {
    hBuckets: new Array<number>(HISTOGRAM_BINS).fill(0),
    sBuckets: new Array<number>(HISTOGRAM_BINS).fill(0),
    vBuckets: new Array<number>(HISTOGRAM_BINS).fill(0),
  };
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : delta / max;
  return { h, s, v: max };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Phân tích mảng điểm ảnh RGBA của khay mẫu hạt điều trực tiếp trên máy (100% offline).
 * Tách nền Xanh lam (khuyên dùng) hoặc nền Trắng, phân nhóm màu theo tiêu chuẩn AFI.
 * Hỗ trợ truyền `config` riêng theo từng lô hạt (Calibration Profile).
 */
// TODO: IDEA.3 — Đóng gói analyzeCashewTrayPixels vào Web Worker để tránh block UI với ảnh lớn (2000x1500 ~3M pixel) khi chụp liên tiếp.
export function analyzeCashewTrayPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  background: TrayBackgroundMode = "blue",
  config: CashewVisionConfig = CASHEW_CONFIG
): CashewGradeMetrics {
  const expectedBytes = width * height * 4;
  if (width <= 0 || height <= 0 || rgba.length < expectedBytes) {
    throw new Error(
      `RGBA buffer không khớp: cần ${expectedBytes} bytes, nhận ${rgba.length}`
    );
  }

  const {
    blueBg,
    whiteBg,
    dark,
    scorched,
    blemish,
    whiteOk: whiteCfg,
    afiThresholds,
    coverageThresholds,
    unknownWarnMin,
  } = config;

  const totalPixels = Math.max(1, width * height);
  const hsvHistogram = createEmptyHistogram();

  let kernelPixels = 0;
  let whiteOk = 0;
  let scorchedYellow = 0;
  let blemishLinen = 0;
  let darkDefect = 0;
  let unknownPixels = 0;

  for (let i = 0; i < expectedBytes; i += 4) {
    const a = rgba[i + 3];
    if (a < 128) continue;

    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const { h, s, v } = rgbToHsv(r, g, b);

    // 1. Lọc bỏ nền khay
    if (background === "blue") {
      const isBlueBg =
        h >= blueBg.hMin && h <= blueBg.hMax && s >= blueBg.sMin && v >= blueBg.vMin;
      if (isBlueBg) continue;
    } else {
      const isWhiteBg = s < whiteBg.sMax && v > whiteBg.vMin;
      if (isWhiteBg) continue;
    }

    kernelPixels += 1;

    // Ghi nhận histogram HSV 16-bin cho pixel hạt
    const hBin = Math.min(HISTOGRAM_BINS - 1, Math.floor((h / 360) * HISTOGRAM_BINS));
    const sBin = Math.min(HISTOGRAM_BINS - 1, Math.floor(s * HISTOGRAM_BINS));
    const vBin = Math.min(HISTOGRAM_BINS - 1, Math.floor(v * HISTOGRAM_BINS));
    hsvHistogram.hBuckets[hBin] += 1;
    hsvHistogram.sBuckets[sBin] += 1;
    hsvHistogram.vBuckets[vBin] += 1;

    // 2. Phân loại màu hạt điều trên nền
    if (v < dark.vMax) {
      // Đen hư / sâu nặng / vỏ cứng tối màu
      darkDefect += 1;
    } else if (
      h >= blemish.hMin &&
      h <= blemish.hMax &&
      s >= blemish.sMin &&
      v < blemish.vMax
    ) {
      // Nâu / nám đậm / sót vỏ lụa
      blemishLinen += 1;
    } else if (
      h >= scorched.hMin &&
      h <= scorched.hMax &&
      s >= scorched.sMin &&
      v >= scorched.vMin
    ) {
      // Vàng / vàng sém (Scorched)
      scorchedYellow += 1;
    } else if (s <= whiteCfg.sMax && v >= whiteCfg.vMin) {
      // Nhân trắng kem đạt chuẩn W
      whiteOk += 1;
    } else {
      // Pixel không khớp nhóm hạt điều (phản chiếu, vật lạ, lệch màu nền...)
      unknownPixels += 1;
    }
  }

  const coveragePercent = round1((kernelPixels / totalPixels) * 100);

  // Guard khay trống (< 3% độ phủ)
  if (coveragePercent < coverageThresholds.emptyMax) {
    return {
      background,
      status: "empty_tray",
      totalKernelPixels: kernelPixels,
      coveragePercent,
      whiteOkPercent: 0,
      scorchedYellowPercent: 0,
      blemishLinenPercent: 0,
      darkDefectPercent: 0,
      unknownPercent: 0,
      totalDefectPercent: 0,
      afiAssessment: "dat_xuat_khau",
      summaryLine: "Khay trống hoặc chưa đặt hạt — không đánh giá AFI",
      hsvHistogram,
    };
  }

  const status: TrayCoverageStatus =
    coveragePercent > coverageThresholds.fullMin ? "too_full" : "ok";

  const denom = Math.max(1, kernelPixels);
  const whiteOkPercent = round1((whiteOk / denom) * 100);
  const scorchedYellowPercent = round1((scorchedYellow / denom) * 100);
  const blemishLinenPercent = round1((blemishLinen / denom) * 100);
  const darkDefectPercent = round1((darkDefect / denom) * 100);
  const unknownPercent = round1((unknownPixels / denom) * 100);
  const totalDefectPercent = round1(
    scorchedYellowPercent + blemishLinenPercent + darkDefectPercent
  );

  let afiAssessment: CashewGradeMetrics["afiAssessment"] = "dat_xuat_khau";
  if (totalDefectPercent > afiThresholds.adjustMax) {
    afiAssessment = "loi_cao";
  } else if (totalDefectPercent > afiThresholds.passMax) {
    afiAssessment = "can_tinh_chinh";
  }

  const statusText =
    afiAssessment === "dat_xuat_khau"
      ? `Ước lượng ĐẠT chuẩn AFI (Dưới hoặc bằng ${afiThresholds.passMax}%)`
      : afiAssessment === "can_tinh_chinh"
      ? `Cần tinh chỉnh nhẹ độ nhạy (Trong khoảng ${afiThresholds.passMax}–${afiThresholds.adjustMax}%)`
      : `Tỷ lệ lỗi cao (Trên ${afiThresholds.adjustMax}%) — cần kiểm tra lại nước bắn / độ nhạy`;

  const breakdownParts = [
    `Vàng/Sém: ${scorchedYellowPercent}%`,
    `Nám/Lụa: ${blemishLinenPercent}%`,
    `Đen/Sâu: ${darkDefectPercent}%`,
  ];
  if (unknownPercent > 0) {
    breakdownParts.push(`Không xác định: ${unknownPercent}%`);
  }

  const summaryWarnings: string[] = [];
  if (status === "too_full") {
    summaryWarnings.push("Khay có thể bị chồng hạt — kết quả phân loại có thể sai");
  }
  if (unknownPercent > unknownWarnMin) {
    summaryWarnings.push(
      `Cảnh báo: Tỷ lệ vùng màu không xác định cao (${unknownPercent}%) — kiểm tra ánh sáng hoặc vật lạ trên khay`
    );
  }

  const warningSuffix =
    summaryWarnings.length > 0 ? ` | ${summaryWarnings.join(" | ")}` : "";

  const summaryLine =
    `[AFI Vision Offline] Trắng đạt: ${whiteOkPercent}% | Tổng lỗi ước lượng: ${totalDefectPercent}% ` +
    `(${breakdownParts.join(", ")}) — ${statusText}${warningSuffix}`;

  return {
    background,
    status,
    totalKernelPixels: kernelPixels,
    coveragePercent,
    whiteOkPercent,
    scorchedYellowPercent,
    blemishLinenPercent,
    darkDefectPercent,
    unknownPercent,
    totalDefectPercent,
    afiAssessment,
    summaryLine,
    hsvHistogram,
  };
}

/**
 * Chuẩn hóa mã lỗi biến tần Inovance (VD: "ERR002" -> "ERR02", "err 2" -> "ERR02", "ERR2A" -> "ERR02A").
 */
function normalizeInovanceCode(rawSuffix: string): { mapKey: string; displayCode: string } | null {
  const cleaned = rawSuffix.replace(/\s+/g, "").toUpperCase();
  const match = cleaned.match(/^(\d+)([A-Z]*)$/);
  if (!match) return null;

  const numericValue = parseInt(match[1], 10);
  if (Number.isNaN(numericValue)) return null;

  const paddedNum = String(numericValue).padStart(2, "0");
  const trailingLetters = match[2] ?? "";

  return {
    mapKey: `ERR${paddedNum}${trailingLetters}`,
    displayCode: `Err${paddedNum}${trailingLetters}`,
  };
}

/**
 * Đọc và chẩn đoán nhanh thông số trích từ ảnh màn hình HMI hoặc biến tần Inovance
 */
export function diagnoseHmiAndInverterText(rawText: string): HmiOcrDiagnosis {
  const text = rawText.normalize("NFC");
  const warnings: string[] = [];
  const recommendedSteps: string[] = [];

  // 1. Mã lỗi biến tần Inovance (hỗ trợ Err2, Err02, ERR002, ERR2A, Err99...)
  const errMatch = text.match(/\bERR\s*([0-9]+[A-Z]*)\b/i);
  let inovanceFault: InovanceFaultAdvice | undefined;
  if (errMatch) {
    const parsed = normalizeInovanceCode(errMatch[1]);
    if (parsed) {
      inovanceFault = INOVANCE_FAULT_MAP[parsed.mapKey];
      if (inovanceFault) {
        warnings.push(`Biến tần Inovance báo ${inovanceFault.code}: ${inovanceFault.title}`);
        recommendedSteps.push(`Nguyên nhân khả dĩ: ${inovanceFault.likelyCause}`);
        recommendedSteps.push(`Kiểm tra nhanh: ${inovanceFault.quickCheck}`);
      } else {
        warnings.push(
          `Mã lỗi Inovance ${parsed.displayCode} chưa có trong CSDL — kiểm tra tài liệu hoặc liên hệ kỹ sư`
        );
      }
    }
  }

  // 2. Sóng nền đỏ (chuẩn 64, 96, 128, 160, 192; hỗ trợ cả tiếng Việt không dấu)
  const waveMatch = text.match(
    /(?:sóng\s*đỏ|song\s*do|sóng\s*nền|song\s*nen|red\s*wave)\s*[:=]?\s*(\d{2,3})/i
  );
  const redWave = waveMatch ? Number(waveMatch[1]) : undefined;
  if (redWave !== undefined) {
    if (redWave < 64 || redWave > 192) {
      warnings.push(`Sóng đỏ (${redWave}) nằm ngoài dải chuẩn 64–192.`);
      recommendedSteps.push(
        "Vào Đc ánh sáng chỉnh đèn để sóng đỏ trùng mốc 64 / 96 / 128 / 160 / 192; nếu không đổi được thì kiểm tra lens camera."
      );
    } else {
      recommendedSteps.push(
        `Sóng đỏ (${redWave}) trong dải chuẩn — đặt Giá trị tham chiếu Đỏ/Xlá/Xdương = ${redWave}, bỏ chọn Sóng đầu, đặt 1/1/1 rồi chỉnh 3 sóng trùng nhau → Đồng ý → Sóng đầu → Sửa đổi.`
      );
    }
  }

  // 3. Canh biên Pixel (RC/BS: 25-35 / 989-999, tổng 1024; hỗ trợ cả tiếng Việt không dấu)
  const startMatch = text.match(/(?:điểm\s*đầu|diem\s*dau|start)\s*[:=]?\s*(\d{1,3})/i);
  const endMatch = text.match(/(?:điểm\s*cuối|diem\s*cuoi|end)\s*[:=]?\s*(\d{3,4})/i);
  const pixelStart = startMatch ? Number(startMatch[1]) : undefined;
  const pixelEnd = endMatch ? Number(endMatch[1]) : undefined;

  if (pixelStart !== undefined && pixelEnd !== undefined) {
    const sum = pixelStart + pixelEnd;
    if (pixelStart < 25 || pixelStart > 35 || pixelEnd < 989 || pixelEnd > 999 || sum !== 1024) {
      warnings.push(
        `Canh biên lệch chuẩn (Đầu=${pixelStart}, Cuối=${pixelEnd}, Tổng=${sum}; chuẩn RC/BS: Đầu 25–35, Cuối 989–999, Tổng 1024).`
      );
      recommendedSteps.push(
        "Chỉnh ốc cơ khí (1), (2), (3) để dạng sóng chữ W có sóng Xanh dương nhô cao nhất và tổng Điểm đầu + Điểm cuối = 1024."
      );
    }
  }

  // 4. Giờ hoạt động (Giờ hđ / gio hd)
  const hoursMatch =
    text.match(/(\d{1,6})\s*(?:giờ|gio)\s*h[đd]/i) ??
    text.match(/(?:giờ|gio)\s*h[đd]\s*[:=]?\s*(\d{1,6})/i);
  const operatingHours = hoursMatch ? Number(hoursMatch[1]) : undefined;

  return {
    redWave,
    pixelStart,
    pixelEnd,
    operatingHours,
    inovanceFault,
    warnings,
    recommendedSteps,
  };
}
