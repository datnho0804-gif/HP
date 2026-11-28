/**
 * E-FORM ENGINE — điền sẵn từ Passport, kiểm tra trường bắt buộc, xuất văn bản copy sang Base.vn.
 * Render form ở UI dựa trên EFORM_DEFINITIONS (src/data/eforms.ts) — không hard-code field.
 */
import { COMPANY, EFORM_DEFINITIONS, getBaseLink } from "@/data";
import type {
  EFormDefinition,
  EFormFieldDef,
  EFormFieldValue,
  EFormRecord,
  EFormStatus,
  EFormType,
  MachinePassport,
  PassportEventKind,
  ValidationIssue,
} from "@/types/contracts";
import { newId, nowIso } from "./db";
import { formatDateVi, formatNumberVi } from "./text";

export const EFORM_STATUS_LABELS: Record<EFormStatus, string> = {
  nhap: "Nháp",
  "hoan-tat": "Hoàn tất",
  "da-gui-base": "Đã gửi Base.vn",
};

/** Loại sự kiện Passport ghi khi một E-Form được hoàn tất. */
export const EFORM_PASSPORT_EVENT: Record<EFormType, PassportEventKind> = {
  "phieu-mo-may": "mo-may",
  "bb-chay-thu": "chay-thu",
  "bb-giao-nghiem-thu": "nghiem-thu",
  "form-luu-mau": "chay-thu",
  "phieu-kiem-tra-bao-duong": "bao-duong",
  "phieu-khac-phuc-su-co": "su-co",
  "phieu-xuat-lenh-vat-tu": "thay-vat-tu",
};

/** Ngày hôm nay dạng yyyy-mm-dd theo giờ máy (giá trị cho input type="date"). */
export function todayIsoDate(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export interface PrefillContext {
  passport?: MachinePassport | null;
  technicianName?: string | null;
  date?: string;
}

/** Giá trị điền sẵn — chỉ gồm field có trong định nghĩa form. */
export function prefillEFormValues(def: EFormDefinition, ctx: PrefillContext = {}): Record<string, EFormFieldValue> {
  const ids = new Set(def.fields.map((f) => f.id));
  const p = ctx.passport;
  const candidates: Record<string, EFormFieldValue | undefined> = {
    ngay: ctx.date ?? todayIsoDate(),
    kyThuatVien: ctx.technicianName?.trim() || undefined,
    khachHang: p?.customerName,
    diaChi: p?.customerAddress,
    modelMay: p?.modelCode,
    soSerial: p?.serial,
    heHmi: p?.hmiSystem ?? undefined,
    baoHanhDen: p?.warrantyUntil ?? undefined,
  };
  const out: Record<string, EFormFieldValue> = {};
  for (const [k, v] of Object.entries(candidates)) {
    if (ids.has(k) && v !== undefined && v !== null && v !== "") out[k] = v;
  }
  return out;
}

export function createEFormRecord(
  type: EFormType,
  init: { passportId?: string | null; values?: Record<string, EFormFieldValue> } = {},
): EFormRecord {
  const now = nowIso();
  return {
    id: newId(),
    type,
    passportId: init.passportId ?? null,
    status: "nhap",
    values: { ...(init.values ?? {}) },
    submittedToBaseAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function isEmpty(v: EFormFieldValue | undefined): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

/** Lỗi trường bắt buộc / kiểu dữ liệu. Dùng trước khi chuyển "Hoàn tất". */
export function validateEForm(def: EFormDefinition, values: Record<string, EFormFieldValue>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const f of def.fields) {
    const v = values[f.id];
    if (f.required && f.type !== "checkbox" && isEmpty(v)) {
      issues.push({ level: "error", field: f.id, message: `Chưa nhập "${f.label}".` });
      continue;
    }
    if (isEmpty(v)) continue;
    if ((f.type === "number" || f.type === "percent") && (typeof v !== "number" || !Number.isFinite(v))) {
      issues.push({ level: "error", field: f.id, message: `"${f.label}" phải là số.` });
    } else if (f.type === "percent" && typeof v === "number" && (v < 0 || v > 100)) {
      issues.push({ level: "warning", field: f.id, message: `"${f.label}" = ${v} nằm ngoài 0–100 %.` });
    } else if (f.type === "select" && f.options && !f.options.includes(String(v))) {
      issues.push({ level: "error", field: f.id, message: `"${f.label}": "${String(v)}" không thuộc danh sách.` });
    }
  }
  return issues;
}

/** Giá trị hiển thị/xuất văn bản của một field. */
export function formatFieldValue(field: EFormFieldDef, value: EFormFieldValue | undefined): string {
  if (field.type === "checkbox") return value ? "Có" : "Không";
  if (isEmpty(value)) return "—";
  if ((field.type === "number" || field.type === "percent") && typeof value === "number") {
    const decimals = field.type === "percent" ? 2 : Number.isInteger(value) ? 0 : 2;
    return `${formatNumberVi(value, decimals)}${field.unit ? ` ${field.unit}` : ""}`;
  }
  if (field.type === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-");
    return `${d}/${m}/${y}`;
  }
  if (field.type === "datetime" && typeof value === "string") return formatDateVi(value);
  if (field.id === "heHmi") return value === "windows" ? "HMI Windows" : value === "linux" ? "HMI Linux" : String(value);
  return String(value);
}

/** Văn bản thuần để dán vào quy trình Base.vn tương ứng. */
export function buildEFormText(record: EFormRecord, def: EFormDefinition = EFORM_DEFINITIONS[record.type]): string {
  const link = def.baseLinkKey ? getBaseLink(def.baseLinkKey) : null;
  const lines: string[] = [`${def.title.toUpperCase()} — ${COMPANY.legalName}`];
  if (link) lines.push(`Quy trình Base.vn: ${link.label} (${link.slug})`);
  lines.push(`Trạng thái: ${EFORM_STATUS_LABELS[record.status]}`, "");
  for (const f of def.fields) {
    const v = record.values[f.id];
    if (f.type !== "checkbox" && isEmpty(v)) continue;
    lines.push(`${f.label}: ${formatFieldValue(f, v)}`);
  }
  return lines.join("\n");
}

/** Một dòng tóm tắt cho danh sách. */
export function eformSummary(record: EFormRecord): string {
  const def = EFORM_DEFINITIONS[record.type];
  const parts = [record.values.khachHang, record.values.modelMay].filter((v) => !isEmpty(v)).map(String);
  return parts.length ? parts.join(" · ") : def.description;
}
