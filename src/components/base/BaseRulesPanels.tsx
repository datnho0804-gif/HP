"use client";

import { useEffect, useState } from "react";
import officialForms from "@/data/hpt-official-forms.json";
import { PER_DIEM_DISCREPANCY_FLAG } from "@/data";
import { FlagBannerList } from "@/components/ui/DataStatusPrimitives";
import {
  APPROVAL_LIMITS,
  approvalLevelFor,
  formatDateVn,
  nextHsttCutoff,
  requiresNonCash,
} from "@/lib/base-integration";

const vnd = (n: number) => n.toLocaleString("vi-VN");
const WEEKDAY = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

/** Tóm tắt Quy định chấm công Base HRM 2026 (dữ liệu `hpt-official-forms.json`) */
export function BaseHrmRules() {
  const hrm = officialForms.regulations.hrm;
  return (
    <section aria-labelledby="hrm-rules-heading" className="hp-panel space-y-3 p-4">
      <h2 id="hrm-rules-heading" className="text-[16px] font-bold">
        Quy định chấm công &amp; đơn từ (tra nhanh)
      </h2>
      <dl className="grid grid-cols-1 gap-2 text-[13px] sm:grid-cols-2">
        <div className="rounded-lg bg-[var(--hp-subpanel)] px-3 py-2">
          <dt className="font-semibold">Ngày công chuẩn ({hrm.shifts.totalHoursPerDay} giờ)</dt>
          <dd className="text-[var(--hp-muted)]">
            Ca sáng {hrm.shifts.morning} · Ca chiều {hrm.shifts.afternoon}
          </dd>
        </div>
        <div className="rounded-lg bg-[var(--hp-subpanel)] px-3 py-2">
          <dt className="font-semibold">Đi công tác</dt>
          <dd className="text-[var(--hp-muted)]">{hrm.businessTripCheckinRule}</dd>
        </div>
        <div className="rounded-lg bg-[var(--hp-subpanel)] px-3 py-2">
          <dt className="font-semibold">Vắng mặt việc cá nhân · Quên chấm công</dt>
          <dd className="text-[var(--hp-muted)]">
            Tối đa {hrm.personalAbsenceMaxHours} giờ/lần, {hrm.personalAbsenceMaxPerMonth} lần/tháng · Quên chấm công tối đa{" "}
            {hrm.forgotCheckinMaxPerMonth} lần/tháng (tính cả lượt vào &amp; ra)
          </dd>
        </div>
        <div className="rounded-lg bg-[var(--hp-subpanel)] px-3 py-2">
          <dt className="font-semibold">Nghỉ việc riêng hưởng lương</dt>
          <dd className="text-[var(--hp-muted)]">
            {hrm.paidPersonalLeaveDays.map((d) => `${d.event}: ${d.days} ngày`).join(" · ")}
          </dd>
        </div>
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <caption className="pb-1 text-left text-[12.5px] font-semibold text-[var(--hp-ink-secondary)]">
            Thời hạn báo trước khi nghỉ phép
          </caption>
          <thead>
            <tr className="border-b border-[var(--hp-border)] text-[var(--hp-muted)]">
              <th className="py-1.5 pr-3 font-semibold">Số ngày nghỉ</th>
              <th className="py-1.5 font-semibold">Báo trước tối thiểu</th>
            </tr>
          </thead>
          <tbody>
            {hrm.leaveNoticeWorkDays.map((r) => (
              <tr key={r.range} className="border-b border-[var(--hp-border)]/60">
                <td className="py-1.5 pr-3">{r.range}</td>
                <td className="py-1.5 font-semibold">{r.minWorkDays} ngày làm việc</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1.5 text-[12.5px] text-[var(--hp-muted)]">{hrm.emergencyLeaveRule}</p>
      </div>
    </section>
  );
}

/** Nhắc hạn & tra nhanh Hồ sơ thanh toán (HPT-TCKT-QTTT001, Quy chế 003/TCKT) */
export function BaseHsttReminders() {
  const hstt = officialForms.regulations.hstt;
  const finance = officialForms.regulations.finance;
  const [now, setNow] = useState<Date | null>(null);
  const [amount, setAmount] = useState("");

  useEffect(() => setNow(new Date()), []);
  const next = now ? nextHsttCutoff(now) : null;
  const amountVnd = Number(amount.replace(/[^\d]/g, ""));
  const level = amount.trim() ? approvalLevelFor(amountVnd) : null;

  return (
    <section aria-labelledby="hstt-reminder-heading" className="hp-panel space-y-3 p-4">
      <h2 id="hstt-reminder-heading" className="text-[16px] font-bold">
        Nhắc hạn hồ sơ thanh toán
      </h2>
      <ul className="grid grid-cols-1 gap-2 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
        <li className="rounded-lg border border-[#0056b3]/30 bg-[var(--hp-blue-soft)] px-3 py-2">
          <span className="block font-semibold text-[var(--hp-blue)]">Chốt tuần</span>
          {next ? (
            <>
              12h00 {WEEKDAY[next.cutoff.getDay()]} {formatDateVn(next.cutoff)} → chi {WEEKDAY[next.payoutDay.getDay()]}{" "}
              {formatDateVn(next.payoutDay)}
            </>
          ) : (
            hstt.weeklyCutoffNote
          )}
        </li>
        <li className="rounded-lg bg-[var(--hp-subpanel)] px-3 py-2">
          <span className="block font-semibold">Hạn nộp HSTT</span>
          {hstt.submissionDeadlineWorkDays} ngày làm việc từ ngày hoá đơn / kết thúc công tác
        </li>
        <li className="rounded-lg bg-[var(--hp-subpanel)] px-3 py-2">
          <span className="block font-semibold">Hạn hoàn ứng</span>
          {hstt.advanceSettlementDeadlineDays} ngày từ ngày nhận tạm ứng — quá hạn trừ vào kỳ lương gần nhất
        </li>
        <li className="rounded-lg bg-[var(--hp-subpanel)] px-3 py-2">
          <span className="block font-semibold">Chuyển khoản bắt buộc</span>
          Khoản chi ≥ {vnd(hstt.nonCashThresholdVnd)} VNĐ/lần (gồm VAT)
        </li>
      </ul>

      <div className="rounded-xl border border-[var(--hp-border)] p-3">
        <label htmlFor="hstt-amount-check" className="mb-1 block text-[12.5px] font-semibold text-[var(--hp-ink-secondary)]">
          Tra cấp duyệt &amp; hình thức chi theo số tiền (VNĐ)
        </label>
        <input
          id="hstt-amount-check"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="VD: 12.500.000"
          className="hp-mono min-h-[48px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-white px-3 text-[15px] sm:max-w-xs"
        />
        {level ? (
          <p role="status" className="mt-2 text-[13px]">
            {vnd(amountVnd)} VNĐ · Duyệt: <strong>{level.approver}</strong> ({level.range}) ·{" "}
            {requiresNonCash(amountVnd) ? (
              <strong className="text-amber-800">Bắt buộc chuyển khoản</strong>
            ) : (
              "Được chi tiền mặt"
            )}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <table className="w-full text-left text-[13px]">
          <caption className="pb-1 text-left text-[12.5px] font-semibold text-[var(--hp-ink-secondary)]">
            Thẩm quyền duyệt chi ({finance.code})
          </caption>
          <tbody>
            {APPROVAL_LIMITS.map((l) => (
              <tr key={l.range} className="border-b border-[var(--hp-border)]/60">
                <td className="py-1.5 pr-3">{l.range}</td>
                <td className="py-1.5 font-semibold">{l.approver}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="w-full text-left text-[13px]">
          <caption className="pb-1 text-left text-[12.5px] font-semibold text-[var(--hp-ink-secondary)]">
            Phụ cấp điện thoại Khối Kỹ thuật
          </caption>
          <tbody>
            {finance.techPhoneAllowance.map((r) => (
              <tr key={r.level} className="border-b border-[var(--hp-border)]/60">
                <td className="py-1.5 pr-3">{r.level}</td>
                <td className="hp-num py-1.5 font-semibold">{vnd(r.monthlyVnd)} VNĐ/tháng</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[12.5px] text-[var(--hp-muted)]">
        Lưu trú không có hoá đơn: tối đa {vnd(finance.noInvoiceLodgingCapVnd)} VNĐ/đêm · Phụ cấp công tác phí không áp dụng{" "}
        {finance.probationTechExcludeDays} ngày thử việc đầu.
      </p>
      <FlagBannerList flags={[PER_DIEM_DISCREPANCY_FLAG]} />
    </section>
  );
}
