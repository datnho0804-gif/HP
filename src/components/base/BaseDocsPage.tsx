"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { FINANCE_POLICY_003, type FinanceRankId } from "@/data/base-policies";
import {
  computeAdvanceCountdown,
  formatVndCurrency,
  loadLocalEmployeeProfile,
  saveEmployeeProfile,
  type BaseAdvanceRecord,
  type BaseCopyHistoryRecord,
  type BaseEmployeeProfile,
} from "@/lib/base-integration";
import { SETTING_KEYS, getDb } from "@/lib/db";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { IconAlertTriangle, IconCheck } from "@/components/ui/NativeIcons";
import { TechWorkflowTab } from "@/components/base/tabs/TechWorkflowTab";
import { HrmLeaveTab } from "@/components/base/tabs/HrmLeaveTab";
import { HsttFinanceTab } from "@/components/base/tabs/HsttFinanceTab";
import { HistoryTrackerTab } from "@/components/base/tabs/HistoryTrackerTab";
import { HopphatMailPanel } from "@/components/mail/HopphatMailPanel";

type BaseDocsTab = "ky-thuat" | "hrm" | "hstt" | "tracking" | "mail";

const BASE_DOCS_TABS = [
  { id: "ky-thuat" as const, label: "1. Kỹ thuật", shortLabel: "Kỹ thuật" },
  { id: "hrm" as const, label: "2. Đơn từ HRM", shortLabel: "Đơn từ HRM" },
  { id: "hstt" as const, label: "3. Hồ sơ HSTT", shortLabel: "Hồ sơ HSTT" },
  { id: "tracking" as const, label: "4. Theo dõi & Gần đây", shortLabel: "Theo dõi" },
  { id: "mail" as const, label: "5. Hộp thư IMAP", shortLabel: "Hộp thư" },
] as const;

function parseTab(raw: string | null): BaseDocsTab {
  const v = (raw || "").trim().toLowerCase();
  if (v === "hrm" || v === "hstt" || v === "tracking" || v === "ky-thuat" || v === "mail") return v;
  return "ky-thuat";
}

