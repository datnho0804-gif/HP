"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type { MaintenanceReminder, ReminderSettings } from "@/types/contracts";
import { SETTING_KEYS, getDb, newId, nowIso, setSetting } from "@/lib/db";
import {
  REMINDER_KIND_LABELS,
  WEEKDAY_LABELS,
  completeMaintenance,
  normalizeReminderSettings,
  planReminders,
  toLocalDateString,
} from "@/lib/reminders";
import {
  type NotifyPermission,
  checkExactAlarm,
  checkNotifyPermission,
  isNativeNotifySupported,
  openExactAlarmSetting,
  requestNotifyPermission,
  sendTestNotification,
  syncNativeReminders,
} from "@/lib/native-notifications";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";

const PERMISSION_TEXT: Record<NotifyPermission, string> = {
  granted: "Đã cho phép thông báo",
  denied: "Đã bị chặn — mở Cài đặt Android › Ứng dụng › Thông báo để bật lại",
  prompt: "Chưa cấp quyền thông báo",
  unsupported: "Chỉ chạy trong app Android (APK) có plugin thông báo",
};

function formatAt(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${WEEKDAY_LABELS[d.getDay()]} ${p(d.getDate())}/${p(d.getMonth() + 1)} · ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatDue(date: string): string {
  const [y, m, d] = date.split("-");
  return d && m && y ? `${d}/${m}/${y}` : date;
}

const EMPTY_FORM = { customerName: "", machineLabel: "", dueDate: "", repeatMonths: "", note: "" };

export function ReminderSettingsPanel() {
  const native = typeof window !== "undefined" && isNativeNotifySupported();
  const [permission, setPermission] = useState<NotifyPermission>("unsupported");
  const [exact, setExact] = useState<"granted" | "denied" | "unknown">("unknown");
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [pendingDelete, setPendingDelete] = useState<MaintenanceReminder | null>(null);

  const data = useLiveQuery(async () => {
    const db = getDb();
    const [row, advances, maintenance, passports] = await Promise.all([
      db.settings.get(SETTING_KEYS.notifySettings),
      db.baseAdvanceTracking.where("status").equals("open").toArray(),
      db.maintenanceReminders.orderBy("dueDate").toArray(),
      db.passports.toArray(),
    ]);
    return { settings: normalizeReminderSettings(row?.value), advances, maintenance, passports };
  }, []);

  useEffect(() => {
    void checkNotifyPermission().then(setPermission);
    void checkExactAlarm().then(setExact);
  }, []);

  const settings = data?.settings;
  const plan = useMemo(
    () =>
      data
        ? planReminders({
            now: new Date(),
            settings: data.settings,
            advances: data.advances,
            maintenance: data.maintenance.filter((m) => m.status === "active"),
          })
        : [],
    [data],
  );

  const customers = useMemo(
    () => [...new Set((data?.passports ?? []).map((p) => p.customerName).filter(Boolean))].sort(),
    [data?.passports],
  );
  const machines = useMemo(
    () => [...new Set((data?.passports ?? []).map((p) => [p.modelCode, p.serial].filter(Boolean).join(" · ")).filter(Boolean))].sort(),
    [data?.passports],
  );

  async function update(patch: Partial<ReminderSettings>) {
    if (!settings) return;
    await setSetting(getDb(), SETTING_KEYS.notifySettings, normalizeReminderSettings({ ...settings, ...patch }));
  }

  async function enable() {
    const p = await requestNotifyPermission();
    setPermission(p);
    setExact(await checkExactAlarm());
    if (p === "granted") {
      const n = await syncNativeReminders(plan);
      setMessage(`Đã bật — lập lịch ${n} thông báo trong 14 ngày tới.`);
    } else if (p === "denied") {
      setMessage("Android đang chặn thông báo của app. Mở Cài đặt › Ứng dụng › Hopphat TechOps › Thông báo để bật.");
    }
  }

  async function test() {
    const ok = await sendTestNotification();
    setMessage(ok ? "Đã gửi — thông báo thử hiện sau khoảng 5 giây." : "Chưa gửi được: cần cấp quyền thông báo trước.");
  }

  async function addMaintenance(e: React.FormEvent) {
    e.preventDefault();
    const months = form.repeatMonths.trim() === "" ? null : Number(form.repeatMonths);
    if (!form.machineLabel.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(form.dueDate)) {
      setMessage("Nhập tên máy và ngày đến hạn bảo dưỡng.");
      return;
    }
    if (months !== null && (!Number.isInteger(months) || months < 1 || months > 60)) {
      setMessage("Lặp lại: số tháng nguyên từ 1 đến 60, hoặc để trống nếu chỉ một lần.");
      return;
    }
    const rec: MaintenanceReminder = {
      id: newId(),
      customerName: form.customerName.trim(),
      machineLabel: form.machineLabel.trim(),
      dueDate: form.dueDate,
      repeatMonths: months,
      note: form.note.trim() || undefined,
      status: "active",
      updatedAt: nowIso(),
    };
    await getDb().maintenanceReminders.put(rec);
    setForm(EMPTY_FORM);
    setMessage(`Đã thêm lịch bảo dưỡng ${rec.machineLabel} — hạn ${formatDue(rec.dueDate)}.`);
  }

  async function markDone(r: MaintenanceReminder) {
    const next = completeMaintenance(r, new Date());
    await getDb().maintenanceReminders.put(next);
    setMessage(
      next.status === "active"
        ? `Đã ghi nhận. Hạn kế tiếp ${formatDue(next.dueDate)} (ngày làm hôm nay + ${r.repeatMonths} tháng).`
        : "Đã ghi nhận hoàn thành.",
    );
  }

  function remove(r: MaintenanceReminder) {
    setPendingDelete(r);
  }

  async function confirmRemove() {
    if (!pendingDelete) return;
    await getDb().maintenanceReminders.delete(pendingDelete.id);
    setPendingDelete(null);
  }

  const today = toLocalDateString(new Date());
  const active = (data?.maintenance ?? []).filter((m) => m.status === "active");
  const done = (data?.maintenance ?? []).filter((m) => m.status === "done");

  const kindRows: { key: "advance" | "hstt" | "checkIn" | "checkOut"; time: keyof ReminderSettings; label: string; hint: string }[] = [
    { key: "advance", time: "advanceTime", label: "Hạn hoàn ứng 30 ngày", hint: "Nhắc trước 7 ngày, 3 ngày, đúng hạn; quá hạn nhắc mỗi ngày" },
    { key: "hstt", time: "hsttTime", label: "Chốt HSTT 12h00 Thứ 5", hint: "Nhắc sáng Thứ 5 hằng tuần" },
    { key: "checkIn", time: "checkInTime", label: "Check-in Base HRM", hint: "Quy định: chậm nhất 08:00" },
    { key: "checkOut", time: "checkOutTime", label: "Check-out Base HRM", hint: "Quy định: sớm nhất 17:00" },
  ];

  return (
    <section id="nhac-viec" aria-labelledby="nhac-viec-heading" className="hp-panel scroll-mt-24 space-y-4 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="nhac-viec-heading" className="text-lg font-bold">
            Thông báo nhắc việc
          </h2>
          <p className="mt-1 text-xs text-[var(--hp-muted)]">
            Lập lịch ngay trên điện thoại — không cần mạng, không qua máy chủ. Báo cả khi app đang đóng.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {native && permission !== "granted" ? (
            <button type="button" id="btn-notify-enable" onClick={enable} className="hp-btn-primary min-h-[44px] px-4 text-sm">
              Bật thông báo
            </button>
          ) : null}
          {native && permission === "granted" ? (
            <button type="button" id="btn-notify-test" onClick={test} className="hp-btn-ghost min-h-[44px] px-4 text-sm">
              Gửi thử
            </button>
          ) : null}
        </div>
      </div>

      <div
        id="notify-permission-status"
        role="status"
        className={`rounded-xl border p-3 text-sm ${
          permission === "granted"
            ? "border-emerald-500/40 bg-emerald-500/10"
            : permission === "denied"
              ? "border-red-500/40 bg-red-500/10"
              : "border-amber-500/40 bg-amber-500/10"
        }`}
      >
        <div className="font-semibold">{PERMISSION_TEXT[permission]}</div>
        {!native ? (
          <p className="mt-1 text-xs text-[var(--hp-muted)]">
            Đang mở trên trình duyệt: thiết lập và lịch bảo dưỡng vẫn lưu trên máy này, nhưng chỉ app Android mới hiện thông báo.
          </p>
        ) : null}
        {native && permission === "granted" && exact === "denied" ? (
          <p className="mt-1 text-xs">
            Chưa bật &quot;Báo thức &amp; lời nhắc&quot; — Android có thể báo trễ vài phút.{" "}
            <button type="button" id="btn-notify-exact" onClick={openExactAlarmSetting} className="font-semibold underline">
              Mở cài đặt
            </button>
          </p>
        ) : null}
      </div>

      {message ? (
        <p id="notify-message" role="status" className="text-sm font-medium text-[var(--hp-blue)]">
          {message}
        </p>
      ) : null}

      {settings ? (
        <>
          <label className="hp-subpanel flex min-h-[44px] cursor-pointer items-center gap-2.5 p-3 text-sm font-semibold">
            <input
              id="toggle-notify-enabled"
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => void update({ enabled: e.target.checked })}
              className="h-[22px] w-[22px] shrink-0 accent-[#0056b3]"
            />
            <span>Bật nhắc việc trên máy này</span>
          </label>

          <fieldset disabled={!settings.enabled} className="space-y-2 disabled:opacity-60">
            {kindRows.map((row) => (
              <div key={row.key} className="hp-subpanel flex flex-wrap items-center justify-between gap-2 p-3">
                <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2.5 text-sm">
                  <input
                    id={`toggle-notify-${row.key}`}
                    type="checkbox"
                    checked={settings[row.key]}
                    onChange={(e) => void update({ [row.key]: e.target.checked })}
                    className="h-[22px] w-[22px] shrink-0 accent-[#0056b3]"
                  />
                  <span>
                    <span className="block font-semibold">{row.label}</span>
                    <span className="block text-xs text-[var(--hp-muted)]">{row.hint}</span>
                  </span>
                </label>
                <input
                  id={`time-notify-${row.key}`}
                  type="time"
                  aria-label={`Giờ nhắc ${row.label}`}
                  value={settings[row.time] as string}
                  onChange={(e) => e.target.value && void update({ [row.time]: e.target.value })}
                  className="hp-input hp-num w-[120px]"
                />
              </div>
            ))}

            <div className="hp-subpanel p-3">
              <div className="mb-2 text-xs font-semibold text-[var(--hp-muted)]">Ngày làm việc (nhắc check-in / check-out)</div>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((label, wd) => {
                  const on = settings.workdays.includes(wd);
                  return (
                    <button
                      key={label}
                      type="button"
                      id={`chip-workday-${wd}`}
                      aria-pressed={on}
                      onClick={() =>
                        void update({ workdays: on ? settings.workdays.filter((d) => d !== wd) : [...settings.workdays, wd] })
                      }
                      className="hp-chip min-h-[40px] min-w-[48px]"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hp-subpanel flex flex-wrap items-center justify-between gap-2 p-3">
              <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2.5 text-sm">
                <input
                  id="toggle-notify-maintenance"
                  type="checkbox"
                  checked={settings.maintenance}
                  onChange={(e) => void update({ maintenance: e.target.checked })}
                  className="h-[22px] w-[22px] shrink-0 accent-[#0056b3]"
                />
                <span>
                  <span className="block font-semibold">Bảo dưỡng máy theo lịch</span>
                  <span className="block text-xs text-[var(--hp-muted)]">Theo lịch bạn nhập bên dưới; nhắc trước và đúng ngày</span>
                </span>
              </label>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs">
                  Trước
                  <input
                    id="input-notify-maint-lead"
                    type="number"
                    min={0}
                    max={60}
                    value={settings.maintenanceLeadDays}
                    onChange={(e) => void update({ maintenanceLeadDays: Number(e.target.value) })}
                    className="hp-input hp-num w-[88px] text-center"
                  />
                  ngày
                </label>
                <input
                  id="time-notify-maintenance"
                  type="time"
                  aria-label="Giờ nhắc bảo dưỡng"
                  value={settings.maintenanceTime}
                  onChange={(e) => e.target.value && void update({ maintenanceTime: e.target.value })}
                  className="hp-input hp-num w-[120px]"
                />
              </div>
            </div>
          </fieldset>
        </>
      ) : null}

      {/* Lịch bảo dưỡng */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold">Lịch bảo dưỡng máy</h3>
        <p className="text-xs text-[var(--hp-muted)]">
          App không tự suy chu kỳ bảo dưỡng — nhập theo hợp đồng / sổ tay hãng. &quot;Đã làm&quot; với lịch lặp: hạn kế tiếp = ngày làm thực tế + số tháng.
        </p>
        <form id="form-maintenance" onSubmit={addMaintenance} className="hp-subpanel grid gap-2 p-3 sm:grid-cols-2">
          <input
            id="maint-machine"
            list="maint-machine-list"
            placeholder="Máy (model · số seri) *"
            value={form.machineLabel}
            onChange={(e) => setForm({ ...form, machineLabel: e.target.value })}
            className="hp-input"
          />
          <datalist id="maint-machine-list">
            {machines.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <input
            id="maint-customer"
            list="maint-customer-list"
            placeholder="Khách hàng"
            value={form.customerName}
            onChange={(e) => setForm({ ...form, customerName: e.target.value })}
            className="hp-input"
          />
          <datalist id="maint-customer-list">
            {customers.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <label className="text-xs text-[var(--hp-muted)]">
            Ngày đến hạn *
            <input
              id="maint-due"
              type="date"
              min={today}
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className="hp-input mt-1 w-full"
            />
          </label>
          <label className="text-xs text-[var(--hp-muted)]">
            Lặp lại sau (tháng) — trống = một lần
            <input
              id="maint-repeat"
              type="number"
              min={1}
              max={60}
              inputMode="numeric"
              value={form.repeatMonths}
              onChange={(e) => setForm({ ...form, repeatMonths: e.target.value })}
              className="hp-input hp-num mt-1 w-full"
            />
          </label>
          <input
            id="maint-note"
            placeholder="Ghi chú (vd. thay lọc dầu, lọc gió)"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            className="hp-input sm:col-span-2"
          />
          <button type="submit" id="btn-maint-add" className="hp-btn-primary min-h-[44px] px-4 text-sm sm:col-span-2">
            Thêm lịch bảo dưỡng
          </button>
        </form>

        {active.length === 0 ? (
          <p className="text-sm text-[var(--hp-muted)]">Chưa có lịch bảo dưỡng nào.</p>
        ) : (
          <ul id="maint-list" className="space-y-2">
            {active.map((r) => {
              const late = r.dueDate < today;
              return (
                <li key={r.id} className="hp-subpanel flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-semibold">{r.machineLabel}</div>
                    <div className="text-xs text-[var(--hp-muted)]">
                      {[r.customerName, r.repeatMonths ? `lặp ${r.repeatMonths} tháng` : "một lần", r.note].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`hp-num text-xs font-bold ${late ? "text-red-600 dark:text-red-400" : ""}`}>
                      {late ? "Quá hạn " : "Hạn "}
                      {formatDue(r.dueDate)}
                    </span>
                    <button type="button" onClick={() => void markDone(r)} className="hp-btn-ghost min-h-[40px] px-3 text-xs">
                      Đã làm
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(r)}
                      aria-label={`Xoá lịch ${r.machineLabel}`}
                      className="hp-btn-ghost min-h-[40px] px-3 text-xs"
                    >
                      Xoá
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {done.length > 0 ? <p className="text-xs text-[var(--hp-muted)]">{done.length} lịch một lần đã hoàn thành.</p> : null}
      </div>

      {/* Xem trước */}
      <div className="space-y-2">
        <h3 className="text-sm font-bold">Sắp tới ({plan.length} thông báo / 14 ngày)</h3>
        {plan.length === 0 ? (
          <p className="text-sm text-[var(--hp-muted)]">Không có nhắc việc nào trong 14 ngày tới.</p>
        ) : (
          <ul id="notify-preview" className="space-y-1.5">
            {plan.slice(0, 6).map((p) => (
              <li key={p.key} className="flex gap-2 text-sm">
                <span className="hp-num w-[118px] shrink-0 text-xs text-[var(--hp-muted)]">{formatAt(p.at)}</span>
                <span className="min-w-0">
                  <span className="mr-1.5 rounded bg-[var(--hp-blue-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--hp-blue)]">
                    {REMINDER_KIND_LABELS[p.kind]}
                  </span>
                  {p.title}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmSheet
        open={pendingDelete !== null}
        title={pendingDelete ? `Xoá lịch bảo dưỡng "${pendingDelete.machineLabel}"?` : "Xoá lịch bảo dưỡng?"}
        description="Lịch nhắc này sẽ bị gỡ khỏi thiết bị và không thể hoàn tác."
        confirmLabel="Xoá lịch"
        onConfirm={confirmRemove}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  );
}
