/**
 * INFRASTRUCTURE CALCULATOR — Tính toán hạ tầng nhà xưởng cho dây chuyền máy bắn màu ngành điều.
 *
 * Đầu ra:
 *  - Công suất máy nén khí trục vít tối thiểu (10–60 HP) + máy sấy + lọc 1 µm
 *  - Áp suất vận hành 0,6–0,8 MPa (cảnh báo tụt áp < 0,4 MPa)
 *  - Dung lượng ổn áp kVA (hệ số dự phòng 1,35)
 *  - Hệ thống cấp liệu: Gàu tải (200–400 mm) vs Băng tải (500–700 mm) theo Nhân sống / Nhân trắng
 *  - Hệ thống xử lý bụi: Quạt hút bụi (5 HP 2 túi / 10 HP 4 túi) vs Quạt thổi
 *  - Cảnh báo an toàn Tiếp địa riêng (< 4 Ω)
 */
import machinesSeed from "@/data/machines.json";
import type { InfrastructureCalcInput, InfrastructureCalcResult } from "@/types/contracts";
import { round } from "./text";

const COMPRESSOR_TIERS = [10, 15, 20, 30, 40, 50, 60] as const;

interface MachineInfraSpec {
  compressorHp: number;
  powerKw: number;
}

const DEFAULT_MACHINE_INFRA: Record<string, MachineInfraSpec> = {
  RC1: { compressorHp: 10, powerKw: 1.2 },
  RC2: { compressorHp: 15, powerKw: 1.6 },
  RC3: { compressorHp: 20, powerKw: 2.2 },
  RC4: { compressorHp: 25, powerKw: 2.6 },
  RC5: { compressorHp: 30, powerKw: 3.0 },
  RC6: { compressorHp: 35, powerKw: 3.4 },
  RC7: { compressorHp: 40, powerKw: 3.8 },
  RC8: { compressorHp: 45, powerKw: 4.2 },
  RC9: { compressorHp: 50, powerKw: 4.5 },
  RC10: { compressorHp: 50, powerKw: 4.8 },
  RC11: { compressorHp: 55, powerKw: 5.2 },
  RC12: { compressorHp: 60, powerKw: 5.5 },
  NY3: { compressorHp: 20, powerKw: 2.2 },
  LQ4: { compressorHp: 30, powerKw: 3.5 },
  LMS4: { compressorHp: 40, powerKw: 7.5 },
  "P-LQS4": { compressorHp: 30, powerKw: 4.5 },
  "P-LQL5": { compressorHp: 35, powerKw: 5.0 },
  LM1: { compressorHp: 15, powerKw: 1.8 },
  LM2: { compressorHp: 20, powerKw: 2.5 },
  LM4: { compressorHp: 30, powerKw: 3.5 },
  "BS300DY-FX": { compressorHp: 10, powerKw: 1.8 },
  "BS600DY-FX": { compressorHp: 15, powerKw: 2.5 },
  "BS1200DY-FX": { compressorHp: 30, powerKw: 3.5 },
  "BS1200DY-2FX": { compressorHp: 40, powerKw: 5.5 },
  "BF1200CJ-FX": { compressorHp: 40, powerKw: 4.5 },
  "BF1200CJ-2FX": { compressorHp: 50, powerKw: 6.5 },
  "FX4805-BS": { compressorHp: 10, powerKw: 2.0 },
  "X4808-BS": { compressorHp: 10, powerKw: 2.0 },
  "FX4850-BS": { compressorHp: 10, powerKw: 2.2 },
  "KIX640 Pro": { compressorHp: 15, powerKw: 2.5 },
  "LZB-120-M3": { compressorHp: 10, powerKw: 2.5 },
  "LZB-150-M3/S": { compressorHp: 10, powerKw: 3.0 },
};

export function lookupMachineInfra(modelCode: string): { spec: MachineInfraSpec; estimated: boolean } {
  const key = modelCode.trim();
  const direct =
    DEFAULT_MACHINE_INFRA[key] ??
    DEFAULT_MACHINE_INFRA[key.toUpperCase()];
  if (direct) return { spec: direct, estimated: false };

  const inHmiTable = machinesSeed.internalHmiChannelTable.find(
    (row) => row.hmiCode.toUpperCase() === key.toUpperCase(),
  );
  if (inHmiTable) {
    return { spec: { compressorHp: inHmiTable.compressorHp, powerKw: 3.5 }, estimated: false };
  }

  return { spec: { compressorHp: 20, powerKw: 3.0 }, estimated: true };
}

