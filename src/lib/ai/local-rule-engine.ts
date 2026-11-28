/**
 * LOCAL RULE ENGINE — Đảm bảo AI Copilot & AI Vision trả lời hướng dẫn kỹ thuật chính xác
 * ngay cả khi chạy 100% ngoại tuyến (Offline / APK) hoặc chưa cài ANTHROPIC_API_KEY / GEMINI_API_KEY.
 */
import { extractInverterCodes, findInverterFault, findMachine, getValveRuleForModel, inferHmiSystem } from "@/data";
import troubleshootingData from "@/data/troubleshooting-tree.json";
import type {
  CopilotRequest,
  CopilotResponse,
  VisionAnalysis,
  VisionRequest,
  VisionResponse,
} from "@/types/contracts";
import { enrichVision } from "./vision";
import { buildStep2HmiGuide, proposeStep1Calibration } from "../calibration-engine";
import { normalizeVi } from "../text";

export function runLocalCopilotFallback(req: CopilotRequest): CopilotResponse {
  const q = normalizeVi(req.question);
  const modelCode = req.context?.modelCode || "RC6";
  const hmi = req.context?.hmiSystem || inferHmiSystem(modelCode) || "windows";
  const lines: string[] = [];

  // 1. Check for Inverter ErrXX codes
  const errCodes = extractInverterCodes(req.question);
  if (errCodes.length > 0) {
    lines.push("### Chẩn đoán mã lỗi biến tần Inovance (Engine nội bộ)");
    for (const c of errCodes) {
      const fault = findInverterFault(c);
      if (fault) {
        lines.push(`- **${fault.code} — ${fault.name}**`);
        if (fault.causes.length) lines.push(`  - Nguyên nhân: ${fault.causes.join("; ")}`);
        if (fault.checks.length) lines.push(`  - Kiểm tra: ${fault.checks.join("; ")}`);
        if (fault.note) lines.push(`  - Lưu ý: ${fault.note}`);
      }
    }
  }

  // 2. Optical wave / pixel questions
  if (q.includes("song") || q.includes("pixel") || q.includes("canh bien") || q.includes("512")) {
    lines.push(
      "### Quy chuẩn Sóng nền & Canh biên Pixel",
      "- **Sóng Đỏ / Lục / Lam (Sóng nền):** bắt buộc nằm trong dải **64–192**. Nếu thấp < 64: vệ sinh kính, kiểm tra LED và nới ốc `(1)` chỉnh vít tấm nền `(2)`. Nếu cao > 192: giảm góc phản xạ rồi khoá vít `(3)`.",
      "- **Canh biên RC / BS:** trái **25–35**, phải **989–999** (tổng đối xứng chuẩn **1024** pixel).",
      "- **Canh biên dòng BF:** tham chiếu cặp điểm ghép cảm biến **512 / 513**.",
    );
  }

  // 3. VNC / Remote support / DIP #8
  if (q.includes("vnc") || q.includes("tu xa") || q.includes("mat khau") || q.includes("dip")) {
    lines.push(
      "### Hỗ trợ từ xa & Cấu hình phần cứng",
      "- **HMI Windows (RC/BS/BF):** bấm `Htrợ từ xa` → bật `LAN Ctrl On` → kiểm tra `Net PARM`, đọc **4 số cuối** cho kỹ sư (mật khẩu kỹ thuật nâng cao = `4 số cuối + 0110`, ví dụ `0301 → 0411`).",
      "- **HMI Linux (AMD NY3):** nhấn icon `i` → `ĐK từ xa` (IP mặc định `192.168.1.100`, mật khẩu `0000`).",
      "- **Bo camera TDB64-02A:** camera mặt sau bắt buộc gạt **DIP Switch #8 = ON**.",
    );
  }

  // 4. Default calibration guide for current model
  if (lines.length === 0) {
    const step1 = proposeStep1Calibration({
      modelCode,
      keepProduct: "Nhân điều thành phẩm",
      rejectDefect: req.question,
      sortBySize: q.includes("kich co") || q.includes("kich thuoc") || q.includes("be"),
      xuatLuon: q.includes("xuat luon"),
    });
    const step2 = buildStep2HmiGuide(
      {
        modelCode,
        keepProduct: "Nhân điều thành phẩm",
        rejectDefect: req.question,
        sortBySize: step1.colorChannel === "Xanh lam",
        xuatLuon: step1.bypassedStep1,
      },
      step1,
    );

    const machine = findMachine(modelCode);
    const valveRule = getValveRuleForModel(modelCode);

    lines.push(
      `### Hướng dẫn kỹ thuật nội bộ (${step1.modelCode} · HMI ${hmi === "linux" ? "Linux" : "Windows"})`,
      `- **Đề xuất Nước bắn:** ${step1.nuocBan}`,
      `- **Kênh màu ưu tiên:** **${step1.colorChannel}** — ${step1.colorChannelReason}`,
    );
    if (valveRule) {
      lines.push(`- **Dòng van điện từ:** ${valveRule.label} (${valveRule.note ?? ""})`);
    }
    if (machine?.note) {
      lines.push(`- **Ghi chú danh mục:** ${machine.note}`);
    }
    lines.push("", "**5 bước thao tác trên màn hình HMI:**");
    for (const s of step2.steps) {
      lines.push(`${s.stepNo}. \`${s.buttonPath.join(" → ")}\` — ${s.parameterSummary}. ${s.detail}`);
    }

    const matchedTree = troubleshootingData.trees.find((t) =>
      normalizeVi(`${t.title} ${t.symptom}`).split(" ").some((w) => w.length > 3 && q.includes(w)),
    );
    if (matchedTree) {
      lines.push("", `💡 *Gợi ý thêm:* Mở tab **Canh chỉnh & Lỗi** → mục **${matchedTree.title}** để tra từng nhánh Yes/No.`);
    }
  }

  return {
    ok: true,
    answer: lines.join("\n"),
    model: "hopphat-local-rule-engine-v2",
    stopReason: "end_turn",
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: null },
  };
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
      uncertainties: ["Chưa phân tích ảnh: chế độ nội bộ (offline hoặc chưa cài API AI) không đọc số từ ảnh — chỉ đưa hướng dẫn kiểm tra và mốc chuẩn để đối chiếu với máy.", "Đối chiếu số đọc thực tế trên đồng hồ VOM."],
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
        "Với mẫu khay hạt lỗi / thành phẩm: nếu còn sót hạt bể hoặc sai cỡ, bắt buộc bật kênh Xanh lam; nếu phế lẫn hạt điều trắng tốt, giảm nhẹ Mở mới / Lây nhiễm và cân định lượng trong công cụ Tính mẫu (g → %).",
      uncertainties: ["Chưa phân tích ảnh: chế độ nội bộ (offline hoặc chưa cài API AI) không đọc số từ ảnh — chỉ đưa hướng dẫn kiểm tra và mốc chuẩn để đối chiếu với máy.", "Cân thực tế mẫu thành phẩm và phế để xuất Biên bản Chạy thử chính xác."],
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
      uncertainties: ["Chưa phân tích ảnh: chế độ nội bộ (offline hoặc chưa cài API AI) không đọc số từ ảnh — chỉ đưa hướng dẫn kiểm tra và mốc chuẩn để đối chiếu với máy."],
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
