import type { DipSwitchRule, InverterFault, ValvePartRule, ValveSeries } from "@/types/contracts";
import { PENDING } from "./status";
import { inferValveSeries } from "./machines";

/**
 * MÃ LỖI BIẾN TẦN INOVANCE Err02–Err14.
 * Nguồn: tài liệu hướng dẫn biến tần Inovance dòng MD (tham chiếu hãng) ⇒ status "reference".
 * Bắt buộc đối chiếu đúng model biến tần lắp trên máy trước khi xử lý.
 * Quy trình xử lý nội bộ Hợp Phát: Đang cập nhật từ Kỹ sư trưởng.
 */
const REF_NOTE = `Tham chiếu manual Inovance dòng MD — đối chiếu đúng model biến tần trên máy. Quy trình nội bộ: ${PENDING}`;

export const INVERTER_FAULTS_INOVANCE: readonly InverterFault[] = [
  {
    code: "Err02",
    name: "Quá dòng khi tăng tốc",
    causes: [
      "Ngắn mạch hoặc chạm đất ngõ ra (cáp/motor)",
      "Thời gian tăng tốc quá ngắn",
      "Bù moment / đường V/F không phù hợp",
      "Điện áp nguồn thấp",
      "Khởi động khi motor đang quay",
      "Tải tăng đột ngột khi tăng tốc",
      "Công suất biến tần nhỏ so với tải",
    ],
    checks: [
      "Đo cách điện motor và cáp động lực",
      "Tăng thời gian tăng tốc",
      "Kiểm tra thông số motor / auto-tune",
      "Kiểm tra điện áp nguồn cấp",
    ],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err03",
    name: "Quá dòng khi giảm tốc",
    causes: [
      "Ngắn mạch hoặc chạm đất ngõ ra",
      "Thời gian giảm tốc quá ngắn",
      "Điện áp nguồn thấp",
      "Tải tăng đột ngột khi giảm tốc",
      "Thiếu bộ hãm / điện trở hãm",
    ],
    checks: ["Đo cách điện motor và cáp", "Tăng thời gian giảm tốc", "Kiểm tra bộ hãm / điện trở hãm"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err04",
    name: "Quá dòng khi chạy ổn định",
    causes: [
      "Ngắn mạch hoặc chạm đất ngõ ra",
      "Điện áp nguồn thấp",
      "Tải tăng đột ngột khi đang chạy",
      "Công suất biến tần nhỏ so với tải",
    ],
    checks: ["Đo cách điện motor và cáp", "Kiểm tra kẹt cơ khí / tải", "Kiểm tra điện áp nguồn cấp"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err05",
    name: "Quá áp khi tăng tốc",
    causes: [
      "Điện áp nguồn vào cao",
      "Ngoại lực kéo motor quay trong lúc tăng tốc",
      "Thời gian tăng tốc quá ngắn",
      "Thiếu bộ hãm / điện trở hãm",
    ],
    checks: ["Đo điện áp nguồn vào", "Tăng thời gian tăng tốc", "Kiểm tra bộ hãm / điện trở hãm"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err06",
    name: "Quá áp khi giảm tốc",
    causes: [
      "Điện áp nguồn vào cao",
      "Ngoại lực kéo motor quay trong lúc giảm tốc",
      "Thời gian giảm tốc quá ngắn",
      "Thiếu bộ hãm / điện trở hãm",
    ],
    checks: ["Đo điện áp nguồn vào", "Tăng thời gian giảm tốc", "Kiểm tra bộ hãm / điện trở hãm"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err07",
    name: "Quá áp khi chạy ổn định",
    causes: ["Điện áp nguồn vào cao", "Ngoại lực kéo motor quay khi đang chạy"],
    checks: ["Đo điện áp nguồn vào", "Kiểm tra tải có kéo ngược motor"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err08",
    name: `Tên lỗi khác nhau theo dòng biến tần (nguồn điều khiển / mạch nạp) — ${PENDING}`,
    causes: [],
    checks: ["Tra đúng manual theo model biến tần trên máy"],
    status: "pending",
    note: `Err08 không thống nhất giữa các dòng MD. Nội dung chuẩn: ${PENDING}`,
  },
  {
    code: "Err09",
    name: "Thấp áp",
    causes: [
      "Mất điện tức thời",
      "Điện áp nguồn vào thấp",
      "Điện áp DC bus bất thường",
      "Mạch nạp / bo mạch lỗi",
    ],
    checks: ["Đo điện áp nguồn vào 3 pha", "Kiểm tra tiếp điểm, CB, đầu cos nguồn"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err10",
    name: "Quá tải biến tần",
    causes: ["Tải quá lớn hoặc kẹt rotor", "Công suất biến tần nhỏ so với tải"],
    checks: ["Kiểm tra kẹt cơ khí", "Đo dòng tải thực tế so với định mức biến tần"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err11",
    name: "Quá tải motor",
    causes: [
      "Thông số bảo vệ quá tải motor không phù hợp",
      "Tải quá lớn hoặc kẹt rotor",
      "Công suất biến tần nhỏ so với tải",
    ],
    checks: ["Kiểm tra thông số bảo vệ quá tải motor", "Kiểm tra kẹt cơ khí", "Đo dòng motor"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err12",
    name: "Mất pha ngõ vào",
    causes: ["Nguồn 3 pha vào bất thường / mất pha", "Bo mạch lỗi"],
    checks: ["Đo điện áp từng pha ngõ vào", "Kiểm tra CB, cầu chì, đầu cos"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err13",
    name: "Mất pha ngõ ra",
    causes: [
      "Dây nối biến tần – motor lỗi",
      "Ngõ ra 3 pha mất cân bằng khi motor chạy",
      "Bo mạch / mô-đun lỗi",
    ],
    checks: ["Kiểm tra cáp U-V-W và đầu nối motor", "Đo điện trở cuộn dây motor 3 pha"],
    status: "reference",
    note: REF_NOTE,
  },
  {
    code: "Err14",
    name: "Quá nhiệt mô-đun",
    causes: [
      "Nhiệt độ môi trường cao",
      "Tắc đường gió tản nhiệt",
      "Quạt làm mát hỏng",
      "Cảm biến nhiệt mô-đun hỏng",
      "Mô-đun công suất hỏng",
    ],
    checks: ["Vệ sinh tản nhiệt, kiểm tra quạt", "Kiểm tra nhiệt độ tủ điện / thông gió"],
    status: "reference",
    note: REF_NOTE,
  },
];

/** Chuẩn hoá "err 4", "ERR04", "Err4" → "Err04". Không khớp → null. */
export function normalizeInverterCode(raw: string): string | null {
  const m = /^\s*e\s*r\s*r\s*[-_:]?\s*(\d{1,2})\s*$/i.exec(raw);
  if (!m?.[1]) return null;
  return `Err${m[1].padStart(2, "0")}`;
}

export function findInverterFault(raw: string): InverterFault | null {
  const code = normalizeInverterCode(raw);
  if (!code) return null;
  return INVERTER_FAULTS_INOVANCE.find((f) => f.code === code) ?? null;
}

/** Trích mọi mã ErrXX xuất hiện trong một đoạn văn bản (vd. OCR / mô tả hiện tượng). */
export function extractInverterCodes(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/err\s*[-_:]?\s*(\d{1,2})\b/gi)) {
    if (m[1]) out.add(`Err${m[1].padStart(2, "0")}`);
  }
  return [...out];
}

// ---------------------------------------------------------------------------
// DIP Switch camera
// ---------------------------------------------------------------------------

export const DIP_SWITCH_RULES: readonly DipSwitchRule[] = [
  {
    board: "TDB64-02A",
    switchNo: 8,
    position: "ON",
    appliesTo: "camera-mat-sau",
    meaning: "Camera mặt sau: gạt DIP Switch #8 = ON",
    status: "verified",
    note: `Trạng thái DIP #8 cho camera mặt trước: ${PENDING} (không suy luận OFF).`,
  },
];

export function getDipSwitchRule(
  board: string,
  side: DipSwitchRule["appliesTo"],
): DipSwitchRule | null {
  const b = board.trim().toUpperCase();
  return DIP_SWITCH_RULES.find((r) => r.board.toUpperCase() === b && r.appliesTo === side) ?? null;
}

// ---------------------------------------------------------------------------
// Phụ tùng van
// ---------------------------------------------------------------------------

export const VALVE_PART_RULES: readonly ValvePartRule[] = [
  {
    series: "LD",
    appliesToPrefixes: ["BS", "BF"],
    label: "Van dòng LD — máy BS/BF",
    partNumbers: [],
    status: "verified",
    note: `Mã phụ tùng van LD đầy đủ: ${PENDING}`,
  },
  {
    series: "LT",
    appliesToPrefixes: ["RC"],
    label: "Van dòng LT — máy RC",
    partNumbers: [],
    status: "verified",
    note: `Mã phụ tùng van LT đầy đủ: ${PENDING}`,
  },
];

export function getValveRule(series: ValveSeries): ValvePartRule {
  const rule = VALVE_PART_RULES.find((r) => r.series === series);
  if (!rule) throw new Error(`Không có quy tắc van ${series}`);
  return rule;
}

/** Dòng van phù hợp theo mã máy (BS/BF → LD, RC → LT), null nếu chưa xác định. */
export function getValveRuleForModel(modelCode: string): ValvePartRule | null {
  const series = inferValveSeries(modelCode);
  return series ? getValveRule(series) : null;
}
