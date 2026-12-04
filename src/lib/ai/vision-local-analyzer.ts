/**
 * BỘ PHÂN TÍCH QUANG HỌC & NÉN ẢNH HIỆN TRƯỜNG (Built-in Optical Vision Preprocessor & Offline Analyzer).
 *
 * 1. Nén ảnh chụp điện thoại (12–48 MP → tối đa 1400 px JPEG) để gửi AI Vision API cực nhanh,
 *    không bao giờ vượt giới hạn 5 MB / lỗi HTTP 413.
 * 2. Đo trực tiếp thông số quang học trên pixel ảnh thực tế (độ sáng, tương phản, vùng chói,
 *    tỷ lệ điểm ảnh đỏ/vàng cảnh báo đèn LED, tỷ lệ vùng tối/đốm trên khay hạt điều) —
 *    vừa làm dữ liệu bổ trợ cho Cloud Vision API, vừa tạo chẩn đoán quang học định lượng khi offline.
 */
import { extractInverterCodes, inferHmiSystem } from "@/data";
import type {
  VisionAnalysis,
  VisionMediaType,
  VisionReading,
  VisionRequest,
  VisionResponse,
} from "@/types/contracts";
import { fitWithin } from "@/lib/image";
import { enrichVision } from "./vision";

export interface OpticalImageMetrics {
  width: number;
  height: number;
  meanBrightness: number; // 0..255
  contrastStd: number; // 0..128
  glareClipPct: number; // % pixels near 255
  redAlertPct: number; // % vivid red pixels (alarm LED / fault badge)
  amberAlertPct: number; // % vivid amber/yellow pixels (warning LED / spotted shell)
  darkSpotPct: number; // % dark pixels (blemished/rotten/dark defects on bright tray)
  brightKernelPct: number; // % bright ivory/white cashew pixels
  exposureLabel: "quá tối" | "chuẩn" | "hơi chói";
}

export interface PreparedVisionImage {
  imageBase64: string;
  mediaType: VisionMediaType;
  previewDataUrl: string;
  sizeKb: number;
  metrics: OpticalImageMetrics;
}

/** Hàm thuần tính các chỉ số quang học RGB/HSV trực tiếp từ mảng RGBA (dùng được cả trong unit test). */
export function computeOpticalMetricsFromRgba(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number,
): OpticalImageMetrics {
  const totalPixels = Math.max(1, Math.floor(rgba.length / 4));
  let sumLuma = 0;
  let sumLumaSq = 0;
  let glare = 0;
  let redAlert = 0;
  let amberAlert = 0;
  let darkSpot = 0;
  let brightKernel = 0;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    sumLuma += luma;
    sumLumaSq += luma * luma;

    if (luma >= 246) glare++;
    if (r >= 175 && g <= 85 && b <= 85 && r - Math.max(g, b) >= 80) redAlert++;
    if (r >= 185 && g >= 120 && g <= 215 && b <= 85 && r - b >= 90) amberAlert++;
    if (luma <= 72) darkSpot++;
    if (r >= 165 && g >= 145 && b >= 105 && luma >= 150 && luma <= 242 && r - b <= 75) brightKernel++;
  }

  const meanBrightness = sumLuma / totalPixels;
  const variance = Math.max(0, sumLumaSq / totalPixels - meanBrightness * meanBrightness);
  const contrastStd = Math.sqrt(variance);
  const pct = (n: number) => Number(((n / totalPixels) * 100).toFixed(1));

  const glareClipPct = pct(glare);
  const exposureLabel: OpticalImageMetrics["exposureLabel"] =
    meanBrightness < 65 ? "quá tối" : glareClipPct > 18 || meanBrightness > 222 ? "hơi chói" : "chuẩn";

  return {
    width,
    height,
    meanBrightness: Number(meanBrightness.toFixed(1)),
    contrastStd: Number(contrastStd.toFixed(1)),
    glareClipPct,
    redAlertPct: pct(redAlert),
    amberAlertPct: pct(amberAlert),
    darkSpotPct: pct(darkSpot),
    brightKernelPct: pct(brightKernel),
    exposureLabel,
  };
}

