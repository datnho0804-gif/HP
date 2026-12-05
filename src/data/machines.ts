import type { HmiCodeRange, HmiSystem, MachineFamily, MachineModel, SpecEntry, ValveSeries } from "@/types/contracts";
import { PENDING, discrepancyFlag, pendingFlag, verifyFlag } from "./status";

/**
 * DANH MỤC MÁY NGÀNH ĐIỀU — chỉ chứa dữ liệu Kỹ sư trưởng đã cung cấp.
 * Thông số chưa có ⇒ `specs: []` + status "pending" + note PENDING. KHÔNG tự bịa.
 */

export const FAMILY_LABELS: Record<MachineFamily, string> = {
  "bang-tai-nhan-trang": "Băng tải nhân trắng",
  "nhan-song": "Nhân sống",
  "mang-truot": "Máng trượt",
  "x-ray": "X-Ray",
  "can-chan-khong": "Cân chân không",
  "may-nen-khi": "Máy nén khí",
};

function model(
  code: string,
  family: MachineFamily,
  opts: {
    hmiSystem?: HmiSystem | null;
    valveSeries?: ValveSeries | null;
    specs?: SpecEntry[];
    flags?: MachineModel["flags"];
    status?: MachineModel["status"];
    note?: string;
  } = {},
): MachineModel {
  const specs = opts.specs ?? [];
  return {
    code,
    family,
    familyLabel: FAMILY_LABELS[family],
    industry: "dieu",
    hmiSystem: opts.hmiSystem ?? null,
    valveSeries: opts.valveSeries ?? null,
    specs,
    flags: opts.flags ?? [],
    status: opts.status ?? (specs.length === 0 ? "pending" : "verified"),
    note: opts.note ?? (specs.length === 0 ? `Thông số kỹ thuật: ${PENDING}` : undefined),
  };
}

const HMI_PENDING = pendingFlag("Hệ HMI (windows/linux)", "hmiSystem");

const RC_MODELS: MachineModel[] = Array.from({ length: 12 }, (_, i) =>
  model(`RC${i + 1}`, "mang-truot", {
    hmiSystem: "windows",
    valveSeries: "LT",
    note: `Máng trượt đời cũ — HMI Windows, van dòng LT. Thông số kỹ thuật: ${PENDING}`,
  }),
);

export const MACHINES: readonly MachineModel[] = [
  // --- Băng tải nhân trắng ---
  model("P-LQL5", "bang-tai-nhan-trang", { flags: [HMI_PENDING] }),
  model("P-LQS4", "bang-tai-nhan-trang", { flags: [HMI_PENDING] }),
  model("LQ4", "bang-tai-nhan-trang", { flags: [HMI_PENDING] }),
  model("LMS4", "bang-tai-nhan-trang", { flags: [HMI_PENDING] }),

  // --- Nhân sống ---
  model("LM1", "nhan-song", { flags: [HMI_PENDING] }),
  model("LM2", "nhan-song", { flags: [HMI_PENDING] }),
  model("LM4", "nhan-song", { flags: [HMI_PENDING] }),

  // --- Máng trượt ---
  ...RC_MODELS,
  model("NY3", "mang-truot", {
    hmiSystem: "linux",
    valveSeries: null,
    specs: [
      { key: "so-mang", label: "Số máng", value: 3, status: "verified" },
      { key: "so-van", label: "Số van (súng hơi)", value: 192, status: "verified" },
      { key: "cong-suat", label: "Công suất", value: 2.2, unit: "kW", status: "verified" },
      {
        key: "hp-20",
        label: "20 HP",
        value: 20,
        unit: "HP",
        status: "pending",
        note:
          "20 HP ≈ 14,9 kW ≠ 2,2 kW ⇒ không thể cùng là công suất điện của máy. " +
          `Đối tượng của 20 HP (máy nén khí cấp khí?): ${PENDING}`,
      },
    ],
    flags: [
      verifyFlag("20 HP và 2,2 kW không cùng đại lượng — cần xác nhận 20 HP thuộc thiết bị nào", "hp-20"),
      pendingFlag("Dòng van/phụ tùng súng hơi NY3", "valveSeries"),
    ],
    status: "verified",
    note: "AMD NY3 đời mới — HMI Linux.",
  }),

  // --- X-Ray ---
  model("FX4805-BS", "x-ray"),
  model("X4808-BS", "x-ray", {
    flags: [verifyFlag('Mã "X4808-BS" thiếu tiền tố "F" so với FX4805-BS / FX4850-BS — giữ nguyên văn nguồn', "code")],
  }),
  model("FX4850-BS", "x-ray"),
  model("KIX640 Pro", "x-ray", {
    specs: [
      {
        key: "so-sung",
        label: "Số súng",
        value: null,
        status: "discrepancy",
        alternatives: ["128", "64"],
        note: "Nguồn mâu thuẫn: 128 vs 64 súng — không tự chọn.",
      },
    ],
    flags: [discrepancyFlag("128 vs 64 súng", "so-sung", ["128", "64"])],
    status: "discrepancy",
  }),

  // --- Cân chân không ---
  model("LZB-120-M3", "can-chan-khong", {
    specs: [
      {
        key: "nang-suat",
        label: "Năng suất",
        value: null,
        unit: "túi/h",
        status: "discrepancy",
        alternatives: ["70–120", "80–120"],
        note: "Nguồn mâu thuẫn: 70–120 vs 80–120 túi/h — không tự chọn.",
      },
    ],
    flags: [discrepancyFlag("70–120 vs 80–120 túi/h", "nang-suat", ["70–120", "80–120"])],
    status: "discrepancy",
  }),
  model("LZB-150-M3/S", "can-chan-khong"),
  model("CS-AP3/S", "can-chan-khong"),

  // --- Máy nén khí ---
  model("ACOMP", "may-nen-khi", { note: `Dòng máy nén ACOMP. Model & thông số: ${PENDING}` }),
];

