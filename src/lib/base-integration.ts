/**
 * HỒ SƠ & GIẤY TỜ BASE.VN — hàm thuần (#030).
 * Ghép văn bản dán vào Base (báo cáo kỹ thuật, ghi chú Check-in), tra cấp duyệt chi, ngưỡng chuyển khoản,
 * hạn chốt HSTT hằng tuần và hạn hoàn ứng 30 ngày. Không gọi mạng, không đọc Dexie ⇒ chạy offline, test được.
 * Số liệu lấy từ `src/data` (hpt-official-forms.json, base-links.ts) — không tự đặt thông số.
 */
import officialForms from "@/data/hpt-official-forms.json";
import type { BaseLink, BaseReportPrefill, HptOfficialFormId, HptOfficialFormRecord } from "@/types/contracts";

/** Số bản sao chép gần nhất giữ lại để Copy lại 1 chạm */
export const BASE_COPY_HISTORY_LIMIT = 15;

const DAY_MS = 24 * 60 * 60 * 1000;

export function formatDateVn(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/** "dd/mm/yyyy" → Date (giờ địa phương, 00:00). Sai định dạng ⇒ null. */
export function parseDateVn(s: string | null | undefined): Date | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(s ?? "");
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (d.getDate() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1) return null;
  return d;
}

/** Bỏ đơn vị người dùng gõ kèm (vd "0,6 MPa") để không ghi đơn vị 2 lần */
function stripUnit(value: string, unit: string): string {
  return value.trim().replace(new RegExp(`\\s*${unit}\\s*$`, "i"), "").trim();
}

/**
 * Văn bản báo cáo kỹ thuật chuẩn Hợp Phát để dán vào một luồng Base Workflow.
 * Trường trống bị bỏ. Đơn vị theo SI: áp suất khí MPa, điện áp V.
 */
export function buildBaseReportText(
  link: Pick<BaseLink, "label">,
  p: BaseReportPrefill,
  opts: { technicianName?: string; date?: Date } = {},
): string {
  const rows: [string, string | undefined][] = [
    ["Khách hàng", p.customerName],
    ["Mã dự án", p.projectCode],
    ["Dòng máy", p.machineModel],
    ["Serial", p.serial],
    ["Áp suất khí", p.airPressureMpa?.trim() ? `${stripUnit(p.airPressureMpa, "MPa")} MPa` : undefined],
    ["Điện áp", p.voltageV?.trim() ? `${stripUnit(p.voltageV, "V")} V` : undefined],
    ["Hiện trạng / Lỗi", p.currentStatus],
    ["Hạng mục đã làm", p.workDone],
    ["Linh kiện sử dụng", p.partsUsed],
    ["Ghi chú", p.extraNote],
    ["Kỹ sư", opts.technicianName],
  ];
  const lines = [`[${link.label}] — ${formatDateVn(opts.date ?? new Date())}`];
  for (const [label, value] of rows) {
    const v = value?.trim();
    if (v) lines.push(`${label}: ${v}`);
  }
  return lines.join("\n");
}

/** Báo cáo có ít nhất 1 trường nội dung (ngoài tiêu đề) */
export function hasReportContent(p: BaseReportPrefill): boolean {
  return Object.values(p).some((v) => typeof v === "string" && v.trim() !== "");
}

/** Id trường áp suất khí trong mẫu "Checklist Kiểm tra trước vận hành" (base-workflows.json) */
export const AIR_PRESSURE_FIELD_ID = "apSuatKhiMpa";

/**
 * Điền sẵn báo cáo Base từ biên bản đang soạn ở /reports.
 * Chỉ chép những gì người dùng đã nhập — không thêm nội dung. Trường mẫu đã nhập ⇒ "Hạng mục đã làm"
 * dạng "• Nhãn: giá trị" (nhãn giữ nguyên văn mẫu); áp suất khí tách sang trường riêng.
 */
export function buildFieldReportPrefill(input: {
  title: string;
  projectCode?: string;
  customerName?: string;
  customerAddress?: string;
  modelCode?: string;
  serial?: string;
  fields: readonly { id: string; label: string }[];
  values: Readonly<Record<string, string>>;
}): BaseReportPrefill {
  const clean = (v: string | undefined) => v?.trim() || undefined;
  const bullets = input.fields
    .filter((f) => f.id !== AIR_PRESSURE_FIELD_ID)
    .map((f) => [f.label, input.values[f.id]?.trim()] as const)
    .filter(([, v]) => Boolean(v))
    .map(([label, v]) => `• ${label}: ${v}`);
  const prefill: BaseReportPrefill = {
    customerName: clean(input.customerName),
    projectCode: clean(input.projectCode),
    machineModel: clean(input.modelCode),
    serial: clean(input.serial),
    airPressureMpa: clean(input.values[AIR_PRESSURE_FIELD_ID]),
    workDone: bullets.length > 0 ? [`${input.title}:`, ...bullets].join("\n") : undefined,
    extraNote: input.customerAddress?.trim() ? `Địa điểm lắp đặt: ${input.customerAddress.trim()}` : undefined,
  };
  return Object.fromEntries(Object.entries(prefill).filter(([, v]) => v !== undefined)) as BaseReportPrefill;
}

export interface CheckinMethod {
  key: string;
  label: string;
  note: string;
}

/** 3 hình thức chấm công điện thoại (nhãn nguyên văn Base Checkin) */
export const CHECKIN_METHODS: readonly CheckinMethod[] = officialForms.regulations.hrm.checkinMethods;