/** Chuyển File ảnh chụp/tải lên thành base64 JPEG đã tối ưu (< 1400 px) kèm chỉ số quang học thực tế. */
export async function prepareVisionImage(file: File): Promise<PreparedVisionImage> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Định dạng ảnh không hợp lệ."));
    el.src = dataUrl;
  });

  const target = fitWithin(img.naturalWidth || 800, img.naturalHeight || 600, 1400);
  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không khởi tạo được bộ xử lý ảnh Canvas.");
  ctx.drawImage(img, 0, 0, target.width, target.height);

  // Sample metrics on a fast 240px thumbnail canvas (< 5 ms)
  const sampleDim = fitWithin(target.width, target.height, 240);
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = sampleDim.width;
  sampleCanvas.height = sampleDim.height;
  const sctx = sampleCanvas.getContext("2d");
  let metrics: OpticalImageMetrics = {
    width: target.width,
    height: target.height,
    meanBrightness: 128,
    contrastStd: 40,
    glareClipPct: 0,
    redAlertPct: 0,
    amberAlertPct: 0,
    darkSpotPct: 0,
    brightKernelPct: 0,
    exposureLabel: "chuẩn",
  };
  if (sctx) {
    sctx.drawImage(canvas, 0, 0, sampleDim.width, sampleDim.height);
    const imgData = sctx.getImageData(0, 0, sampleDim.width, sampleDim.height);
    metrics = {
      ...computeOpticalMetricsFromRgba(imgData.data, target.width, target.height),
      width: target.width,
      height: target.height,
    };
  }

  const outDataUrl = canvas.toDataURL("image/jpeg", 0.86);
  const base64 = outDataUrl.replace(/^data:[^;]+;base64,/, "");
  const sizeKb = Math.max(1, Math.round((base64.length * 3) / 4 / 1024));

  return {
    imageBase64: base64,
    mediaType: "image/jpeg",
    previewDataUrl: outDataUrl,
    sizeKb,
    metrics,
  };
}

/** Đo nhanh thông số quang học RGB/độ sáng/loá (< 5 ms trên canvas 240 px) từ object URL hoặc data URL. */
export async function measureOpticalMetricsFromImageUrl(imgUrl: string): Promise<OpticalImageMetrics | null> {
  if (typeof document === "undefined") return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Không nạp được ảnh để đo quang học."));
      el.src = imgUrl;
    });
    const natW = img.naturalWidth || 800;
    const natH = img.naturalHeight || 600;
    const sampleDim = fitWithin(natW, natH, 240);
    const canvas = document.createElement("canvas");
    canvas.width = sampleDim.width;
    canvas.height = sampleDim.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, sampleDim.width, sampleDim.height);
    const imgData = ctx.getImageData(0, 0, sampleDim.width, sampleDim.height);
    return {
      ...computeOpticalMetricsFromRgba(imgData.data, natW, natH),
      width: natW,
      height: natH,
    };
  } catch {
    return null;
  }
}

/** Tạo chuỗi đo quang học gọn gàng để gửi bổ trợ vào `hint.note` cho Cloud AI Vision API. */
export function formatOpticalTelemetryHint(metrics: OpticalImageMetrics): string {
  return `[Đo quang học ảnh thực tế: ${metrics.width}×${metrics.height}px · Độ sáng ${metrics.meanBrightness}/255 (${metrics.exposureLabel}) · Tương phản σ=${metrics.contrastStd} · Điểm ảnh đỏ=${metrics.redAlertPct}% · Vàng/hổ phách=${metrics.amberAlertPct}% · Vùng tối=${metrics.darkSpotPct}% · Vùng sáng nhân trắng=${metrics.brightKernelPct}%]`;
}

/**
 * Tạo phản hồi Vision chuẩn có số đo quang học thực tế trên ảnh khi chạy offline / chưa cài Cloud API key.
 */
