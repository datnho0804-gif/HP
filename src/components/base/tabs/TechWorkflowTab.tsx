"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  BASE_PORTAL_MAP,
  BASE_WORKFLOW_PORTALS,
  BASE_WORKFLOW_URL_FLAG,
  resolveBasePortalUrl,
  type BaseWorkflowKey,
} from "@/data/base-policies";
import {
  formatBaseTechnicalReport,
  openBaseWorkflowWithPrefill,
  type BaseEmployeeProfile,
} from "@/lib/base-integration";
import { sendQuickTelegramOrShare } from "@/lib/telegram-client";
import { FlagBannerList } from "@/components/ui/DataStatusPrimitives";
import { IconChevronRight, IconExternalLink, IconSend } from "@/components/ui/NativeIcons";

export interface TechWorkflowTabProps {
  profile: BaseEmployeeProfile;
  workflowPrefix: string;
  onToast: (msg: string) => void;
}

export function TechWorkflowTab({ profile, workflowPrefix, onToast }: TechWorkflowTabProps) {
  const [techWorkflow, setTechWorkflow] = useState<BaseWorkflowKey>("khac_phuc_su_co");
  const [techCustomer, setTechCustomer] = useState("");
  const [techModel, setTechModel] = useState("");
  const [techSerial, setTechSerial] = useState("");
  const [techAirMpa, setTechAirMpa] = useState("");
  const [techVoltage, setTechVoltage] = useState("");
  const [techIssue, setTechIssue] = useState("");
  const [techWorkDone, setTechWorkDone] = useState("");
  const [techParts, setTechParts] = useState("");
  const [sendingTg, setSendingTg] = useState(false);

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
    [
      techWorkflow,
      techCustomer,
      techModel,
      techSerial,
      techAirMpa,
      techVoltage,
      techIssue,
      techWorkDone,
      techParts,
      profile.fullName,
    ],
  );

  async function handleSendTelegram() {
    setSendingTg(true);
    try {
      const res = await sendQuickTelegramOrShare(techPreview, BASE_PORTAL_MAP[techWorkflow].label);
      onToast(res.message);
    } finally {
      setSendingTg(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Grouped Inset List — 7 cổng Base chính thức */}
      <section aria-labelledby="base-wf-grid-heading" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 id="base-wf-grid-heading" className="hp-kicker">
            Cổng Base Workflow chính thức ({BASE_WORKFLOW_PORTALS.length})
          </h2>
          <Link
            href="/cai-dat"
            className="text-xs font-bold text-[var(--hp-blue)] hover:underline"
          >
            {workflowPrefix ? "Đổi tiền tố" : "Cài tiền tố"}
          </Link>
        </div>

        {workflowPrefix ? (
          <p
            id="base-wf-prefix-status"
            className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200"
          >
            Tiền tố đang dùng: <code className="hp-mono break-all font-semibold">{workflowPrefix}</code>
          </p>
        ) : (
          <div id="base-wf-prefix-status">
            <FlagBannerList flags={[BASE_WORKFLOW_URL_FLAG]} />
          </div>
        )}

        <div className="hp-panel overflow-hidden divide-y divide-[var(--hp-border)]">
          {BASE_WORKFLOW_PORTALS.map((portal) => {
            const selected = techWorkflow === portal.key;
            return (
              <button
                key={portal.key}
                type="button"
                id={`btn-base-portal-${portal.key}`}
                onClick={() => setTechWorkflow(portal.key)}
                className={`flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:scale-[0.99] ${
                  selected
                    ? "bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]"
                    : "text-[var(--hp-ink)] hover:bg-[var(--hp-subpanel)]"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold">{portal.label}</span>
                    {selected ? (
                      <span className="shrink-0 rounded-full bg-[#0056b3] px-2 py-0.5 text-[10px] font-bold text-white">
                        Đang chọn
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">{portal.description}</div>
                  <div className="hp-mono mt-0.5 truncate text-[11px] text-[var(--hp-blue)]">
                    {resolveBasePortalUrl(portal, workflowPrefix).replace(/^https?:\/\//, "")}
                  </div>
                </div>
                <IconChevronRight size={17} className={selected ? "text-[var(--hp-blue)]" : "text-[var(--hp-muted)]"} />
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick Report Composer */}
      <section aria-labelledby="base-report-composer-heading" className="hp-panel p-4 sm:p-5 space-y-4">
        <div>
          <h2 id="base-report-composer-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
            Soạn báo cáo · {BASE_PORTAL_MAP[techWorkflow].shortLabel}
          </h2>
          <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
            Nhập thông số thực tế rồi 1 chạm Copy &amp; Mở Base.vn hoặc gửi sang Telegram.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="tech-customer" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Khách hàng / Nhà máy
            </label>
            <input
              id="tech-customer"
              type="text"
              value={techCustomer}
              onChange={(e) => setTechCustomer(e.target.value)}
              placeholder="VD: Công ty Điều Bình Phước"
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="tech-model" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Dòng máy
            </label>
            <input
              id="tech-model"
              type="text"
              value={techModel}
              onChange={(e) => setTechModel(e.target.value)}
              placeholder="VD: P-LQL5 / LQ4 / RC7"
              className="hp-mono min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="tech-serial" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Số Serial máy
            </label>
            <input
              id="tech-serial"
              type="text"
              value={techSerial}
              onChange={(e) => setTechSerial(e.target.value)}
              placeholder="Số serial trên tem máy"
              className="hp-mono min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="tech-air" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Áp suất khí (MPa)
            </label>
            <input
              id="tech-air"
              type="text"
              value={techAirMpa}
              onChange={(e) => setTechAirMpa(e.target.value)}
              placeholder="VD: 0.65"
              className="hp-num min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="tech-volt" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Điện áp nguồn / Tiếp địa
            </label>
            <input
              id="tech-volt"
              type="text"
              value={techVoltage}
              onChange={(e) => setTechVoltage(e.target.value)}
              placeholder="VD: 220V ổn áp · Tiếp địa 2.1 Ω"
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div>
            <label htmlFor="tech-parts" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Linh kiện / Vật tư sử dụng
            </label>
            <input
              id="tech-parts"
              type="text"
              value={techParts}
              onChange={(e) => setTechParts(e.target.value)}
              placeholder="VD: 2 cụm van LD / 1 bộ lọc khí"
              className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="tech-issue" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Hiện trạng / Mã lỗi ghi nhận
            </label>
            <textarea
              id="tech-issue"
              rows={2}
              value={techIssue}
              onChange={(e) => setTechIssue(e.target.value)}
              placeholder="Mô tả lỗi thực tế, mã lỗi biến tần ErrXX, tỷ lệ sót lỗi..."
              className="w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] p-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="tech-work" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              Hạng mục đã xử lý &amp; Kết quả
            </label>
            <textarea
              id="tech-work"
              rows={2}
              value={techWorkDone}
              onChange={(e) => setTechWorkDone(e.target.value)}
              placeholder="Các bước căn chỉnh sóng RGB / độ nhạy / thay linh kiện và kết quả..."
              className="w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] p-3 text-sm text-[var(--hp-ink)]"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--hp-blue)]">
            Xem trước nội dung gửi
          </div>
          <pre
            id="tech-report-preview"
            className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--hp-ink)]"
          >
            {techPreview}
          </pre>
        </div>

        {/* 1 Primary CTA (#0056b3) + 1 Secondary Telegram button */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            id="btn-copy-open-tech-report"
            onClick={() =>
              void openBaseWorkflowWithPrefill(
                techWorkflow,
                { rawText: techPreview },
                { contextSource: "base-docs", onToast },
              )
            }
            className="inline-flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-5 text-sm font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
          >
            <span>Copy &amp; Mở {BASE_PORTAL_MAP[techWorkflow].shortLabel}</span>
            <IconExternalLink size={16} />
          </button>
          <button
            type="button"
            id="btn-tech-send-telegram"
            disabled={sendingTg}
            onClick={() => void handleSendTelegram()}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-4 text-sm font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98] disabled:opacity-60"
          >
            <IconSend size={16} />
            <span>{sendingTg ? "Đang gửi…" : "Gửi Telegram"}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
