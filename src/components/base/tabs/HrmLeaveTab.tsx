"use client";

import { useMemo, useState } from "react";
import { BASE_HRM_POLICY_2026 } from "@/data/base-policies";
import {
  buildBaseLeaveTitle,
  type BaseEmployeeProfile,
} from "@/lib/base-integration";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { IconExternalLink, IconMapPin } from "@/components/ui/NativeIcons";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface HrmLeaveTabProps {
  profile: BaseEmployeeProfile;
  onToast: (msg: string) => void;
}

export function HrmLeaveTab({ profile, onToast }: HrmLeaveTabProps) {
  const { confirmBaseWorkflow } = useBaseActionConfirm();
  const [checkinLocation, setCheckinLocation] = useState("");
  const [selectedLeaveId, setSelectedLeaveId] = useState<string>(BASE_HRM_POLICY_2026.leaveTypes[0]!.id);
  const [leaveDate, setLeaveDate] = useState<string>(todayIso());
  const [hrmSearch, setHrmSearch] = useState("");

  const selectedLeave =
    BASE_HRM_POLICY_2026.leaveTypes.find((t) => t.id === selectedLeaveId) ?? BASE_HRM_POLICY_2026.leaveTypes[0]!;

  const generatedLeaveTitle = useMemo(
    () =>
      buildBaseLeaveTitle({
        employeeName: profile.fullName,
        department: profile.department,
        leaveLabel: selectedLeave.label,
        date: leaveDate,
        isOt: selectedLeave.isOt,
      }),
    [profile.fullName, profile.department, selectedLeave.label, selectedLeave.isOt, leaveDate],
  );

  const filteredLeaveTypes = useMemo(() => {
    const q = hrmSearch.trim().toLowerCase();
    if (!q) return BASE_HRM_POLICY_2026.leaveTypes;
    return BASE_HRM_POLICY_2026.leaveTypes.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.groupLabel.toLowerCase().includes(q) ||
        item.rule.toLowerCase().includes(q),
    );
  }, [hrmSearch]);

  return (
    <div className="space-y-5">
      {/* Quick GPS Checkin Card */}
      <section aria-labelledby="hrm-checkin-heading" className="hp-panel p-4 sm:p-5 space-y-3.5">
        <div>
          <h2 id="hrm-checkin-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
            Chấm công điện thoại (Base Checkin)
          </h2>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">{BASE_HRM_POLICY_2026.workDaySummary}</p>
        </div>

        <div>
          <label htmlFor="hrm-checkin-loc" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
            Địa điểm &amp; nội dung công tác
          </label>
          <input
            id="hrm-checkin-loc"
            type="text"
            value={checkinLocation}
            onChange={(e) => setCheckinLocation(e.target.value)}
            placeholder="VD: Hỗ trợ máy LQ4 tại Nhà máy Điều Bình Phước"
            className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            id="btn-hrm-checkin-field"
            onClick={() =>
              void confirmBaseWorkflow(
                "cham_cong",
                { locationNote: checkinLocation },
                { contextSource: "base-docs-hrm", onToast },
              )
            }
            className="inline-flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
          >
            <IconMapPin size={17} />
            <span>Check-in Ngoài VP</span>
          </button>
          <button
            type="button"
            id="btn-hrm-checkin-hl"
            onClick={() =>
              void confirmBaseWorkflow(
                "cham_cong",
                { rawText: BASE_HRM_POLICY_2026.checkinModes[1]!.notePrefix },
                { contextSource: "base-docs-hrm", onToast },
              )
            }
            className="inline-flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            <span>HL · VP Him Lam</span>
            <IconExternalLink size={15} className="text-[var(--hp-muted)]" />
          </button>
          <button
            type="button"
            id="btn-hrm-checkin-bp"
            onClick={() =>
              void confirmBaseWorkflow(
                "cham_cong",
                { rawText: BASE_HRM_POLICY_2026.checkinModes[2]!.notePrefix },
                { contextSource: "base-docs-hrm", onToast },
              )
            }
            className="inline-flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            <span>BP · VP Đồng Nai</span>
            <IconExternalLink size={15} className="text-[var(--hp-muted)]" />
          </button>
        </div>
      </section>

      {/* Leave Title Builder */}
      <section aria-labelledby="hrm-title-builder-heading" className="hp-panel p-4 sm:p-5 space-y-3.5">
        <h2 id="hrm-title-builder-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
          Tạo tiêu đề đơn chuẩn Base HRM
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="hrm-leave-select" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Loại đơn (12 mẫu)
            </label>
            <select
              id="hrm-leave-select"
              value={selectedLeaveId}
              onChange={(e) => setSelectedLeaveId(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            >
              {BASE_HRM_POLICY_2026.leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  [{lt.groupLabel}] {lt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hrm-leave-date" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Ngày nghỉ / công tác / tăng ca
            </label>
            <input
              id="hrm-leave-date"
              type="date"
              value={leaveDate}
              onChange={(e) => setLeaveDate(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--hp-blue)]">Tiêu đề chuẩn</div>
          <div id="hrm-generated-title" className="text-[15px] font-bold text-[var(--hp-ink)]">
            {generatedLeaveTitle}
          </div>
          <p className="text-xs text-[var(--hp-muted)]">{selectedLeave.rule}</p>
        </div>

        <button
          type="button"
          id="btn-copy-open-hrm-title"
          onClick={() =>
            void confirmBaseWorkflow(
              "cham_cong",
              { rawText: generatedLeaveTitle },
              { contextSource: "base-docs-hrm", onToast },
            )
          }
          className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-5 text-sm font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
        >
          <span>Copy tiêu đề &amp; Mở Base HRM</span>
          <IconExternalLink size={16} />
        </button>
      </section>

      {/* 12 Leave Types Reference — Grouped Inset List */}
      <section aria-labelledby="hrm-ref-heading" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="hrm-ref-heading" className="hp-kicker px-0.5">
            Tra cứu 12 loại đơn &amp; thời hạn báo trước
          </h2>
          <input
            id="hrm-policy-search"
            type="search"
            aria-label="Lọc 12 loại đơn Base HRM"
            value={hrmSearch}
            onChange={(e) => setHrmSearch(e.target.value)}
            placeholder="Lọc loại đơn (OT, phép, quên chấm công...)"
            className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)] sm:w-72"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {BASE_HRM_POLICY_2026.advanceNoticeRules.map((r) => (
            <div key={r.range} className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
              <div className="text-xs font-bold text-amber-900 dark:text-amber-200">{r.range}</div>
              <div className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">{r.notice}</div>
            </div>
          ))}
        </div>

        <div className="hp-panel overflow-hidden divide-y divide-[var(--hp-border)]">
          {filteredLeaveTypes.map((lt) => (
            <div key={lt.id} className="px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-bold text-[var(--hp-ink)]">{lt.label}</span>
                <span className="shrink-0 rounded-md bg-[var(--hp-subpanel)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--hp-muted)]">
                  {lt.groupLabel}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--hp-muted)]">{lt.rule}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
