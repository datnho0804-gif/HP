/**
 * FULL-FLEET CALIBRATION ADVISOR & CLOSED-LOOP ITERATIVE REASONING ENGINE
 *
 * Bao phủ đầy đủ toàn bộ 30 model Hợp Phát (23 model trong machines.json + 6 mã HMI nội bộ BS/BF + PA10-GV):
 *   1. Băng tải nhân trắng (P-LQL5, P-LQS4, LQ4, LMS4)
 *   2. Băng tải nhân sống / lụa (LM1, LM2, LM4)
 *   3. Máng trượt HMI Windows & BS/BF (RC1–RC12, BS300DY-FX..BF1200CJ-2FX)
 *   4. Máng trượt AI HMI Linux (NY3 / AMD NY3-E)
 *   5. Máy dò tạp chất X-Ray (FX4805-BS, X4808-BS, FX4850-BS, KIX640 Pro)
 *   6. Máy cân & đóng gói hút chân không (LZB-120-M3, LZB-150-M3/S, CS-AP3/S)
 *   7. Hệ thống máy nén khí trục vít (ACOMP)
 *   8. Máy tách màu nhựa tái sinh (PA10-GV)
 *
 * Hỗ trợ vòng lặp suy luận khép kín:
 *   Vòng 1 (Đề xuất thông số cụ thể + từng bước nhập máy)
 *     → Hỏi kết quả chạy thử thực tế từ kỹ sư
 *     → Nếu chưa đạt: Suy luận nguyên nhân gốc rễ → Tính toán bộ thông số hiệu chỉnh Vòng 2, 3... (Δ Cũ → Mới)
 *     → Khi đạt: Lưu trực tiếp vào 40 Ô nhớ Recipe (IndexedDB).
 */
import machinesSeed from "@/data/machines.json";
import { normalizeVi } from "./text";

export type CalibrationFamily =
  | "conveyor-white-ai"
  | "conveyor-raw"
  | "chute-windows"
  | "chute-linux-ai"
  | "xray-inspector"
  | "vacuum-packer"
  | "screw-compressor"
  | "plastic-sorter";

export interface CalibrationModelOption {
  code: string;
  label: string;
  groupLabel: string;
  family: CalibrationFamily;
  hmiLabel: string;
  defaultMaterial: string;
  defaultTarget: string;
  image?: string;
}

export interface CalibrationParam {
  id: string;
  label: string;
  hmiPath: string;
  value: number | string;
  unit: string;
  min?: number;
  max?: number;
  step?: number;
  why: string;
}

export interface CalibrationActionStep {
  stepNo: number;
  menuPath: string[];
  actionTitle: string;
  valuesToEnter: string;
  detail: string;
}

export interface ParamDelta {
  paramId: string;
  label: string;
  hmiPath: string;
  oldValue: number | string;
  newValue: number | string;
  unit: string;
  reason: string;
}

export type CalibrationSymptomId =
  | "defect_escape"
  | "good_reject"
  | "timing_miss"
  | "kernel_breakage"
  | "low_throughput"
  | "optical_wave_issue"
  | "air_pressure_drop"
  | "xray_false_alarm"
  | "weight_drift"
  | "seal_leak"
  | "high_oil_temp";

export interface SymptomOption {
  id: CalibrationSymptomId;
  label: string;
  hint: string;
  families: CalibrationFamily[] | "all";
}

export interface CalibrationPlanInput {
  modelCode: string;
  material: string;
  targetDefect: string;
  sortBySize?: boolean;
  defectRatioBand?: "low" | "medium" | "high";
  dusty?: boolean;
  airPressureMpa?: number;
  bagTargetKg?: number;
}

export interface CalibrationFeedbackInput {
  symptoms: CalibrationSymptomId[];
  defectEscapePct?: number | null;
  goodRejectPct?: number | null;
  measuredAirMpa?: number | null;
  weightErrorG?: number | null;
  engineerNote?: string;
}

export interface CalibrationRound {
  roundNo: number;
  modelCode: string;
  family: CalibrationFamily;
  hmiLabel: string;
  channelSummary: string;
  diagnosis: string;
  reasoningSteps: string[];
  params: CalibrationParam[];
  changes: ParamDelta[];
  steps: CalibrationActionStep[];
  physicalChecks: string[];
  safetyNotes: string[];
  nextQuestion: string;
  readyToSave: boolean;
}

export const SYMPTOM_OPTIONS: readonly SymptomOption[] = [
  {
    id: "defect_escape",
    label: "Còn sót phế / tạp chất lọt thành phẩm",
    hint: "Tăng độ nhạy, thu nhỏ ngưỡng điểm lỗi hoặc giảm nhẹ cấp liệu",
    families: ["conveyor-white-ai", "conveyor-raw", "chute-windows", "chute-linux-ai", "xray-inspector", "plastic-sorter"],
  },
  {
    id: "good_reject",
    label: "Bắn nhầm nhiều hạt tốt sang khay phế",
    hint: "Giảm độ nhạy / Mở van / Lây nhiễm hoặc nới ngưỡng độ sáng nền",
    families: ["conveyor-white-ai", "conveyor-raw", "chute-windows", "chute-linux-ai", "xray-inspector", "plastic-sorter"],
  },
  {
    id: "timing_miss",
    label: "Bắn hụt / lệch nhịp (thổi trước hoặc sau hạt)",
    hint: "Tinh chỉnh Độ trễ van (Delay) và Thời gian mở van (Blow Time)",
    families: ["conveyor-white-ai", "conveyor-raw", "chute-windows", "chute-linux-ai", "xray-inspector", "plastic-sorter"],
  },
  {
    id: "kernel_breakage",
    label: "Tỷ lệ vỡ / bể mảnh nhân điều tăng",
    hint: "Giảm tốc độ băng tải / rung cấp liệu và kiểm tra áp khí van thổi",
    families: ["conveyor-white-ai", "conveyor-raw", "chute-windows", "chute-linux-ai", "xray-inspector"],
  },
  {
    id: "low_throughput",
    label: "Năng suất thấp / liệu chảy không đều / nghẹt phễu",
    hint: "Tăng rung cấp liệu theo từng nấc +5% và cân chỉnh cửa gạt phễu",
    families: ["conveyor-white-ai", "conveyor-raw", "chute-windows", "chute-linux-ai", "xray-inspector", "plastic-sorter"],
  },
  {
    id: "optical_wave_issue",
    label: "Sóng nền lệch 64–192 / sai biên Pixel / bụi kính",
    hint: "Chỉnh đèn LED, gạt kính tự động & vít tấm nền (1)-(2)-(3)",
    families: ["conveyor-white-ai", "conveyor-raw", "chute-windows", "chute-linux-ai", "plastic-sorter"],
  },
  {
    id: "air_pressure_drop",
    label: "Tụt áp khí nén (< 0,6 MPa) / van thổi yếu",
    hint: "Kiểm tra máy nén khí, lọc 1 µm, xả nước bình tích áp & áp tải",
    families: "all",
  },
  {
    id: "xray_false_alarm",
    label: "X-Ray báo giả liên tục / nhiễu nền băng tải",
    hint: "Chạy lại Hiệu chuẩn nền trống (Empty Belt) & cân chỉnh kV/mA",
    families: ["xray-inspector"],
  },
  {
    id: "weight_drift",
    label: "Sai số khối lượng cân (±g vượt ngưỡng cho phép)",
    hint: "Hiệu chuẩn lại Zero/Span Loadcell và bù giá trị rơi tự do (In-flight)",
    families: ["vacuum-packer"],
  },
  {
    id: "seal_leak",
    label: "Túi xì chân không / đường hàn nhăn hoặc cháy",
    hint: "Điều chỉnh thời gian hút chân không, nhiệt độ hàn và thời gian ép nguội",
    families: ["vacuum-packer"],
  },
  {
    id: "high_oil_temp",
    label: "Nhiệt độ đầu nén cao (> 90 °C) / đọng nước khí nén",
    hint: "Kiểm tra két giải nhiệt dầu, mức dầu trục vít & van xả nước máy sấy khí",
    families: ["screw-compressor"],
  },
];

function inferFamily(code: string, group?: string): CalibrationFamily {
  const up = code.trim().toUpperCase();
  if (up === "PA10-GV" || up.startsWith("PA")) return "plastic-sorter";
  if (up === "ACOMP" || group === "may-nen-khi") return "screw-compressor";
  if (group === "can-chan-khong" || up.startsWith("LZB") || up.startsWith("CS-AP")) return "vacuum-packer";
  if (group === "x-ray" || up.startsWith("FX48") || up.startsWith("X48") || up.startsWith("KIX")) return "xray-inspector";
  if (up.startsWith("NY") || up.includes("NY3")) return "chute-linux-ai";
  if (group === "nhan-song" || /^LM[124]\b/.test(up)) return "conveyor-raw";
  if (group === "bang-tai-nhan-trang" || up.startsWith("P-LQ") || up === "LQ4" || up === "LMS4") {
    return "conveyor-white-ai";
  }
  return "chute-windows";
}

function defaultMaterialsForFamily(family: CalibrationFamily): { material: string; target: string; hmiLabel: string } {
  switch (family) {
    case "conveyor-white-ai":
      return {
        material: "Nhân điều trắng W240 / W320",
        target: "Vỏ lụa lưng/bụng, sâu chấm kim, hạt dầu, hạt bể mảnh",
        hmiLabel: "HMI Cảm ứng Băng tải 360° / AI Deep Learning",
      };
    case "conveyor-raw":
      return {
        material: "Nhân điều sống / còn lụa sau chẻ vỏ",
        target: "Mảnh vỏ cứng, hạt thối đen, hạt cháy dầu",
        hmiLabel: "HMI Cảm ứng Băng tải Nhân sống",
      };
    case "chute-linux-ai":
      return {
        material: "Hạt điều mảnh / hạt điều nhân / hạt tiêu",
        target: "Hạt sẫm màu, đốm đen, tạp chất khác màu",
        hmiLabel: "HMI Linux AI (AMD NY3-E)",
      };
    case "chute-windows":
      return {
        material: "Nhân điều / điều mảnh / cà phê / hạt nông sản",
        target: "Hạt đen, sâu chấm, xém vỏ lụa, mảnh vỡ sai cỡ",
        hmiLabel: "HMI Windows (RC / BS / BF)",
      };
    case "xray-inspector":
      return {
        material: "Nhân điều xuất khẩu trước đóng gói",
        target: "Đá, mảnh gốm, thủy tinh (> 2 mm), kim loại inox/sắt (> 0,4 mm)",
        hmiLabel: "HMI Công nghiệp X-Ray (an toàn < 0,5 µSv/h)",
      };
    case "vacuum-packer":
      return {
        material: "Nhân điều xuất khẩu đóng bao 22,68 kg (50 lbs)",
        target: "Định lượng chính xác ±15 g, hút chân không kiệt & hàn kín miệng túi",
        hmiLabel: "PLC + Màn hình cảm ứng Cân & Đóng gói",
      };
    case "screw-compressor":
      return {
        material: "Cấp khí nén sạch khô cho dây chuyền máy bắn màu",
        target: "Ổn định áp suất 0,65–0,80 MPa, không nước/dầu qua lọc 1 µm",
        hmiLabel: "PLC Điều khiển Biến tần PM VSD",
      };
    case "plastic-sorter":
      return {
        material: "Mảnh nhựa tái sinh PET / PP / HDPE",
        target: "Mảnh nhựa khác màu, nhựa lẫn tạp chất / nhãn giấy",
        hmiLabel: "HMI Phân loại Nhựa Tái Sinh 10 máng",
      };
  }
}

export function getAllCalibrationModels(): CalibrationModelOption[] {
  const fromCatalog: CalibrationModelOption[] = machinesSeed.cashewCatalog.map((m) => {
    const family = inferFamily(m.code, m.group);
    const defs = defaultMaterialsForFamily(family);
    return {
      code: m.code,
      label: `${m.code} — ${m.displayName}`,
      groupLabel: m.groupLabel,
      family,
      hmiLabel: m.hmi && !m.hmi.includes("Đang cập nhật") ? m.hmi : defs.hmiLabel,
      defaultMaterial: defs.material,
      defaultTarget: defs.target,
      image: m.image,
    };
  });

  const fromInternalHmi: CalibrationModelOption[] = machinesSeed.internalHmiChannelTable.map((row) => {
    const defs = defaultMaterialsForFamily("chute-windows");
    return {
      code: row.hmiCode,
      label: `${row.hmiCode} — HMI nội bộ (${row.cameras} · ${row.channels})`,
      groupLabel: "Mã HMI nội bộ (BS / BF)",
      family: "chute-windows",
      hmiLabel: /^BF/.test(row.hmiCode) ? "HMI Windows dòng BF (mép 512/513)" : "HMI Windows dòng BS (mép 25–35 / 989–999)",
      defaultMaterial: defs.material,
      defaultTarget: defs.target,
    };
  });

  const plasticIndustry = machinesSeed.expandableIndustries.find((i) => i.id === "nhua");
  const pa10: CalibrationModelOption[] = plasticIndustry?.featuredModel
    ? [
        {
          code: plasticIndustry.featuredModel.code,
          label: `${plasticIndustry.featuredModel.code} — ${plasticIndustry.featuredModel.displayName}`,
          groupLabel: "Nhựa tái sinh",
          family: "plastic-sorter",
          hmiLabel: "HMI Phân loại Nhựa 10 máng (PA10-GV)",
          defaultMaterial: "Mảnh nhựa tái sinh PET / PP / HDPE",
          defaultTarget: "Mảnh khác màu, tạp chất nhựa đen/vàng",
          image: plasticIndustry.featuredModel.image,
        },
      ]
    : [];

  return [...fromCatalog, ...fromInternalHmi, ...pa10];
}