export function buildLocalOpticalVisionResponse(
  metrics: OpticalImageMetrics,
  req: Pick<VisionRequest, "task" | "hint">,
): VisionResponse {
  const modelCode = req.hint?.modelCode || "P-LQL5";
  const hmi = req.hint?.hmiSystem || inferHmiSystem(modelCode) || "windows";
  const task = req.task ?? "auto";
  const noteText = req.hint?.note ?? "";
  const alarmCodes = extractInverterCodes(noteText);

  const readings: VisionReading[] = [
    {
      label: "Độ sáng ảnh trung bình",
      value: `${metrics.meanBrightness}/255`,
      unit: metrics.exposureLabel,
      confidence: "high",
    },
    {
      label: "Độ tương phản quang học (σ)",
      value: `${metrics.contrastStd}`,
      unit: metrics.contrastStd >= 35 ? "rõ nét" : "thấp/mờ",
      confidence: "high",
    },
  ];

  const uncertainties: string[] = [
    "Đang dùng Bộ phân tích quang học nội bộ trên thiết bị (chưa gắn Cloud Vision API hoặc đang Offline) — đo trực tiếp trên pixel ảnh nhưng không đọc chữ OCR tự động; gắn Gemini / OpenAI / Claude ở phần trên để đọc trọn vẹn chữ & số trên ảnh.",
  ];
  if (metrics.exposureLabel === "quá tối") {
    uncertainties.push("Ảnh chụp khá tối (< 65/255) — nên bật đèn hoặc chụp lại gần hơn để AI đọc chính xác.");
  } else if (metrics.exposureLabel === "hơi chói") {
    uncertainties.push("Ảnh có vùng phản xạ chói lóa (glare > 18%) — nghiêng góc chụp ~15° tránh lóa màn hình HMI/kính.");
  }

  let detectedType: VisionAnalysis["detectedType"] = "other";
  let screenTitle = "Chẩn đoán quang học ảnh hiện trường (Nội bộ)";
  let summary = "";

  if (task === "product-sample") {
    detectedType = "product-sample";
    screenTitle = "Phân tích quang học Khay hạt điều (Nội bộ)";
    readings.push(
      { label: "Tỷ lệ vùng tối / đốm sẫm", value: `${metrics.darkSpotPct}`, unit: "% diện tích ảnh", confidence: "medium" },
      { label: "Tỷ lệ vùng sáng nhân trắng", value: `${metrics.brightKernelPct}`, unit: "% diện tích ảnh", confidence: "medium" },
      { label: "Tỷ lệ sắc vàng / vỏ lụa", value: `${metrics.amberAlertPct}`, unit: "% diện tích ảnh", confidence: "medium" },
    );
    summary =
      `Đo quang học trực tiếp trên ảnh khay hạt (${metrics.width}×${metrics.height}px): vùng tối/đốm chiếm ${metrics.darkSpotPct}%, vùng vàng/vỏ lụa ${metrics.amberAlertPct}%, nhân sáng ${metrics.brightKernelPct}%. ` +
      (metrics.darkSpotPct >= 8 || metrics.amberAlertPct >= 10
        ? "Phát hiện tỷ lệ sắc tối/vàng đáng chú ý — nên tăng nhẹ độ nhạy kênh màu tương ứng (hoặc bật kênh Xanh lam nếu lẫn hạt bể/vỏ lụa) và kiểm tra lại trong Vòng lặp hiệu chuẩn."
        : "Phân bố màu sáng tương đối đồng đều — nếu là khay phế có nhiều vùng sáng, giảm nhẹ Mở mới / Lây nhiễm để tránh bắn nhầm hạt tốt.");
  } else if (task === "alarm") {
    detectedType = "alarm-screen";
    screenTitle = "Phân tích ảnh Tủ điện / Biến tần (Nội bộ)";
    readings.push(
      { label: "Vùng đèn / cảnh báo Đỏ", value: `${metrics.redAlertPct}`, unit: "% ảnh", confidence: "medium" },
      { label: "Vùng đèn / cảnh báo Vàng", value: `${metrics.amberAlertPct}`, unit: "% ảnh", confidence: "medium" },
    );
    summary =
      `Phân tích quang học ảnh tủ điện/biến tần: phát hiện ${metrics.redAlertPct}% điểm ảnh đỏ và ${metrics.amberAlertPct}% điểm ảnh vàng/cam. ` +
      (alarmCodes.length > 0
        ? `Đã nhận diện mã lỗi ${alarmCodes.join(", ")} từ ghi chú kèm theo — xem hướng dẫn xử lý chuẩn Inovance bên dưới.`
        : metrics.redAlertPct >= 1.2
          ? "Có tín hiệu vùng màu đỏ nổi bật (nghi ngờ LED báo lỗi/màn hình alarm) — nhập mã ErrXX nhìn thấy vào ô ghi chú hoặc gắn API AI Cloud để đọc tự động."
          : "Không thấy cụm đèn đỏ lớn nổi bật — kiểm tra đèn nguồn +48VDC trên bo JZDCF64QDB-01A và công tắc DIP #8 = ON trên bo TDB64-02A.");
  } else if (task === "nameplate") {
    detectedType = "nameplate";
    screenTitle = "Kiểm tra ảnh Nhãn máy / Nameplate (Nội bộ)";
    summary = `Ảnh nhãn thiết bị (${metrics.width}×${metrics.height}px, độ tương phản σ=${metrics.contrastStd}, độ sáng ${metrics.exposureLabel}). Gắn API AI Cloud (Gemini / OpenAI / Claude) để tự động trích xuất OCR đầy đủ Model, Serial, Điện áp và Công suất đưa thẳng vào Machine Passport.`;
  } else {
    detectedType = hmi === "linux" ? "hmi-linux" : "hmi-windows";
    screenTitle = hmi === "linux" ? "Kiểm tra ảnh Màn hình HMI Linux (Nội bộ)" : "Kiểm tra ảnh Màn hình HMI Windows (Nội bộ)";
    readings.push({
      label: "Vùng lóa phản xạ (Glare)",
      value: `${metrics.glareClipPct}`,
      unit: "% ảnh",
      confidence: "high",
    });
    summary =
      hmi === "linux"
        ? `Ảnh HMI Linux (${metrics.width}×${metrics.height}px, độ sáng ${metrics.exposureLabel}). Mốc đối chiếu chuẩn NY3/Linux: Kích thước = 16, Điểm ≈ 240, Chu kỳ thổi = 15 s, Thời gian cách = 8 phút, Lây nhiễm 0–16.`
        : `Ảnh HMI Windows (${metrics.width}×${metrics.height}px, độ sáng ${metrics.exposureLabel}). Mốc đối chiếu chuẩn RC/BS/BF: Kích cỡ = 16, Sóng nền 64–192, Canh biên 25–35 & 989–999 (BF: 512/513).`;
  }

  const analysis: VisionAnalysis = {
    detectedType,
    hmiSystem: hmi,
    screenTitle,
    readings,
    nameplate: null,
    alarmCodes,
    summary,
    uncertainties,
  };

  return {
    ok: true,
    analysis,
    enrichment: enrichVision(analysis, req.hint),
    model: "hopphat-optical-local-vision-v1",
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: null },
  };
}
