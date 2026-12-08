/**
 * Nhắc việc trên máy — HÀM THUẦN (không Dexie, không Capacitor) để test được.
 *
 * Lập danh sách thông báo cục bộ cho N ngày tới từ:
 *  - Tạm ứng đang mở (`baseAdvanceTracking`): hạn hoàn ứng 30 ngày.
 *  - Chốt HSTT 12h00 Thứ 5 (lịch tuần Phòng TCKT trong `src/data/base-policies.ts`).
 *  - Check-in / check-out Base HRM (chậm nhất 08:00, sớm nhất 17:00 — `base-policies.ts`).
 *  - Lịch bảo dưỡng do kỹ sư tự nhập (`maintenanceReminders`) — app KHÔNG tự suy chu kỳ bảo dưỡng.
 *
 * Mọi mốc giờ dùng giờ máy (Asia/Ho_Chi_Minh trên điện thoại kỹ sư).
 */
import type {
  BaseAdvanceRecord,
  ClockTime,
  MaintenanceReminder,
  PlannedNotification,
  ReminderKind,
  ReminderSettings,
} from "@/types/contracts";

/** Số ngày hoàn ứng — trùng `computeAdvanceCountdown` trong base-integration.ts */
export const ADVANCE_SETTLE_DAYS = 30;
/** Mốc nhắc trước hạn hoàn ứng (ngày) */
export const ADVANCE_LEAD_DAYS: readonly number[] = [7, 3, 0];
export const DEFAULT_HORIZON_DAYS = 14;
/** Android giới hạn số báo thức; giữ an toàn dưới 64 (giới hạn iOS) */
export const MAX_PLANNED = 60;
/** Thứ 5 (Date.getDay) */
export const HSTT_WEEKDAY = 4;

export const WEEKDAY_LABELS: readonly string[] = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: true,
  advance: true,
  advanceTime: "09:00",
  hstt: true,
  hsttTime: "09:00",
  checkIn: true,
  checkInTime: "07:45",
  checkOut: true,
  checkOutTime: "17:00",
  workdays: [1, 2, 3, 4, 5, 6],
  maintenance: true,
  maintenanceTime: "08:00",
  maintenanceLeadDays: 3,
};

export const REMINDER_ROUTES: Record<ReminderKind, string> = {
  advance: "/base-docs?tab=tracking",
  hstt: "/base-docs?tab=hstt",
  checkin: "/base-docs?tab=hrm",
  checkout: "/base-docs?tab=hrm",
  maintenance: "/cai-dat#nhac-viec",
};

export const REMINDER_KIND_LABELS: Record<ReminderKind, string> = {
  advance: "Hoàn ứng",
  hstt: "Chốt HSTT",
  checkin: "Check-in",
  checkout: "Check-out",
  maintenance: "Bảo dưỡng",
};

// ---------------------------------------------------------------------------
// Tiện ích ngày giờ (giờ máy)
// ---------------------------------------------------------------------------

const CLOCK_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidClock(value: unknown): value is ClockTime {
  return typeof value === "string" && CLOCK_RE.test(value);
}

function parseClock(value: ClockTime, fallback: ClockTime): { h: number; m: number } {
  const m = CLOCK_RE.exec(value) ?? CLOCK_RE.exec(fallback) ?? ["", "09", "00"];
  return { h: Number(m[1]), m: Number(m[2]) };
}

/** "yyyy-mm-dd" → Date 00:00 giờ máy; sai định dạng ⇒ null */
export function parseLocalDate(value: string | undefined | null): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) || d.getDate() !== Number(m[3]) ? null : d;
}

export function toLocalDateString(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function formatVn(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
}

/** Cộng tháng, kẹp về ngày cuối tháng (31/01 + 1 tháng = 28/02 hoặc 29/02) */
export function addMonths(d: Date, n: number): Date {
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), lastDay));
}

function atClock(day: Date, clock: ClockTime, fallback: ClockTime): Date {
  const { h, m } = parseClock(clock, fallback);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
}

/** FNV-1a 32-bit → số nguyên dương 31-bit, khác 0 (Android dùng int làm id thông báo) */
export function notificationIdFor(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 1) || 1;
}

/** Hạn hoàn ứng = ngày tạm ứng + 30 ngày (00:00 giờ máy) */
export function advanceDueDate(advanceDate: string): Date | null {
  const start = parseLocalDate(advanceDate);
  return start ? addDays(start, ADVANCE_SETTLE_DAYS) : null;
}