function snapCompressorTier(minHp: number): 10 | 15 | 20 | 30 | 40 | 50 | 60 {
  for (const tier of COMPRESSOR_TIERS) {
    if (tier >= minHp) return tier;
  }
  return 60;
}

/**
 * Phương án máy nén theo tổng nhu cầu: ≤ 60 HP ⇒ 1 máy bậc chuẩn; > 60 HP ⇒ tách N máy bằng nhau (mỗi máy ≤ 60 HP),
 * thay vì trả 60 HP thấp hơn nhu cầu.
 */
export function compressorPlan(minCompressorHp: number): { units: number; tierHp: number; totalHp: number; label: string } {
  const units = Math.max(1, Math.ceil(minCompressorHp / 60));
  const tierHp = snapCompressorTier(Math.ceil(minCompressorHp / units));
  const totalHp = units * tierHp;
  return { units, tierHp, totalHp, label: units === 1 ? `${tierHp} HP` : `${units} × ${tierHp} HP` };
}

export function calculateInfrastructure(input: InfrastructureCalcInput): InfrastructureCalcResult {
  const validSelections = input.machines.filter((m) => m.qty > 0 && m.modelCode.trim() !== "");
  const warnings: string[] = [];

  let totalMachinePowerKw = 0;
  let totalCompressorHp = 0;
  let totalUnits = 0;

  for (const item of validSelections) {
    const { spec, estimated } = lookupMachineInfra(item.modelCode);
    totalMachinePowerKw += spec.powerKw * item.qty;
    totalCompressorHp += spec.compressorHp * item.qty;
    totalUnits += item.qty;
    if (estimated) {
      warnings.push(
        `Model "${item.modelCode}" chưa chốt thông số điện/khí chính thức — đang tạm tính dự phòng 20 HP / 3,0 kW (cần đối chiếu Kỹ sư trưởng).`,
      );
    }
  }

  if (totalUnits === 0) {
    totalMachinePowerKw = 2.2;
    totalCompressorHp = 20;
    warnings.push("Chưa chọn số lượng máy > 0 — đang hiển thị cấu hình cơ sở tham chiếu (20 HP / 2,2 kW).");
  }

  const minCompressorHp = Math.max(10, Math.ceil(totalCompressorHp));
  const recommendedCompressorTierHp = snapCompressorTier(minCompressorHp);
  if (minCompressorHp > 60) {
    warnings.push(
      `Tổng nhu cầu khí nén đạt ${minCompressorHp} HP (> 60 HP) — khuyến nghị tách cụm 2 máy nén trục vít độc lập kèm bình tích áp trung gian.`,
    );
  }

  const dustPowerKw = input.includeDustSuction ? (totalUnits >= 2 || minCompressorHp >= 30 ? 7.5 : 3.7) : 0;
  // Stabilizer kVA for sorting machines + auxiliary controls (power factor 0.8, safety 1.35; compressor never runs through sorter stabilizer!)
  const rawKva = ((totalMachinePowerKw + 1.5) / 0.8) * 1.35;
  const standardKvaSteps = [5, 7.5, 10, 15, 20, 30, 45, 60];
  const stabilizerKva = standardKvaSteps.find((s) => s >= rawKva) ?? Math.ceil(rawKva / 10) * 10;

  // Conveyor / Elevator logic by Cashew stage
  const isWhiteKernel = input.stage === "nhan-trang";
  const elevatorBeltWidthMm = isWhiteKernel ? "Băng tải PVC thực phẩm 500–700 mm (ưu tiên chống bể hạt)" : "Gàu tải 200–400 mm";
  const conveyorRecommendation = isWhiteKernel
    ? "Nhân trắng dễ vỡ mảnh (LP/SP): ưu tiên Băng tải nghiêng thực phẩm 500–700 mm hoặc gàu tải chậm chống va đập."
    : "Nhân sống / lụa sau chẻ: dùng Gàu tải rộng 200–400 mm cấp liệu lên phễu trung gian.";

  // Dust suction logic
  const dustSystemRecommendation = input.includeDustSuction
    ? totalUnits >= 2 || minCompressorHp >= 30
      ? "Quạt hút bụi trung tâm 10 HP — 4 túi vải lọc (kèm chụp hút đầu phễu & cửa xả)"
      : "Quạt hút bụi 5 HP — 2 túi vải lọc (hút bụi lụa điều bảo vệ buồng quang học)"
    : "Quạt thổi làm sạch cục bộ (khuyến nghị nâng cấp Quạt hút bụi 5 HP 2 túi nếu nhiều bụi lụa)";

  const platformNote =
    input.platformHeightMm === 1800
      ? "Sàn thao tác cao 1.800 mm: thuận lợi đặt thùng/băng tải thu hồi tự động bên dưới, bắt buộc làm lan can an toàn & cầu thang cứng vững chống rung."
      : input.platformHeightMm === 600
        ? "Chân đế trung bình 600 mm: phù hợp xả ra khay/sọt nhựa tiêu chuẩn, kiểm tra đệm cao su chống rung tại 4 chân máy."
        : "Chân đế thấp 400 mm: phù hợp nhà xưởng trần thấp, cần bố trí băng tải thấp hoặc khay hứng gọn dưới cửa xả.";

  void dustPowerKw;

  return {
    totalMachinePowerKw: round(totalMachinePowerKw, 1),
    minCompressorHp,
    recommendedCompressorTierHp,
    airPressureMpaRange: "0,6–0,8 MPa (kèm máy sấy khí + lọc tinh 1 µm)",
    lowPressureAlarmMpa: 0.4,
    stabilizerKva,
    conveyorRecommendation,
    elevatorBeltWidthMm,
    dustSystemRecommendation,
    platformNote,
    groundingWarning:
      "BẮT BUỘC ĐÓNG CỌC TIẾP ĐỊA ĐỘC LẬP (< 4 Ω) CHO MÁY BẮN MÀU — KHÔNG ĐẤU CHUNG DÂY TRUNG TÍNH (N) HOẶC CỌC TIẾP ĐỊA MÁY NÉN KHÍ / BIẾN TẦN CÔNG SUẤT LỚN!",
    warnings,
  };
}

