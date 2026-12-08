import { describe, expect, it } from "vitest";
import type { BaseAdvanceRecord, MaintenanceReminder } from "@/types/contracts";
import {
  DEFAULT_REMINDER_SETTINGS,
  MAX_PLANNED,
  addMonths,
  advanceDueDate,
  completeMaintenance,
  normalizeReminderSettings,
  notificationIdFor,
  planReminders,
  planSignature,
  toLocalDateString,
} from "../reminders";

const OFF = {
  ...DEFAULT_REMINDER_SETTINGS,
  advance: false,
  hstt: false,
  checkIn: false,
  checkOut: false,
  maintenance: false,
};

function advance(partial: Partial<BaseAdvanceRecord>): BaseAdvanceRecord {
  return {
    id: "a1",
    documentCode: "TU-001",
    purpose: "Công tác Tây Ninh",
    customerOrDestination: "KCN Phước Đông",
    amountVnd: 5_000_000,
    advanceDate: "2026-12-01",
    status: "open",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...partial,
  };
}

function maint(partial: Partial<MaintenanceReminder>): MaintenanceReminder {
  return {
    id: "m1",
    customerName: "Công ty A",
    machineLabel: "Máy nén khí #1",
    dueDate: "2026-12-12",
    status: "active",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...partial,
  };
}