/** Ghép thiết lập đã lưu với mặc định; bỏ giá trị hỏng */
export function normalizeReminderSettings(raw: unknown): ReminderSettings {
  const src = (raw && typeof raw === "object" ? raw : {}) as Partial<ReminderSettings>;
  const d = DEFAULT_REMINDER_SETTINGS;
  const bool = (v: unknown, f: boolean) => (typeof v === "boolean" ? v : f);
  const clock = (v: unknown, f: ClockTime) => (isValidClock(v) ? v : f);
  const workdays = Array.isArray(src.workdays)
    ? [...new Set(src.workdays.filter((n): n is number => Number.isInteger(n) && n >= 0 && n <= 6))].sort()
    : [...d.workdays];
  const lead = Number(src.maintenanceLeadDays);
  return {
    enabled: bool(src.enabled, d.enabled),
    advance: bool(src.advance, d.advance),
    advanceTime: clock(src.advanceTime, d.advanceTime),
    hstt: bool(src.hstt, d.hstt),
    hsttTime: clock(src.hsttTime, d.hsttTime),
    checkIn: bool(src.checkIn, d.checkIn),
    checkInTime: clock(src.checkInTime, d.checkInTime),
    checkOut: bool(src.checkOut, d.checkOut),
    checkOutTime: clock(src.checkOutTime, d.checkOutTime),
    workdays,
    maintenance: bool(src.maintenance, d.maintenance),
    maintenanceTime: clock(src.maintenanceTime, d.maintenanceTime),
    maintenanceLeadDays: Number.isInteger(lead) && lead >= 0 && lead <= 60 ? lead : d.maintenanceLeadDays,
  };
}

// ---------------------------------------------------------------------------
// Lập lịch
// ---------------------------------------------------------------------------

export interface PlanRemindersInput {
  now: Date;
  settings: ReminderSettings;
  advances?: readonly BaseAdvanceRecord[];
  maintenance?: readonly MaintenanceReminder[];
  horizonDays?: number;
  limit?: number;
}