export function BaseDocsPage() {
  const { isCustomer } = useUiPreferences();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<BaseDocsTab>(() => parseTab(searchParams.get("tab")));
  const [toast, setToast] = useState<string | null>(null);

  const [profile, setProfile] = useState<BaseEmployeeProfile>(() => loadLocalEmployeeProfile());
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [showProfileEditor, setShowProfileEditor] = useState(false);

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

  if (isCustomer) {
    return (
      <div className="hp-panel space-y-3 p-5 text-sm font-semibold text-[var(--hp-ink)]">
        <h1 className="text-lg font-bold">Phân hệ nội bộ kỹ sư Hợp Phát</h1>
        <p className="text-xs font-normal text-[var(--hp-muted)]">
          Mục Hồ sơ &amp; Giấy tờ Base.vn chỉ dành cho kỹ sư dịch vụ nội bộ và tự động ẩn ở chế độ Khách hàng.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#0056b3] px-4 text-sm font-bold text-white"
        >
          Về Trang chủ
        </Link>
      </div>
    );
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const saved = await saveEmployeeProfile(profile);
    setProfile(saved);
    setProfileSavedMsg("Đã lưu thông tin nhân viên — áp dụng cho mọi đơn HRM, mã HSTT và PDF.");
    setShowProfileEditor(false);
  }

  const openAdvances = (liveData?.advances ?? []).filter((a) => a.status === "open");
  const urgentAdvanceCount = openAdvances.filter((a) => computeAdvanceCountdown(a.advanceDate).remainingDays <= 7).length;

  return (
    <div className="space-y-4">
      {/* Compact Header & Persistent Employee Profile */}
      <div className="hp-panel p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[20px] font-bold leading-tight tracking-tight text-[var(--hp-ink)] sm:text-[24px]">
              Hồ sơ &amp; Giấy tờ Base.vn
            </h1>
            <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
              Cổng Base Workflow, chấm công GPS, 12 đơn HRM, dự toán 003/TCKT &amp; theo dõi hoàn ứng.
            </p>
          </div>
          <button
            type="button"
            id="btn-toggle-employee-profile"
            onClick={() => setShowProfileEditor((v) => !v)}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3.5 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
          >
            {showProfileEditor ? "Thu gọn" : "Thông tin NV"}
          </button>
        </div>

        {/* Summary strip */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2 text-xs text-[var(--hp-muted)]">
          <span className="font-bold text-[var(--hp-ink)]">{profile.fullName}</span>
          <span>·</span>
          <span>{profile.department}</span>
          <span>·</span>
          <span className="hp-mono font-semibold text-[var(--hp-blue)]">
            Mã NV: {profile.employeeCode || "Chưa nhập"}
          </span>
          {urgentAdvanceCount > 0 ? (
            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-red-500/12 px-2.5 py-0.5 text-[11px] font-bold text-red-700 dark:text-red-300">
              <IconAlertTriangle size={13} />
              <span>{urgentAdvanceCount} tạm ứng sắp/quá hạn</span>
            </span>
          ) : null}
        </div>

        {profileSavedMsg ? (
          <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            <IconCheck size={14} />
            <span>{profileSavedMsg}</span>
          </div>
        ) : null}

        {showProfileEditor ? (
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div>
              <label htmlFor="base-prof-name" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
                Họ và tên NV
              </label>
              <input
                id="base-prof-name"
                type="text"
                value={profile.fullName}
                onChange={(e) => setProfile((p) => ({ ...p, fullName: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
              />
            </div>
            <div>
              <label htmlFor="base-prof-dept" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
                Phòng ban
              </label>
              <input
                id="base-prof-dept"
                type="text"
                value={profile.department}
                onChange={(e) => setProfile((p) => ({ ...p, department: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
              />
            </div>
            <div>
              <label htmlFor="base-prof-code" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
                Mã nhân viên (VD: 260116)
              </label>
              <input
                id="base-prof-code"
                type="text"
                value={profile.employeeCode}
                onChange={(e) => setProfile((p) => ({ ...p, employeeCode: e.target.value }))}
                placeholder="VD: 260116"
                className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
              />
            </div>
            <div>
              <label htmlFor="base-prof-rank" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
                Cấp bậc (định mức 003/TCKT)
              </label>
              <select
                id="base-prof-rank"
                value={profile.rankId}
                onChange={(e) => setProfile((p) => ({ ...p, rankId: e.target.value as FinanceRankId }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
              >
                {FINANCE_POLICY_003.ranks.map((r) => (
                  <option key={r.id} value={r.id}>
                    {`${r.label} (PC ${formatVndCurrency(r.perDiemDomesticVnd)}/ngày)`}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                id="btn-save-employee-profile"
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#0056b3] px-5 text-sm font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
              >
                Lưu Thông tin NV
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
          className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-200"
        >
          <IconCheck size={16} />
          <span>{toast}</span>
        </div>
      ) : null}

      {/* 5 Segmented Tabs */}
      <SegmentedNav
        ariaLabel="5 phân mục Hồ sơ, Giấy tờ Base.vn và Hộp thư IMAP"
        items={BASE_DOCS_TABS}
        activeId={activeTab}
        onSelect={setActiveTab}
        idPrefix="btn-basedocs-tab"
      />

      {activeTab === "ky-thuat" ? (
        <TechWorkflowTab
          profile={profile}
          workflowPrefix={liveData?.workflowPrefix ?? ""}
          onToast={showToast}
        />
      ) : null}

      {activeTab === "hrm" ? (
        <HrmLeaveTab profile={profile} onToast={showToast} />
      ) : null}

      {activeTab === "hstt" ? (
        <HsttFinanceTab
          profile={profile}
          onToast={showToast}
          onSwitchToTracking={() => setActiveTab("tracking")}
        />
      ) : null}

      {activeTab === "tracking" ? (
        <HistoryTrackerTab
          profile={profile}
          advances={liveData?.advances ?? []}
          history={liveData?.history ?? []}
          onToast={showToast}
        />
      ) : null}

      {/* ===================================================================== */}
      {/* TAB 5: HỘP THƯ IMAP HỢP PHÁT (dat.nguyen@hopphattech.com.vn · 993)    */}
      {/* ===================================================================== */}
      {activeTab === "mail" ? <HopphatMailPanel /> : null}
    </div>
  );
}
