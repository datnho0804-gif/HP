import { Capacitor } from "@capacitor/core";
import { AppLauncher } from "@capacitor/app-launcher";
import { Browser } from "@capacitor/browser";
import { Clipboard } from "@capacitor/clipboard";
import {
  BASE_PORTAL_MAP,
  FINANCE_POLICY_003,
  getFinanceRank,
  resolveBasePortalUrl,
  type BaseWorkflowKey,
  type FinanceRankId,
  type HsttPrefixCode,
} from "@/data/base-policies";
import { DEFAULT_TECHNICIAN_NAME, SETTING_KEYS, getDb, newId, nowIso, resolveTechnicianName, setSetting } from "@/lib/db";
import type {
  BaseAdvanceRecord,
  BaseCopyHistoryRecord,
  MorningBriefingCounts,
  MorningBriefingRecord,
} from "@/types/contracts";

export type { BaseAdvanceRecord, BaseCopyHistoryRecord, MorningBriefingCounts, MorningBriefingRecord };

export const BASE_ANDROID_PACKAGE = "vn.base.next";
export const BASE_COPY_TOAST_MESSAGE = "Đã copy nội dung báo cáo — chỉ cần Dán vào Base!";
export const BASE_COPY_NATIVE_TOAST_MESSAGE = "Đã copy nội dung — đang mở app Base 2.0 (chỉ cần Dán)!";
export const BASE_PROFILE_STORAGE_KEY = "hp.base.employeeProfile.v1";
export const MORNING_BRIEFING_STORAGE_KEY = "hp.ops.latestMorningBriefing.v1";

export interface BaseEmployeeProfile {
  fullName: string;
  department: string;
  employeeCode: string;
  rankId: FinanceRankId;
}

export interface BasePrefillReportData {
  /** Nếu truyền rawText thì dùng trực tiếp (VD: tiêu đề đơn HRM, ghi chú check-in, mã HSTT). */
  rawText?: string;
  customerName?: string;
  modelCode?: string;
  serial?: string;
  airPressureMpa?: string;
  voltage?: string;
  issueSummary?: string;
  workDone?: string;
  sparePartsUsed?: string;
  technicianName?: string;
  locationNote?: string;
}

export interface OpenBaseWorkflowOptions {
  /** Ghi nguồn trang gọi (VD: "dashboard", "field-lab", "reports", "base-docs") để lưu vào Tab Gần đây. */
  contextSource?: string;
  /** Callback hiển thị Toast ngay sau khi copy thành công. */
  onToast?: (message: string) => void;
  /** Không mở trình duyệt (dùng cho test hoặc chỉ copy). */
  skipOpenBrowser?: boolean;
  /** Bắt buộc mở URL web trực tiếp (bỏ qua app Base 2.0 trên Android). */
  forceWeb?: boolean;
  /** Không ghi vào IndexedDB (dùng cho test thuần). */
  skipHistory?: boolean;
  /** Tiền tố URL Base Workflow; bỏ trống ⇒ đọc từ Cài đặt thiết bị. */
  workflowPrefix?: string;
}

export interface OpenBaseWorkflowResult {
  ok: boolean;
  workflowKey: BaseWorkflowKey;
  url: string;
  copied: boolean;
  copiedText: string;
  toastMessage: string;
  openedTarget?: "native-app" | "browser" | "skipped";
}

export interface BusinessTripBudgetInput {
  rankId: FinanceRankId;
  tripType: "domestic" | "international" | "with_expert";
  days: number;
  nights: number;
  hasLodgingInvoice: boolean;
  actualLodgingPerNightVnd: number;
  transportVnd: number;
  otherExpenseVnd: number;
  advancedAmountVnd?: number;
  usdRateVnd?: number;
}