/** Ghi chú Check-in "Làm việc ngoài văn phòng": nội dung & địa điểm công tác */
export function buildCheckinNote(input: { content: string; location: string }): string {
  const label = CHECKIN_METHODS[0]?.label ?? "Làm việc ngoài văn phòng";
  const parts = [label, input.content.trim(), input.location.trim() ? `Tại: ${input.location.trim()}` : ""];
  return parts.filter(Boolean).join(" — ");
}

export interface ApprovalLimit {
  range: string;
  minVnd: number;
  maxVndExclusive: number | null;
  approver: string;
}

export const APPROVAL_LIMITS: readonly ApprovalLimit[] = officialForms.regulations.finance.approvalLimits;

/** Cấp duyệt chi phí theo số tiền (Quy chế tài chính 003/TCKT). Số tiền không hợp lệ ⇒ null. */
export function approvalLevelFor(amountVnd: number): ApprovalLimit | null {
  if (!Number.isFinite(amountVnd) || amountVnd < 0) return null;
  return (
    APPROVAL_LIMITS.find((l) => amountVnd >= l.minVnd && (l.maxVndExclusive === null || amountVnd < l.maxVndExclusive)) ?? null
  );
}

/** Khoản chi ≥ ngưỡng (gồm VAT) bắt buộc chuyển khoản (HPT-TCKT-QTTT001) */
export function requiresNonCash(amountVnd: number): boolean {
  return Number.isFinite(amountVnd) && amountVnd >= officialForms.regulations.hstt.nonCashThresholdVnd;
}

/**
 * Hạn chốt nộp HSTT kế tiếp: 12h00 Thứ 5 (giờ máy). Đã qua 12h00 Thứ 5 tuần này ⇒ Thứ 5 tuần sau.
 * Ngày chi = Thứ 3 tuần kế tiếp (5 ngày sau Thứ 5).
 */
export function nextHsttCutoff(now: Date): { cutoff: Date; payoutDay: Date } {
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  const THURSDAY = 4;
  cutoff.setDate(cutoff.getDate() + ((THURSDAY - cutoff.getDay() + 7) % 7));
  if (cutoff.getTime() <= now.getTime()) cutoff.setDate(cutoff.getDate() + 7);
  const payoutDay = new Date(cutoff.getFullYear(), cutoff.getMonth(), cutoff.getDate() + 5);
  return { cutoff, payoutDay };
}

const ADVANCE_FORMS: readonly HptOfficialFormId[] = ["dntu-ctp", "dntu-oh"];
const SETTLEMENT_FORMS: readonly HptOfficialFormId[] = ["dntttu-ctp", "dntttu-oh"];

export type AdvanceLevel = "ok" | "warn" | "overdue" | "settled";

export interface AdvanceStatus {
  record: HptOfficialFormRecord;
  /** Ngày lập đơn tạm ứng (mốc đếm — ngày nhận tiền thực tế có thể muộn hơn) */
  startDate: Date;
  dueDate: Date;
  /** Số ngày còn lại đến hạn hoàn ứng; âm = quá hạn */
  daysLeft: number;
  /** Số chứng từ đơn thanh toán tạm ứng đã ghi số chứng từ này */
  settledBy: string | null;
  level: AdvanceLevel;
}

/** Cảnh báo khi còn ≤ 7 ngày */
export const ADVANCE_WARN_DAYS = 7;

function normCode(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * Theo dõi hạn hoàn ứng: mỗi đơn tạm ứng (PL02 ĐNTU-OH, PL04 ĐNTU-CTP) đếm `advanceSettlementDeadlineDays` (30) ngày
 * từ ngày lập. Coi là đã hoàn ứng khi có đơn PL03 / PL05 ghi "Số chứng từ tạm ứng" trùng số chứng từ của đơn tạm ứng.
 * Sắp xếp: quá hạn → sắp hết hạn → còn hạn → đã hoàn ứng.
 */
export function computeAdvanceStatuses(records: readonly HptOfficialFormRecord[], now: Date): AdvanceStatus[] {
  const limitDays = officialForms.regulations.hstt.advanceSettlementDeadlineDays;
  const settledMap = new Map<string, string>();
  for (const r of records) {
    if (SETTLEMENT_FORMS.includes(r.formId) && r.advanceVoucherNo.trim()) {
      settledMap.set(normCode(r.advanceVoucherNo), r.documentCode || r.officialTitle);
    }
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const out: AdvanceStatus[] = [];
  for (const r of records) {
    if (!ADVANCE_FORMS.includes(r.formId)) continue;
    const startDate = parseDateVn(r.createdDate) ?? new Date(r.createdAt);
    if (Number.isNaN(startDate.getTime())) continue;
    const start = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const dueDate = new Date(start.getFullYear(), start.getMonth(), start.getDate() + limitDays);
    const daysLeft = Math.round((dueDate.getTime() - today.getTime()) / DAY_MS);
    const settledBy = r.documentCode.trim() ? settledMap.get(normCode(r.documentCode)) ?? null : null;
    const level: AdvanceLevel = settledBy ? "settled" : daysLeft < 0 ? "overdue" : daysLeft <= ADVANCE_WARN_DAYS ? "warn" : "ok";
    out.push({ record: r, startDate: start, dueDate, daysLeft, settledBy, level });
  }
  const rank: Record<AdvanceLevel, number> = { overdue: 0, warn: 1, ok: 2, settled: 3 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || a.daysLeft - b.daysLeft);
}