export function planReminders(input: PlanRemindersInput): PlannedNotification[] {
  const { now, settings } = input;
  if (!settings.enabled) return [];
  const horizonDays = input.horizonDays ?? DEFAULT_HORIZON_DAYS;
  const limit = input.limit ?? MAX_PLANNED;
  const today = startOfDay(now);
  const end = addDays(today, horizonDays + 1);
  const out = new Map<string, PlannedNotification>();

  const push = (kind: ReminderKind, key: string, at: Date, title: string, body: string) => {
    if (at.getTime() <= now.getTime() || at.getTime() >= end.getTime() || out.has(key)) return;
    out.set(key, {
      id: notificationIdFor(key),
      key,
      kind,
      title,
      body,
      at: at.toISOString(),
      route: REMINDER_ROUTES[kind],
    });
  };

  // 1) Hoàn ứng 30 ngày
  if (settings.advance) {
    for (const a of input.advances ?? []) {
      if (a.status !== "open") continue;
      const due = advanceDueDate(a.advanceDate);
      if (!due) continue;
      const label = a.documentCode?.trim() || a.purpose?.trim() || "Tạm ứng";
      const detail = [a.purpose?.trim(), a.customerOrDestination?.trim()].filter(Boolean).join(" — ");
      for (const lead of ADVANCE_LEAD_DAYS) {
        const day = addDays(due, -lead);
        const title = lead === 0 ? `Hôm nay đến hạn hoàn ứng: ${label}` : `Còn ${lead} ngày đến hạn hoàn ứng: ${label}`;
        push("advance", `advance:${a.id}:${toLocalDateString(day)}`, atClock(day, settings.advanceTime, "09:00"), title,
          `${detail ? `${detail}. ` : ""}Hạn ${formatVn(due)} (tạm ứng ${formatVn(addDays(due, -ADVANCE_SETTLE_DAYS))} + ${ADVANCE_SETTLE_DAYS} ngày).`);
      }
      // Quá hạn: nhắc mỗi ngày trong cửa sổ lập lịch đến khi bấm "Đã hoàn ứng"
      for (let i = 0; i <= horizonDays; i++) {
        const day = addDays(today, i);
        if (day.getTime() <= due.getTime()) continue;
        const late = Math.round((day.getTime() - due.getTime()) / 86_400_000);
        push("advance", `advance:${a.id}:${toLocalDateString(day)}`, atClock(day, settings.advanceTime, "09:00"),
          `QUÁ HẠN ${late} ngày hoàn ứng: ${label}`,
          `${detail ? `${detail}. ` : ""}Hạn đã qua ${formatVn(due)}. Hoàn ứng xong hãy đánh dấu "Đã hoàn ứng".`);
      }
    }
  }

  for (let i = 0; i <= horizonDays; i++) {
    const day = addDays(today, i);
    const dateKey = toLocalDateString(day);
    const wd = day.getDay();

    // 2) Chốt HSTT 12h00 Thứ 5
    if (settings.hstt && wd === HSTT_WEEKDAY) {
      push("hstt", `hstt:${dateKey}`, atClock(day, settings.hsttTime, "09:00"), "Chốt HSTT trước 12h00 hôm nay (Thứ 5)",
        "Nộp hồ sơ thanh toán để Phòng TCKT duyệt, giải ngân Thứ 3 tuần kế tiếp.");
    }

    // 3) Check-in / check-out Base HRM
    if (settings.workdays.includes(wd)) {
      if (settings.checkIn) {
        push("checkin", `checkin:${dateKey}`, atClock(day, settings.checkInTime, "07:45"), "Check-in Base HRM",
          "Check-in chậm nhất 08:00 — đi công tác check-in tại từng địa điểm.");
      }
      if (settings.checkOut) {
        push("checkout", `checkout:${dateKey}`, atClock(day, settings.checkOutTime, "17:00"), "Check-out Base HRM",
          "Check-out sớm nhất 17:00 — đi công tác check-out tại từng địa điểm.");
      }
    }
  }

  // 4) Bảo dưỡng theo lịch kỹ sư tự nhập
  if (settings.maintenance) {
    for (const r of input.maintenance ?? []) {
      if (r.status !== "active") continue;
      const due = parseLocalDate(r.dueDate);
      if (!due) continue;
      const who = [r.machineLabel?.trim(), r.customerName?.trim()].filter(Boolean).join(" — ") || "Máy khách hàng";
      const body = `Hạn ${formatVn(due)}${r.note?.trim() ? `. ${r.note.trim()}` : ""}`;
      const lead = settings.maintenanceLeadDays;
      if (lead > 0) {
        const day = addDays(due, -lead);
        push("maintenance", `maint:${r.id}:${r.dueDate}:lead`, atClock(day, settings.maintenanceTime, "08:00"),
          `Còn ${lead} ngày đến lịch bảo dưỡng: ${who}`, body);
      }
      push("maintenance", `maint:${r.id}:${r.dueDate}:due`, atClock(due, settings.maintenanceTime, "08:00"),
        `Hôm nay bảo dưỡng: ${who}`, body);
      if (due.getTime() < today.getTime()) {
        // Quá hạn: nhắc 1 lần vào mốc giờ kế tiếp
        const next = atClock(today, settings.maintenanceTime, "08:00");
        const at = next.getTime() > now.getTime() ? next : addDays(next, 1);
        push("maintenance", `maint:${r.id}:${r.dueDate}:late:${toLocalDateString(at)}`, at,
          `QUÁ HẠN bảo dưỡng: ${who}`, `${body}. Làm xong hãy bấm "Đã làm".`);
      }
    }
  }

  return [...out.values()].sort((a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key)).slice(0, limit);
}

/**
 * Alias tiện dụng cho chuông thông báo đầu trang: mặc định lấy các đầu việc sắp đến hạn trong 3 ngày tới.
 */
export function buildPlannedNotifications(input: PlanRemindersInput): PlannedNotification[] {
  return planReminders({
    ...input,
    horizonDays: input.horizonDays ?? 3,
  });
}

/** Chữ ký kế hoạch để bỏ qua lập lịch lại khi không có gì đổi */
export function planSignature(plan: readonly PlannedNotification[]): string {
  return plan.map((p) => `${p.id}@${p.at}#${p.title}`).join("|");
}

/**
 * Bấm "Đã làm" một lịch bảo dưỡng.
 * Có `repeatMonths` ⇒ hạn kế tiếp = NGÀY LÀM THỰC TẾ + N tháng (theo lần làm gần nhất, không theo hạn cũ).
 * Không lặp ⇒ chuyển `done`.
 */
export function completeMaintenance(r: MaintenanceReminder, now: Date): MaintenanceReminder {
  const doneAt = now.toISOString();
  const months = r.repeatMonths ?? 0;
  if (Number.isInteger(months) && months > 0) {
    return { ...r, dueDate: toLocalDateString(addMonths(startOfDay(now), months)), status: "active", lastDoneAt: doneAt, updatedAt: doneAt };
  }
  return { ...r, status: "done", lastDoneAt: doneAt, updatedAt: doneAt };
}
