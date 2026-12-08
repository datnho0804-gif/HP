"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BASE_HRM_POLICY_2026,
  BASE_PORTAL_MAP,
  BASE_WORKFLOW_PORTALS,
  BASE_WORKFLOW_URL_FLAG,
  FINANCE_POLICY_003,
  HRM_TITLE_DISCREPANCY_FLAG,
  HRM_TITLE_NO_XIN_LEAVE_IDS,
  HSTT_POLICY_2026,
  PER_DIEM_DISCREPANCY_FLAG,
  resolveBasePortalUrl,
  type BaseWorkflowKey,
  type FinanceRankId,
  type HsttPrefixCode,
} from "@/data/base-policies";
import {
  buildBaseLeaveTitle,
  buildHsttCode,
  calculateBusinessTripBudget,
  computeAdvanceCountdown,
  formatBaseTechnicalReport,
  formatVnDate,
  formatVndCurrency,
  loadLocalEmployeeProfile,
  openBaseWorkflowWithPrefill,
  saveEmployeeProfile,
  type BaseAdvanceRecord,
  type BaseCopyHistoryRecord,
  type BaseEmployeeProfile,
} from "@/lib/base-integration";
import { assetPath } from "@/lib/asset-path";
import { SETTING_KEYS, getDb, newId, nowIso } from "@/lib/db";
import type { PdfExportResult } from "@/lib/native-pdf-export";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { FlagBannerList } from "@/components/ui/DataStatusPrimitives";

type BaseDocsTab = "ky-thuat" | "hrm" | "hstt" | "tracking";

const BASE_DOCS_TABS = [
  { id: "ky-thuat" as const, label: "1. Kỹ thuật", shortLabel: "Kỹ thuật" },
  { id: "hrm" as const, label: "2. Đơn từ HRM", shortLabel: "Đơn từ HRM" },
  { id: "hstt" as const, label: "3. Hồ sơ HSTT", shortLabel: "Hồ sơ HSTT" },
  { id: "tracking" as const, label: "4. Theo dõi & Gần đây", shortLabel: "Theo dõi" },
] as const;