export function findCalibrationModel(code: string): CalibrationModelOption {
  const all = getAllCalibrationModels();
  const clean = code.trim().toLowerCase();
  const exact = all.find((m) => m.code.toLowerCase() === clean);
  if (exact) return exact;
  const fuzzy = all.find((m) => m.code.toLowerCase().includes(clean) || clean.includes(m.code.toLowerCase()));
  if (fuzzy) return fuzzy;

  const family = inferFamily(code);
  const defs = defaultMaterialsForFamily(family);
  return {
    code: code.trim().toUpperCase() || "P-LQL5",
    label: code.trim().toUpperCase() || "P-LQL5",
    groupLabel: "Thiết bị Hợp Phát",
    family,
    hmiLabel: defs.hmiLabel,
    defaultMaterial: defs.material,
    defaultTarget: defs.target,
  };
}

function clamp(val: number, min?: number, max?: number): number {
  let out = val;
  if (min !== undefined && out < min) out = min;
  if (max !== undefined && out > max) out = max;
  return Math.round(out * 100) / 100;
}

/**
 * Tạo bộ thông số khởi điểm (Vòng 1) đầy đủ số liệu để kỹ sư nhập thẳng vào máy
 * kèm giải thích suy luận và các bước thao tác từng menu.
 */
export function buildInitialCalibrationRound(input: CalibrationPlanInput): CalibrationRound {
  const model = findCalibrationModel(input.modelCode);
  const upCode = model.code.toUpperCase();
  const mat = input.material.trim() || model.defaultMaterial;
  const target = input.targetDefect.trim() || model.defaultTarget;
  const normAll = normalizeVi(`${mat} ${target}`);
  const isSizeTask =
    Boolean(input.sortBySize) ||
    normAll.includes("kich co") ||
    normAll.includes("be manh") ||
    normAll.includes("vo manh") ||
    normAll.includes("lp") ||
    normAll.includes("sp");
  const isDualDeck = upCode === "P-LQL5" || upCode === "P-LQS4" || upCode === "LMS4" || upCode.includes("2FX");
  const isBf = upCode.startsWith("BF");
  const isKix = upCode.includes("KIX640");
  const ratio = input.defectRatioBand ?? "low";
  const dusty = Boolean(input.dusty);
  const airMpa = input.airPressureMpa ?? 0.7;

  // 1) BĂNG TẢI NHÂN TRẮNG (P-LQL5, P-LQS4, LQ4, LMS4)
  if (model.family === "conveyor-white-ai") {
    const isAiDeep = upCode === "P-LQL5";
    const sensitivity = ratio === "high" ? 44 : ratio === "medium" ? 48 : 52;
    const feederPct = ratio === "high" ? 45 : ratio === "medium" ? 52 : 58;
    const beltSpeed = upCode === "LMS4" ? 4.0 : 3.8;
    const channelSummary = isAiDeep
      ? "AI Deep Learning 6 góc nhìn (44 camera 360°) + Kênh Xanh lam cho vỡ mảnh"
      : isSizeTask
        ? "Kênh Xanh lam (bắt buộc tách kích cỡ/bể mảnh) + Camera 4 chiều 360°"
        : "Camera 4 chiều 360° (RGB toàn phổ tách lụa lưng, lụa bụng & đốm đen)";

    const params: CalibrationParam[] = [
      {
        id: "sensitivity_main",
        label: isAiDeep ? "Ngưỡng tin cậy AI / Độ nhạy tầng 1" : "Độ nhạy tách màu chính (Tầng 1)",
        hmiPath: isAiDeep ? "AI Deep Learning → Tầng 1 → Độ nhạy" : "Cài đặt thông số → Độ nhạy chính",
        value: sensitivity,
        unit: "điểm",
        min: 15,
        max: 90,
        step: 2,
        why: `Khởi điểm mức ${sensitivity} cân bằng giữa bắt sạch ${target} và hạn chế kéo nhân trắng tốt.`,
      },
      ...(isDualDeck
        ? [
            {
              id: "sensitivity_resort",
              label: "Độ nhạy tầng 2 (Bắn lại thu hồi nhân tốt)",
              hmiPath: isAiDeep ? "AI Deep Learning → Tầng 2 (Re-sort)" : "Cài đặt thông số → Tầng 2 (Bắn lại)",
              value: Math.max(25, sensitivity - 8),
              unit: "điểm",
              min: 15,
              max: 85,
              step: 2,
              why: "Tầng 2 hạ nhẹ độ nhạy hơn tầng 1 khoảng 8 điểm để thu hồi nhân trắng tốt bị lôi theo phế.",
            },
          ]
        : []),
      {
        id: "spot_size",
        label: "Kích cỡ vùng lỗi nhỏ nhất (C.kim / Điểm)",
        hmiPath: "Cài đặt thông số → Kích cỡ / Điểm lỗi",
        value: normAll.includes("cham kim") || normAll.includes("sau") ? 14 : 16,
        unit: "pixel",
        min: 4,
        max: 40,
        step: 2,
        why: "Mốc chuẩn Hợp Phát 16 pixel (hạ còn 14 pixel khi ưu tiên bắt sâu chấm kim / lụa kim nhỏ).",
      },
      {
        id: "brightness_low",
        label: "Giới hạn độ sáng dưới (khử bóng rìa)",
        hmiPath: "Cài đặt thông số → Giới hạn độ sáng dưới",
        value: 15,
        unit: "mức",
        min: 10,
        max: 25,
        step: 1,
        why: "Giữ trong dải 10–20 giúp camera 360° không hiểu nhầm bóng rìa cạnh hạt điều là đốm đen.",
      },
      {
        id: "valve_delay",
        label: "Độ trễ mở van (Delay)",
        hmiPath: "Súng hơi → Độ trễ mới",
        value: 6.5,
        unit: "ms",
        min: 2.0,
        max: 15.0,
        step: 0.3,
        why: "Khớp quỹ đạo hạt rời mép băng tải rơi vào tâm vòi phun khí nén.",
      },
      {
        id: "valve_open",
        label: "Thời gian thổi van (Mở mới)",
        hmiPath: "Súng hơi → Mở mới",
        value: 2.2,
        unit: "ms",
        min: 0.8,
        max: 6.0,
        step: 0.2,
        why: "Đủ lực thổi dứt khoát nhân điều lớn (W180/W240/W320) nhưng không kéo hạt bên cạnh.",
      },
      {
        id: "belt_speed",
        label: "Tốc độ băng tải thực phẩm",
        hmiPath: "Băng tải → Tốc độ băng",
        value: beltSpeed,
        unit: "m/s",
        min: 2.5,
        max: 4.5,
        step: 0.2,
        why: `Giữ tốc độ êm ${beltSpeed} m/s giúp hạt nằm ổn định, không lăn trượt và chống bể vỡ nhân trắng.`,
      },
      {
        id: "feeder_vib",
        label: "Biên độ rung cấp liệu (Feeder)",
        hmiPath: "Cấp liệu → Rung máng",
        value: feederPct,
        unit: "%",
        min: 20,
        max: 90,
        step: 5,
        why: ratio === "high" ? "Tỷ lệ phế đầu vào cao: giảm rung còn 45% để hạt trải thưa 1 lớp, tránh che khuất nhau." : "Trải đều 1 lớp đơn hạt trên băng tải, tránh chồng lớp.",
      },
      {
        id: "air_pressure",
        label: "Áp suất khí nén cấp máy",
        hmiPath: "Đồng hồ áp suất đầu vào + Lọc 1 µm",
        value: clamp(airMpa < 0.6 ? 0.7 : airMpa, 0.6, 0.8),
        unit: "MPa",
        min: 0.6,
        max: 0.8,
        step: 0.05,
        why: "Đảm bảo áp ổn định 0,65–0,75 MPa để dàn 256–640 súng hơi không tụt lực khi bắn loạt.",
      },
    ];

    return {
      roundNo: 1,
      modelCode: model.code,
      family: model.family,
      hmiLabel: model.hmiLabel,
      channelSummary,
      diagnosis: `Cấu hình Vòng 1 cho ${model.code} (${isDualDeck ? "băng tải 2 tầng có bắn lại" : "băng tải 1 tầng 360°"}) tách "${target}" khỏi "${mat}".`,
      reasoningSteps: [
        `Nhận diện dòng máy ${model.code} dùng băng tải thực phẩm tốc độ chậm chống vỡ hạt (${beltSpeed} m/s) và camera đa góc 360°.`,
        isSizeTask
          ? "Phát hiện yêu cầu phân cỡ / loại mảnh vỡ ⇒ ưu tiên kênh Xanh lam kết hợp lọc kích thước hạt."
          : "Tập trung tách vỏ lụa lưng/bụng & đốm sâu ⇒ đặt Giới hạn độ sáng dưới = 15 (trong chuẩn 10–20) và Kích cỡ điểm lỗi = 14–16 px.",
        isDualDeck
          ? "Máy 2 tầng: Tầng 1 bắn sạch thành phẩm ưu tiên độ nhạy chuẩn; Tầng 2 hạ độ nhạy 8 điểm để thu hồi nhân trắng tốt lẫn trong phế."
          : "Máy 1 tầng: Cân bằng Mở van 2,2 ms + Rung cấp liệu vừa phải để tránh lôi nhân trắng tốt.",
      ],
      params,
      changes: [],
      steps: [
        {
          stepNo: 1,
          menuPath: ["Kiểm tra phần cứng", "Khí nén & Kính camera", "Băng tải"],
          actionTitle: "Kiểm tra khí nén, lọc 1 µm & vệ sinh buồng quang",
          valuesToEnter: `Áp khí ${clamp(airMpa < 0.6 ? 0.7 : airMpa, 0.6, 0.8)} MPa · Tốc độ băng tải ${beltSpeed} m/s`,
          detail: "Xả nước lọc khí 1 µm, kiểm tra mặt kính camera trên/dưới sạch bụi lụa, kiểm tra căng băng tải không lệch mép.",
        },
        {
          stepNo: 2,
          menuPath: isAiDeep ? ["AI Deep Learning", "Chọn mẫu lỗi"] : ["Cài đặt thông số", "Chế độ bắn", "Kênh màu"],
          actionTitle: "Chọn chế độ phân loại & kênh quang học",
          valuesToEnter: channelSummary,
          detail: isAiDeep
            ? "Bật các lớp lỗi AI tương ứng (Lụa lưng, Lụa bụng, Sâu chấm, Hạt dầu, Hạt bể)."
            : "Chọn đúng kênh màu ưu tiên; đặt Giới hạn độ sáng dưới = 15 để tránh nhiễu bóng rìa.",
        },
        {
          stepNo: 3,
          menuPath: ["Cài đặt thông số", "Độ nhạy", "Kích cỡ / C.kim"],
          actionTitle: "Nhập thông số Độ nhạy & Kích thước lỗi Vòng 1",
          valuesToEnter: `Độ nhạy Tầng 1 = ${sensitivity}${isDualDeck ? ` · Tầng 2 = ${Math.max(25, sensitivity - 8)}` : ""} · Kích cỡ = ${normAll.includes("cham kim") ? 14 : 16} px`,
          detail: "Nhập chính xác các con số khởi điểm, chưa đẩy quá cao ngay từ đầu để dễ quan sát phản ứng thực tế.",
        },
        {
          stepNo: 4,
          menuPath: ["Súng hơi", "Độ trễ mới / Mở mới", "Cấp liệu"],
          actionTitle: "Cài nhịp van & mức rung cấp liệu",
          valuesToEnter: `Độ trễ = 6,5 ms · Mở van = 2,2 ms · Rung cấp liệu = ${feederPct}%`,
          detail: dusty
            ? "Nguyên liệu nhiều bụi: đặt chu kỳ thổi bụi kính 15 s / cách 5 phút và bật quạt hút bụi trung tâm."
            : "Chạy thử 500 g nguyên liệu qua máy, hứng 2 khay Thành phẩm & Phế phẩm để đánh giá.",
        },
        {
          stepNo: 5,
          menuPath: ["Lưu công thức", "Ô nhớ (1–40)"],
          actionTitle: "Chạy thử kiểm chứng 500 g và báo lại kết quả",
          valuesToEnter: "Chưa khóa ô nhớ cố định cho đến khi đạt chuẩn xuất khẩu",
          detail: "Đếm/cân tỷ lệ % tạp còn sót trong thành phẩm và % nhân tốt lẫn trong phế, nhập kết quả xuống khung bên dưới để AI suy luận chỉnh tinh.",
        },
      ],
      physicalChecks: [
        "Kiểm tra lớp đệm silicon ở phễu xả không rách/mòn để tránh bể nhân trắng.",
        "Kiểm tra cọc tiếp địa riêng < 4 Ω cho máy bắn màu (không đấu chung máy nén khí).",
      ],
      safetyNotes: [
        ...(airMpa < 0.6 ? ["CẢNH BÁO: Áp khí hiện tại dưới 0,6 MPa — bắt buộc nâng áp về 0,65–0,75 MPa trước khi tinh chỉnh van."] : []),
        "Không tăng Rung cấp liệu quá 75% với nhân trắng W180/W240 vì dễ gây chồng hạt và sứt đầu hạt.",
      ],
      nextQuestion:
        "Bạn hãy nhập bộ thông số Vòng 1 này vào máy, chạy thử 500 g hạt điều rồi báo kết quả bên dưới (Đạt hay còn sót tạp / bắn nhầm hạt tốt / lệch nhịp)?",
      readyToSave: false,
    };
  }

  // 2) BĂNG TẢI NHÂN SỐNG / LỤA (LM1, LM2, LM4)
  if (model.family === "conveyor-raw") {
    const sensitivity = ratio === "high" ? 38 : 44;
    const feederPct = ratio === "high" ? 50 : 62;
    const params: CalibrationParam[] = [
      {
        id: "sensitivity_main",
        label: "Độ nhạy tách vỏ cứng / nhân thối",
        hmiPath: "Cài đặt thông số → Độ nhạy chính",
        value: sensitivity,
        unit: "điểm",
        min: 15,
        max: 85,
        step: 2,
        why: "Tương phản giữa nhân sống sáng và vỏ cứng/hạt thối tối rất rõ ⇒ đặt mức 38–44 giúp bắn dứt khoát ít hao nhân.",
      },
      {
        id: "spot_size",
        label: "Kích cỡ vùng lỗi tối thiểu",
        hmiPath: "Cài đặt thông số → Kích cỡ",
        value: 18,
        unit: "pixel",
        min: 8,
        max: 40,
        step: 2,
        why: "Bỏ qua vụn bụi vỏ nhỏ li ti, tập trung bắn mảnh vỏ cứng & hạt thối thật.",
      },
      {
        id: "valve_delay",
        label: "Độ trễ van (Delay)",
        hmiPath: "Súng hơi → Độ trễ mới",
        value: 6.0,
        unit: "ms",
        min: 2.0,
        max: 14.0,
        step: 0.3,
        why: "Đồng bộ thời điểm mảnh vỏ rời băng tải rơi ngang họng súng.",
      },
      {
        id: "valve_open",
        label: "Thời gian mở van (Mở mới)",
        hmiPath: "Súng hơi → Mở mới",
        value: 2.6,
        unit: "ms",
        min: 1.0,
        max: 6.5,
        step: 0.2,
        why: "Mảnh vỏ cứng & hạt nhân sống còn lụa nặng hơn nhân trắng ⇒ cần xung thổi mạnh hơn (2,6 ms).",
      },
      {
        id: "feeder_vib",
        label: "Mức rung cấp liệu",
        hmiPath: "Cấp liệu → Rung máng",
        value: feederPct,
        unit: "%",
        min: 25,
        max: 90,
        step: 5,
        why: "Đảm bảo lưu lượng ổn định theo số máng (1/2/4 máng) mà không chồng lớp vỏ lên nhân.",
      },
      {
        id: "air_pressure",
        label: "Áp suất khí nén đầu vào",
        hmiPath: "Đồng hồ áp suất + Lọc tinh 1 µm",
        value: clamp(airMpa < 0.6 ? 0.72 : airMpa, 0.65, 0.8),
        unit: "MPa",
        min: 0.6,
        max: 0.8,
        step: 0.05,
        why: "Tách vỏ cứng nặng cần áp ổn định 0,70–0,75 MPa.",
      },
    ];

    return {
      roundNo: 1,
      modelCode: model.code,
      family: model.family,
      hmiLabel: model.hmiLabel,
      channelSummary: "Chế độ tách Tối/Vỏ cứng (RGB độ tương phản cao, băng tải nhân sống)",
      diagnosis: `Cấu hình Vòng 1 cho ${model.code} chuyên tách "${target}" ngay sau công đoạn chẻ vỏ cứng.`,
      reasoningSteps: [
        `Vỏ cứng và hạt thối sau chẻ có khối lượng riêng lớn hơn nhân trắng ⇒ đặt Mở van = 2,6 ms và áp khí ≥ 0,70 MPa để thổi văng hoàn toàn.`,
        "Nhân sống còn dính vỏ lụa có màu nâu sáng không đồng đều ⇒ giữ Kích cỡ = 18 px & Độ nhạy vừa (44) để không bắn nhầm nhân sống đạt chuẩn.",
      ],
      params,
      changes: [],
      steps: [
        {
          stepNo: 1,
          menuPath: ["Chuẩn bị", "Gàu tải 200–400 mm", "Khí nén"],
          actionTitle: "Kiểm tra cấp liệu & áp suất khí nén",
          valuesToEnter: `Áp khí ${clamp(airMpa < 0.6 ? 0.72 : airMpa, 0.65, 0.8)} MPa · Kiểm tra lọc tách dầu/nước`,
          detail: "Khâu nhân sống thường có dầu vỏ điều (CNSL) & bụi: lau sạch kính camera và băng tải trước khi chạy.",
        },
        {
          stepNo: 2,
          menuPath: ["Cài đặt thông số", "Chế độ bắn", "Độ nhạy"],
          actionTitle: "Nhập Độ nhạy & Kích cỡ điểm tách vỏ cứng",
          valuesToEnter: `Độ nhạy = ${sensitivity} · Kích cỡ = 18 px`,
          detail: "Ưu tiên tách mảnh vỏ cứng, hạt thối đen trước; tránh đẩy nhạy quá cao gây kéo nhân còn lụa tốt.",
        },
        {
          stepNo: 3,
          menuPath: ["Súng hơi", "Độ trễ / Mở mới", "Cấp liệu"],
          actionTitle: "Nhập nhịp van & rung cấp liệu",
          valuesToEnter: `Độ trễ = 6,0 ms · Mở van = 2,6 ms · Rung = ${feederPct}%`,
          detail: "Chạy thử 1 phút kiểm tra khay thành phẩm và khay vỏ/phế, sau đó báo kết quả để AI chỉnh tinh.",
        },
      ],
      physicalChecks: [
        "Kiểm tra dầu vỏ điều (CNSL) bám băng tải hoặc mặt kính camera — vệ sinh định kỳ mỗi ca.",
        "Đảm bảo gạt phân tách cửa xả thành phẩm / phế phẩm đóng đúng vị trí.",
      ],
      safetyNotes: [
        "Nếu tỷ lệ vỏ cứng lẫn trên 25%, bật chế độ Bắn ngược (thổi nhân tốt, xả thẳng vỏ) để tiết kiệm khí nén và tăng tuổi thọ van.",
      ],
      nextQuestion:
        "Hãy nhập thông số Vòng 1 cho máy nhân sống, chạy thử rồi báo kết quả (còn sót vỏ cứng, bắn nhầm nhân sống hay hụt lực thổi)?",
      readyToSave: false,
    };
  }

  // 3) MÁNG TRƯỢT AI LINUX (AMD NY3 / NY3-E)
  if (model.family === "chute-linux-ai") {
    const isPepper = normAll.includes("tieu");
    const diem = isPepper ? 100 : 240;
    const sens = ratio === "high" ? 45 : 52;
    const layNhiem = 4;
    const params: CalibrationParam[] = [
      {
        id: "sensitivity_main",
        label: "Độ nhạy (Chính trước / Chính sau)",
        hmiPath: "Độ nhạy → Chính trước/sau → Tối",
        value: sens,
        unit: "điểm",
        min: 10,
        max: 95,
        step: 2,
        why: "Độ nhạy kênh chính chế độ Tối (bắn hạt sẫm màu). Chú ý: chuyển sang 'Sáng' sẽ thành Bắn ngược!",
      },
      {
        id: "spot_size",
        label: "Kích thước",
        hmiPath: "Độ nhạy → Kích thước",
        value: 16,
        unit: "px",
        min: 4,
        max: 36,
        step: 2,
        why: "Giá trị chuẩn Hợp Phát đã xác nhận trên HMI Linux AMD NY3 là 16.",
      },
      {
        id: "diem_point",
        label: "Điểm (Mốc kích thước hạt)",
        hmiPath: "Độ nhạy → Điểm",
        value: diem,
        unit: "điểm",
        min: 60,
        max: 320,
        step: 10,
        why: isPepper ? "Mốc chuẩn hạt tiêu ≈ 100." : "Mốc chuẩn hạt điều ≈ 240 (hạt tiêu ≈ 100).",
      },
      {
        id: "lay_nhiem",
        label: "Lây nhiễm (Mở rộng vùng bắn quanh lỗi)",
        hmiPath: "Súng hơi → Lây nhiễm",
        value: layNhiem,
        unit: "mức",
        min: 0,
        max: 16,
        step: 1,
        why: "Nằm trong dải hợp lệ bắt buộc 0–16 của HMI Linux; khởi điểm 4 giúp bắn gọn không kéo hạt bên cạnh.",
      },
      {
        id: "valve_delay",
        label: "Thời gian trễ (Delay)",
        hmiPath: "Súng hơi → Thời gian trễ",
        value: 7.2,
        unit: "ms",
        min: 3.0,
        max: 15.0,
        step: 0.3,
        why: "Khớp tốc độ trượt rơi tự do trên máng nghiêng NY3 từ đường quét camera xuống 192 van.",
      },
      {
        id: "valve_open",
        label: "Thời gian thổi (TG thổi)",
        hmiPath: "Súng hơi → TG thổi",
        value: 2.0,
        unit: "ms",
        min: 0.8,
        max: 5.0,
        step: 0.2,
        why: "Xung thổi ngắn sắc nét giảm tiêu hao khí nén trên cụm 192 van.",
      },
      {
        id: "dust_interval",
        label: "Thổi bụi (Chu kỳ / Thời gian cách)",
        hmiPath: "Thổi bụi → Chu kỳ thổi / Thời gian cách",
        value: dusty ? "15 s / 5 phút (Lau Eject On)" : "15 s / 8 phút",
        unit: "",
        why: "Mốc chuẩn Hợp Phát: Chu kỳ thổi 15 s, Thời gian cách 8 phút (rút còn 5 phút nếu nhiều bụi lụa).",
      },
      {
        id: "feeder_vib",
        label: "Tốc độ rung cấp liệu",
        hmiPath: "Tốc độ → Rung máng 1–3",
        value: ratio === "high" ? 42 : 55,
        unit: "%",
        min: 15,
        max: 90,
        step: 5,
        why: "Cấp hạt trượt thành hàng mảnh đều trên 3 máng, tránh chồng hạt khi rơi qua vùng quét.",
      },
    ];

    return {
      roundNo: 1,
      modelCode: model.code,
      family: model.family,
      hmiLabel: model.hmiLabel,
      channelSummary: isSizeTask ? "Chính trước/sau · Tối · Kênh Xanh lam + Chọn hình" : "Chính trước/sau · Chế độ Tối · Deep Learning AI",
      diagnosis: `Cấu hình Vòng 1 chuẩn HMI Linux cho AMD NY3 / NY3-E (3 máng, 192 van, 6 camera RJ45).`,
      reasoningSteps: [
        `Đặt chuẩn Hợp Phát trên HMI Linux: Kích thước = 16, Điểm = ${diem}, Chu kỳ thổi 15 s / Thời gian cách ${dusty ? 5 : 8} phút.`,
        "Giới hạn Lây nhiễm = 4 (trong dải an toàn 0–16) để giữ tỷ lệ hao hụt thấp trong khi vẫn phủ trọn tâm hạt lỗi.",
        "Luôn xác nhận camera sau có bo TDB64-02A gạt DIP Switch #8 = ON và chạy Kiểm tra nhanh van 1 → 192 trước khi khóa mẫu.",
      ],
      params,
      changes: [],
      steps: [
        {
          stepNo: 1,
          menuPath: ["Độ nhạy", "Chính trước/sau", "Tối / Sáng"],
          actionTitle: "Chọn chế độ phân loại & kênh quang học",
          valuesToEnter: `Chính trước/sau · Chế độ Tối · Độ nhạy = ${sens}`,
          detail: "Chỉ chuyển sang 'Sáng' khi muốn Bắn ngược (khi tỷ lệ hạt lỗi đầu vào > 25–30%).",
        },
        {
          stepNo: 2,
          menuPath: ["Độ nhạy", "Kích thước", "Điểm"],
          actionTitle: "Nhập chuẩn Kích thước & Điểm",
          valuesToEnter: `Kích thước = 16 · Điểm = ${diem}`,
          detail: "Kiểm tra mốc Điểm (100 ≈ hạt tiêu, 240 ≈ hạt điều) khớp kích cỡ nguyên liệu thực tế.",
        },
        {
          stepNo: 3,
          menuPath: ["Tốc độ", "Súng hơi", "Lây nhiễm"],
          actionTitle: "Kiểm tra van 1→192 & cài Thời gian trễ / Lây nhiễm",
          valuesToEnter: `Lây nhiễm = ${layNhiem} (0–16) · Trễ = 7,2 ms · TG thổi = 2,0 ms · Rung = ${ratio === "high" ? 42 : 55}%`,
          detail: "Bấm 'Kiểm tra nhanh' (1 → 192 van) nghe tiếng đóng mở đều, đảm bảo không kẹt béc khí.",
        },
        {
          stepNo: 4,
          menuPath: ["Thổi bụi", "Chu kỳ thổi", "Thời gian cách"],
          actionTitle: "Cài tự động lau kính chống bụi",
          valuesToEnter: dusty ? "Chu kỳ thổi = 15 s · Thời gian cách = 5 phút · Lau Eject On" : "Chu kỳ thổi = 15 s · Thời gian cách = 8 phút",
          detail: "Giữ 3 thanh đèn LED và mặt kính buồng quét luôn sạch bóng.",
        },
        {
          stepNo: 5,
          menuPath: ["Cấu hình", "Add Model", "Vận hành/Tắt"],
          actionTitle: "Chạy thử mẫu 500 g và phản hồi kết quả",
          valuesToEnter: `Add Model "${mat.slice(0, 20)}"`,
          detail: "Bật Vận hành/Tắt chạy thử, xem khay thành phẩm & phế rồi nhập kết quả xuống khung bên dưới để AI hiệu chỉnh vòng tiếp theo.",
        },
      ],
      physicalChecks: [
        "Xác nhận bo camera sau TDB64-02A đã gạt DIP Switch #8 = ON.",
        "Hỗ trợ từ xa HMI Linux: icon `i` → `ĐK từ xa` (IP mặc định 192.168.1.100, mật khẩu 0000).",
      ],
      safetyNotes: [
        "Lây nhiễm ngoài khoảng 0–16 sẽ bị HMI Linux từ chối hoặc gây bắn nhầm dây chuyền.",
        "Máy nén khí cấp ngoài tối thiểu 20 HP [CẦN XÁC NHẬN thực tế theo dây chuyền] kèm lọc 1 µm.",
      ],
      nextQuestion:
        "Sau khi nhập thông số Vòng 1 vào AMD NY3 và chạy thử 500 g, kết quả ra sao (Đạt / còn sót hạt lỗi / bắn nhầm hạt tốt / lệch nhịp)?",
      readyToSave: false,
    };
  }

  // 4) MÁY DÒ TẠP CHẤT X-RAY (FX4805-BS, X4808-BS, FX4850-BS, KIX640 Pro)
  if (model.family === "xray-inspector") {
    const params: CalibrationParam[] = [
      {
        id: "xray_kv",
        label: "Điện áp nguồn phát tia X (Tube Voltage)",
        hmiPath: "Nguồn X-Ray → Điện áp (kV)",
        value: 50,
        unit: "kV",
        min: 35,
        max: 80,
        step: 5,
        why: "Hạt điều là nông sản tỷ trọng nhẹ ⇒ dải 45–55 kV cho độ tương phản ảnh X-Ray cao nhất để thấy rõ đá, thủy tinh, mảnh kim loại & vỏ cứng.",
      },
      {
        id: "xray_ma",
        label: "Dòng phát tia X (Tube Current)",
        hmiPath: "Nguồn X-Ray → Dòng tia (mA)",
        value: 2.0,
        unit: "mA",
        min: 1.0,
        max: 4.0,
        step: 0.2,
        why: "Cân bằng độ sắc nét hình ảnh và tuổi thọ bóng phát tia X.",
      },
      {
        id: "density_threshold",
        label: "Độ nhạy ngưỡng mật độ dị vật (X-Ray Sensitivity)",
        hmiPath: "Thuật toán X-Ray → Ngưỡng mật độ",
        value: 60,
        unit: "điểm",
        min: 20,
        max: 95,
        step: 3,
        why: "Đủ nhạy để phát hiện bi inox > 0,4 mm, sắt > 0,5 mm và đá/gốm/thủy tinh > 2 mm mà không báo giả trên hạt điều dày.",
      },
      ...(isKix
        ? [
            {
              id: "nir_sensitivity",
              label: "Độ nhạy Hồng ngoại NIR + Camera màu (KIX640 Pro)",
              hmiPath: "Cảm biến kết hợp → Kênh NIR + RGB",
              value: 55,
              unit: "điểm",
              min: 20,
              max: 90,
              step: 3,
              why: "Chuyên bắt dị vật tỷ trọng nhẹ mà X-Ray thường dễ sót: gỗ, cao su, đầu lọc thuốc lá, nhựa dẻo.",
            },
          ]
        : []),
      {
        id: "valve_delay",
        label: "Độ trễ thổi loại dị vật (Reject Delay)",
        hmiPath: "Hệ loại bỏ → Độ trễ van",
        value: 8.5,
        unit: "ms",
        min: 3.0,
        max: 20.0,
        step: 0.5,
        why: "Khớp khoảng cách từ tia quét X-Ray đến dàn súng hơi thổi cuối băng tải.",
      },
      {
        id: "valve_open",
        label: "Thời gian mở súng hơi (Blow Time)",
        hmiPath: "Hệ loại bỏ → Thời gian thổi",
        value: 3.0,
        unit: "ms",
        min: 1.0,
        max: 8.0,
        step: 0.3,
        why: "Đủ xung khí thổi dứt khoát mảnh đá/kim loại nặng ra khỏi dòng nhân điều.",
      },
      {
        id: "belt_speed",
        label: "Tốc độ băng tải X-Ray",
        hmiPath: "Băng tải → Tốc độ",
        value: isKix ? 45 : 40,
        unit: "m/phút",
        min: 20,
        max: 65,
        step: 5,
        why: "Đảm bảo hạt nằm thành lớp mỏng đều giúp tia X không bị chồng bóng dày.",
      },
    ];

    return {
      roundNo: 1,
      modelCode: model.code,
      family: model.family,
      hmiLabel: model.hmiLabel,
      channelSummary: isKix
        ? "3 cảm biến hợp nhất: Tia X + Camera màu RGB + Hồng ngoại NIR (khổ 600 mm)"
        : "Quét mật độ Tia X băng tải (an toàn rò rỉ < 0,5 µSv/h)",
      diagnosis: `Quy trình hiệu chuẩn Vòng 1 cho máy dò tạp chất X-Ray ${model.code} đạt chuẩn kiểm định HACCP/BRC.`,
      reasoningSteps: [
        "Bắt buộc chạy chu trình làm ấm bóng tia X (Warm-up) và Hiệu chuẩn nền băng tải trống (Empty Belt Calibration) trước mọi bài test mẫu chuẩn.",
        "Hạt điều tỷ trọng hữu cơ thấp ⇒ cài 50 kV / 2,0 mA tối ưu tương phản mật độ đá, thủy tinh, gốm và kim loại.",
        isKix
          ? "KIX640 Pro kích hoạt song song NIR + RGB (55 điểm) để loại thêm gỗ, cao su, đầu lọc và nhựa mềm."
          : "Kiểm chứng bằng thẻ mẫu chuẩn (Bi inox 0,4–0,8 mm & Bi gốm/thủy tinh 2,0 mm) đặt cả vị trí trái – giữa – phải băng tải.",
      ],
      params,
      changes: [],
      steps: [
        {
          stepNo: 1,
          menuPath: ["An toàn bức xạ", "Cửa che chắn", "Warm-up bóng X-Ray"],
          actionTitle: "Kiểm tra rèm chì & làm ấm bóng phát tia X",
          valuesToEnter: "Đóng kín cửa buồng chì · Kiểm tra rò rỉ < 0,5 µSv/h · Chạy Warm-up",
          detail: "Đảm bảo rèm chì đầu vào/ra nguyên vẹn, công tắc liên động cửa an toàn đóng kín, chờ đèn báo Warm-up hoàn tất.",
        },
        {
          stepNo: 2,
          menuPath: ["Hiệu chuẩn (Calibration)", "Hiệu chuẩn nền trống (Empty Belt)"],
          actionTitle: "Hiệu chuẩn băng tải không tải",
          valuesToEnter: `Tốc độ băng tải = ${isKix ? 45 : 40} m/phút · Chạy không có hạt trong 15 giây`,
          detail: "Để hệ thống ghi lại đường nền sạch của băng tải (loại bỏ nhiễu vết nối băng tải).",
        },
        {
          stepNo: 3,
          menuPath: ["Nguồn X-Ray", "Cài đặt thông số", "Ngưỡng mật độ"],
          actionTitle: "Nhập thông số Tia X & Ngưỡng phát hiện",
          valuesToEnter: `50 kV · 2,0 mA · Ngưỡng mật độ = 60${isKix ? " · Kênh NIR+RGB = 55" : ""}`,
          detail: "Cho chạy 1 lượt hạt điều sạch không dị vật (Auto-Learn Product) để máy học độ dày chuẩn của nhân điều.",
        },
        {
          stepNo: 4,
          menuPath: ["Hệ loại bỏ", "Độ trễ / Thời gian thổi", "Test thẻ mẫu chuẩn"],
          actionTitle: "Cài nhịp súng hơi & thả thẻ mẫu chuẩn kiểm tra",
          valuesToEnter: "Độ trễ = 8,5 ms · Mở van = 3,0 ms · Thả mẫu Bi inox & Đá/Thủy tinh",
          detail: "Thả lần lượt thẻ mẫu ở 3 vị trí (trái – giữa – phải băng tải), xác nhận 100% bị bắn loại đúng nhịp.",
        },
      ],
      physicalChecks: [
        "Đo/kiểm tra rèm chắn chì đầu vào và đầu ra không bị gãy nếp gây lọt tia X.",
        "Kiểm tra áp suất khí nén ≥ 0,65 MPa (máy nén tối thiểu 10–15 HP + lọc 1 µm).",
      ],
      safetyNotes: [
        "TUYỆT ĐỐI không thò tay vào buồng quét khi đèn báo phát tia X đang sáng.",
        ...(isKix ? ["Lưu ý [DISCREPANCY] tài liệu KIX640 Pro: xác nhận trực tiếp cấu hình 64 hay 128 súng trên thân máy thực tế."] : []),
      ],
      nextQuestion:
        "Sau khi chạy thẻ mẫu chuẩn và chạy thử nhân điều trên máy X-Ray, kết quả thế nào (Đạt 100% / bỏ sót mẫu thử / báo giả nhiều / bắn lệch vị trí)?",
      readyToSave: false,
    };
  }

  // 5) MÁY CÂN & ĐÓNG GÓI HÚT CHÂN KHÔNG (LZB-120-M3, LZB-150-M3/S, CS-AP3/S)
  if (model.family === "vacuum-packer") {
    const targetKg = input.bagTargetKg ?? 22.68;
    const isNew2026 = upCode.includes("CS-AP3");
    const params: CalibrationParam[] = [
      {
        id: "target_weight_kg",
        label: "Khối lượng đích mỗi bao (Target Weight)",
        hmiPath: "Màn hình Cân → Cài đặt khối lượng (SP)",
        value: targetKg,
        unit: "kg",
        min: 10,
        max: 25,
        step: 0.1,
        why: "Dải cân thiết kế 10–25 kg (chuẩn xuất khẩu điều phổ biến là 22,68 kg = 50 lbs hoặc 11,34 kg = 25 lbs).",
      },
      {
        id: "fine_feed_g",
        label: "Ngưỡng chuyển xả tinh (Fine Feed)",
        hmiPath: "Thông số cân → Xả chậm (Fine)",
        value: 450,
        unit: "g",
        min: 150,
        max: 1200,
        step: 50,
        why: "Khi còn thiếu 450 g trước mức đích, cửa cân chuyển sang chế độ xả tinh giúp sai số giữ gọn trong ±15 g.",
      },
      {
        id: "inflight_drop_g",
        label: "Giá trị bù rơi tự do (In-flight / Drop)",
        hmiPath: "Thông số cân → Bù rơi (Drop)",
        value: 65,
        unit: "g",
        min: 10,
        max: 250,
        step: 5,
        why: "Bù lượng hạt điều đang rơi trên không sau khi cửa phễu đóng; tăng nếu cân bị dư (+g), giảm nếu bị thiếu (-g).",
      },
      {
        id: "vacuum_time_s",
        label: "Thời gian hút chân không (Vacuum Time)",
        hmiPath: "Hút chân không → Thời gian hút",
        value: isNew2026 ? 12 : 14,
        unit: "giây",
        min: 6,
        max: 30,
        step: 1,
        why: "Đủ độ chân không sâu tạo khối vuông cứng chắc nhưng không làm vỡ góc hạt điều.",
      },
      {
        id: "seal_temp_c",
        label: "Nhiệt độ thanh hàn miệng túi (PA/PE)",
        hmiPath: "Hàn miệng túi → Nhiệt độ hàn",
        value: 165,
        unit: "°C",
        min: 120,
        max: 220,
        step: 5,
        why: "Phù hợp túi hút chân không PA/PE dày 120–150 µm dùng cho nhân điều xuất khẩu.",
      },
      {
        id: "seal_time_s",
        label: "Thời gian ép hàn / làm nguội",
        hmiPath: "Hàn miệng túi → TG hàn / TG nguội",
        value: 2.4,
        unit: "giây",
        min: 1.0,
        max: 5.0,
        step: 0.2,
        why: "Giữ mối hàn phẳng kín khí, kết hợp ép nguội 2,0–2,5 s giúp đường hàn không bung khi xả áp.",
      },
      {
        id: "air_pressure",
        label: "Áp suất khí nén xi-lanh",
        hmiPath: "Bộ điều áp FRL đầu vào",
        value: 0.5,
        unit: "MPa",
        min: 0.4,
        max: 0.6,
        step: 0.05,
        why: "Dải tiêu chuẩn 0,4–0,6 MPa (lưu lượng 13 m³/h cho LZB, 20 m³/h cho CS-AP3/S).",
      },
    ];

    return {
      roundNo: 1,
      modelCode: model.code,
      family: model.family,
      hmiLabel: model.hmiLabel,
      channelSummary: isNew2026
        ? "Định lượng 10–25 kg · Tốc độ 140–160 túi/h · Kết nối RS232/RS485"
        : "Định lượng tự động 10–25 kg · Ép vuông & Hút chân không",
      diagnosis: `Quy trình hiệu chuẩn Loadcell & thông số hút/hàn Vòng 1 cho máy ${model.code} (bao đích ${targetKg} kg).`,
      reasoningSteps: [
        "Bắt buộc hiệu chuẩn Zero (không tải) và Span (quả cân chuẩn 20 kg) cho đầu cân trước khi tinh chỉnh Bù rơi (Drop).",
        `Cài xả tinh trước ${450} g và Bù rơi tự do khởi điểm 65 g để đạt tốc độ cao mà sai số vẫn trong ±15 g.`,
        "Nhiệt hàn 165 °C trong 2,4 s phù hợp túi PA/PE điều xuất khẩu; kiểm tra độ kín chân không ngay sau 5 túi đầu.",
      ],
      params,
      changes: [],
      steps: [
        {
          stepNo: 1,
          menuPath: ["Hiệu chuẩn cân (CAL)", "Zero (Không tải)", "Span (Quả cân chuẩn 20 kg)"],
          actionTitle: "Hiệu chuẩn điểm 0 & chuẩn tải Loadcell",
          valuesToEnter: "Phễu rỗng → bấm Zero · Treo quả cân chuẩn 20,00 kg → nhập 20,00 → bấm Span",
          detail: "Đảm bảo phễu cân không cạ khung cơ khí và máy đứng cân bằng trên 4 chân chống rung.",
        },
        {
          stepNo: 2,
          menuPath: ["Thông số cân", "Target / Fine / Drop"],
          actionTitle: "Nhập thông số định lượng bao",
          valuesToEnter: `Khối lượng đích = ${targetKg} kg · Xả tinh = 450 g · Bù rơi = 65 g`,
          detail: "Kiểm tra nguồn 380 V / 50 Hz và áp suất khí xi-lanh 0,5 MPa (dải 0,4–0,6 MPa).",
        },
        {
          stepNo: 3,
          menuPath: ["Hút chân không & Hàn túi", "Nhiệt độ / Thời gian"],
          actionTitle: "Cài thông số hút chân không & thanh hàn",
          valuesToEnter: `Hút = ${isNew2026 ? 12 : 14} s · Nhiệt hàn = 165 °C · Ép hàn = 2,4 s`,
          detail: isNew2026
            ? "Kiểm tra kết nối cổng RS232/RS485 ra máy in tem trọng lượng nếu xưởng có dùng."
            : "Kiểm tra băng Teflon trên thanh nhiệt không rách/cháy đen trước khi chạy.",
        },
        {
          stepNo: 4,
          menuPath: ["Chạy thử 5 bao liên tiếp", "Cân đối chứng điện tử"],
          actionTitle: "Cân kiểm chứng 5 bao đầu & kiểm tra độ kín túi",
          valuesToEnter: "Ghi độ lệch trung bình (±g) so với đích và độ chặt đường hàn",
          detail: "Nhập sai số cân (±g) hoặc tình trạng đường hàn vào ô kết quả bên dưới để AI tự tính chính xác mức bù Drop/Nhiệt mới.",
        },
      ],
      physicalChecks: [
        "Kiểm tra mức dầu bơm chân không trong kính thăm (đạt 2/3 kính, dầu trong không lẫn nước).",
        "Kiểm tra gioăng cao su buồng hút & vải chống dính Teflon thanh hàn còn nguyên vẹn.",
      ],
      safetyNotes: [
        "Không đặt áp khí xi-lanh vượt quá 0,6 MPa vì dễ gây va đập mạnh làm sai số dao động Loadcell.",
      ],
      nextQuestion:
        "Bạn hãy đóng thử 5 bao và cân đối chứng: khối lượng thực tế có bị lệch (+g dư / -g thiếu) hoặc túi bị xì/cháy đường hàn không?",
      readyToSave: false,
    };
  }

  // 6) MÁY NÉN KHÍ TRỤC VÍT (ACOMP)
  if (model.family === "screw-compressor") {
    const params: CalibrationParam[] = [
      {
        id: "target_pressure_bar",
        label: "Áp suất đích biến tần PM VSD (Target Pressure)",
        hmiPath: "PLC Máy nén → Cài đặt áp suất → Áp suất đích",
        value: 7.2,
        unit: "bar",
        min: 6.5,
        max: 8.5,
        step: 0.2,
        why: "Cấp ổn định ~0,72 MPa sau khi trừ tổn thất ~0,05 MPa qua máy sấy khí và bộ lọc tinh 1 µm.",
      },
      {
        id: "load_pressure_bar",
        label: "Áp suất nạp tải (Load Pressure)",
        hmiPath: "PLC Máy nén → Áp suất tải",
        value: 6.8,
        unit: "bar",
        min: 6.0,
        max: 7.8,
        step: 0.2,
        why: "Đảm bảo áp suất đường ống không bao giờ rơi dưới mốc cảnh báo 0,6 MPa của máy bắn màu.",
      },
      {
        id: "unload_pressure_bar",
        label: "Áp suất ngắt tải (Unload Pressure)",
        hmiPath: "PLC Máy nén → Áp suất không tải",
        value: 8.0,
        unit: "bar",
        min: 7.2,
        max: 9.0,
        step: 0.2,
        why: "Tạo khoảng đệm hợp lý với bình tích áp, tối ưu tiết kiệm 30–40% điện năng biến tần PM VSD.",
      },
      {
        id: "oil_temp_alarm_c",
        label: "Ngưỡng cảnh báo nhiệt độ đầu nén",
        hmiPath: "PLC Máy nén → Bảo vệ nhiệt độ",
        value: 95,
        unit: "°C",
        min: 85,
        max: 105,
        step: 2,
        why: "Nhiệt độ vận hành chuẩn 75–88 °C; cảnh báo ở 95 °C để tránh đóng keo dầu và hư vòng bi SKF.",
      },
      {
        id: "dryer_dewpoint_c",
        label: "Điểm sương máy sấy khí lạnh",
        hmiPath: "Đồng hồ máy sấy khí",
        value: 4,
        unit: "°C",
        min: 2,
        max: 8,
        step: 1,
        why: "Tách ẩm triệt để bảo vệ toàn bộ van điện từ LD/LT trên máy bắn màu.",
      },
    ];

    return {
      roundNo: 1,
      modelCode: model.code,
      family: model.family,
      hmiLabel: model.hmiLabel,
      channelSummary: "Trục vít Biến tần PM VSD + Máy sấy khí + Bộ lọc tinh 1 µm",
      diagnosis: "Cấu hình chuẩn Vòng 1 cho hệ thống máy nén khí trục vít ACOMP cấp khí cho dây chuyền máy bắn màu.",
      reasoningSteps: [
        "Đặt Áp suất đích 7,2 bar (tải 6,8 / không tải 8,0 bar) để bù tổn thất đường ống & lọc tinh 1 µm, giữ đúng 0,65–0,72 MPa tại đồng hồ máy bắn màu.",
        "Kiểm tra máy sấy khí đạt điểm sương 2–5 °C và van xả nước tự động hoạt động trước khi cấp khí vào dàn súng hơi.",
      ],
      params,
      changes: [],
      steps: [
        {
          stepNo: 1,
          menuPath: ["PLC ACOMP", "Cài đặt áp suất"],
          actionTitle: "Cài dải áp suất PM VSD chuẩn máy bắn màu",
          valuesToEnter: "Áp đích = 7,2 bar · Tải = 6,8 bar · Không tải = 8,0 bar",
          detail: "Tuyệt đối không cài áp đích quá cao (9–10 bar) gây tốn điện và nóng đầu nén không cần thiết.",
        },
        {
          stepNo: 2,
          menuPath: ["Máy sấy khí", "Bộ lọc đường ống (5 µm → 1 µm → 0,01 µm)"],
          actionTitle: "Khởi động máy sấy khí trước 5 phút & kiểm tra chênh áp lọc",
          valuesToEnter: "Điểm sương 2–5 °C · Chênh áp lọc tinh < 0,5 bar",
          detail: "Mở van xả đáy bình tích áp kiểm tra không có nước/dầu đọng lọt vào tuyến khí sạch.",
        },
        {
          stepNo: 3,
          menuPath: ["Theo dõi chạy tải 15 phút", "Nhiệt độ dầu & Áp suất tại máy bắn màu"],
          actionTitle: "Kiểm tra ổn định khi dây chuyền bắn toàn tải",
          valuesToEnter: "Nhiệt dầu 75–88 °C · Áp tại máy bắn màu ≥ 0,65 MPa",
          detail: "Nếu áp tại máy bắn màu tụt < 0,6 MPa hoặc nhiệt dầu > 90 °C, chọn triệu chứng bên dưới để AI chẩn đoán xử lý.",
        },
      ],
      physicalChecks: [
        "Kiểm tra mức dầu trục vít nằm giữa vạch MIN–MAX khi máy dừng ổn định.",
        "Vệ sinh két giải nhiệt dầu/khí bằng khí nén khô định kỳ hằng tuần (phòng bụi lụa điều bít két).",
      ],
      safetyNotes: [
        "KHÔNG đấu chung cọc tiếp địa máy nén khí công suất lớn với cọc tiếp địa máy bắn màu (< 4 Ω độc lập).",
      ],
      nextQuestion:
        "Sau khi chạy tải 15 phút cùng máy bắn màu, áp suất có ổn định không hay bị tụt áp (< 0,6 MPa) / nhiệt độ dầu tăng cao (> 90 °C)?",
      readyToSave: false,
    };
  }

  // 7) NHỰA TÁI SINH (PA10-GV)
  if (model.family === "plastic-sorter") {
    const params: CalibrationParam[] = [
      {
        id: "sensitivity_main",
        label: "Độ nhạy tách màu mảnh nhựa (RGB/NIR)",
        hmiPath: "Cài đặt thông số → Độ nhạy chính (Máng 1–10)",
        value: 56,
        unit: "điểm",
        min: 20,
        max: 95,
        step: 2,
        why: "Tối ưu cho mảnh nhựa PET/PP/HDPE độ chính xác > 99,8%.",
      },
      {
        id: "spot_size",
        label: "Kích thước vùng lỗi mảnh nhựa",
        hmiPath: "Cài đặt thông số → Kích cỡ điểm",
        value: 12,
        unit: "pixel",
        min: 4,
        max: 32,
        step: 2,
        why: "Bắt chuẩn mảnh nhựa lỗi nhỏ và mảnh dính nhãn giấy/mực in.",
      },
      {
        id: "valve_delay",
        label: "Độ trễ van (Delay)",
        hmiPath: "Súng hơi → Độ trễ",
        value: 7.5,
        unit: "ms",
        min: 3.0,
        max: 15.0,
        step: 0.3,
        why: "Mảnh nhựa nhẹ có lực cản không khí lớn hơn hạt nông sản ⇒ cần độ trễ hơi dài hơn.",
      },
      {
        id: "valve_open",
        label: "Thời gian mở van",
        hmiPath: "Súng hơi → Mở van",
        value: 1.6,
        unit: "ms",
        min: 0.6,
        max: 4.0,
        step: 0.2,
        why: "Xung khí ngắn gọn 1,6 ms giúp thổi đúng 1 mảnh lỗi mà không làm bay tán xạ mảnh nhựa tốt xung quanh.",
      },
      {
        id: "feeder_vib",
        label: "Mức rung cấp liệu 10 máng",
        hmiPath: "Cấp liệu → Rung tổng",
        value: 52,
        unit: "%",
        min: 20,
        max: 85,
        step: 5,
        why: "Trải đều mảnh nhựa thành lớp đơn đạt năng suất 4–8 tấn/h.",
      },
      {
        id: "air_pressure",
        label: "Áp suất khí nén",
        hmiPath: "Đồng hồ khí nén đầu vào",
        value: 0.65,
        unit: "MPa",
        min: 0.6,
        max: 0.8,
        step: 0.05,
        why: "Áp 0,65 MPa vừa đủ cho mảnh nhựa nhẹ, tránh nhiễu loạn gió trong buồng phân loại.",
      },
    ];

    return {
      roundNo: 1,
      modelCode: model.code,
      family: model.family,
      hmiLabel: model.hmiLabel,
      channelSummary: "Tách màu mảnh nhựa PET/PP/HDPE (10 máng · chính xác > 99,8%)",
      diagnosis: `Cấu hình Vòng 1 cho máy tách màu nhựa PA10-GV (${mat} — loại ${target}).`,
      reasoningSteps: [
        "Mảnh nhựa tái sinh nhẹ và dễ chịu lực gió xoáy ⇒ giữ Mở van ngắn 1,6 ms và áp khí 0,65 MPa để giảm kéo theo mảnh nhựa sạch.",
        "Đặt Độ trễ 7,5 ms bù vận tốc rơi chậm hơn của mảnh nhựa phẳng so với hạt tròn.",
      ],
      params,
      changes: [],
      steps: [
        {
          stepNo: 1,
          menuPath: ["Cài đặt thông số", "Chế độ nhựa", "Độ nhạy"],
          actionTitle: "Nhập Độ nhạy & Kích cỡ mảnh nhựa",
          valuesToEnter: "Độ nhạy = 56 · Kích cỡ = 12 px",
          detail: "Khử tĩnh điện và kiểm tra màng chắn gió cửa xả không bị hở.",
        },
        {
          stepNo: 2,
          menuPath: ["Súng hơi", "Độ trễ / Mở van", "Cấp liệu"],
          actionTitle: "Nhập nhịp thổi chuyên dụng cho vật liệu nhẹ",
          valuesToEnter: "Độ trễ = 7,5 ms · Mở van = 1,6 ms · Rung = 52% · Áp khí = 0,65 MPa",
          detail: "Chạy thử 500 g mảnh nhựa qua máy, kiểm tra tỷ lệ lẫn màu và phản hồi kết quả bên dưới.",
        },
      ],
      physicalChecks: [
        "Kiểm tra dây tiếp địa xả tĩnh điện < 4 Ω (mảnh nhựa rất dễ bám dính vào máng trượt do tĩnh điện).",
      ],
      safetyNotes: ["Nguồn cấp PA10-GV: AC 220 V / 50 Hz · 7,3 kW — đảm bảo ổn áp riêng cho mạch quang học."],
      nextQuestion: "Sau khi chạy thử mảnh nhựa qua PA10-GV, còn lẫn mảnh màu hay bắn hụt/bay tán xạ không?",
      readyToSave: false,
    };
  }

  // 8) MÁNG TRƯỢT CŨ WINDOWS (RC1–RC12) & BẢNG MÃ HMI NỘI BỘ (BS* / BF*)
  const colorChannel = isSizeTask ? "Xanh lam" : "Trắng (RGB toàn phổ)";
  const sens = ratio === "high" ? 42 : ratio === "medium" ? 46 : 50;
  const feederPct = ratio === "high" ? 44 : ratio === "medium" ? 52 : 58;
  const edgeTarget = isBf ? "512 / 513 (mép ghép cảm biến BF)" : "25–35 & 989–999 (tổng đối xứng 1024)";
  const params: CalibrationParam[] = [
    {
      id: "sensitivity_main",
      label: "Độ nhạy kênh chính (C.kim / Độ nhạy)",
      hmiPath: "Cài đặt thông số → Độ nhạy / C.kim",
      value: sens,
      unit: "điểm",
      min: 10,
      max: 95,
      step: 2,
      why: `Kênh màu ${colorChannel}; khởi điểm ${sens} điểm để bắt sạch ${target} mà không kéo hạt tốt.`,
    },
    {
      id: "spot_size",
      label: "Kích cỡ",
      hmiPath: "Cài đặt thông số → Kích cỡ",
      value: 16,
      unit: "px",
      min: 4,
      max: 36,
      step: 2,
      why: "Mốc chuẩn Hợp Phát trên HMI Windows RC/BS/BF là Kích cỡ: 16.",
    },
    {
      id: "brightness_low",
      label: "Giới hạn độ sáng dưới",
      hmiPath: "Cài đặt thông số → Giới hạn độ sáng dưới",
      value: 15,
      unit: "mức",
      min: 10,
      max: 20,
      step: 1,
      why: "Giữ chặt trong dải chuẩn 10–20 để khử nhiễu tối viền hạt điều.",
    },
    {
      id: "wave_rgb",
      label: "Sóng nền (Đỏ / Lục / Lam)",
      hmiPath: "Phân tích thông minh → Sóng nền",
      value: "64–192 (chuẩn giữa ~128)",
      unit: "",
      why: "Bắt buộc cả 3 sóng R/G/B nằm gọn trong 64–192; lệch ngoài dải sẽ gây sai màu toàn bộ máng.",
    },
    {
      id: "canh_bien",
      label: "Canh biên Pixel",
      hmiPath: "Phân tích thông minh → Canh biên",
      value: edgeTarget,
      unit: "px",
      why: isBf ? "Tham chiếu bắt buộc dòng BF ghép camera: 512 / 513." : "Chuẩn đối xứng dòng RC/BS: trái 25–35, phải 989–999.",
    },
    {
      id: "valve_delay",
      label: "Độ trễ mới",
      hmiPath: "Cài đặt thông số → Độ trễ mới",
      value: 7.0,
      unit: "ms",
      min: 2.0,
      max: 15.0,
      step: 0.3,
      why: "Đồng bộ thời điểm hạt rời máng trượt đi ngang họng van LT/LD.",
    },
    {
      id: "valve_open",
      label: "Mở mới (Thời gian mở van)",
      hmiPath: "Cài đặt thông số → Mở mới",
      value: 2.0,
      unit: "ms",
      min: 0.8,
      max: 5.5,
      step: 0.2,
      why: "Đủ lực đẩy hạt lỗi sang khoang phế mà không kéo hạt lành bên cạnh.",
    },
    {
      id: "valve_hold",
      label: "Giữ mới (Thời gian giữ van)",
      hmiPath: "Cài đặt thông số → Giữ mới",
      value: 1.0,
      unit: "ms",
      min: 0.4,
      max: 3.5,
      step: 0.2,
      why: "Hỗ trợ kéo dài nhẹ xung thổi cho hạt to W180/W240 mà không gây tốn khí đột ngột.",
    },
    {
      id: "feeder_vib",
      label: "Rung cấp liệu",
      hmiPath: "Cấp liệu → Rung máng",
      value: feederPct,
      unit: "%",
      min: 20,
      max: 90,
      step: 5,
      why: "Giữ dòng hạt trượt đều một hàng trên từng máng.",
    },
  ];

  return {
    roundNo: 1,
    modelCode: model.code,
    family: model.family,
    hmiLabel: model.hmiLabel,
    channelSummary: isSizeTask ? "Kênh Xanh lam (bắt buộc tách kích cỡ / hạt bể)" : "Kênh Trắng (RGB toàn phổ)",
    diagnosis: `Cấu hình Vòng 1 chuẩn HMI Windows cho ${model.code} (Canh biên ${edgeTarget}).`,
    reasoningSteps: [
      isSizeTask
        ? "Có yêu cầu tách kích cỡ / bể mảnh ⇒ bắt buộc chọn kênh Xanh lam."
        : "Tách lỗi màu chuẩn ⇒ dùng kênh Trắng (RGB) kết hợp Phân tích thông minh khóa vùng màu lỗi.",
      "Đặt chuẩn Hợp Phát: Kích cỡ = 16, Giới hạn độ sáng dưới = 15 (10–20), kiểm tra Sóng nền nằm gọn 64–192.",
      `Khởi điểm Độ trễ mới = 7,0 ms, Mở mới = 2,0 ms, Giữ mới = 1,0 ms để bắn sắc nét rồi tinh chỉnh theo kết quả khay mẫu.`,
    ],
    params,
    changes: [],
    steps: [
      {
        stepNo: 1,
        menuPath: ["Phân tích thông minh", "Sóng nền", "Canh biên"],
        actionTitle: "Kiểm tra Sóng nền & Canh biên trước khi chỉnh độ nhạy",
        valuesToEnter: `Sóng nền: 64–192 · Canh biên: ${edgeTarget}`,
        detail: "Nếu sóng thấp < 64 hoặc cao > 192, vệ sinh kính và nới ốc (1) chỉnh tấm nền (2) rồi khóa vít (3).",
      },
      {
        stepNo: 2,
        menuPath: ["Cài đặt thông số", "Chế độ bắn", "Chế độ"],
        actionTitle: "Chọn Nước bắn & Kênh màu",
        valuesToEnter: `Kênh màu: ${colorChannel}`,
        detail: `Chọn chế độ phân loại phù hợp giữ "${mat}", loại "${target}".`,
      },
      {
        stepNo: 3,
        menuPath: ["Cài đặt thông số", "Kích cỡ: 16", "C.kim", "Giới hạn độ sáng dưới"],
        actionTitle: "Nhập các thông số quang học cốt lõi",
        valuesToEnter: `Độ nhạy / C.kim = ${sens} · Kích cỡ = 16 · Giới hạn độ sáng dưới = 15`,
        detail: "Cho nguyên liệu chạy qua máng và bấm 'Phân tích thông minh' khóa chính xác vùng phổ hạt lỗi.",
      },
      {
        stepNo: 4,
        menuPath: ["Cài đặt thông số", "Độ trễ mới / Mở mới / Giữ mới"],
        actionTitle: "Cài nhịp van điện từ & rung cấp liệu",
        valuesToEnter: `Độ trễ mới = 7,0 ms · Mở mới = 2,0 ms · Giữ mới = 1,0 ms · Rung = ${feederPct}%`,
        detail: "Chạy thử 500 g nguyên liệu, kiểm tra khay thành phẩm và khay phế.",
      },
      {
        stepNo: 5,
        menuPath: ["Cđ bộ nhớ"],
        actionTitle: "Đánh giá mẫu chạy thử trước khi khóa vào 40 ô nhớ",
        valuesToEnter: "Lưu ô nhớ trống (1–40) khi kết quả đạt chuẩn",
        detail: "Báo lại kết quả thực tế xuống bên dưới nếu còn sót phế hoặc bắn nhầm nhiều nhân tốt để AI tính thông số Vòng 2.",
      },
    ],
    physicalChecks: [
      `Kiểm tra đúng dòng van thay thế: ${upCode.startsWith("RC") ? "Van dòng LT (máng trượt RC)" : "Van dòng LD (băng tải BS/BF)"}.`,
      "Đảm bảo áp suất khí 0,6–0,8 MPa qua máy sấy khí và lọc tinh 1 µm.",
    ],
    safetyNotes: [
      ...(airMpa < 0.6 ? ["Áp khí dưới 0,6 MPa sẽ làm van LT/LD thổi yếu — kiểm tra máy nén trước khi chốt thông số."] : []),
      ...(dusty ? ["Nhiều bụi lụa: bật quạt hút bụi và tăng tần suất gạt lau kính buồng quang."] : []),
    ],
    nextQuestion:
      "Bạn hãy nhập thông số Vòng 1 vào HMI, chạy thử 500 g hạt rồi cho tôi biết kết quả (Đạt / còn sót tạp chất / bắn nhầm hạt tốt / lệch nhịp)?",
    readyToSave: false,
  };
}

