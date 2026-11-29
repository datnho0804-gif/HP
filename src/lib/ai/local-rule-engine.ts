/**
 * LOCAL RULE ENGINE — Uỷ quyền trả lời Copilot sang `hopphat-agent.ts` (AI Agent tốc độ < 15 ms,
 * bao phủ đủ 30 model Hợp Phát, suy luận hiệu chuẩn vòng lặp đóng, mã lỗi biến tần & HSTT)
 * và giữ hướng dẫn chuẩn nội bộ cho AI Vision khi offline.
 */
import { inferHmiSystem } from "@/data";
import type {
  CopilotRequest,
  CopilotResponse,
  VisionAnalysis,
  VisionRequest,
  VisionResponse,
} from "@/types/contracts";
import { enrichVision } from "./vision";
import { runHopphatAgent } from "./hopphat-agent";

export function runLocalCopilotFallback(req: CopilotRequest): CopilotResponse {
  return runHopphatAgent(req);
}

export function runLocalVisionFallback(req: VisionRequest): VisionResponse {
  const modelCode = req.hint?.modelCode || "RC6";
  const hmi = req.hint?.hmiSystem || inferHmiSystem(modelCode) || "windows";
  const task = req.task ?? "auto";

  let analysis: VisionAnalysis;

  if (task === "alarm") {
    analysis = {
      detectedType: "alarm-screen",
      hmiSystem: hmi,
      screenTitle: "Chẩn đoán Tủ điện / Biến tần (Engine nội bộ)",
      readings: [],
      nameplate: null,
      alarmCodes: [],
      summary:
        "Đang chạy chế độ Chẩn đoán nội bộ (chưa cài API Key hoặc đang Offline). Hãy kiểm tra đèn LED trên bo TDB64-02A (DIP #8 = ON cho camera sau), nguồn +48VDC kích súng trên JZDCF64QDB-01A và mã lỗi Err02–Err14 trên biến tần Inovance.",
      uncertainties: [
        "Chưa phân tích ảnh: chế độ nội bộ (offline hoặc chưa cài API AI) không đọc số từ ảnh — chỉ đưa hướng dẫn kiểm tra và mốc chuẩn để đối chiếu với máy.",
        "Đối chiếu số đọc thực tế trên đồng hồ VOM.",
      ],
    };
  } else if (task === "product-sample") {
    analysis = {
      detectedType: "product-sample",
      hmiSystem: hmi,
      screenTitle: "Đánh giá Khay hạt mẫu (Engine nội bộ)",
      readings: [],
      nameplate: null,
      alarmCodes: [],
      summary:
        "Với mẫu khay hạt lỗi / thành phẩm: nếu còn sót hạt bể hoặc sai cỡ, bắt buộc bật kênh Xanh lam; nếu phế lẫn hạt điều trắng tốt, giảm nhẹ Mở mới / Lây nhiễm và nhập tỷ lệ % vào Vòng lặp suy luận hiệu chuẩn để AI tính bộ thông số Vòng 2.",
      uncertainties: [
        "Chưa phân tích ảnh: chế độ nội bộ (offline hoặc chưa cài API AI) không đọc số từ ảnh — chỉ đưa hướng dẫn kiểm tra và mốc chuẩn để đối chiếu với máy.",
        "Cân thực tế mẫu thành phẩm và phế để xuất Biên bản Chạy thử chính xác.",
      ],
    };
  } else {
    analysis = {
      detectedType: hmi === "linux" ? "hmi-linux" : "hmi-windows",
      hmiSystem: hmi,
      screenTitle: hmi === "linux" ? "Màn hình HMI Linux (NY3)" : "Màn hình HMI Windows (RC/BS/BF)",
      readings: [],
      nameplate: null,
      alarmCodes: [],
      summary:
        hmi === "linux"
          ? "Đối chiếu chuẩn HMI Linux (NY3): Kích thước = 16, Điểm ≈ 240 (hạt điều), Chu kỳ thổi = 15 s, Thời gian cách = 8 phút, Lây nhiễm 0–16."
          : "Đối chiếu chuẩn HMI Windows (RC/BS/BF): Kích cỡ = 16, Sóng nền 64–192, Canh biên 25–35 & 989–999 (BF: 512/513).",
      uncertainties: [
        "Chưa phân tích ảnh: chế độ nội bộ (offline hoặc chưa cài API AI) không đọc số từ ảnh — chỉ đưa hướng dẫn kiểm tra và mốc chuẩn để đối chiếu với máy.",
      ],
    };
  }

  return {
    ok: true,
    analysis,
    enrichment: enrichVision(analysis, req.hint),
    model: "hopphat-local-vision-guide-v2",
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: null },
  };
}