function parseTab(raw: string | null): BaseDocsTab {
  const v = (raw || "").trim().toLowerCase();
  if (v === "hrm" || v === "hstt" || v === "tracking" || v === "ky-thuat") return v;
  return "ky-thuat";
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function BaseDocsPage() {
  const { isCustomer } = useUiPreferences();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<BaseDocsTab>(() => parseTab(searchParams.get("tab")));
  const [toast, setToast] = useState<string | null>(null);

  // Employee Profile (saved once to localStorage + Dexie)
  const [profile, setProfile] = useState<BaseEmployeeProfile>(() => loadLocalEmployeeProfile());
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [showProfileEditor, setShowProfileEditor] = useState(false);

  // Tab 1: Kỹ thuật — 5 Base Workflow portals + quick report composer
  const [techWorkflow, setTechWorkflow] = useState<BaseWorkflowKey>("khac_phuc_su_co");
  const [techCustomer, setTechCustomer] = useState("");
  const [techModel, setTechModel] = useState("");
  const [techSerial, setTechSerial] = useState("");
  const [techAirMpa, setTechAirMpa] = useState("");
  const [techVoltage, setTechVoltage] = useState("");
  const [techIssue, setTechIssue] = useState("");
  const [techWorkDone, setTechWorkDone] = useState("");
  const [techParts, setTechParts] = useState("");

  // Tab 2: Đơn từ HRM
  const [checkinLocation, setCheckinLocation] = useState("");
  const [selectedLeaveId, setSelectedLeaveId] = useState<string>(BASE_HRM_POLICY_2026.leaveTypes[0]!.id);
  const [leaveDate, setLeaveDate] = useState<string>(todayIso());
  const [hrmSearch, setHrmSearch] = useState("");

  // Tab 3: Hồ sơ HSTT + Công tác phí Calculator + PDF PL04/PL05/PL07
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

  // Tab 4: Theo dõi hoàn ứng 30 ngày + 15 bản copy gần nhất
  const [newAdvCode, setNewAdvCode] = useState("");
  const [newAdvDestination, setNewAdvDestination] = useState("");
  const [newAdvPurpose, setNewAdvPurpose] = useState("");
  const [newAdvAmount, setNewAdvAmount] = useState<string>("");
  const [newAdvDate, setNewAdvDate] = useState<string>(todayIso());

  useEffect(() => {
    const paramTab = searchParams.get("tab");
    if (paramTab) setActiveTab(parseTab(paramTab));
  }, [searchParams]);

  const liveData = useLiveQuery(async () => {
    const db = getDb();
    const [history, advances, prefixRow] = await Promise.all([
      db.baseCopyHistory.orderBy("createdAt").reverse().limit(15).toArray(),
      db.baseAdvanceTracking.orderBy("advanceDate").reverse().toArray(),
      db.settings.get(SETTING_KEYS.baseWorkflowUrlPrefix),
    ]);
    return {
      history: history as BaseCopyHistoryRecord[],
      advances: advances as BaseAdvanceRecord[],
      workflowPrefix: typeof prefixRow?.value === "string" ? prefixRow.value.trim() : "",
    };
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 5000);
  }

  const techPreview = useMemo(
    () =>
      formatBaseTechnicalReport(techWorkflow, {
        customerName: techCustomer,
        modelCode: techModel,
        serial: techSerial,
        airPressureMpa: techAirMpa,
        voltage: techVoltage,
        issueSummary: techIssue,
        workDone: techWorkDone,
        sparePartsUsed: techParts,
        technicianName: profile.fullName,
      }),
    [techWorkflow, techCustomer, techModel, techSerial, techAirMpa, techVoltage, techIssue, techWorkDone, techParts, profile.fullName],
  );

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

  // [DISCREPANCY] cú pháp tiêu đề: cách ghi không có chữ "xin" theo biểu mẫu HRM cũ
  const altLeaveTitle = HRM_TITLE_NO_XIN_LEAVE_IDS.includes(selectedLeave.id)
    ? generatedLeaveTitle.replace(" - Đơn xin ", " - Đơn ")
    : null;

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

  if (isCustomer) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm font-semibold text-amber-950 space-y-3">
        <h1 className="text-lg font-bold">Phân hệ nội bộ kỹ sư Hợp Phát</h1>
        <p>
          Mục <strong>Hồ sơ &amp; Giấy tờ Base.vn</strong> chỉ dành cho kỹ sư dịch vụ nội bộ Công ty TNHH Thiết bị Công nghệ Hợp Phát và đã tự động ẩn ở chế độ Khách hàng.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white"
        >
          ← Về Trang chủ
        </Link>
      </div>
    );
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const saved = await saveEmployeeProfile(profile);
    setProfile(saved);
    setProfileSavedMsg("Đã lưu Thông tin NV — tự áp dụng cho mọi đơn HRM, mã HSTT và PDF.");
    setShowProfileEditor(false);
  }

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
      // Lazy dynamic import để @react-pdf/renderer (~2 MB) KHÔNG tải sớm khi mở trang
      const { exportBaseHsttPdf } = await import("@/components/base/HsttPdfTemplates");
      const info = await exportBaseHsttPdf(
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
      setPdfResult(info);
      showToast(`Đã xuất PDF ${kind} (${info.fileName} · ${info.sizeKb} KB).`);
    } finally {
      setPdfBusyKind(null);
    }
  }

  async function handleSaveAdvanceFromCalc() {
    const code = buildHsttCode("ĐNTU-CTP", profile.employeeCode, hsttDate);
    const db = getDb();
    await db.baseAdvanceTracking.put({
      id: newId(),
      documentCode: code,
      purpose: tripPurpose.trim() || "Tạm ứng công tác phí",
      customerOrDestination: tripDestination.trim() || "Công tác nhà máy khách hàng",
      amountVnd: tripBudget.grandTotalVnd,
      advanceDate: hsttDate,
      status: "open",
      updatedAt: nowIso(),
    });
    showToast(`Đã lưu khoản tạm ứng ${code} (${formatVndCurrency(tripBudget.grandTotalVnd)}) vào Tab Theo dõi 30 ngày!`);
    setActiveTab("tracking");
  }

  async function handleAddManualAdvance(e: React.FormEvent) {
    e.preventDefault();
    const amount = Math.max(0, Math.round(Number(newAdvAmount) || 0));
    if (!amount) return;
    const code = newAdvCode.trim() || buildHsttCode("ĐNTU-CTP", profile.employeeCode, newAdvDate);
    await getDb().baseAdvanceTracking.put({
      id: newId(),
      documentCode: code,
      purpose: newAdvPurpose.trim() || "Tạm ứng công tác phí",
      customerOrDestination: newAdvDestination.trim() || "Nhà máy khách hàng",
      amountVnd: amount,
      advanceDate: newAdvDate,
      status: "open",
      updatedAt: nowIso(),
    });
    setNewAdvCode("");
    setNewAdvDestination("");
    setNewAdvPurpose("");
    setNewAdvAmount("");
    showToast(`Đã thêm khoản tạm ứng ${code} vào danh sách theo dõi 30 ngày.`);
  }

  async function handleToggleAdvanceSettled(item: BaseAdvanceRecord) {
    const nextStatus = item.status === "open" ? "settled" : "open";
    await getDb().baseAdvanceTracking.update(item.id, {
      status: nextStatus,
      settledAt: nextStatus === "settled" ? nowIso() : undefined,
      updatedAt: nowIso(),
    });
  }

  async function handleDeleteAdvance(id: string) {
    await getDb().baseAdvanceTracking.delete(id);
  }

  const openAdvances = (liveData?.advances ?? []).filter((a) => a.status === "open");
  const urgentAdvanceCount = openAdvances.filter((a) => computeAdvanceCountdown(a.advanceDate).remainingDays <= 7).length;

  return (
    <div className="space-y-5">
      {/* Page Title & Compact Persistent Employee Profile Header */}
      <div className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#0056b3]">
              Hồ sơ &amp; Giấy tờ Base.vn · Nội bộ Hợp Phát
            </div>
            <h1 className="mt-0.5 text-[24px] font-bold leading-tight tracking-tight text-[#0f172a] sm:text-[28px]">
              Hồ sơ &amp; Giấy tờ Base.vn
            </h1>
            <p className="mt-1 text-sm text-[#475569]">
              7 cổng Base chính thức, soạn &amp; copy 1 chạm, chấm công GPS ngoài VP, 12 đơn HRM, tính công tác phí 003/TCKT &amp; xuất PDF PL04/PL05/PL07 offline.
            </p>
          </div>
          <button
            type="button"
            id="btn-toggle-employee-profile"
            onClick={() => setShowProfileEditor((v) => !v)}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl border border-[#0056b3]/40 bg-[#eaf3fc] px-4 text-xs font-bold text-[#0056b3] hover:bg-[#dcebfa]"
          >
            {showProfileEditor ? "Thu gọn Thông tin NV" : "Sửa Thông tin NV"}
          </button>
        </div>

        {/* Summary strip of saved employee profile */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e2e8f0] bg-[#f4f6f9] px-3 py-2 text-xs text-[#334155]">
          <span className="font-bold text-[#0f172a]">{profile.fullName}</span>
          <span>·</span>
          <span>{profile.department}</span>
          <span>·</span>
          <span className="hp-mono font-semibold text-[#0056b3]">
            Mã NV: {profile.employeeCode || "Chưa nhập"}
          </span>
          <span>·</span>
          <span>
            {FINANCE_POLICY_003.ranks.find((r) => r.id === profile.rankId)?.label ?? "Nhân viên / Kỹ sư"}
          </span>
          {urgentAdvanceCount > 0 ? (
            <span className="ml-auto rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
              ⚠ {urgentAdvanceCount} khoản tạm ứng sắp/quá hạn 30 ngày
            </span>
          ) : null}
        </div>

        {profileSavedMsg ? (
          <div role="status" className="rounded-xl border border-emerald-400/50 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
            ✓ {profileSavedMsg}
          </div>
        ) : null}

        {showProfileEditor ? (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="grid grid-cols-1 gap-3 rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] p-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="base-prof-name" className="mb-1 block text-xs font-bold text-[#0f172a]">
                Họ và tên NV
              </label>
              <input
                id="base-prof-name"
                type="text"
                value={profile.fullName}
                onChange={(e) => setProfile((p) => ({ ...p, fullName: e.target.value }))}
                className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
              />
            </div>
            <div>
              <label htmlFor="base-prof-dept" className="mb-1 block text-xs font-bold text-[#0f172a]">
                Phòng ban
              </label>
              <input
                id="base-prof-dept"
                type="text"
                value={profile.department}
                onChange={(e) => setProfile((p) => ({ ...p, department: e.target.value }))}
                className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
              />
            </div>
            <div>
              <label htmlFor="base-prof-code" className="mb-1 block text-xs font-bold text-[#0f172a]">
                Mã nhân viên (VD: 260116)
              </label>
              <input
                id="base-prof-code"
                type="text"
                value={profile.employeeCode}
                onChange={(e) => setProfile((p) => ({ ...p, employeeCode: e.target.value }))}
                placeholder="VD: 260116"
                className="hp-mono min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
              />
            </div>
            <div>
              <label htmlFor="base-prof-rank" className="mb-1 block text-xs font-bold text-[#0f172a]">
                Cấp bậc (định mức 003/TCKT)
              </label>
              <select
                id="base-prof-rank"
                value={profile.rankId}
                onChange={(e) => setProfile((p) => ({ ...p, rankId: e.target.value as FinanceRankId }))}
                className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-3 text-sm text-[#0f172a]"
              >
                {FINANCE_POLICY_003.ranks.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} (Trần {formatVndCurrency(r.lodgingWithInvoiceVnd)})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <button
                type="submit"
                id="btn-save-employee-profile"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-5 text-sm font-bold text-white hover:bg-[#004494]"
              >
                Lưu Thông tin NV (dùng cho mọi đơn &amp; PDF)
              </button>
            </div>
          </form>
        ) : null}
      </div>

      {/* Live Toast Feedback */}
      {toast ? (
        <div
          id="base-docs-toast"
          role="status"
          className="rounded-xl border border-emerald-500/50 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900 shadow-xs"
        >
          ✓ {toast}
        </div>
      ) : null}

      {/* 4 Big 1-Handed Tabs */}
      <SegmentedNav
        ariaLabel="4 phân mục Hồ sơ và Giấy tờ Base.vn"
        items={BASE_DOCS_TABS}
        activeId={activeTab}
        onSelect={setActiveTab}
        idPrefix="btn-basedocs-tab"
      />

      {/* ===================================================================== */}
      {/* TAB 1: KỸ THUẬT (5 CỔNG BASE WORKFLOW + SOẠN NHANH BÁO CÁO CHUẨN)       */}
      {/* ===================================================================== */}
      {activeTab === "ky-thuat" ? (
        <div className="space-y-5">
          {/* Grid of 5 official Base Workflow Portals (min-h-[52px]) */}
          <section aria-labelledby="base-wf-grid-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-3">
            <h2 id="base-wf-grid-heading" className="text-base font-bold text-[#0f172a]">
              5 cổng Base Workflow kỹ thuật chính thức
            </h2>
            {liveData?.workflowPrefix ? (
              <p
                id="base-wf-prefix-status"
                className="rounded-lg border border-emerald-600/30 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900"
              >
                Đang mở theo tiền tố đã cài: <code className="hp-mono break-all font-semibold">{liveData.workflowPrefix}</code> ·{" "}
                <Link href="/cai-dat" className="font-semibold underline underline-offset-2">
                  Đổi ở Cài đặt
                </Link>
              </p>
            ) : (
              <div id="base-wf-prefix-status" className="space-y-1.5">
                <FlagBannerList flags={[BASE_WORKFLOW_URL_FLAG]} />
                <Link
                  href="/cai-dat"
                  className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-[#0056b3] underline underline-offset-2"
                >
                  Cài tiền tố URL Base Workflow →
                </Link>
              </div>
            )}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {BASE_WORKFLOW_PORTALS.map((portal) => {
                const selected = techWorkflow === portal.key;
                return (
                  <button
                    key={portal.key}
                    type="button"
                    id={`btn-base-portal-${portal.key}`}
                    onClick={() => setTechWorkflow(portal.key)}
                    className={`flex min-h-[56px] min-w-0 flex-col items-start justify-between overflow-hidden rounded-xl border p-3.5 text-left transition-colors ${
                      selected
                        ? "border-[#0056b3] bg-[#0056b3] text-white shadow-xs"
                        : "border-[#d8dfe9] bg-[#f4f6f9] text-[#0f172a] hover:border-[#0056b3] hover:bg-white"
                    }`}
                  >
                    <span className="text-sm font-bold leading-snug">{portal.label}</span>
                    <span className={`mt-1 text-xs ${selected ? "text-blue-100" : "text-[#475569]"}`}>
                      {portal.description}
                    </span>
                    <span className={`hp-mono mt-1.5 w-full break-all text-[11px] font-semibold ${selected ? "text-white/90" : "text-[#0056b3]"}`}>
                      {resolveBasePortalUrl(portal, liveData?.workflowPrefix).replace(/^https?:\/\//, "")}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Quick Report Composer */}
          <section aria-labelledby="base-report-composer-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="base-report-composer-heading" className="text-base font-bold text-[#0f172a]">
                  Soạn nhanh báo cáo chuẩn → {BASE_PORTAL_MAP[techWorkflow].label}
                </h2>
                <p className="text-xs text-[#475569]">
                  Điền nhanh thông tin thực tế tại xưởng — 1 chạm Copy Clipboard &amp; Mở thẳng Base.vn giữ phiên đăng nhập.
                </p>
              </div>
              <button
                type="button"
                id="btn-open-portal-only"
                onClick={() =>
                  void openBaseWorkflowWithPrefill(techWorkflow, { rawText: techPreview }, { contextSource: "base-docs", onToast: showToast })
                }
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white hover:bg-[#004494]"
              >
                Copy &amp; Mở Base.vn ↗
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="tech-customer" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Khách hàng / Nhà máy
                </label>
                <input
                  id="tech-customer"
                  type="text"
                  value={techCustomer}
                  onChange={(e) => setTechCustomer(e.target.value)}
                  placeholder="VD: Công ty Điều Bình Phước"
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a] focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="tech-model" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Dòng máy
                </label>
                <input
                  id="tech-model"
                  type="text"
                  value={techModel}
                  onChange={(e) => setTechModel(e.target.value)}
                  placeholder="VD: P-LQL5 / LQ4 / RC7 / KIX640 Pro"
                  className="hp-mono min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a] focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="tech-serial" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Số Serial máy
                </label>
                <input
                  id="tech-serial"
                  type="text"
                  value={techSerial}
                  onChange={(e) => setTechSerial(e.target.value)}
                  placeholder="Nhập số serial thực tế trên tem máy"
                  className="hp-mono min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a] focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="tech-air" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Áp suất khí (MPa)
                </label>
                <input
                  id="tech-air"
                  type="text"
                  value={techAirMpa}
                  onChange={(e) => setTechAirMpa(e.target.value)}
                  placeholder="VD: 0.65"
                  className="hp-num min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a] focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="tech-volt" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Điện áp nguồn / Tiếp địa
                </label>
                <input
                  id="tech-volt"
                  type="text"
                  value={techVoltage}
                  onChange={(e) => setTechVoltage(e.target.value)}
                  placeholder="VD: 220V ổn áp · Tiếp địa 2.1 Ω"
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a] focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="tech-parts" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Linh kiện / Vật tư sử dụng
                </label>
                <input
                  id="tech-parts"
                  type="text"
                  value={techParts}
                  onChange={(e) => setTechParts(e.target.value)}
                  placeholder="VD: 2 cụm van LD / 1 bộ lọc khí"
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a] focus:bg-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="tech-issue" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Hiện trạng / Mã lỗi ghi nhận
                </label>
                <textarea
                  id="tech-issue"
                  rows={2}
                  value={techIssue}
                  onChange={(e) => setTechIssue(e.target.value)}
                  placeholder="Mô tả lỗi thực tế, mã lỗi biến tần ErrXX, tỷ lệ sót lỗi..."
                  className="w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] p-3 text-sm text-[#0f172a] focus:bg-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="tech-work" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Hạng mục đã xử lý &amp; Kết quả
                </label>
                <textarea
                  id="tech-work"
                  rows={2}
                  value={techWorkDone}
                  onChange={(e) => setTechWorkDone(e.target.value)}
                  placeholder="Các bước căn chỉnh sóng RGB / độ nhạy / thay thế linh kiện và kết quả chạy thử..."
                  className="w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] p-3 text-sm text-[#0f172a] focus:bg-white"
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-3.5 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wide text-[#0056b3]">Xem trước chuỗi dán vào Base.vn</div>
              <pre
                id="tech-report-preview"
                className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[#0f172a]"
              >
                {techPreview}
              </pre>
            </div>

            <button
              type="button"
              id="btn-copy-open-tech-report"
              onClick={() =>
                void openBaseWorkflowWithPrefill(techWorkflow, { rawText: techPreview }, { contextSource: "base-docs", onToast: showToast })
              }
              className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-5 text-base font-bold text-white hover:bg-[#004494]"
            >
              1 chạm Copy &amp; Mở {BASE_PORTAL_MAP[techWorkflow].shortLabel} ↗
            </button>
          </section>
        </div>
      ) : null}

      {/* ===================================================================== */}
      {/* TAB 2: ĐƠN TỪ HRM (CHECK-IN NGOÀI VP + 12 LOẠI ĐƠN + TIÊU ĐỀ CHUẨN)    */}
      {/* ===================================================================== */}
      {activeTab === "hrm" ? (
        <div className="space-y-5">
          {/* Quick GPS Checkin Card */}
          <section aria-labelledby="hrm-checkin-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-3.5">
            <div>
              <h2 id="hrm-checkin-heading" className="text-base font-bold text-[#0f172a]">
                Chấm công điện thoại nhanh (Base Checkin 2026)
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[#475569]">{BASE_HRM_POLICY_2026.workDaySummary}</p>
            </div>

            <div>
              <label htmlFor="hrm-checkin-loc" className="mb-1 block text-xs font-bold text-[#0f172a]">
                Nội dung &amp; Địa điểm công tác (tự ghép vào ghi chú check-in):
              </label>
              <input
                id="hrm-checkin-loc"
                type="text"
                value={checkinLocation}
                onChange={(e) => setCheckinLocation(e.target.value)}
                placeholder="VD: Hỗ trợ máy LQ4 tại Nhà máy Điều Bình Phước"
                className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                id="btn-hrm-checkin-field"
                onClick={() =>
                  void openBaseWorkflowWithPrefill(
                    "cham_cong",
                    { locationNote: checkinLocation },
                    { contextSource: "base-docs-hrm", onToast: showToast },
                  )
                }
                className="inline-flex min-h-[52px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white hover:bg-[#004494]"
              >
                Check-in Ngoài Văn Phòng ↗
              </button>
              <button
                type="button"
                id="btn-hrm-checkin-hl"
                onClick={() =>
                  void openBaseWorkflowWithPrefill(
                    "cham_cong",
                    { rawText: BASE_HRM_POLICY_2026.checkinModes[1]!.notePrefix },
                    { contextSource: "base-docs-hrm", onToast: showToast },
                  )
                }
                className="inline-flex min-h-[52px] items-center justify-center rounded-xl border border-[#0056b3]/40 bg-[#eaf3fc] px-4 text-sm font-bold text-[#0056b3] hover:bg-[#dcebfa]"
              >
                HL · VP Him Lam ↗
              </button>
              <button
                type="button"
                id="btn-hrm-checkin-bp"
                onClick={() =>
                  void openBaseWorkflowWithPrefill(
                    "cham_cong",
                    { rawText: BASE_HRM_POLICY_2026.checkinModes[2]!.notePrefix },
                    { contextSource: "base-docs-hrm", onToast: showToast },
                  )
                }
                className="inline-flex min-h-[52px] items-center justify-center rounded-xl border border-[#0056b3]/40 bg-[#eaf3fc] px-4 text-sm font-bold text-[#0056b3] hover:bg-[#dcebfa]"
              >
                BP · VP Đồng Nai ↗
              </button>
            </div>
          </section>

          {/* Leave Title Builder */}
          <section aria-labelledby="hrm-title-builder-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-3.5">
            <h2 id="hrm-title-builder-heading" className="text-base font-bold text-[#0f172a]">
              Tạo tiêu đề đơn chuẩn Base HRM (12 loại đơn)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="hrm-leave-select" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Chọn loại đơn (4 nhóm):
                </label>
                <select
                  id="hrm-leave-select"
                  value={selectedLeaveId}
                  onChange={(e) => setSelectedLeaveId(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a]"
                >
                  {BASE_HRM_POLICY_2026.leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      [{lt.groupLabel}] {lt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="hrm-leave-date" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Ngày nghỉ / công tác / tăng ca:
                </label>
                <input
                  id="hrm-leave-date"
                  type="date"
                  value={leaveDate}
                  onChange={(e) => setLeaveDate(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a]"
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-3.5 space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wide text-[#0056b3]">Tiêu đề đơn chuẩn (Copy dán Base HRM)</div>
              <div id="hrm-generated-title" className="text-base font-bold text-[#0f172a]">
                {generatedLeaveTitle}
              </div>
              <p className="text-xs text-[#334155]">Quy định áp dụng: {selectedLeave.rule}</p>
            </div>

            {altLeaveTitle && altLeaveTitle !== generatedLeaveTitle ? (
              <div id="hrm-title-discrepancy" className="space-y-2">
                <FlagBannerList flags={[HRM_TITLE_DISCREPANCY_FLAG]} />
                <div className="flex flex-col gap-2 rounded-xl border border-[#fcd34d] bg-[#fffbeb] p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#92400e]">Cách ghi theo biểu mẫu HRM (không có &ldquo;xin&rdquo;)</div>
                    <div id="hrm-generated-title-alt" className="break-words text-sm font-bold text-[#0f172a]">
                      {altLeaveTitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    id="btn-copy-open-hrm-title-alt"
                    onClick={() =>
                      void openBaseWorkflowWithPrefill(
                        "cham_cong",
                        { rawText: altLeaveTitle },
                        { contextSource: "base-docs-hrm", onToast: showToast },
                      )
                    }
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border-2 border-[#92400e]/40 bg-white px-3.5 text-[13px] font-bold text-[#92400e] hover:bg-[#fef3c7]"
                  >
                    Copy cách này &amp; Mở ↗
                  </button>
                </div>
              </div>
            ) : null}

            <button
              type="button"
              id="btn-copy-open-hrm-title"
              onClick={() =>
                void openBaseWorkflowWithPrefill(
                  "cham_cong",
                  { rawText: generatedLeaveTitle },
                  { contextSource: "base-docs-hrm", onToast: showToast },
                )
              }
              className="inline-flex min-h-[52px] w-full items-center justify-center rounded-xl bg-[#0056b3] px-5 text-sm font-bold text-white hover:bg-[#004494]"
            >
              Copy tiêu đề &amp; Mở Base HRM (hopphat.base.vn/me) ↗
            </button>
          </section>

          {/* 12 Leave Types Reference + Advance Notice Rules */}
          <section aria-labelledby="hrm-ref-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="hrm-ref-heading" className="text-base font-bold text-[#0f172a]">
                Tra cứu 12 loại đơn &amp; Thời hạn báo trước (100% offline)
              </h2>
              <input
                id="hrm-policy-search"
                type="search"
                aria-label="Lọc 12 loại đơn Base HRM"
                value={hrmSearch}
                onChange={(e) => setHrmSearch(e.target.value)}
                placeholder="Lọc loại đơn (OT, phép, quên chấm công...)"
                className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm sm:w-72"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {BASE_HRM_POLICY_2026.advanceNoticeRules.map((r) => (
                <div key={r.range} className="rounded-xl border border-amber-300/70 bg-amber-50 p-3">
                  <div className="text-xs font-bold text-amber-950">{r.range}</div>
                  <div className="mt-0.5 text-xs text-amber-900">{r.notice}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {filteredLeaveTypes.map((lt) => (
                <div key={lt.id} className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#0f172a]">{lt.label}</span>
                    <span className="rounded-md bg-[#eaf3fc] px-2 py-0.5 text-[10px] font-bold text-[#0056b3]">
                      {lt.groupLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">{lt.rule}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {/* ===================================================================== */}
      {/* TAB 3: HỒ SƠ HSTT (BANNER NHẮC HẠN + 5 MÃ + TÍNH CTP + XUẤT PDF)      */}
      {/* ===================================================================== */}
      {activeTab === "hstt" ? (
        <div className="space-y-5">
          {/* 4 Mandatory Warning Rules Banner */}
          <section aria-labelledby="hstt-rules-heading" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
            <h2 id="hstt-rules-heading" className="text-sm font-bold text-amber-950">
              Quy tắc bắt buộc Hồ sơ Thanh toán ({HSTT_POLICY_2026.code} · hiệu lực {HSTT_POLICY_2026.effectiveDate})
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {HSTT_POLICY_2026.mandatoryRules.map((rule) => (
                <div key={rule.id} className="rounded-xl border border-amber-200 bg-white/90 p-3">
                  <div className="text-xs font-bold text-amber-950">{rule.title}</div>
                  <p className="mt-0.5 text-xs text-[#475569]">{rule.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 5 HSTT Code Generator */}
          <section aria-labelledby="hstt-code-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-3.5">
            <h2 id="hstt-code-heading" className="text-base font-bold text-[#0f172a]">
              Tạo nhanh 5 mẫu Số chứng từ HSTT (VD chuẩn: {HSTT_POLICY_2026.exampleCode})
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="hstt-prefix-select" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Loại chứng từ (PL01–PL05):
                </label>
                <select
                  id="hstt-prefix-select"
                  value={hsttPrefix}
                  onChange={(e) => setHsttPrefix(e.target.value as HsttPrefixCode)}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a]"
                >
                  {HSTT_POLICY_2026.codeTemplates.map((tpl) => (
                    <option key={tpl.prefix} value={tpl.prefix}>
                      {tpl.appendix} · {tpl.prefix} — {tpl.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="hstt-code-date" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Ngày lập chứng từ:
                </label>
                <input
                  id="hstt-code-date"
                  type="date"
                  value={hsttDate}
                  onChange={(e) => setHsttDate(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm text-[#0f172a]"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2.5 rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-xs font-bold uppercase text-[#0056b3]">Số chứng từ HSTT chuẩn</div>
                <div id="hstt-generated-code" className="hp-mono mt-0.5 text-lg font-extrabold text-[#0f172a]">
                  {generatedHsttCode}
                </div>
              </div>
              <button
                type="button"
                id="btn-copy-open-hstt-code"
                onClick={() =>
                  void openBaseWorkflowWithPrefill(
                    "de_xuat",
                    { rawText: generatedHsttCode },
                    { contextSource: "base-docs-hstt", onToast: showToast },
                  )
                }
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white hover:bg-[#004494]"
              >
                Copy mã &amp; Mở Base Request ↗
              </button>
            </div>
          </section>

          {/* Business Trip Budget & Settlement Calculator (Quy chế 003/TCKT) */}
          <section aria-labelledby="trip-calc-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-4">
            <div>
              <h2 id="trip-calc-heading" className="text-base font-bold text-[#0f172a]">
                Máy tính Dự toán &amp; Quyết toán Công tác phí (Quy chế {FINANCE_POLICY_003.code})
              </h2>
              <p className="mt-0.5 text-xs text-[#475569]">
                Tự áp trần lưu trú {formatVndCurrency(tripBudget.lodgingCapPerNightVnd)}/đêm, phụ cấp 150k/ngày (qua đêm), cảnh báo chuyển khoản &gt;= 5 triệu &amp; thẩm quyền duyệt.
              </p>
            </div>
            <FlagBannerList flags={[PER_DIEM_DISCREPANCY_FLAG]} />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="trip-dest" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Nơi đến công tác / Khách hàng
                </label>
                <input
                  id="trip-dest"
                  type="text"
                  value={tripDestination}
                  onChange={(e) => setTripDestination(e.target.value)}
                  placeholder="VD: Bình Phước — NM Điều Hoàng Sơn"
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="trip-from" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Từ ngày
                </label>
                <input
                  id="trip-from"
                  type="date"
                  value={tripFromDate}
                  onChange={(e) => setTripFromDate(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="trip-to" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Đến ngày
                </label>
                <input
                  id="trip-to"
                  type="date"
                  value={tripToDate}
                  onChange={(e) => setTripToDate(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="trip-purpose" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Nội dung công tác
                </label>
                <input
                  id="trip-purpose"
                  type="text"
                  value={tripPurpose}
                  onChange={(e) => setTripPurpose(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="trip-type" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Hình thức công tác
                </label>
                <select
                  id="trip-type"
                  value={tripType}
                  onChange={(e) => setTripType(e.target.value as "domestic" | "international" | "with_expert")}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                >
                  <option value="domestic">Trong nước (150.000 VNĐ/ngày)</option>
                  <option value="with_expert">Đi cùng chuyên gia (150.000 VNĐ/ngày)</option>
                  <option value="international">Nước ngoài (15 USD/ngày)</option>
                </select>
              </div>
              <div>
                <label htmlFor="trip-days" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Số ngày công tác
                </label>
                <input
                  id="trip-days"
                  type="number"
                  min={0}
                  max={90}
                  value={tripDays}
                  onChange={(e) => setTripDays(Math.max(0, Math.min(90, Math.trunc(Number(e.target.value) || 0))))}
                  className="hp-num min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="trip-nights" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Số đêm lưu trú (qua đêm mới tính PC)
                </label>
                <input
                  id="trip-nights"
                  type="number"
                  min={0}
                  max={90}
                  value={tripNights}
                  onChange={(e) => setTripNights(Math.max(0, Math.min(90, Math.trunc(Number(e.target.value) || 0))))}
                  className="hp-num min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div className="flex items-end">
                <label className="flex min-h-[48px] w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-xs font-bold text-[#0f172a]">
                  <input
                    id="trip-has-invoice"
                    type="checkbox"
                    checked={hasLodgingInvoice}
                    onChange={(e) => setHasLodgingInvoice(e.target.checked)}
                    className="h-[22px] w-[22px] shrink-0 accent-[#0056b3]"
                  />
                  <span>Có hóa đơn lưu trú GTGT (không HĐ: trần 300k/đêm)</span>
                </label>
              </div>
              <div>
                <label htmlFor="trip-lodging" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Tiền phòng thực tế / đêm (VNĐ)
                </label>
                <input
                  id="trip-lodging"
                  type="number"
                  min={0}
                  step={10000}
                  value={actualLodgingPerNight}
                  onChange={(e) => setActualLodgingPerNight(Math.max(0, Number(e.target.value) || 0))}
                  className="hp-num min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="trip-transport" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Chi phí di chuyển / xăng / vé (VNĐ)
                </label>
                <input
                  id="trip-transport"
                  type="number"
                  min={0}
                  step={10000}
                  value={transportVnd}
                  onChange={(e) => setTransportVnd(Math.max(0, Number(e.target.value) || 0))}
                  className="hp-num min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="trip-other" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Chi phí hợp lệ khác (VNĐ)
                </label>
                <input
                  id="trip-other"
                  type="number"
                  min={0}
                  step={10000}
                  value={otherExpenseVnd}
                  onChange={(e) => setOtherExpenseVnd(Math.max(0, Number(e.target.value) || 0))}
                  className="hp-num min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="trip-advanced" className="mb-1 block text-xs font-bold text-[#0f172a]">
                  Số tiền đã tạm ứng (cho PL05 quyết toán)
                </label>
                <input
                  id="trip-advanced"
                  type="number"
                  min={0}
                  step={50000}
                  value={advancedAmountVnd}
                  onChange={(e) => setAdvancedAmountVnd(Math.max(0, Number(e.target.value) || 0))}
                  className="hp-num min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6f9] px-3 text-sm"
                />
              </div>
            </div>

            {/* Budget Summary Strip */}
            <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-3.5 sm:grid-cols-3">
              <div>
                <div className="text-[11px] font-bold uppercase text-[#0056b3]">Tổng dự toán / thực chi</div>
                <div id="trip-grand-total" className="hp-num mt-0.5 text-lg font-extrabold text-[#0f172a]">
                  {formatVndCurrency(tripBudget.grandTotalVnd)}
                </div>
                <div className="text-[11px] text-[#475569]">
                  PC: {formatVndCurrency(tripBudget.perDiemTotalVnd)} · Phòng: {formatVndCurrency(tripBudget.lodgingTotalApprovedVnd)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-[#0056b3]">Thẩm quyền phê duyệt</div>
                <div id="trip-approval-tier" className="mt-0.5 text-sm font-bold text-[#0f172a]">
                  {tripBudget.approvalAuthority}
                </div>
                <div className="text-[11px] text-[#475569]">Mức: {tripBudget.approvalRangeLabel}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-[#0056b3]">Quyết toán (nếu đã tạm ứng)</div>
                <div className="hp-num mt-0.5 text-sm font-bold text-[#0f172a]">
                  {tripBudget.settlementDeltaVnd >= 0
                    ? `Chi bổ sung: ${formatVndCurrency(tripBudget.settlementDeltaVnd)}`
                    : `Hoàn quỹ: ${formatVndCurrency(Math.abs(tripBudget.settlementDeltaVnd))}`}
                </div>
                <div className="text-[11px] text-[#475569]">
                  {tripBudget.requiresBankTransfer ? "Bắt buộc chuyển khoản" : "Tiền mặt / Chuyển khoản"}
                </div>
              </div>
            </div>

            {tripBudget.warnings.length > 0 ? (
              <div className="space-y-1.5 rounded-xl border border-amber-400/70 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                {tripBudget.warnings.map((w, idx) => (
                  <p key={idx}>⚠ {w}</p>
                ))}
              </div>
            ) : null}

            {/* Offline PDF Export Buttons (PL04, PL05, PL07) + Save Advance */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                id="btn-pdf-pl04"
                disabled={pdfBusyKind !== null}
                onClick={() => void handleExportHsttPdf("PL04")}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-3 text-xs font-bold text-white hover:bg-[#004494] disabled:opacity-60"
              >
                {pdfBusyKind === "PL04" ? "Đang tạo PL04…" : "Xuất PDF PL04 ĐNTU-CTP"}
              </button>
              <button
                type="button"
                id="btn-pdf-pl05"
                disabled={pdfBusyKind !== null}
                onClick={() => void handleExportHsttPdf("PL05")}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0056b3] px-3 text-xs font-bold text-white hover:bg-[#004494] disabled:opacity-60"
              >
                {pdfBusyKind === "PL05" ? "Đang tạo PL05…" : "Xuất PDF PL05 ĐNTTTU-CTP"}
              </button>
              <button
                type="button"
                id="btn-pdf-pl07"
                disabled={pdfBusyKind !== null}
                onClick={() => void handleExportHsttPdf("PL07")}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#0056b3] bg-white px-3 text-xs font-bold text-[#0056b3] hover:bg-[#eaf3fc] disabled:opacity-60"
              >
                {pdfBusyKind === "PL07" ? "Đang tạo PL07…" : "Xuất PDF PL07 Giấy đi đường"}
              </button>
              <button
                type="button"
                id="btn-track-advance-30d"
                onClick={() => void handleSaveAdvanceFromCalc()}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-emerald-600 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                + Theo dõi hạn hoàn ứng 30 ngày
              </button>
            </div>

            {pdfResult ? (
              <div role="status" className="rounded-xl border border-emerald-400/60 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                ✓ Đã xuất PDF thành công: <code className="hp-mono">{pdfResult.displayPath}</code> ({pdfResult.sizeKb} KB).
              </div>
            ) : null}

            {/* Mandatory Document Checklist */}
            <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3.5 space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wide text-[#334155]">
                Checklist chứng từ công tác phí bắt buộc (MST 0314484873)
              </div>
              <ul className="space-y-1 text-xs leading-relaxed text-[#475569]">
                {HSTT_POLICY_2026.travelChecklist.map((line, i) => (
                  <li key={i}>✓ {line}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      ) : null}

      {/* ===================================================================== */}
      {/* TAB 4: THEO DÕI HOÀN ỨNG 30 NGÀY + 15 BẢN COPY GẦN ĐÂY + TẢI N8N      */}
      {/* ===================================================================== */}
      {activeTab === "tracking" ? (
        <div className="space-y-5">
          {/* Advance 30-day Countdown Tracker */}
          <section aria-labelledby="advance-tracker-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-4">
            <div>
              <h2 id="advance-tracker-heading" className="text-base font-bold text-[#0f172a]">
                Theo dõi khoản đã tạm ứng (Đếm ngược 30 ngày hoàn ứng)
              </h2>
              <p className="mt-0.5 text-xs text-[#475569]">
                Cảnh báo đỏ/vàng khi còn &lt;= 7 ngày — quá 30 ngày chưa quyết toán sẽ bị trừ vào kỳ lương gần nhất.
              </p>
            </div>

            <form onSubmit={(e) => void handleAddManualAdvance(e)} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-[#f4f6f9] p-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="adv-code" className="mb-1 block text-[11px] font-bold text-[#334155]">
                  Mã ĐNTU (để trống tự tạo)
                </label>
                <input
                  id="adv-code"
                  type="text"
                  value={newAdvCode}
                  onChange={(e) => setNewAdvCode(e.target.value)}
                  placeholder="ĐNTU-CTP/HPT/..."
                  className="hp-mono min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-2.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="adv-dest" className="mb-1 block text-[11px] font-bold text-[#334155]">
                  Khách hàng / Điểm đến
                </label>
                <input
                  id="adv-dest"
                  type="text"
                  value={newAdvDestination}
                  onChange={(e) => setNewAdvDestination(e.target.value)}
                  placeholder="VD: Bình Phước"
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-2.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="adv-amount" className="mb-1 block text-[11px] font-bold text-[#334155]">
                  Số tiền tạm ứng (VNĐ)
                </label>
                <input
                  id="adv-amount"
                  type="number"
                  min={0}
                  step={50000}
                  value={newAdvAmount}
                  onChange={(e) => setNewAdvAmount(e.target.value)}
                  placeholder="VD: 3000000"
                  className="hp-num min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-2.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="adv-date" className="mb-1 block text-[11px] font-bold text-[#334155]">
                  Ngày nhận tạm ứng
                </label>
                <input
                  id="adv-date"
                  type="date"
                  value={newAdvDate}
                  onChange={(e) => setNewAdvDate(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#cbd5e1] bg-white px-2.5 text-xs"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  id="btn-add-advance"
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#0056b3] px-3 text-xs font-bold text-white hover:bg-[#004494]"
                >
                  + Thêm khoản tạm ứng
                </button>
              </div>
            </form>

            {(liveData?.advances ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8fafc] p-4 text-center text-xs text-[#64748b]">
                Chưa có khoản tạm ứng nào đang theo dõi.
              </p>
            ) : (
              <div className="space-y-2.5">
                {(liveData?.advances ?? []).map((item) => {
                  const cd = computeAdvanceCountdown(item.advanceDate);
                  const isSettled = item.status === "settled";
                  const badgeTone = isSettled
                    ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                    : cd.severity === "overdue"
                      ? "bg-red-100 text-red-900 border-red-300"
                      : cd.severity === "warning"
                        ? "bg-amber-100 text-amber-950 border-amber-300"
                        : "bg-sky-100 text-sky-900 border-sky-300";
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-2.5 rounded-xl border border-[#d8dfe9] bg-[#f8fafc] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="hp-mono text-xs font-bold text-[#0f172a]">{item.documentCode}</span>
                          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badgeTone}`}>
                            {isSettled
                              ? "✓ Đã hoàn ứng"
                              : cd.remainingDays < 0
                                ? `QUÁ HẠN ${Math.abs(cd.remainingDays)} ngày`
                                : `Còn ${cd.remainingDays}/30 ngày (Hạn ${cd.dueDateVn})`}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-[#0056b3] hp-num">{formatVndCurrency(item.amountVnd)}</div>
                        <div className="text-xs text-[#475569]">
                          {item.customerOrDestination} · Ngày nhận: {formatVnDate(item.advanceDate)}
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleAdvanceSettled(item)}
                          className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#cbd5e1] bg-white px-3 text-xs font-bold text-[#0f172a] hover:border-[#0056b3]"
                        >
                          {isSettled ? "Mở lại" : "Đã hoàn ứng"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAdvance(item.id)}
                          className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          Xoá
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 15 Recent Copied Reports */}
          <section aria-labelledby="recent-copies-heading" className="rounded-2xl border border-[#d8dfe9] bg-white p-4 sm:p-5 space-y-3">
            <h2 id="recent-copies-heading" className="text-base font-bold text-[#0f172a]">
              15 bản copy gần nhất (Copy lại &amp; Mở Base 1 chạm)
            </h2>
            {(liveData?.history ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8fafc] p-4 text-center text-xs text-[#64748b]">
                Chưa có lịch sử copy nào. Mọi thao tác Copy &amp; Mở Base.vn từ app sẽ tự động lưu tại đây.
              </p>
            ) : (
              <div className="space-y-2.5">
                {(liveData?.history ?? []).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-2.5 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#eaf3fc] px-2 py-0.5 text-[11px] font-bold text-[#0056b3]">
                          {entry.workflowLabel}
                        </span>
                        <span className="text-[11px] text-[#64748b]">{formatVnDate(entry.createdAt)}</span>
                      </div>
                      <p className="line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-[#334155]">
                        {entry.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void openBaseWorkflowWithPrefill(
                          entry.workflowKey,
                          { rawText: entry.content },
                          { contextSource: "recent-recopy", skipHistory: true, onToast: showToast },
                        )
                      }
                      className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl bg-[#0056b3] px-3.5 text-xs font-bold text-white hover:bg-[#004494]"
                    >
                      Copy lại &amp; Mở Base ↗
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Download n8n Morning Ops Briefing Workflow JSON */}
          <section aria-labelledby="n8n-download-heading" className="rounded-2xl border border-[#bfdbfe] bg-[#eff6ff] p-4 sm:p-5 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#0056b3]">
                  Tự động hóa 07:00 sáng T2–T7
                </div>
                <h2 id="n8n-download-heading" className="text-base font-bold text-[#0f172a]">
                  Workflow n8n &ldquo;Morning Ops Briefing Agent&rdquo;
                </h2>
                <p className="text-xs leading-relaxed text-[#334155]">
                  Bộ 2 workflow chuẩn n8n (chạy tốt trên cả n8n Cloud &amp; self-host, không cần <code className="hp-mono">$env</code>): Workflow 1 lắng nghe IMAP Hợp Phát (<code className="hp-mono">pro207.emailserver.vn:993</code>) tách việc Base.vn &amp; Email công việc; Workflow 2 chạy 07:00 dùng Gemini lập kế hoạch 6 mục gửi Telegram.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <a
                  id="btn-download-n8n-workflow"
                  href={assetPath("/n8n/morning-ops-briefing-workflow.json")}
                  download="morning-ops-briefing-workflow.json"
                  className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white hover:bg-[#004494]"
                >
                  ⬇ Tải Workflow 2 (07:00 Briefing)
                </a>
                <a
                  id="btn-download-n8n-imap"
                  href={assetPath("/n8n/imap-inbox-collector-workflow.json")}
                  download="imap-inbox-collector-workflow.json"
                  className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl border border-[#0056b3] bg-white px-4 text-sm font-bold text-[#0056b3] hover:bg-[#dbeafe]"
                >
                  ⬇ Tải Workflow 1 (IMAP Trigger)
                </a>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