const VI_MARK_RE = /[^\u0000-\u007f]/;

/** true nếu ghi chú chứa `term` như một từ/cụm trọn vẹn (không khớp giữa chừng từ khác). */
export function noteHasTerm(noteRaw: string, noteNorm: string, term: string): boolean {
  const accented = VI_MARK_RE.test(term);
  const hay = accented ? noteRaw : noteNorm;
  const needle = (accented ? term.normalize("NFC").toLowerCase() : term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${needle}(?![\\p{L}\\p{N}])`, "u").test(hay);
}

/**
 * SUY LUẬN VÒNG LẶP ĐÓNG (Closed-Loop Iterative Recalibration):
 * Nhận trạng thái thông số hiện tại + kết quả chạy thử thực tế từ kỹ sư →
 * Suy luận nguyên nhân vật lý/quang học → Tính bộ thông số Δ (Cũ → Mới) cho Vòng N+1!
 */
export function recalibrateFromFeedback(
  previousRound: CalibrationRound,
  feedback: CalibrationFeedbackInput,
): CalibrationRound {
  const noteNorm = normalizeVi(feedback.engineerNote ?? "");
  const noteRaw = (feedback.engineerNote ?? "").normalize("NFC").toLowerCase();
  const symptomSet = new Set<CalibrationSymptomId>(feedback.symptoms);
  /** Khớp theo nguyên từ: từ có dấu so với ghi chú gốc (tránh "chấm" ≠ "chậm", "thành" ≠ "hàn"), cụm không dấu so với bản bỏ dấu. */
  const has = (...terms: string[]) => terms.some((t) => noteHasTerm(noteRaw, noteNorm, t));
  const airLow = feedback.measuredAirMpa !== null && feedback.measuredAirMpa !== undefined && feedback.measuredAirMpa < 0.6;
  const weightOff = feedback.weightErrorG !== null && feedback.weightErrorG !== undefined && Math.abs(feedback.weightErrorG) > 15;

  // Tự động suy luận thêm triệu chứng từ lời mô tả tự do của kỹ sư
  if (has("sót", "lọt", "còn lẫn", "chưa sạch", "con sot", "van sot", "con lan", "chua sach", "lot phe", "van lot")) {
    symptomSet.add("defect_escape");
  }
  if (has("bắn nhầm", "hao hụt", "hạt tốt", "nhân tốt", "kéo theo", "ban nham", "hao hut", "hat tot", "nhan tot", "keo theo")) {
    symptomSet.add("good_reject");
  }
  if (has("lệch nhịp", "lệch tâm", "bắn hụt", "thổi hụt", "sớm", "trễ", "lech nhip", "lech tam", "ban hut", "thoi hut", "ban som", "ban tre", "thoi som", "thoi tre")) {
    symptomSet.add("timing_miss");
  }
  if (has("vỡ", "bể", "gãy", "nứt", "be manh", "vo manh", "hat vo", "vo hat")) {
    symptomSet.add("kernel_breakage");
  }
  if (has("chậm", "năng suất thấp", "nghẹt", "tắc", "kẹt liệu", "nang suat thap", "chay cham", "nghet lieu", "tac lieu")) {
    symptomSet.add("low_throughput");
  }
  if (has("sóng", "pixel", "bụi kính", "kính mờ", "mờ", "song nen", "bui kinh", "kinh mo")) {
    symptomSet.add("optical_wave_issue");
  }
  if (has("tụt áp", "áp yếu", "yếu hơi", "thiếu hơi", "tut ap", "ap yeu") || airLow) {
    symptomSet.add("air_pressure_drop");
  }
  if (has("báo giả", "nhiễu nền", "bao gia", "nhieu nen")) {
    symptomSet.add("xray_false_alarm");
  }
  if (has("sai cân", "dư cân", "thiếu cân", "lệch cân", "sai can", "du can", "thieu can", "lech can") || weightOff) {
    symptomSet.add("weight_drift");
  }
  if (has("xì", "hở túi", "hở miệng", "cháy", "mối hàn", "đường hàn", "xi tui", "ho tui", "ho mieng", "moi han", "duong han")) {
    symptomSet.add("seal_leak");
  }
  if (has("nóng", "nhiệt cao", "đọng nước", "lẫn nước", "nhiet cao", "qua nong", "dong nuoc")) {
    symptomSet.add("high_oil_temp");
  }

  // Căn cứ số liệu đo định lượng (nếu kỹ sư có nhập)
  if ((feedback.defectEscapePct ?? 0) > 1.5) symptomSet.add("defect_escape");
  if ((feedback.goodRejectPct ?? 0) > 3.0) symptomSet.add("good_reject");

  const nextParams: CalibrationParam[] = previousRound.params.map((p) => ({ ...p }));
  const changes: ParamDelta[] = [];
  const reasoningSteps: string[] = [];
  const physicalChecks: string[] = [];

  const adjustNum = (paramId: string, delta: number, reason: string) => {
    const p = nextParams.find((item) => item.id === paramId);
    if (!p || typeof p.value !== "number") return;
    const oldVal = p.value;
    const newVal = clamp(oldVal + delta, p.min, p.max);
    if (newVal === oldVal) return;
    p.value = newVal;
    const existing = changes.find((c) => c.paramId === paramId);
    const roundLabel = `Vòng ${previousRound.roundNo + 1}`;
    if (existing) {
      existing.newValue = newVal;
      existing.reason = `${existing.reason}; ${reason}`;
      p.why = `${roundLabel}: chỉnh ${existing.oldValue} → ${newVal} — ${existing.reason}.`;
    } else {
      p.why = `${roundLabel}: chỉnh ${oldVal} → ${newVal} — ${reason}.`;
      changes.push({
        paramId,
        label: p.label,
        hmiPath: p.hmiPath,
        oldValue: oldVal,
        newValue: newVal,
        unit: p.unit,
        reason,
      });
    }
  };

  // Kiểm tra trường hợp số đo ĐÃ ĐẠT CHUẨN!
  const hasGoodNumbers =
    symptomSet.size === 0 &&
    ((feedback.defectEscapePct !== null && feedback.defectEscapePct !== undefined && feedback.defectEscapePct <= 1.5) ||
      (feedback.weightErrorG !== null && feedback.weightErrorG !== undefined && Math.abs(feedback.weightErrorG) <= 15));

  if (hasGoodNumbers) {
    return {
      ...previousRound,
      roundNo: previousRound.roundNo + 1,
      diagnosis: "Kết quả chạy thử đã đạt ngưỡng tiêu chuẩn! Không cần thay đổi thêm thông số.",
      reasoningSteps: [
        "Các chỉ số đo thực tế đều nằm trong dung sai chuẩn xuất khẩu Hợp Phát.",
        "Nên lưu cố định bộ thông số hiện tại vào 40 Ô nhớ Recipe để gọi lại ngay cho các lô hàng tương tự.",
      ],
      params: nextParams,
      changes: [],
      physicalChecks: ["Ghi lại số ô nhớ (1–40) vào Passport máy và Biên bản Chạy thử."],
      nextQuestion: "Bộ thông số đã ĐẠT — bạn có thể bấm nút 'Lưu vào 40 Ô nhớ Recipe' ngay bên dưới!",
      readyToSave: true,
    };
  }

  // Trường hợp VỪA sót tạp chất VỪA bắn nhầm hạt tốt (mâu thuẫn cổ điển → do hạt chồng lớp / lệch nhịp / nền bẩn!)
  if (symptomSet.has("defect_escape") && symptomSet.has("good_reject")) {
    reasoningSteps.push(
      "Phát hiện đồng thời CẢ sót phế lẫn bắn nhầm hạt tốt ⇒ nguyên nhân gốc KHÔNG nằm ở việc tăng/giảm độ nhạy đơn thuần, mà do (1) hạt chảy chồng lớp che nhau, (2) lệch Độ trễ van (Delay) hoặc (3) kính camera bám bụi.",
    );
    adjustNum("feeder_vib", -8, "Giảm mật độ liệu để tách 1 lớp hạt đơn, tránh hạt lỗi che hạt tốt");
    adjustNum("valve_open", -0.3, "Rút gọn xung thổi tránh quét nhầm hạt lành đứng sát bên cạnh");
    adjustNum("lay_nhiem", -1, "Thu gọn vùng Lây nhiễm tránh bắn dây chuyền sang hạt tốt");
    adjustNum("valve_delay", -0.4, "Kéo sớm nhẹ Độ trễ để trúng chính tâm hạt lỗi thay vì đuôi hạt");
    physicalChecks.push(
      "Vệ sinh ngay mặt kính buồng quang & kiểm tra Sóng nền nằm gọn trong 64–192.",
      "Kiểm tra cửa gạt phễu đầu vào đảm bảo hạt trải đều bề ngang máng/băng tải.",
    );
  } else {
    // 1. Còn sót tạp chất / phế phẩm lọt thành phẩm
    if (symptomSet.has("defect_escape")) {
      const pct = feedback.defectEscapePct ?? 3;
      const stepSens = pct >= 5 ? 6 : pct >= 2.5 ? 4 : 2;
      reasoningSteps.push(
        `Thành phẩm còn sót tạp chất${feedback.defectEscapePct ? ` (~${feedback.defectEscapePct}%)` : ""} trong khi hao hụt nhân tốt thấp ⇒ ngưỡng nhận diện đang hơi thưa. Cần nâng Độ nhạy +${stepSens} điểm và thu nhỏ nhẹ ngưỡng kích thước điểm lỗi.`,
      );
      adjustNum("sensitivity_main", stepSens, `Tăng độ nhạy +${stepSens} điểm để bắt triệt để hạt lỗi còn sót`);
      adjustNum("density_threshold", stepSens, "Tăng ngưỡng nhạy mật độ tia X để bắt dị vật kích thước nhỏ");
      adjustNum("nir_sensitivity", 4, "Nâng nhạy kênh Hồng ngoại NIR bắt tạp nhẹ (gỗ/cao su/nhựa)");
      adjustNum("spot_size", -2, "Hạ ngưỡng kích thước điểm lỗi -2 px để không bỏ sót đốm chấm kim nhỏ");
      adjustNum("feeder_vib", -5, "Giảm nhẹ cấp liệu -5% tăng thời gian nhận diện rõ từng hạt");
      if (previousRound.family === "conveyor-white-ai") {
        adjustNum("sensitivity_resort", 2, "Nâng nhẹ tầng 2 thêm +2 điểm giữ sạch thành phẩm");
      }
    }

    // 2. Bắn nhầm nhiều hạt tốt sang khay phế
    if (symptomSet.has("good_reject")) {
      const pct = feedback.goodRejectPct ?? 5;
      const dropSens = pct >= 8 ? -6 : -4;
      reasoningSteps.push(
        `Khay phế lẫn nhiều nhân tốt${feedback.goodRejectPct ? ` (~${feedback.goodRejectPct}%)` : ""} ⇒ ngưỡng nhạy hoặc độ rộng xung thổi đang quá gắt. Hạ Độ nhạy ${dropSens} điểm, rút ngắn Mở van và tăng nhẹ Giới hạn độ sáng dưới để bỏ nhiễu bóng rìa.`,
      );
      adjustNum("sensitivity_main", dropSens, `Giảm độ nhạy ${dropSens} điểm hạn chế bắn nhầm nhân điều đạt chuẩn`);
      adjustNum("density_threshold", -5, "Giảm nhẹ ngưỡng nhạy mật độ để không báo nhầm nhân điều dày");
      adjustNum("valve_open", -0.3, "Thu ngắn thời gian mở van giảm lực kéo hạt lành bên cạnh");
      adjustNum("valve_hold", -0.2, "Giảm nhẹ Giữ mới để xung khí sắc gọn hơn");
      adjustNum("lay_nhiem", -2, "Giảm mức Lây nhiễm trên HMI Linux tránh thổi lan sang kênh bên cạnh");
      adjustNum("brightness_low", 2, "Nâng nhẹ Giới hạn độ sáng dưới (+2) khử nhiễu tối rìa cạnh hạt");
    }
  }

  // 3. Bắn hụt / lệch nhịp
  if (symptomSet.has("timing_miss")) {
    const isEarly = has("sớm", "trước", "ban som", "thoi som", "truoc hat");
    const delayDelta = isEarly ? 0.5 : -0.5;
    reasoningSteps.push(
      `Triệu chứng bắn lệch nhịp (${isEarly ? "thổi sớm trước khi hạt tới" : "thổi trễ vào đuôi hạt / hụt tâm"}) ⇒ hiệu chỉnh Độ trễ van ${delayDelta > 0 ? "+0,5" : "-0,5"} ms và tăng nhẹ Mở van +0,2 ms để phủ trọn tâm hạt.`,
    );
    adjustNum("valve_delay", delayDelta, isEarly ? "Tăng độ trễ +0,5 ms vì van đang nổ sớm trước hạt" : "Giảm độ trễ -0,5 ms để van nổ sớm hơn vào chính tâm hạt");
    adjustNum("valve_open", 0.2, "Tăng nhẹ +0,2 ms thời gian mở van giúp mở rộng cửa sổ trúng tâm hạt");
    physicalChecks.push("Chạy 'Kiểm tra nhanh' từng van xác nhận không có van kẹt chậm hoặc lò xo yếu.");
  }

  // 4. Vỡ / bể mảnh nhân điều tăng
  if (symptomSet.has("kernel_breakage")) {
    reasoningSteps.push(
      "Tỷ lệ bể vỡ nhân điều tăng ⇒ cần giảm tốc độ cơ khí băng tải, hạ biên độ rung và giảm nhẹ áp khí van để hạt rơi êm không đập mạnh vào thành phễu.",
    );
    adjustNum("belt_speed", -0.3, "Giảm tốc độ băng tải -0,3 m/s giảm động năng va đập tại cửa xả");
    adjustNum("feeder_vib", -6, "Giảm rung cấp liệu -6% tránh hạt va đập mạnh trên máng rung");
    adjustNum("air_pressure", -0.05, "Hạ nhẹ áp suất khí xuống 0,65 MPa tránh xé vỡ nhân trắng giòn");
    physicalChecks.push("Kiểm tra ngay lớp lót silicon chống va đập trong phễu xả và gờ chuyển tiếp băng tải.");
  }

  // 5. Năng suất thấp / tắc liệu
  if (symptomSet.has("low_throughput")) {
    reasoningSteps.push(
      "Năng suất thấp hơn định mức thiết kế ⇒ tăng Rung cấp liệu +6% và kiểm tra cân bằng cửa gạt phễu đầu vào (chỉ tăng từng nấc +5–6% để không làm giảm độ sạch).",
    );
    adjustNum("feeder_vib", 6, "Tăng mức rung cấp liệu +6% để nâng lưu lượng hạt qua máng/băng tải");
    adjustNum("belt_speed", 0.2, "Tăng nhẹ tốc độ băng tải +0,2 m/s giải phóng mật độ hạt");
    physicalChecks.push("Kiểm tra độ mở cửa gạt phễu nạp và gàu tải cấp liệu đầu vào không bị kẹt tạp vật.");
  }

  // 6. Sóng nền / Pixel / Bụi kính
  if (symptomSet.has("optical_wave_issue")) {
    reasoningSteps.push(
      "Sóng quang học hoặc nền mờ bất thường ⇒ ưu tiên xử lý quang học vật lý trước (lau kính, rút ngắn chu kỳ thổi bụi, cân chỉnh vít (1)-(2)-(3) đưa R/G/B về giữa 64–192).",
    );
    const dustParam = nextParams.find((p) => p.id === "dust_interval");
    if (dustParam) {
      const oldVal = dustParam.value;
      dustParam.value = "15 s / 4 phút (Lau Eject On)";
      dustParam.why = `Vòng ${previousRound.roundNo + 1}: rút ngắn chu kỳ tự làm sạch kính xuống 4 phút do bụi lụa bám nhanh.`;
      changes.push({
        paramId: "dust_interval",
        label: dustParam.label,
        hmiPath: dustParam.hmiPath,
        oldValue: oldVal,
        newValue: dustParam.value,
        unit: "",
        reason: "Rút ngắn chu kỳ tự làm sạch kính xuống 4 phút do bụi lụa bám nhanh",
      });
    }
    physicalChecks.push(
      "Mở tab Canh chỉnh & Lỗi → Oscilloscope Sóng quang học xác nhận R/G/B nằm gọn trong 64–192.",
      "Kiểm tra nguồn cấp thanh đèn LED và gạt kính cao su không bị chai cứng.",
    );
  }

  // 7. Tụt áp khí nén
  if (symptomSet.has("air_pressure_drop")) {
    reasoningSteps.push(
      `Áp suất khí nén yếu${feedback.measuredAirMpa ? ` (${feedback.measuredAirMpa} MPa < 0,6 MPa)` : ""} sẽ làm súng hơi thổi hụt khi bắn liên tiếp ⇒ phải phục hồi áp hệ thống về 0,70–0,75 MPa và rút ngắn xung mở van để giảm lưu lượng khí tiêu thụ.`,
    );
    adjustNum("air_pressure", 0.05, "Nâng áp suất đích cấp máy về mức an toàn 0,70–0,75 MPa");
    adjustNum("target_pressure_bar", 0.3, "Tăng áp suất đích biến tần PM VSD +0,3 bar bù tổn thất đường ống");
    adjustNum("load_pressure_bar", 0.3, "Nâng ngưỡng nạp tải +0,3 bar giữ áp ổn định khi nhiều máy bắn đồng thời");
    adjustNum("valve_open", -0.2, "Giảm nhẹ thời gian mở van giúp tiết kiệm lượng khí xả tức thời");
    physicalChecks.push(
      "Kiểm tra đồng hồ chênh áp lõi lọc tinh 1 µm (nghẹt lọc gây tụt áp nặng khi bắn loạt!).",
      "Xả đáy bình tích áp, kiểm tra rò rỉ khớp nối nhanh và van điện từ bị xì hơi.",
    );
  }

  // 8. X-Ray báo giả
  if (symptomSet.has("xray_false_alarm")) {
    reasoningSteps.push(
      "X-Ray báo giả liên tục trên hạt sạch ⇒ thường do hạt xếp chồng dày bất thường hoặc nền băng tải bị trôi. Giảm nhẹ Ngưỡng mật độ -6 điểm, giảm tốc độ băng tải và chạy lại Empty Belt Calibration.",
    );
    adjustNum("density_threshold", -6, "Hạ ngưỡng nhạy mật độ -6 điểm loại bỏ báo giả do 2 hạt điều chồng nhau");
    adjustNum("xray_kv", 5, "Tăng điện áp bóng +5 kV giúp tia X xuyên đều hơn qua lớp hạt dày");
    physicalChecks.push(
      "Chạy lại chu trình Hiệu chuẩn nền trống (Empty Belt Calibration) và Auto-Learn Product với hạt sạch.",
      "Kiểm tra gạt san phẳng nguyên liệu đầu vào không để hạt chất đống.",
    );
  }

  // 9. Sai số cân (LZB / CS-AP3/S)
  if (symptomSet.has("weight_drift")) {
    const errG = feedback.weightErrorG ?? (has("thiếu", "thieu can") ? -30 : 30);
    const dropDelta = Math.round(errG * 0.75);
    reasoningSteps.push(
      `Bao cân bị lệch ${errG > 0 ? `+${errG} g (dư cân)` : `${errG} g (thiếu cân)`} ⇒ bù trực tiếp ${dropDelta > 0 ? `+${dropDelta}` : `${dropDelta}`} g vào thông số Bù rơi tự do (Drop) và mở rộng nhẹ vùng Xả tinh (Fine Feed) để ổn định dòng hạt cuối chu kỳ.`,
    );
    adjustNum("inflight_drop_g", dropDelta, errG > 0 ? `Tăng Bù rơi +${dropDelta} g để cửa phễu đóng sớm hơn, cắt phần dư ${errG} g` : `Giảm Bù rơi ${dropDelta} g để phễu xả thêm bù phần thiếu ${errG} g`);
    adjustNum("fine_feed_g", 100, "Tăng vùng xả tinh +100 g giúp tốc độ cân cuối êm và lặp lại chính xác hơn");
    physicalChecks.push("Kiểm tra lại quả cân chuẩn 20 kg (Span) và xem phễu cân có bị kẹt/cạ hạt vào thành không.");
  }

  // 10. Lỗi hút chân không / đường hàn túi
  if (symptomSet.has("seal_leak")) {
    const isBurnt = has("cháy", "nhàu", "nhăn", "chay mi", "nhan mi");
    reasoningSteps.push(
      isBurnt
        ? "Đường hàn bị cháy/nhăn ⇒ nhiệt độ hoặc thời gian ép đang quá cao. Hạ Nhiệt độ hàn -10 °C và giảm thời gian ép -0,3 s."
        : "Túi bị xì chân không / hở mối hàn ⇒ tăng Thời gian hút +2 s, nâng Nhiệt độ hàn +10 °C và tăng Thời gian ép +0,3 s.",
    );
    if (isBurnt) {
      adjustNum("seal_temp_c", -10, "Giảm nhiệt thanh hàn -10 °C tránh cháy chảy lớp PE");
      adjustNum("seal_time_s", -0.3, "Giảm thời gian ép -0,3 s tránh nhăn đường hàn");
    } else {
      adjustNum("vacuum_time_s", 2, "Tăng thời gian hút chân không +2 s để rút kiệt khí trong bao");
      adjustNum("seal_temp_c", 10, "Tăng nhiệt thanh hàn +10 °C giúp bám dính chắc miệng túi PA/PE");
      adjustNum("seal_time_s", 0.3, "Tăng thời gian ép nhiệt +0,3 s kín mối hàn hoàn toàn");
    }
    physicalChecks.push(
      "Kiểm tra lớp băng Teflon thanh hàn và thanh đệm silicone không bị rách hoặc dính vụn hạt điều ở miệng túi.",
      "Kiểm tra áp suất đồng hồ chân không đạt mức âm sâu ổn định và mức dầu bơm chân không.",
    );
  }

  // 11. Máy nén khí nóng dầu
  if (symptomSet.has("high_oil_temp")) {
    reasoningSteps.push(
      "Nhiệt độ đầu nén tăng cao (> 90 °C) ⇒ giảm nhẹ Áp suất không tải để giảm tải nén, bắt buộc vệ sinh két tản nhiệt bị bít bụi lụa và kiểm tra van hằng nhiệt dầu.",
    );
    adjustNum("unload_pressure_bar", -0.2, "Giảm nhẹ áp ngắt tải -0,2 bar giảm sinh nhiệt đầu nén");
    adjustNum("target_pressure_bar", -0.2, "Hạ áp suất đích -0,2 bar giảm tải động cơ khi môi trường xưởng nóng");
    physicalChecks.push(
      "Thổi sạch bụi lụa bám trên két giải nhiệt dầu/khí và lọc gió đầu vào ngay lập tức.",
      "Kiểm tra mức dầu bôi trơn, hạn thay dầu trục vít và chiều quay quạt làm mát két.",
    );
  }

  if (reasoningSteps.length === 0) {
    reasoningSteps.push(
      "Chưa có triệu chứng cụ thể được chọn — đề xuất tinh chỉnh nhẹ độ nhạy (+2) và giảm rung cấp liệu (-4%) để cải thiện độ ổn định tổng thể.",
    );
    adjustNum("sensitivity_main", 2, "Tinh chỉnh nhẹ độ nhạy +2 điểm");
    adjustNum("feeder_vib", -4, "Ổn định dòng hạt đầu vào (-4%)");
  }

  const nextRoundNo = previousRound.roundNo + 1;
  const nextSteps: CalibrationActionStep[] =
    changes.length > 0
      ? changes.map((c, idx) => ({
          stepNo: idx + 1,
          menuPath: c.hmiPath.split("→").map((s) => s.trim()),
          actionTitle: `Chỉnh ${c.label}`,
          valuesToEnter: `${c.oldValue} → ${c.newValue}${c.unit ? ` ${c.unit}` : ""}`,
          detail: c.reason,
        }))
      : previousRound.steps;

  return {
    roundNo: nextRoundNo,
    modelCode: previousRound.modelCode,
    family: previousRound.family,
    hmiLabel: previousRound.hmiLabel,
    channelSummary: previousRound.channelSummary,
    diagnosis: `Đề xuất hiệu chỉnh Vòng ${nextRoundNo} cho ${previousRound.modelCode} (${changes.length} thông số điều chỉnh dựa trên kết quả chạy thử Vòng ${previousRound.roundNo}).`,
    reasoningSteps,
    params: nextParams,
    changes,
    steps: nextSteps,
    physicalChecks: physicalChecks.length > 0 ? physicalChecks : previousRound.physicalChecks,
    safetyNotes: previousRound.safetyNotes,
    nextQuestion: `Hãy nhập ${changes.length || "các"} thông số Vòng ${nextRoundNo} vào máy ${previousRound.modelCode}, chạy thử mẫu mới rồi báo kết quả cho tôi — nếu vẫn chưa ưng ý, tôi sẽ tiếp tục suy luận tính Vòng ${nextRoundNo + 1}!`,
    readyToSave: false,
  };
}