export interface BusinessTripBudgetResult {
  overnightEligible: boolean;
  perDiemUnitLabel: string;
  perDiemTotalVnd: number;
  perDiemTotalUsd: number;
  lodgingCapPerNightVnd: number;
  lodgingApprovedPerNightVnd: number;
  lodgingExceededByPerNightVnd: number;
  lodgingTotalApprovedVnd: number;
  transportVnd: number;
  otherExpenseVnd: number;
  grandTotalVnd: number;
  requiresBankTransfer: boolean;
  approvalAuthority: string;
  approvalRangeLabel: string;
  advancedAmountVnd: number;
  settlementDeltaVnd: number; // >0: công ty chi thêm; <0: nhân viên hoàn trả quỹ
  warnings: string[];
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseDateParts(date: Date | string = new Date()): { yyyy: number; mm: number; dd: number } {
  if (typeof date === "string") {
    const trimmed = date.trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (iso) {
      return { yyyy: Number(iso[1]), mm: Number(iso[2]), dd: Number(iso[3]) };
    }
    const vn = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
    if (vn) {
      return { dd: Number(vn[1]), mm: Number(vn[2]), yyyy: Number(vn[3]) };
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return { yyyy: parsed.getFullYear(), mm: parsed.getMonth() + 1, dd: parsed.getDate() };
    }
  } else if (date instanceof Date && !Number.isNaN(date.getTime())) {
    return { yyyy: date.getFullYear(), mm: date.getMonth() + 1, dd: date.getDate() };
  }
  const now = new Date();
  return { yyyy: now.getFullYear(), mm: now.getMonth() + 1, dd: now.getDate() };
}

export function formatVnDate(date: Date | string = new Date()): string {
  const { dd, mm, yyyy } = parseDateParts(date);
  return `${pad2(dd)}/${pad2(mm)}/${yyyy}`;
}

export function formatVndCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat("vi-VN").format(safe)} VNĐ`;
}

/**
 * Pure helper: Tạo tiêu đề đơn Base HRM chuẩn 2026 (đã chốt D4):
 * - Đơn OT: "Họ và tên - Phòng - dd/mm/yyyy"
 * - Đơn khác: "Họ và tên - [Tên loại đơn] - dd/mm/yyyy"
 */
export function buildBaseLeaveTitle(params: {
  employeeName: string;
  department: string;
  leaveLabel: string;
  date: Date | string;
  isOt?: boolean;
}): string {
  const name = params.employeeName.trim() || DEFAULT_TECHNICIAN_NAME;
  const dept = params.department.trim() || "Phòng Kỹ thuật";
  const dateStr = formatVnDate(params.date);
  if (params.isOt) {
    return `${name} - ${dept} - ${dateStr}`;
  }
  // D4: "Họ và tên - [Tên loại đơn] - dd/mm/yyyy" — tên loại đơn giữ nguyên văn Base HRM
  const leave = params.leaveLabel.trim() || "Nghỉ phép năm";
  return `${name} - ${leave} - ${dateStr}`;
}

/**
 * Pure helper: Tạo số chứng từ HSTT chuẩn theo HPT-TCKT-QTTT001 (01/07/2026):
 * `[Loại]/HPT/[MaNV]/[yymmdd]` — VD: `ĐNTTTU-CTP/HPT/260116/260519`
 */
export function buildHsttCode(
  prefix: HsttPrefixCode,
  employeeCode: string,
  date: Date | string = new Date(),
): string {
  const { yyyy, mm, dd } = parseDateParts(date);
  const yy = String(yyyy).slice(-2);
  const yymmdd = `${yy}${pad2(mm)}${pad2(dd)}`;
  const cleanCode = employeeCode.trim().toUpperCase().replace(/\s+/g, "") || "MaNV";
  return `${prefix}/HPT/${cleanCode}/${yymmdd}`;
}

/**
 * Pure helper: Máy tính Dự toán & Quyết toán Công tác phí theo Quy chế Tài chính 003/TCKT (01/07/2026).
 */
export function calculateBusinessTripBudget(input: BusinessTripBudgetInput): BusinessTripBudgetResult {
  const rank = getFinanceRank(input.rankId);
  const days = Math.max(0, Math.min(90, Math.trunc(Number(input.days) || 0)));
  const nights = Math.max(0, Math.min(90, Math.trunc(Number(input.nights) || 0)));
  const overnightEligible = nights >= 1;
  const usdRate = Math.max(10_000, Number(input.usdRateVnd) || 25_500);

  let perDiemTotalVnd = 0;
  let perDiemTotalUsd = 0;
  let perDiemUnitLabel = "150.000 VNĐ/ngày";

  if (input.tripType === "international") {
    perDiemUnitLabel = `${rank.perDiemInternationalUsd} USD/ngày`;
    perDiemTotalUsd = overnightEligible ? days * rank.perDiemInternationalUsd : 0;
    perDiemTotalVnd = Math.round(perDiemTotalUsd * usdRate);
  } else {
    const rate =
      input.tripType === "with_expert"
        ? FINANCE_POLICY_003.perDiemWithExpertVnd
        : rank.perDiemDomesticVnd;
    perDiemUnitLabel = `${new Intl.NumberFormat("vi-VN").format(rate)} VNĐ/ngày`;
    perDiemTotalVnd = overnightEligible ? days * rate : 0;
  }

  const lodgingCapPerNightVnd = input.hasLodgingInvoice
    ? rank.lodgingWithInvoiceVnd
    : FINANCE_POLICY_003.lodgingCapNoInvoiceVnd;
  const actualPerNight = Math.max(0, Math.round(Number(input.actualLodgingPerNightVnd) || 0));
  const lodgingApprovedPerNightVnd = Math.min(actualPerNight, lodgingCapPerNightVnd);
  const lodgingExceededByPerNightVnd = Math.max(0, actualPerNight - lodgingCapPerNightVnd);
  const lodgingTotalApprovedVnd = nights * lodgingApprovedPerNightVnd;

  const transportVnd = Math.max(0, Math.round(Number(input.transportVnd) || 0));
  const otherExpenseVnd = Math.max(0, Math.round(Number(input.otherExpenseVnd) || 0));
  const grandTotalVnd = perDiemTotalVnd + lodgingTotalApprovedVnd + transportVnd + otherExpenseVnd;

  const requiresBankTransfer = grandTotalVnd >= FINANCE_POLICY_003.bankTransferThresholdVnd;
  const tier =
    FINANCE_POLICY_003.approvalTiers.find((t) => grandTotalVnd < t.maxExclusiveVnd) ??
    FINANCE_POLICY_003.approvalTiers[FINANCE_POLICY_003.approvalTiers.length - 1]!;

  const advancedAmountVnd = Math.max(0, Math.round(Number(input.advancedAmountVnd) || 0));
  const settlementDeltaVnd = grandTotalVnd - advancedAmountVnd;

  const warnings: string[] = [];
  if (!overnightEligible && days > 0) {
    warnings.push("Chuyến đi không qua đêm (0 đêm): theo Quy chế 003/TCKT không tính phụ cấp công tác phí.");
  }
  if (lodgingExceededByPerNightVnd > 0 && nights > 0) {
    warnings.push(
      `Chi phí lưu trú nhập (${formatVndCurrency(actualPerNight)}/đêm) vượt trần ${formatVndCurrency(lodgingCapPerNightVnd)}/đêm — đã tự áp trần định mức (${input.hasLodgingInvoice ? `có hóa đơn · ${rank.label}` : "không hóa đơn"}).`,
    );
  }
  if (requiresBankTransfer) {
    warnings.push(
      "Tổng chi phí >= 5.000.000 VNĐ: BẮT BUỘC thanh toán chuyển khoản không dùng tiền mặt theo HPT-TCKT-QTTT001.",
    );
  }
  if (days > 15) {
    warnings.push("Chuyến công tác > 15 ngày: phải lập hồ sơ thanh toán theo từng giai đoạn.");
  }
  if (input.tripType === "with_expert") {
    warnings.push(
      `Đi cùng chuyên gia (Điều 9 mục 2 ${FINANCE_POLICY_003.code}): phụ cấp ${formatVndCurrency(FINANCE_POLICY_003.perDiemWithExpertVnd)}/ngày; ăn uống tối đa ${formatVndCurrency(FINANCE_POLICY_003.mealCapWithExpertVnd)}/ngày (gồm VAT).`,
    );
  }

  return {
    overnightEligible,
    perDiemUnitLabel,
    perDiemTotalVnd,
    perDiemTotalUsd,
    lodgingCapPerNightVnd,
    lodgingApprovedPerNightVnd,
    lodgingExceededByPerNightVnd,
    lodgingTotalApprovedVnd,
    transportVnd,
    otherExpenseVnd,
    grandTotalVnd,
    requiresBankTransfer,
    approvalAuthority: tier.label,
    approvalRangeLabel: tier.rangeLabel,
    advancedAmountVnd,
    settlementDeltaVnd,
    warnings,
  };
}

/** Pure helper: Đếm ngược hạn 30 ngày hoàn ứng theo HPT-TCKT-QTTT001. */
export function computeAdvanceCountdown(
  advanceDate: string,
  now: Date = new Date(),
): {
  elapsedDays: number;
  remainingDays: number;
  dueDateVn: string;
  severity: "ok" | "warning" | "overdue";
} {
  const { yyyy, mm, dd } = parseDateParts(advanceDate);
  const start = new Date(yyyy, mm - 1, dd);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const elapsedDays = Math.max(0, Math.floor((today.getTime() - start.getTime()) / 86_400_000));
  const remainingDays = 30 - elapsedDays;
  const due = new Date(start.getTime() + 30 * 86_400_000);
  const severity = remainingDays < 0 ? "overdue" : remainingDays <= 7 ? "warning" : "ok";
  return {
    elapsedDays,
    remainingDays,
    dueDateVn: formatVnDate(due),
    severity,
  };
}

/** Pure helper: Format chuỗi báo cáo kỹ thuật chuẩn Hợp Phát để dán ngay vào Base.vn Workflow. */
/**
 * "Hạng mục đã thực hiện" từ biên bản đang soạn ở /reports: nhãn mẫu giữ nguyên văn, chỉ trường đã nhập.
 * Trường đã đưa sang dòng riêng (áp suất khí, điện áp) bỏ qua qua `excludeIds`. Biên bản trống ⇒ "".
 */
export function describeFieldReportWork(input: {
  title?: string;
  projectCode?: string;
  fields: readonly { id: string; label: string }[];
  values: Readonly<Record<string, string>>;
  excludeIds?: readonly string[];
}): string {
  const items = input.fields
    .filter((f) => !input.excludeIds?.includes(f.id))
    .map((f) => [f.label, input.values[f.id]?.trim()] as const)
    .filter(([, v]) => Boolean(v))
    .map(([label, v]) => `${label}: ${v}`);
  const project = input.projectCode?.trim() ? `Mã dự án: ${input.projectCode.trim()}` : "";
  if (items.length === 0 && !project) return "";
  return [input.title?.trim(), project, ...items].filter(Boolean).join(" · ");
}

export function formatBaseTechnicalReport(
  workflowKey: BaseWorkflowKey,
  data?: BasePrefillReportData,
): string {
  if (data?.rawText && data.rawText.trim()) {
    return data.rawText.trim();
  }
  const portal = BASE_PORTAL_MAP[workflowKey];
  if (workflowKey === "cham_cong") {
    const loc = data?.locationNote?.trim() || data?.customerName?.trim() || "";
    return loc ? `Làm việc ngoài văn phòng — ${loc}` : "Làm việc ngoài văn phòng";
  }
  const lines: string[] = [`[${portal.label.toUpperCase()} — HỢP PHÁT]`];
  if (data?.customerName?.trim()) lines.push(`• Khách hàng / Nhà máy: ${data.customerName.trim()}`);
  if (data?.modelCode?.trim() || data?.serial?.trim()) {
    const machineStr = [data.modelCode?.trim(), data.serial?.trim() ? `Serial: ${data.serial.trim()}` : ""]
      .filter(Boolean)
      .join(" · ");
    lines.push(`• Thiết bị: ${machineStr}`);
  }
  if (data?.airPressureMpa?.trim() || data?.voltage?.trim()) {
    const envStr = [
      data.airPressureMpa?.trim() ? `Áp suất khí: ${data.airPressureMpa.trim().replace(/\s*MPa\s*$/i, "")} MPa` : "",
      data.voltage?.trim() ? `Điện áp: ${data.voltage.trim()}` : "",
    ]
      .filter(Boolean)
      .join(" | ");
    lines.push(`• Điều kiện vận hành: ${envStr}`);
  }
  if (data?.issueSummary?.trim()) lines.push(`• Hiện trạng / Lỗi: ${data.issueSummary.trim()}`);
  if (data?.workDone?.trim()) lines.push(`• Hạng mục đã thực hiện: ${data.workDone.trim()}`);
  if (data?.sparePartsUsed?.trim()) lines.push(`• Linh kiện / Vật tư sử dụng: ${data.sparePartsUsed.trim()}`);
  if (data?.technicianName?.trim()) lines.push(`• Kỹ sư thực hiện: ${data.technicianName.trim()}`);
  lines.push(`• Ngày báo cáo: ${formatVnDate(new Date())}`);
  return lines.join("\n");
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (Capacitor.isNativePlatform()) {
      await Clipboard.write({ string: text });
      return true;
    }
  } catch {
    // fallback xuống Web Clipboard API
  }
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback textarea
    }
  }
  if (typeof document !== "undefined") {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

/** Đọc tùy chọn ưu tiên mở ứng dụng Base 2.0 (vn.base.next) trên Android APK (mặc định: true). */
export async function readPreferBaseNativeApp(): Promise<boolean> {
  if (typeof indexedDB === "undefined") return true;
  try {
    const row = await getDb().settings.get(SETTING_KEYS.preferBaseNativeApp);
    return typeof row?.value === "boolean" ? row.value : true;
  } catch {
    return true;
  }
}

export async function openExternalBaseUrl(
  url: string,
  options?: { forceWeb?: boolean },
): Promise<"native-app" | "browser"> {
  if (typeof window === "undefined") return "browser";
  try {
    if (Capacitor.isNativePlatform()) {
      const preferNative = !options?.forceWeb && (await readPreferBaseNativeApp());
      if (preferNative) {
        try {
          const check = await AppLauncher.canOpenUrl({ url: BASE_ANDROID_PACKAGE });
          if (check?.value) {
            await AppLauncher.openUrl({ url: BASE_ANDROID_PACKAGE });
            return "native-app";
          }
        } catch {
          // fallback xuống Browser.open nếu AppLauncher lỗi hoặc máy chưa cài Base 2.0
        }
      }
      await Browser.open({ url, presentationStyle: "popover" });
      return "browser";
    }
  } catch {
    // fallback window.open
  }
  window.open(url, "_blank", "noopener,noreferrer");
  return "browser";
}

async function recordBaseCopyHistory(entry: Omit<BaseCopyHistoryRecord, "id" | "createdAt">): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = getDb();
    await db.baseCopyHistory.put({
      id: newId(),
      ...entry,
      createdAt: nowIso(),
    });
    const all = await db.baseCopyHistory.orderBy("createdAt").reverse().toArray();
    if (all.length > 30) {
      await db.baseCopyHistory.bulkDelete(all.slice(30).map((r) => r.id));
    }
  } catch {
    // không chặn thao tác mở Base nếu IndexedDB tạm lỗi
  }
}

/** Tiền tố URL Base Workflow người dùng cài ở Cài đặt thiết bị ("" nếu chưa cài hoặc IndexedDB lỗi). */
export async function readWorkflowPrefix(): Promise<string> {
  if (typeof indexedDB === "undefined") return "";
  try {
    const row = await getDb().settings.get(SETTING_KEYS.baseWorkflowUrlPrefix);
    return typeof row?.value === "string" ? row.value.trim() : "";
  } catch {
    return "";
  }
}

/**
 * Helper chính: Format báo cáo / tiêu đề / ghi chú chuẩn Hợp Phát → Copy Clipboard (Capacitor/Web)
 * → Lưu vào lịch sử Gần đây → Hiện Toast → Trên Android APK ưu tiên mở thẳng app Base 2.0 (`vn.base.next`),
 * fallback mở trình duyệt `Browser.open({ url })` nếu chưa cài hoặc bật `forceWeb`.
 */
export async function openBaseWorkflowWithPrefill(
  workflowKey: BaseWorkflowKey,
  prefillData?: BasePrefillReportData,
  options?: OpenBaseWorkflowOptions,
): Promise<OpenBaseWorkflowResult> {
  const portal = BASE_PORTAL_MAP[workflowKey];
  const url = resolveBasePortalUrl(portal, options?.workflowPrefix ?? (await readWorkflowPrefix()));
  const copiedText = formatBaseTechnicalReport(workflowKey, prefillData);
  const copied = await copyTextToClipboard(copiedText);

  if (!options?.skipHistory) {
    await recordBaseCopyHistory({
      workflowKey,
      workflowLabel: portal.label,
      url,
      content: copiedText,
      contextSource: options?.contextSource,
    });
    if (workflowKey === "cham_cong" && typeof indexedDB !== "undefined") {
      try {
        await setSetting(getDb(), SETTING_KEYS.lastBaseCheckinAt, nowIso());
      } catch {
        // ignore IndexedDB error
      }
    }
  }

  let openedTarget: "native-app" | "browser" | "skipped" = "skipped";
  if (!options?.skipOpenBrowser) {
    openedTarget = await openExternalBaseUrl(url, { forceWeb: options?.forceWeb });
  }

  const toastMessage =
    openedTarget === "native-app" ? BASE_COPY_NATIVE_TOAST_MESSAGE : BASE_COPY_TOAST_MESSAGE;
  options?.onToast?.(toastMessage);

  return {
    ok: true,
    workflowKey,
    url,
    copied,
    copiedText,
    toastMessage,
    openedTarget,
  };
}

/**
 * Helper 1 chạm Check-in ngoài văn phòng: tự copy `"Làm việc ngoài văn phòng"` (+ ghi chú địa điểm nếu có)
 * rồi mở thẳng app Base 2.0 (`vn.base.next`) trên Android hoặc fallback URL chấm công trên trình duyệt.
 */
export async function openBaseOutsideCheckin(
  locationNote = "",
  options?: OpenBaseWorkflowOptions,
): Promise<OpenBaseWorkflowResult> {
  return openBaseWorkflowWithPrefill(
    "cham_cong",
    { locationNote },
    {
      contextSource: "dashboard-checkin",
      ...options,
    },
  );
}

export function loadLocalEmployeeProfile(): BaseEmployeeProfile {
  const fallback: BaseEmployeeProfile = {
    fullName: DEFAULT_TECHNICIAN_NAME,
    department: "Phòng Kỹ thuật",
    employeeCode: "",
    rankId: "nhan_vien",
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(BASE_PROFILE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BaseEmployeeProfile>;
    return {
      fullName: resolveTechnicianName(parsed.fullName),
      department: typeof parsed.department === "string" && parsed.department.trim() ? parsed.department.trim() : fallback.department,
      employeeCode: typeof parsed.employeeCode === "string" ? parsed.employeeCode.trim() : "",
      rankId:
        parsed.rankId === "truong_nhom" || parsed.rankId === "pho_phong" || parsed.rankId === "truong_phong"
          ? parsed.rankId
          : "nhan_vien",
    };
  } catch {
    return fallback;
  }
}

export async function saveEmployeeProfile(profile: BaseEmployeeProfile): Promise<BaseEmployeeProfile> {
  const cleaned: BaseEmployeeProfile = {
    fullName: resolveTechnicianName(profile.fullName),
    department: profile.department.trim() || "Phòng Kỹ thuật",
    employeeCode: profile.employeeCode.trim().toUpperCase(),
    rankId: profile.rankId,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BASE_PROFILE_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // ignore quota error
    }
  }
  if (typeof indexedDB !== "undefined") {
    try {
      const db = getDb();
      await Promise.all([
        setSetting(db, SETTING_KEYS.technicianName, cleaned.fullName),
        setSetting(db, SETTING_KEYS.employeeDepartment, cleaned.department),
        setSetting(db, SETTING_KEYS.employeeCode, cleaned.employeeCode),
        setSetting(db, SETTING_KEYS.employeeJobLevel, cleaned.rankId),
      ]);
    } catch {
      // ignore IndexedDB error
    }
  }
  return cleaned;
}

export function loadCachedMorningBriefingSync(): MorningBriefingRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MORNING_BRIEFING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MorningBriefingRecord>;
    if (typeof parsed.fullText !== "string" || !parsed.fullText.trim()) return null;
    return {
      id: typeof parsed.id === "string" ? parsed.id : `briefing-${parsed.date || "latest"}`,
      date: typeof parsed.date === "string" ? parsed.date : formatVnDate(new Date()),
      summary: typeof parsed.summary === "string" ? parsed.summary : "",
      fullText: parsed.fullText,
      counts: {
        p0: Number(parsed.counts?.p0) || 0,
        p1: Number(parsed.counts?.p1) || 0,
        p2: Number(parsed.counts?.p2) || 0,
        emails: Number(parsed.counts?.emails) || 0,
      },
      source: typeof parsed.source === "string" ? parsed.source : "n8n-webhook",
      receivedAt: typeof parsed.receivedAt === "string" ? parsed.receivedAt : nowIso(),
    };
  } catch {
    return null;
  }
}

export async function saveMorningBriefingOffline(briefing: MorningBriefingRecord): Promise<MorningBriefingRecord> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MORNING_BRIEFING_STORAGE_KEY, JSON.stringify(briefing));
    } catch {
      // ignore
    }
  }
  if (typeof indexedDB !== "undefined") {
    try {
      await getDb().morningBriefings.put(briefing);
    } catch {
      // ignore
    }
  }
  return briefing;
}

export async function fetchLatestMorningBriefing(): Promise<{
  briefing: MorningBriefingRecord | null;
  fromNetwork: boolean;
  error?: string;
}> {
  let baseUrl = "";
  if (typeof indexedDB !== "undefined") {
    try {
      const row = await getDb().settings.get(SETTING_KEYS.apiBaseUrl);
      if (typeof row?.value === "string") baseUrl = row.value.trim().replace(/\/+$/, "");
    } catch {
      // ignore
    }
  }

  const isStaticTarget =
    process.env.NEXT_PUBLIC_BUILD_TARGET === "capacitor" || process.env.NEXT_PUBLIC_BUILD_TARGET === "pages";
  const endpoint = baseUrl ? `${baseUrl}/api/webhooks/morning-briefing` : isStaticTarget ? "" : "/api/webhooks/morning-briefing";

  if (endpoint && typeof navigator !== "undefined" && navigator.onLine) {
    try {
      const res = await fetch(endpoint, { method: "GET", headers: { Accept: "application/json" } });
      if (res.ok) {
        const ct = res.headers.get("content-type") || "";
        if (ct.includes("application/json")) {
          const json = (await res.json()) as { ok?: boolean; briefing?: MorningBriefingRecord | null };
          if (json.briefing && json.briefing.fullText) {
            const saved = await saveMorningBriefingOffline(json.briefing);
            return { briefing: saved, fromNetwork: true };
          }
        }
      }
    } catch (err) {
      const cached = loadCachedMorningBriefingSync();
      return {
        briefing: cached,
        fromNetwork: false,
        error: err instanceof Error ? err.message : "Không kết nối được máy chủ bản tin sáng",
      };
    }
  }

  // Fallback offline: Dexie -> localStorage
  if (typeof indexedDB !== "undefined") {
    try {
      const latest = await getDb().morningBriefings.orderBy("receivedAt").reverse().first();
      if (latest) return { briefing: latest, fromNetwork: false };
    } catch {
      // ignore
    }
  }
  return { briefing: loadCachedMorningBriefingSync(), fromNetwork: false };
}