/** Dải mã HMI máy BS/BF (Windows đời cũ). Chỉ biết mã đầu/cuối. */
export const HMI_CODE_RANGE: HmiCodeRange = {
  from: "BS300DY-FX",
  to: "BF1200CJ-2FX",
  prefixes: ["BS", "BF"],
  hmiSystem: "windows",
  status: "pending",
  note: `Chỉ có mã đầu "BS300DY-FX" và mã cuối "BF1200CJ-2FX". Danh sách mã đầy đủ: ${PENDING}`,
};

/** Chuẩn hoá mã máy để so khớp: bỏ khoảng trắng thừa, viết hoa. */
export function normalizeModelCode(code: string): string {
  return code.trim().replace(/\s+/g, " ").toUpperCase();
}

export function findMachine(code: string | null | undefined): MachineModel | null {
  if (!code) return null;
  const key = normalizeModelCode(code);
  return MACHINES.find((m) => normalizeModelCode(m.code) === key) ?? null;
}

export function machinesByFamily(family: MachineFamily): MachineModel[] {
  return MACHINES.filter((m) => m.family === family);
}

/** BS/BF (dải mã HMI) — dùng cho suy luận hệ HMI & dòng van. */
export function isBsBfCode(code: string): boolean {
  return /^B[SF]\d/.test(normalizeModelCode(code));
}

export function isRcCode(code: string): boolean {
  return /^RC\d{1,2}$/.test(normalizeModelCode(code));
}

/**
 * Suy ra hệ HMI từ mã máy:
 *  - có trong danh mục → theo danh mục;
 *  - RC* / BS* / BF* → "windows" (RC/BS/BF đời cũ);
 *  - NY3 → "linux";
 *  - còn lại → null (chưa xác nhận).
 */
export function inferHmiSystem(code: string | null | undefined): HmiSystem | null {
  if (!code) return null;
  const found = findMachine(code);
  if (found?.hmiSystem) return found.hmiSystem;
  const c = normalizeModelCode(code);
  if (isRcCode(c) || isBsBfCode(c)) return "windows";
  if (c.startsWith("NY3") || c.startsWith("ZL_LS") || c.startsWith("ZL-LS") || c.startsWith("ZLLS")) return "linux";
  return null;
}

/** Van LD cho máy BS/BF; van LT cho máy RC. Khác → null. */
export function inferValveSeries(code: string | null | undefined): ValveSeries | null {
  if (!code) return null;
  const c = normalizeModelCode(code);
  if (isBsBfCode(c)) return "LD";
  if (isRcCode(c)) return "LT";
  return findMachine(c)?.valveSeries ?? null;
}

/** Số van theo danh mục (spec "so-van"), null nếu chưa có. */
export function getValveCount(code: string | null | undefined): number | null {
  const m = findMachine(code);
  const spec = m?.specs.find((s) => s.key === "so-van");
  return typeof spec?.value === "number" ? spec.value : null;
}