const local = (iso: string) => {
  const d = new Date(iso);
  return `${toLocalDateString(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

describe("reminders — tiện ích", () => {
  it("id thông báo tất định, dương, trong int 31-bit", () => {
    const a = notificationIdFor("hstt:2026-12-10");
    expect(a).toBe(notificationIdFor("hstt:2026-12-10"));
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThanOrEqual(0x7fffffff);
    expect(a).not.toBe(notificationIdFor("hstt:2026-12-17"));
  });

  it("hạn hoàn ứng = ngày tạm ứng + 30 ngày", () => {
    expect(toLocalDateString(advanceDueDate("2026-12-01")!)).toBe("2026-12-31");
    expect(toLocalDateString(advanceDueDate("2027-02-01")!)).toBe("2027-03-03");
    expect(advanceDueDate("01/12/2026")).toBeNull();
  });

  it("cộng tháng kẹp ngày cuối tháng", () => {
    expect(toLocalDateString(addMonths(new Date(2027, 0, 31), 1))).toBe("2027-02-28");
    expect(toLocalDateString(addMonths(new Date(2028, 0, 31), 1))).toBe("2028-02-29");
    expect(toLocalDateString(addMonths(new Date(2026, 11, 15), 6))).toBe("2027-06-15");
  });

  it("chuẩn hoá thiết lập: bỏ giờ sai, ngày ngoài 0–6, giữ mặc định", () => {
    const s = normalizeReminderSettings({ checkInTime: "7:45", hsttTime: "10:30", workdays: [1, 1, 9, 3], maintenanceLeadDays: -2 });
    expect(s.checkInTime).toBe(DEFAULT_REMINDER_SETTINGS.checkInTime);
    expect(s.hsttTime).toBe("10:30");
    expect(s.workdays).toEqual([1, 3]);
    expect(s.maintenanceLeadDays).toBe(DEFAULT_REMINDER_SETTINGS.maintenanceLeadDays);
    expect(normalizeReminderSettings(null)).toEqual(DEFAULT_REMINDER_SETTINGS);
  });
});

describe("planReminders", () => {
  // Thứ Ba 08/12/2026 10:00 giờ máy
  const now = new Date(2026, 11, 8, 10, 0);

  it("tắt công tắc tổng ⇒ không lập gì", () => {
    expect(planReminders({ now, settings: { ...DEFAULT_REMINDER_SETTINGS, enabled: false }, advances: [advance({})] })).toEqual([]);
  });

  it("HSTT: mỗi Thứ 5 lúc giờ đã chọn, mở tab HSTT", () => {
    const plan = planReminders({ now, settings: { ...OFF, hstt: true }, horizonDays: 14 });
    expect(plan.map((p) => local(p.at))).toEqual(["2026-12-10 09:00", "2026-12-17 09:00"]);
    expect(plan[0].route).toBe("/base-docs?tab=hstt");
    expect(plan[0].title).toContain("12h00");
  });

  it("check-in/out: chỉ ngày làm việc, bỏ mốc đã qua hôm nay", () => {
    const plan = planReminders({ now, settings: { ...OFF, checkIn: true, checkOut: true, workdays: [2, 3] }, horizonDays: 2 });
    // 08/12 (T3): check-in 07:45 đã qua, còn check-out 17:00; 09/12 (T4): cả hai; 10/12 (T5) không phải ngày làm
    expect(plan.map((p) => `${p.kind} ${local(p.at)}`)).toEqual([
      "checkout 2026-12-08 17:00",
      "checkin 2026-12-09 07:45",
      "checkout 2026-12-09 17:00",
    ]);
    expect(plan.every((p) => p.route === "/base-docs?tab=hrm")).toBe(true);
  });

  it("hoàn ứng: nhắc trước 7 ngày, 3 ngày và đúng hạn; bỏ bản đã hoàn ứng", () => {
    const plan = planReminders({
      now,
      settings: { ...OFF, advance: true },
      advances: [advance({ advanceDate: "2026-11-15" }), advance({ id: "a2", status: "settled" })],
      horizonDays: 14,
    });
    // hạn 15/12 ⇒ 08/12 09:00 đã qua (now 10:00), 12/12, 15/12, rồi quá hạn 16/12…22/12
    expect(plan[0].title).toContain("Còn 3 ngày");
    expect(local(plan[0].at)).toBe("2026-12-12 09:00");
    expect(plan[1].title).toContain("Hôm nay đến hạn");
    expect(local(plan[1].at)).toBe("2026-12-15 09:00");
    expect(plan[2].title).toContain("QUÁ HẠN 1 ngày");
    expect(plan.filter((p) => p.title.startsWith("QUÁ HẠN"))).toHaveLength(7);
    expect(plan.every((p) => p.body.includes("15/12/2026"))).toBe(true);
    expect(plan.some((p) => p.key.includes("a2"))).toBe(false);
  });

  it("bảo dưỡng: nhắc trước N ngày và đúng ngày; quá hạn nhắc 1 lần; bỏ bản đã xong", () => {
    const plan = planReminders({
      now,
      settings: { ...OFF, maintenance: true, maintenanceLeadDays: 3 },
      maintenance: [maint({}), maint({ id: "m2", dueDate: "2026-12-01" }), maint({ id: "m3", status: "done" })],
    });
    expect(plan.map((p) => `${p.key.split(":")[1]} ${local(p.at)}`)).toEqual([
      "m1 2026-12-09 08:00",
      "m2 2026-12-09 08:00",
      "m1 2026-12-12 08:00",
    ]);
    expect(plan.find((p) => p.key.startsWith("maint:m2"))!.title).toContain("QUÁ HẠN");
    expect(plan[0].route).toBe("/cai-dat#nhac-viec");
  });

  it("sắp theo thời gian, giới hạn số lượng, chữ ký ổn định", () => {
    const input = { now, settings: DEFAULT_REMINDER_SETTINGS, advances: [advance({})], maintenance: [maint({})], horizonDays: 60 };
    const plan = planReminders(input);
    expect(plan).toHaveLength(MAX_PLANNED);
    expect([...plan].sort((a, b) => a.at.localeCompare(b.at))).toEqual(plan);
    expect(new Set(plan.map((p) => p.id)).size).toBe(plan.length);
    expect(planSignature(planReminders(input))).toBe(planSignature(plan));
  });
});

describe("completeMaintenance", () => {
  const now = new Date(2026, 11, 20, 15, 0);

  it("có lặp ⇒ hạn mới tính từ ngày làm thực tế + N tháng", () => {
    const next = completeMaintenance(maint({ repeatMonths: 3 }), now);
    expect(next.status).toBe("active");
    expect(next.dueDate).toBe("2027-03-20");
    expect(next.lastDoneAt).toBe(now.toISOString());
  });

  it("không lặp ⇒ chuyển đã xong", () => {
    const next = completeMaintenance(maint({ repeatMonths: null }), now);
    expect(next.status).toBe("done");
    expect(next.dueDate).toBe("2026-12-12");
  });
});