export type FieldPressureXrayStatus = "stable" | "warning" | "urgent";

export interface FieldPressureXrayEvaluation {
  supplyStatus: FieldPressureXrayStatus;
  supplyMessage: string;
  operatingStatus: FieldPressureXrayStatus;
  operatingMessage: string;
  xrayStatus: FieldPressureXrayStatus;
  xrayMessage: string;
}

/**
 * Đánh giá nhanh thông số đo tại hiện trường:
 *  - Khí nguồn ACOMP: 0,6–0,8 MPa
 *  - Áp suất vận hành tách màu: 0,25–0,4 MPa
 *  - Rò rỉ bức xạ X-Ray: < 0,5 µSv/h
 */
export function evaluateFieldPressureAndXray(params: {
  supplyPressureMpa: number;
  operatingPressureMpa: number;
  xrayLeakageUSvPerHour: number;
}): FieldPressureXrayEvaluation {
  const { supplyPressureMpa, operatingPressureMpa, xrayLeakageUSvPerHour } = params;

  let supplyStatus: FieldPressureXrayStatus = "stable";
  let supplyMessage = "Đạt chuẩn khí nguồn ACOMP (0,6–0,8 MPa)";
  if (supplyPressureMpa < 0.6) {
    supplyStatus = "urgent";
    supplyMessage = "Áp nguồn thấp (< 0,6 MPa) — Nguy cơ tụt lực van bắn";
  } else if (supplyPressureMpa > 0.8) {
    supplyStatus = "warning";
    supplyMessage = "Áp nguồn cao (> 0,8 MPa) — Cần chỉnh lại van điều áp tổng";
  }

  let operatingStatus: FieldPressureXrayStatus = "stable";
  let operatingMessage = "Đạt chuẩn áp vận hành (0,25–0,4 MPa)";
  if (operatingPressureMpa < 0.25) {
    operatingStatus = "urgent";
    operatingMessage = "Áp vận hành dưới 0,25 MPa — Hạt lỗi sẽ bị bắn sót";
  } else if (operatingPressureMpa > 0.4) {
    operatingStatus = "warning";
    operatingMessage = "Áp vận hành vượt 0,4 MPa — Dễ bắn kèm hạt đạt & hao khí";
  }

  let xrayStatus: FieldPressureXrayStatus = "stable";
  let xrayMessage = "An toàn bức xạ (< 0,5 µSv/h)";
  if (xrayLeakageUSvPerHour >= 0.5) {
    xrayStatus = "urgent";
    xrayMessage = "Vượt ngưỡng 0,5 µSv/h — Dừng máy & kiểm tra rèm chì ngay";
  } else if (xrayLeakageUSvPerHour >= 0.35) {
    xrayStatus = "warning";
    xrayMessage = "Tiệm cận ngưỡng 0,5 µSv/h — Cần kiểm tra lại độ kín rèm chì";
  }

  return {
    supplyStatus,
    supplyMessage,
    operatingStatus,
    operatingMessage,
    xrayStatus,
    xrayMessage,
  };
}

