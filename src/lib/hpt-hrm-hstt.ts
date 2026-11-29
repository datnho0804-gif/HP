/**
 * Bộ máy tính toán & chuẩn hóa Biểu mẫu chính thức Công ty TNHH Thiết bị Công nghệ Hợp Phát:
 * - Quy định Hồ sơ chứng từ thanh toán (HPT-TCKT-QTTT001 — Phụ lục 01 đến Phụ lục 07)
 * - Quy chế tài chính (Điều 04, 05, 08 — Định mức công tác phí 7 cấp bậc & Hạn mức phê duyệt)
 * - Quy định chấm công & Base HRM 2026 (12 loại đơn, quy cách tiêu đề chuẩn)
 */
import officialForms from "@/data/hpt-official-forms.json";
import type {
  HptHrmFormId,
  HptHsttFormId,
  HptJobLevelId,
  HsttExpenseLine,
} from "@/types/contracts";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Định dạng ngày dd/mm/yyyy từ đối tượng Date hoặc chuỗi yyyy-mm-dd. */
export function formatDateVn(input: Date | string = new Date()): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return `${pad2(parsed.getDate())}/${pad2(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
    }
    return trimmed;
  }
  return `${pad2(input.getDate())}/${pad2(input.getMonth() + 1)}/${input.getFullYear()}`;
}

/** Trả về chuỗi yyyy-mm-dd cho input[type="date"]. */
export function toIsoDateInput(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Tạo Số chứng từ HSTT chuẩn theo HPT-TCKT-QTTT001 Mục C.2:
 *   [Loại]/HPT/[Mã NV]/[yymmdd]
 * Ví dụ chính thức trong Quy định: ĐNTTTU-CTP/HPT/260116/260519
 */
export function buildHsttDocumentCode(
  formId: HptHsttFormId,
  employeeCode: string,
  date: Date | string = new Date(),
  decisionSeq = "01",
): string {
  let y: number;
  let m: number;
  let d: number;

  if (typeof date === "string") {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
    const vn = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date.trim());
    if (iso) {
      y = Number(iso[1]);
      m = Number(iso[2]);
      d = Number(iso[3]);
    } else if (vn) {
      d = Number(vn[1]);
      m = Number(vn[2]);
      y = Number(vn[3]);
    } else {
      const now = new Date();
      y = now.getFullYear();
      m = now.getMonth() + 1;
      d = now.getDate();
    }
  } else {
    y = date.getFullYear();
    m = date.getMonth() + 1;
    d = date.getDate();
  }

  const yy = String(y).slice(-2);
  const yymmdd = `${yy}${pad2(m)}${pad2(d)}`;
  const cleanEmp = employeeCode.trim().toUpperCase().replace(/\s+/g, "") || "MaNV";

  if (formId === "qd-cong-tac") {
    const seq = decisionSeq.trim() || "01";
    return `${seq}/${yy}/HPT/QĐ`;
  }
  if (formId === "giay-di-duong") {
    return `GĐĐ/HPT/${cleanEmp}/${yymmdd}`;
  }

  const prefixMap: Record<Exclude<HptHsttFormId, "qd-cong-tac" | "giay-di-duong">, string> = {
    dntt: "ĐNTT",
    "dntu-oh": "ĐNTU-OH",
    "dntttu-oh": "ĐNTTTU-OH",
    "dntu-ctp": "ĐNTU-CTP",
    "dntttu-ctp": "ĐNTTTU-CTP",
  };
  return `${prefixMap[formId]}/HPT/${cleanEmp}/${yymmdd}`;
}

/**
 * Tạo tiêu đề đơn từ chuẩn dán lên Base HRM 2026 theo Tài liệu 4. HPT_Quy dinh cham cong:
 * - Đơn OT: "Họ và tên - Phòng - dd/mm/yyyy" (VD: "Nguyễn Văn A - Phòng Kỹ thuật - 14/04/2026")
 * - Các đơn khác: "Họ Tên - [Tên loại đơn] - Ngày dd/mm/yyyy" (VD: "Nguyễn Văn A - Đơn xin nghỉ không lương - Ngày 05/05/2026")
 */
export function buildBaseHrmTitle(params: {
  formId: HptHrmFormId;
  employeeName: string;
  department: string;
  subType?: string;
  date: Date | string;
}): string {
  const name = params.employeeName.trim() || "Họ và tên";
  const dept = params.department.trim() || "Phòng Kỹ thuật";
  const dateVn = formatDateVn(params.date);

  if (params.formId === "hrm-ot") {
    return `${name} - ${dept} - ${dateVn}`;
  }

  const defaultLabelByForm: Record<Exclude<HptHrmFormId, "hrm-ot">, string> = {
    "hrm-cong-tac": "Đơn công tác",
    "hrm-nghi-phep": "Đơn xin nghỉ phép năm",
    "hrm-vang-mat": "Đơn vắng mặt",
    "hrm-checkin-out": "Đơn check-in/check-out",
  };

  // Loại bỏ phần giải thích trong ngoặc đơn để tiêu đề ngắn gọn đúng mẫu Base HRM
  const rawLabel = (params.subType ?? "").trim().replace(/\s*\([^)]*\)\s*/g, "").trim();
  const label = rawLabel || defaultLabelByForm[params.formId];
  return `${name} - ${label} - Ngày ${dateVn}`;
}

/** Đếm số ngày công tác bao gồm cả ngày đi và ngày về (tối thiểu 1 ngày). */
export function countBusinessDaysInclusive(fromDate: string, toDate: string): number {
  const parse = (s: string): Date | null => {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    const vn = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
    if (vn) return new Date(Number(vn[3]), Number(vn[2]) - 1, Number(vn[1]));
    return null;
  };
  const a = parse(fromDate);
  const b = parse(toDate);
  if (!a || !b) return 1;
  const diffDays = Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(1, diffDays + 1);
}

/** Định dạng tiền VNĐ chuẩn vi-VN (VD: 1.500.000). */
export function formatVnd(amount: number): string {
  if (!Number.isFinite(amount)) return "0";
  return Math.round(amount).toLocaleString("vi-VN");
}

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const UNITS = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

function readThreeDigits(num: number, showZeroHundred: boolean): string {
  const hundred = Math.floor(num / 100);
  const ten = Math.floor((num % 100) / 10);
  const one = num % 10;
  const parts: string[] = [];

  if (hundred > 0 || showZeroHundred) {
    parts.push(`${DIGITS[hundred]} trăm`);
  }

  if (ten > 1) {
    parts.push(`${DIGITS[ten]} mươi`);
    if (one === 1) parts.push("mốt");
    else if (one === 4) parts.push("tư");
    else if (one === 5) parts.push("lăm");
    else if (one > 0) parts.push(DIGITS[one]!);
  } else if (ten === 1) {
    parts.push("mười");
    if (one === 5) parts.push("lăm");
    else if (one > 0) parts.push(DIGITS[one]!);
  } else if (ten === 0 && one > 0) {
    if (hundred > 0 || showZeroHundred) {
      parts.push("lẻ");
    }
    parts.push(DIGITS[one]!);
  }

  return parts.join(" ");
}

/**
 * Đọc số tiền VNĐ thành chữ tiếng Việt chuẩn kế toán (viết hoa chữ cái đầu, kết thúc "đồng chẵn.").
 */
export function docSoTienTiengViet(amountVnd: number): string {
  if (!Number.isFinite(amountVnd)) return "Không đồng.";
  const negative = amountVnd < 0;
  const rounded = Math.round(Math.abs(amountVnd));
  if (rounded === 0) return "Không đồng.";

  const groups: number[] = [];
  let remaining = rounded;
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]!;
    if (g === 0) continue;
    const isNotHighest = i < groups.length - 1;
    const text = readThreeDigits(g, isNotHighest);
    const unit = UNITS[i] ?? "";
    words.push(unit ? `${text} ${unit}` : text);
  }

  const joined = `${negative ? "âm " : ""}${words.join(" ").trim()} đồng chẵn.`;
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

/** Lấy thông tin định mức công tác phí theo cấp bậc (Điều 05 Quy chế tài chính HPT). */
export function getJobLevelPolicy(levelId: HptJobLevelId) {
  return (
    officialForms.jobLevels.find((l) => l.id === levelId) ??
    officialForms.jobLevels[0]!
  );
}

export interface HsttCalculationSummary {
  totalAmountVnd: number;
  amountInWords: string;
  /** Số tiền ứng - Số tiền chi: > 0 Thu hồi (+), < 0 Phải trả thêm cho NV (-) */
  balanceDiffVnd: number;
  balanceLabel: string;
  /** Cấp thẩm quyền phê duyệt theo Điều 08 Quy chế tài chính */
  approvalAuthority: string;
  /** Cảnh báo quy định HPT-TCKT-QTTT001 & Quy chế tài chính */
  policyWarnings: string[];
}

/**
 * Tính tổng hợp hồ sơ thanh toán, chênh lệch hoàn ứng, cấp phê duyệt (Điều 08),
 * và kiểm tra các cảnh báo quy định tài chính HPT (≥ 5 triệu chuyển khoản, định mức phụ cấp/lưu trú).
 */
export function evaluateHsttForm(params: {
  formId: HptHsttFormId;
  lines: HsttExpenseLine[];
  advanceAmountVnd: number;
  jobLevelId: HptJobLevelId;
  businessDaysCount: number;
  paymentMethod: "chuyen-khoan" | "tien-mat";
}): HsttCalculationSummary {
  const totalAmountVnd = params.lines.reduce(
    (sum, line) => sum + (Number.isFinite(line.amountVnd) && line.amountVnd > 0 ? Math.round(line.amountVnd) : 0),
    0,
  );
  const advance = Number.isFinite(params.advanceAmountVnd) && params.advanceAmountVnd > 0 ? Math.round(params.advanceAmountVnd) : 0;
  const balanceDiffVnd = advance - totalAmountVnd;

  let balanceLabel = "Đã khớp số tạm ứng (0 VNĐ)";
  if (balanceDiffVnd > 0) {
    balanceLabel = `Thu hồi về Công ty (+): ${formatVnd(balanceDiffVnd)} VNĐ`;
  } else if (balanceDiffVnd < 0) {
    balanceLabel = `Công ty trả thêm cho NV (-): ${formatVnd(Math.abs(balanceDiffVnd))} VNĐ`;
  }

  // Điều 08 Quy chế tài chính: Hạn mức phê duyệt chi phí
  let approvalAuthority = "Trưởng phòng / Phó ban / Giám đốc khối / Ban Tổng Giám đốc (Dưới 10.000.000 VNĐ)";
  if (totalAmountVnd >= 20_000_000) {
    approvalAuthority = "Bắt buộc Ban Tổng Giám đốc phê duyệt (Từ 20.000.000 VNĐ trở lên — Điều 08)";
  } else if (totalAmountVnd >= 10_000_000) {
    approvalAuthority = "Trưởng ban / Giám đốc khối hoặc Ban Tổng Giám đốc phê duyệt (10 – dưới 20 triệu VNĐ — Điều 08)";
  }

  const policyWarnings: string[] = [];

  // Mục C.9 HPT-TCKT-QTTT001: >= 5 triệu bắt buộc không dùng tiền mặt
  const nonCashCap = officialForms.regulations.hstt.nonCashThresholdVnd;
  if (totalAmountVnd >= nonCashCap && params.paymentMethod === "tien-mat") {
    policyWarnings.push(
      `Khoản chi từ ${formatVnd(nonCashCap)} VNĐ trở lên bắt buộc thanh toán không dùng tiền mặt (chuyển khoản sang tài khoản CÔNG TY bên bán + ủy quyền thanh toán — Mục C.9 HPT-TCKT-QTTT001).`,
    );
  }

  // Kiểm tra định mức phụ cấp công tác phí & lưu trú cho Phụ lục 04 / 05
  if (params.formId === "dntu-ctp" || params.formId === "dntttu-ctp") {
    const policy = getJobLevelPolicy(params.jobLevelId);
    const days = Math.max(1, params.businessDaysCount || 1);
    const nights = Math.max(1, days - 1);

    const perDiemSum = params.lines
      .filter((l) => l.categoryKey === "phu-cap-ctp")
      .reduce((s, l) => s + (l.amountVnd || 0), 0);
    const maxPerDiem = policy.domesticPerDiemVnd * days;
    if (perDiemSum > maxPerDiem) {
      policyWarnings.push(
        `Phụ cấp công tác phí (${formatVnd(perDiemSum)} VNĐ) vượt định mức ${policy.label} (${formatVnd(policy.domesticPerDiemVnd)} VNĐ/ngày × ${days} ngày = ${formatVnd(maxPerDiem)} VNĐ). Cần cấp thẩm quyền duyệt vượt định mức.`,
      );
    }

    const lodgingLines = params.lines.filter((l) => l.categoryKey === "luu-tru");
    const lodgingSum = lodgingLines.reduce((s, l) => s + (l.amountVnd || 0), 0);
    if (policy.domesticLodgingVnd !== null && lodgingSum > policy.domesticLodgingVnd * nights) {
      policyWarnings.push(
        `Phí lưu trú (${formatVnd(lodgingSum)} VNĐ) vượt định mức ${policy.label} (${formatVnd(policy.domesticLodgingVnd)} VNĐ/đêm × ${nights} đêm = ${formatVnd(policy.domesticLodgingVnd * nights)} VNĐ).`,
      );
    }
    const noInvoiceLodging = lodgingLines.some(
      (l) => l.amountVnd > officialForms.regulations.finance.noInvoiceLodgingCapVnd * nights && !l.invoiceNo.trim(),
    );
    if (noInvoiceLodging) {
      policyWarnings.push(
        `Phí lưu trú không có số Hóa đơn GTGT chỉ được thanh toán tối đa ${formatVnd(officialForms.regulations.finance.noInvoiceLodgingCapVnd)} VNĐ/đêm (Điều 04.4e Quy chế tài chính).`,
      );
    }
  }

  return {
    totalAmountVnd,
    amountInWords: docSoTienTiengViet(totalAmountVnd),
    balanceDiffVnd,
    balanceLabel,
    approvalAuthority,
    policyWarnings,
  };
}

/** Tạo danh sách 6 dòng chi phí công tác chuẩn cho Phụ lục 04 / 05. */
export function createDefaultCtpLines(
  jobLevelId: HptJobLevelId,
  days: number,
  projectCode: string,
  dateVn: string,
): HsttExpenseLine[] {
  const policy = getJobLevelPolicy(jobLevelId);
  const safeDays = Math.max(1, days);
  return officialForms.ctpCostCategories.map((cat) => ({
    id: `ctp-${cat.stt}`,
    categoryKey: cat.key,
    categoryLabel: cat.label,
    description:
      cat.key === "phu-cap-ctp"
        ? `Phụ cấp công tác phí (${safeDays} ngày × ${formatVnd(policy.domesticPerDiemVnd)} VNĐ)`
        : "",
    amountVnd: cat.key === "phu-cap-ctp" ? policy.domesticPerDiemVnd * safeDays : 0,
    expenseDate: cat.key === "phu-cap-ctp" ? dateVn : "",
    invoiceNo: "",
    costGroup: cat.key === "phu-cap-ctp" ? "CTP" : "",
    projectOrNote: cat.key === "phu-cap-ctp" ? projectCode : "",
  }));
}

/** Tạo dòng chi phí mặc định cho Phụ lục 01 / 02 / 03. */
export function createDefaultGeneralLines(dateVn: string): HsttExpenseLine[] {
  return [
    {
      id: "line-1",
      description: "",
      amountVnd: 0,
      expenseDate: dateVn,
      invoiceNo: "",
      costGroup: "",
      projectOrNote: "",
    },
    {
      id: "line-2",
      description: "",
      amountVnd: 0,
      expenseDate: "",
      invoiceNo: "",
      costGroup: "",
      projectOrNote: "",
    },
  ];
}
