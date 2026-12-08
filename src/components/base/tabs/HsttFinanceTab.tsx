"use client";

import { useMemo, useState } from "react";
import {
  FINANCE_POLICY_003,
  HSTT_POLICY_2026,
  getFinanceRank,
  type HsttPrefixCode,
} from "@/data/base-policies";
import {
  buildHsttCode,
  calculateBusinessTripBudget,
  formatVndCurrency,
  type BaseEmployeeProfile,
} from "@/lib/base-integration";
import { getDb, newId, nowIso } from "@/lib/db";
import type { PdfExportResult } from "@/lib/native-pdf-export";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import {
  IconAlertTriangle,
  IconCheck,
  IconExternalLink,
  IconFileText,
} from "@/components/ui/NativeIcons";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface HsttFinanceTabProps {
  profile: BaseEmployeeProfile;
  onToast: (msg: string) => void;
  onSwitchToTracking: () => void;
}

export function HsttFinanceTab({ profile, onToast, onSwitchToTracking }: HsttFinanceTabProps) {
  const { confirmBaseWorkflow, confirmFileShare } = useBaseActionConfirm();
  const [hsttPrefix, setHsttPrefix] = useState<HsttPrefixCode>("ĐNTU-CTP");
  const [hsttDate, setHsttDate] = useState<string>(todayIso());
  const [tripDestination, setTripDestination] = useState("");
  const [tripPurpose, setTripPurpose] = useState("Lắp đặt / hiệu chỉnh máy tách màu tại nhà máy khách hàng");
  const [tripFromDate, setTripFromDate] = useState<string>(todayIso());
  const [tripToDate, setTripToDate] = useState<string>(todayIso());
  const [tripType, setTripType] = useState<"domestic" | "international" | "with_expert">("domestic");
  const [tripDays, setTripDays] = useState<number>(2);
  const [tripNights, setTripNights] = useState<number>(1);
  const [hasLodgingInvoice, setHasLodgingInvoice] = useState<boolean>(true);
  const [actualLodgingPerNight, setActualLodgingPerNight] = useState<number>(460_000);
  const [transportVnd, setTransportVnd] = useState<number>(0);
  const [otherExpenseVnd, setOtherExpenseVnd] = useState<number>(0);
  const [advancedAmountVnd, setAdvancedAmountVnd] = useState<number>(0);
  const [pdfBusyKind, setPdfBusyKind] = useState<"PL04" | "PL05" | "PL07" | null>(null);
  const [pdfResult, setPdfResult] = useState<PdfExportResult | null>(null);

  const generatedHsttCode = useMemo(
    () => buildHsttCode(hsttPrefix, profile.employeeCode, hsttDate),
    [hsttPrefix, profile.employeeCode, hsttDate],
  );

  const tripBudget = useMemo(
    () =>
      calculateBusinessTripBudget({
        rankId: profile.rankId,
        tripType,
        days: tripDays,
        nights: tripNights,
        hasLodgingInvoice,
        actualLodgingPerNightVnd: actualLodgingPerNight,
        transportVnd,
        otherExpenseVnd,
        advancedAmountVnd,
      }),
    [
      profile.rankId,
      tripType,
      tripDays,
      tripNights,
      hasLodgingInvoice,
      actualLodgingPerNight,
      transportVnd,
      otherExpenseVnd,
      advancedAmountVnd,
    ],
  );

  async function handleExportHsttPdf(kind: "PL04" | "PL05" | "PL07") {
    setPdfBusyKind(kind);
    setPdfResult(null);
    try {
      const codeForKind =
        kind === "PL04"
          ? buildHsttCode("ĐNTU-CTP", profile.employeeCode, hsttDate)
          : kind === "PL05"
            ? buildHsttCode("ĐNTTTU-CTP", profile.employeeCode, hsttDate)
            : `GĐĐ/HPT/${profile.employeeCode.trim().toUpperCase() || "MaNV"}/${hsttDate.replace(/-/g, "").slice(2)}`;

      const info = await confirmFileShare({
        title: `Xác nhận xuất & chia sẻ PDF ${kind}`,
        fileName: `${codeForKind.replace(/\//g, "-")}.pdf`,
        extraLines: [
          `Nhân viên: ${profile.fullName}`,
          `Điểm đến: ${tripDestination || "Nhà máy khách hàng"}`,
          `Tổng dự tính: ${formatVndCurrency(tripBudget.grandTotalVnd)}`,
        ],
        action: async () => {
          const { exportBaseHsttPdf } = await import("@/components/base/HsttPdfTemplates");
          return exportBaseHsttPdf(
            {
              kind,
              documentCode: codeForKind,
              date: hsttDate,
              profile,
              destination: tripDestination,
              purpose: tripPurpose,
              fromDate: tripFromDate,
              toDate: tripToDate,
              days: tripDays,
              nights: tripNights,
              hasLodgingInvoice,
              budget: tripBudget,
            },
            (saved) => setPdfResult(saved),
          );
        },
      });
      if (!info) return;
      setPdfResult(info);
      onToast(`Đã xuất PDF ${kind} (${info.fileName} · ${info.sizeKb} KB).`);
    } finally {
      setPdfBusyKind(null);
    }
  }

  async function handleSaveAdvanceFromCalc() {
    const code = buildHsttCode("ĐNTU-CTP", profile.employeeCode, hsttDate);
    await getDb().baseAdvanceTracking.put({
      id: newId(),
      documentCode: code,
      purpose: tripPurpose.trim() || "Tạm ứng công tác phí",
      customerOrDestination: tripDestination.trim() || "Công tác nhà máy khách hàng",
      amountVnd: tripBudget.grandTotalVnd,
      advanceDate: hsttDate,
      status: "open",
      updatedAt: nowIso(),
    });
    onToast(`Đã lưu khoản tạm ứng ${code} (${formatVndCurrency(tripBudget.grandTotalVnd)}) vào Tab Theo dõi.`);
    onSwitchToTracking();
  }

  return (
    <div className="space-y-5">
      {/* 4 Mandatory Rules Summary */}
      <section aria-labelledby="hstt-rules-heading" className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5">
        <h2 id="hstt-rules-heading" className="text-sm font-bold text-amber-900 dark:text-amber-200">
          Quy tắc bắt buộc ({HSTT_POLICY_2026.code})
        </h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {HSTT_POLICY_2026.mandatoryRules.map((rule) => (
            <div key={rule.id} className="rounded-xl border border-amber-500/25 bg-[var(--hp-panel)] p-3">
              <div className="text-xs font-bold text-[var(--hp-ink)]">{rule.title}</div>
              <p className="mt-0.5 text-xs text-[var(--hp-muted)]">{rule.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 5 HSTT Code Generator */}
      <section aria-labelledby="hstt-code-heading" className="hp-panel p-4 sm:p-5 space-y-3.5">
        <h2 id="hstt-code-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
          Tạo số chứng từ HSTT ({HSTT_POLICY_2026.exampleCode})
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="hstt-prefix-select" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Loại chứng từ (PL01–PL05)
            </label>
            <select
              id="hstt-prefix-select"
              value={hsttPrefix}
              onChange={(e) => setHsttPrefix(e.target.value as HsttPrefixCode)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            >
              {HSTT_POLICY_2026.codeTemplates.map((tpl) => (
                <option key={tpl.prefix} value={tpl.prefix}>
                  {tpl.appendix} · {tpl.prefix} — {tpl.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="hstt-code-date" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Ngày lập chứng từ
            </label>
            <input
              id="hstt-code-date"
              type="date"
              value={hsttDate}
              onChange={(e) => setHsttDate(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
        </div>

        <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase text-[var(--hp-blue)]">Số chứng từ HSTT chuẩn</div>
            <div id="hstt-generated-code" className="hp-mono mt-0.5 truncate text-lg font-extrabold text-[var(--hp-ink)]">
              {generatedHsttCode}
            </div>
          </div>
          <button
            type="button"
            id="btn-copy-open-hstt-code"
            onClick={() =>
              void confirmBaseWorkflow(
                "de_xuat",
                { rawText: generatedHsttCode },
                { contextSource: "base-docs-hstt", onToast },
              )
            }
            className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-4 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            <span>Copy mã &amp; Mở Request</span>
            <IconExternalLink size={15} />
          </button>
        </div>
      </section>

      {/* Business Trip Budget & Settlement Calculator (Quy chế 003/TCKT) */}
      <section aria-labelledby="trip-calc-heading" className="hp-panel p-4 sm:p-5 space-y-4">
        <div>
          <h2 id="trip-calc-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
            Dự toán &amp; Quyết toán Công tác phí ({FINANCE_POLICY_003.code})
          </h2>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
            Trần lưu trú {formatVndCurrency(tripBudget.lodgingCapPerNightVnd)}/đêm · {getFinanceRank(profile.rankId).label} ({tripBudget.perDiemUnitLabel}).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="trip-dest" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Nơi đến công tác
            </label>
            <input
              id="trip-dest"
              type="text"
              value={tripDestination}
              onChange={(e) => setTripDestination(e.target.value)}
              placeholder="VD: Bình Phước — NM Điều Hoàng Sơn"
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="trip-from" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Từ ngày
            </label>
            <input
              id="trip-from"
              type="date"
              value={tripFromDate}
              onChange={(e) => setTripFromDate(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="trip-to" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Đến ngày
            </label>
            <input
              id="trip-to"
              type="date"
              value={tripToDate}
              onChange={(e) => setTripToDate(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="trip-purpose" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Nội dung công tác
            </label>
            <input
              id="trip-purpose"
              type="text"
              value={tripPurpose}
              onChange={(e) => setTripPurpose(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="trip-type" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Hình thức công tác
            </label>
            <select
              id="trip-type"
              value={tripType}
              onChange={(e) => setTripType(e.target.value as "domestic" | "international" | "with_expert")}
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            >
              <option value="domestic">
                {`Trong nước (${formatVndCurrency(getFinanceRank(profile.rankId).perDiemDomesticVnd)}/ngày)`}
              </option>
              <option value="with_expert">
                {`Đi cùng chuyên gia (${formatVndCurrency(FINANCE_POLICY_003.perDiemWithExpertVnd)}/ngày)`}
              </option>
              <option value="international">
                {`Nước ngoài (${getFinanceRank(profile.rankId).perDiemInternationalUsd} USD/ngày)`}
              </option>
            </select>
          </div>
          <div>
            <label htmlFor="trip-days" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Số ngày công tác
            </label>
            <input
              id="trip-days"
              type="number"
              min={0}
              max={90}
              value={tripDays}
              onChange={(e) => setTripDays(Math.max(0, Math.min(90, Math.trunc(Number(e.target.value) || 0))))}
              className="hp-num min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="trip-nights" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Số đêm lưu trú
            </label>
            <input
              id="trip-nights"
              type="number"
              min={0}
              max={90}
              value={tripNights}
              onChange={(e) => setTripNights(Math.max(0, Math.min(90, Math.trunc(Number(e.target.value) || 0))))}
              className="hp-num min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div className="flex items-end">
            <label className="flex min-h-[46px] w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-xs font-bold text-[var(--hp-ink)]">
              <input
                id="trip-has-invoice"
                type="checkbox"
                checked={hasLodgingInvoice}
                onChange={(e) => setHasLodgingInvoice(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-[#0056b3]"
              />
              <span>Có hoá đơn lưu trú GTGT</span>
            </label>
          </div>
          <div>
            <label htmlFor="trip-lodging" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Tiền phòng / đêm (VNĐ)
            </label>
            <input
              id="trip-lodging"
              type="number"
              min={0}
              step={10000}
              value={actualLodgingPerNight}
              onChange={(e) => setActualLodgingPerNight(Math.max(0, Number(e.target.value) || 0))}
              className="hp-num min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="trip-transport" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Di chuyển / xăng / vé (VNĐ)
            </label>
            <input
              id="trip-transport"
              type="number"
              min={0}
              step={10000}
              value={transportVnd}
              onChange={(e) => setTransportVnd(Math.max(0, Number(e.target.value) || 0))}
              className="hp-num min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="trip-other" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Chi phí hợp lệ khác (VNĐ)
            </label>
            <input
              id="trip-other"
              type="number"
              min={0}
              step={10000}
              value={otherExpenseVnd}
              onChange={(e) => setOtherExpenseVnd(Math.max(0, Number(e.target.value) || 0))}
              className="hp-num min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="trip-advanced" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Đã tạm ứng (PL05)
            </label>
            <input
              id="trip-advanced"
              type="number"
              min={0}
              step={50000}
              value={advancedAmountVnd}
              onChange={(e) => setAdvancedAmountVnd(Math.max(0, Number(e.target.value) || 0))}
              className="hp-num min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
        </div>

        {/* Budget Summary Strip */}
        <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 sm:grid-cols-3">
          <div>
            <div className="text-[11px] font-bold uppercase text-[var(--hp-blue)]">Tổng dự toán</div>
            <div id="trip-grand-total" className="hp-num mt-0.5 text-lg font-extrabold text-[var(--hp-ink)]">
              {formatVndCurrency(tripBudget.grandTotalVnd)}
            </div>
            <div className="text-[11px] text-[var(--hp-muted)]">
              PC: {formatVndCurrency(tripBudget.perDiemTotalVnd)} · Phòng: {formatVndCurrency(tripBudget.lodgingTotalApprovedVnd)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-[var(--hp-blue)]">Thẩm quyền duyệt</div>
            <div id="trip-approval-tier" className="mt-0.5 text-sm font-bold text-[var(--hp-ink)]">
              {tripBudget.approvalAuthority}
            </div>
            <div className="text-[11px] text-[var(--hp-muted)]">Mức: {tripBudget.approvalRangeLabel}</div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-[var(--hp-blue)]">Quyết toán</div>
            <div className="hp-num mt-0.5 text-sm font-bold text-[var(--hp-ink)]">
              {tripBudget.settlementDeltaVnd >= 0
                ? `Chi bổ sung: ${formatVndCurrency(tripBudget.settlementDeltaVnd)}`
                : `Hoàn quỹ: ${formatVndCurrency(Math.abs(tripBudget.settlementDeltaVnd))}`}
            </div>
            <div className="text-[11px] text-[var(--hp-muted)]">
              {tripBudget.requiresBankTransfer ? "Bắt buộc chuyển khoản" : "Tiền mặt / Chuyển khoản"}
            </div>
          </div>
        </div>

        {tripBudget.warnings.length > 0 ? (
          <div className="space-y-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs font-semibold text-amber-900 dark:text-amber-200">
            {tripBudget.warnings.map((w, idx) => (
              <p key={idx} className="flex items-start gap-2">
                <IconAlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>{w}</span>
              </p>
            ))}
          </div>
        ) : null}

        {/* 1 Primary CTA (#0056b3) + 3 Secondary buttons */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            id="btn-pdf-pl04"
            disabled={pdfBusyKind !== null}
            onClick={() => void handleExportHsttPdf("PL04")}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#0056b3] px-3 text-xs font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98] disabled:opacity-60"
          >
            <IconFileText size={16} />
            <span>{pdfBusyKind === "PL04" ? "Đang tạo PL04…" : "Xuất PDF PL04"}</span>
          </button>
          <button
            type="button"
            id="btn-pdf-pl05"
            disabled={pdfBusyKind !== null}
            onClick={() => void handleExportHsttPdf("PL05")}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
          >
            <IconFileText size={16} />
            <span>{pdfBusyKind === "PL05" ? "Đang tạo PL05…" : "Xuất PDF PL05"}</span>
          </button>
          <button
            type="button"
            id="btn-pdf-pl07"
            disabled={pdfBusyKind !== null}
            onClick={() => void handleExportHsttPdf("PL07")}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
          >
            <IconFileText size={16} />
            <span>{pdfBusyKind === "PL07" ? "Đang tạo PL07…" : "PDF PL07 Giấy đi đường"}</span>
          </button>
          <button
            type="button"
            id="btn-track-advance-30d"
            onClick={() => void handleSaveAdvanceFromCalc()}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            + Theo dõi hạn 30 ngày
          </button>
        </div>

        {pdfResult ? (
          <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            <IconCheck size={15} />
            <span>
              Đã xuất PDF: <code className="hp-mono">{pdfResult.displayPath}</code> ({pdfResult.sizeKb} KB).
            </span>
          </div>
        ) : null}

        <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--hp-ink)]">
            Checklist chứng từ bắt buộc (MST 0314484873)
          </div>
          <ul className="space-y-1 text-xs leading-relaxed text-[var(--hp-muted)]">
            {HSTT_POLICY_2026.travelChecklist.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <IconCheck size={14} className="mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
