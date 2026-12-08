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
  type BaseEmployeeProfile,
} from "@/lib/base-integration";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { FlagBannerList } from "@/components/ui/DataStatusPrimitives";
import { IconChevronRight, IconCopy, IconExternalLink, IconSend } from "@/components/ui/NativeIcons";
import { VoiceQuickReportSheet } from "@/components/base/VoiceQuickReportSheet";

export interface TechWorkflowTabProps {
  profile: BaseEmployeeProfile;
  workflowPrefix: string;
  onToast: (msg: string) => void;
}

export function TechWorkflowTab({ profile, workflowPrefix, onToast }: TechWorkflowTabProps) {
  const { confirmBaseWorkflow, confirmTelegramSend } = useBaseActionConfirm();
  const [techWorkflow, setTechWorkflow] = useState<BaseWorkflowKey>("mo_may");
  const [techCustomer, setTechCustomer] = useState("");
  const [techModel, setTechModel] = useState("");
  const [techSerial, setTechSerial] = useState("");
  const [techAirMpa, setTechAirMpa] = useState("");
  const [techVoltage, setTechVoltage] = useState("");
  const [techIssue, setTechIssue] = useState("");
  const [techWorkDone, setTechWorkDone] = useState("");
  const [techParts, setTechParts] = useState("");
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [sendingTg, setSendingTg] = useState(false);
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);

  const activePortal = BASE_PORTAL_MAP[techWorkflow];
  const activeUrl = resolveBasePortalUrl(activePortal, workflowPrefix);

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
      const res = await confirmTelegramSend(techPreview, activePortal.label);
      if (res) onToast(res.message);
    } finally {
      setSendingTg(false);
    }
  }

  return (
    <div className="space-y-4">
      {workflowPrefix ? (
        <p
          id="base-wf-prefix-status"
          className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-800 dark:text-emerald-200"
        >
          Tiền tố đang dùng: <code className="hp-mono break-all font-semibold">{workflowPrefix}</code>{" "}
          ·{" "}
          <Link href="/cai-dat#device-config" className="font-bold underline">
            Đổi tiền tố
          </Link>
        </p>
      ) : (
        <div id="base-wf-prefix-status">
          <FlagBannerList flags={[BASE_WORKFLOW_URL_FLAG]} />
        </div>
      )}

      {/* Voice-to-Report 20s (Giai đoạn 2) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-bold text-[var(--hp-blue)]">Voice-to-Report · Lập phiếu bằng giọng nói</div>
          <div className="text-[11px] text-[var(--hp-muted)]">
            Đọc nhanh tên xưởng, dòng máy, áp khí &amp; lỗi — tự bóc tách sang Base 2.0
          </div>
        </div>
        <button
          type="button"
          id="btn-base-voice-quick-report"
          onClick={() => setVoiceSheetOpen(true)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl bg-[var(--hp-blue)] px-3.5 text-xs font-bold text-white shadow-sm transition active:scale-[0.98]"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="9" y="2" width="6" height="12" rx="3" />
            <path d="M5 10a7 7 0 0 0 14 0M12 19v3M8 22h8" strokeLinecap="round" />
          </svg>
          <span>Nói nhanh 20s</span>
        </button>
      </div>

      <VoiceQuickReportSheet
        isOpen={voiceSheetOpen}
        onClose={() => setVoiceSheetOpen(false)}
        onSavedLearnedCase={() => onToast("Đã lưu ca thực chiến vào Trí nhớ Kỹ sư Trưởng!")}
      />

      {/* Compact 2-Column Desktop Layout (matches AI Studio BaseDocsView) */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left column: Grouped Inset List of 7 official Base.vn portals */}
        <section aria-labelledby="base-wf-grid-heading" className="space-y-2 lg:col-span-6">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 id="base-wf-grid-heading" className="text-[12px] font-semibold text-[var(--hp-muted)]">
              Chọn cổng Base.vn ({BASE_WORKFLOW_PORTALS.length} biểu mẫu)
            </h2>
            <Link
              href="/cai-dat#device-config"
              className="text-[12px] font-semibold text-[var(--hp-blue)] hover:underline"
            >
              {workflowPrefix ? "Cấu hình URL" : "Cài tiền tố"}
            </Link>
          </div>

          <div className="divide-y divide-[var(--hp-border)] overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
            {BASE_WORKFLOW_PORTALS.map((portal, index) => {
              const selected = techWorkflow === portal.key;
              const orderLabel = String(index + 1).padStart(2, "0");
              return (
                <button
                  key={portal.key}
                  type="button"
                  id={`btn-base-portal-${portal.key}`}
                  onClick={() => setTechWorkflow(portal.key)}
                  className={`flex min-h-[62px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:scale-[0.99] ${
                    selected
                      ? "bg-[#0056b3]/[0.07] dark:bg-[#1d6fd1]/15"
                      : "hover:bg-[var(--hp-subpanel)]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="hp-mono text-[12px] font-semibold text-[var(--hp-muted)]">
                        {orderLabel}.
                      </span>
                      <span
                        className={`truncate text-[14px] font-semibold ${
                          selected ? "text-[#0056b3] dark:text-blue-400" : "text-[var(--hp-ink)]"
                        }`}
                      >
                        {portal.label}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[12px] text-[var(--hp-muted)]">
                      {portal.description}
                    </p>
                  </div>
                  <IconChevronRight
                    size={18}
                    className={
                      selected ? "shrink-0 text-[#0056b3] dark:text-blue-400" : "shrink-0 text-slate-400"
                    }
                  />
                </button>
              );
            })}
          </div>
        </section>

        {/* Right column: Compact Live Composer + Preview + Action Pair (NO Google Sign-in) */}
        <section
          aria-labelledby="base-report-composer-heading"
          className="space-y-4 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-4 sm:p-5 lg:col-span-6"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2
                id="base-report-composer-heading"
                className="text-[15px] font-semibold text-[var(--hp-ink)]"
              >
                {activePortal.label}
              </h2>
              <p className="mt-0.5 text-[12px] text-[var(--hp-muted)]">
                Thực hiện ngay tại xưởng khách hàng · tự copy vào Clipboard
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void confirmBaseWorkflow(
                  techWorkflow,
                  { rawText: techPreview },
                  { contextSource: "base-docs-web", forceWeb: true, onToast },
                )
              }
              title="Mở thẳng URL web Base.vn trên trình duyệt"
              className="flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap text-[12px] font-semibold text-[#0056b3] hover:underline dark:text-blue-400"
            >
              <span>Base.vn</span>
              <IconExternalLink size={14} />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tech-customer" className="block text-[12px] font-medium text-[var(--hp-muted)]">
                Khách hàng / Xưởng
              </label>
              <input
                id="tech-customer"
                type="text"
                value={techCustomer}
                onChange={(e) => setTechCustomer(e.target.value)}
                placeholder="VD: Công ty Điều Bình Phước"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[14px] text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="tech-model" className="block text-[12px] font-medium text-[var(--hp-muted)]">
                Model / Dòng máy
              </label>
              <input
                id="tech-model"
                type="text"
                value={techModel}
                onChange={(e) => setTechModel(e.target.value)}
                placeholder="VD: P-LQL5 / KIX640 Pro"
                className="hp-mono mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[14px] text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
              />
            </div>
          </div>

          {/* Toggle optional technical details so default Desktop view stays ultra-crisp */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvancedFields((prev) => !prev)}
              className="text-[12px] font-semibold text-[#0056b3] hover:underline dark:text-blue-400"
            >
              {showAdvancedFields
                ? "− Ẩn thông số chi tiết (Serial, khí nén, điện áp, lỗi)"
                : "+ Bổ sung Serial, khí nén, điện áp & hạng mục xử lý"}
            </button>

            {showAdvancedFields ? (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="tech-serial" className="block text-[12px] font-medium text-[var(--hp-muted)]">
                    Số Serial máy
                  </label>
                  <input
                    id="tech-serial"
                    type="text"
                    value={techSerial}
                    onChange={(e) => setTechSerial(e.target.value)}
                    placeholder="Số serial trên tem máy"
                    className="hp-mono mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[13.5px] text-[var(--hp-ink)]"
                  />
                </div>
                <div>
                  <label htmlFor="tech-air" className="block text-[12px] font-medium text-[var(--hp-muted)]">
                    Áp suất khí (MPa)
                  </label>
                  <input
                    id="tech-air"
                    type="text"
                    value={techAirMpa}
                    onChange={(e) => setTechAirMpa(e.target.value)}
                    placeholder="VD: 0.65"
                    className="hp-num mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[13.5px] text-[var(--hp-ink)]"
                  />
                </div>
                <div>
                  <label htmlFor="tech-volt" className="block text-[12px] font-medium text-[var(--hp-muted)]">
                    Điện áp / Tiếp địa
                  </label>
                  <input
                    id="tech-volt"
                    type="text"
                    value={techVoltage}
                    onChange={(e) => setTechVoltage(e.target.value)}
                    placeholder="VD: 220V ổn áp · 2.1 Ω"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[13.5px] text-[var(--hp-ink)]"
                  />
                </div>
                <div>
                  <label htmlFor="tech-parts" className="block text-[12px] font-medium text-[var(--hp-muted)]">
                    Linh kiện / Vật tư
                  </label>
                  <input
                    id="tech-parts"
                    type="text"
                    value={techParts}
                    onChange={(e) => setTechParts(e.target.value)}
                    placeholder="VD: 2 cụm van LD / lọc khí"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[13.5px] text-[var(--hp-ink)]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="tech-issue" className="block text-[12px] font-medium text-[var(--hp-muted)]">
                    Hiện trạng / Mã lỗi ghi nhận
                  </label>
                  <textarea
                    id="tech-issue"
                    rows={2}
                    value={techIssue}
                    onChange={(e) => setTechIssue(e.target.value)}
                    placeholder="Mô tả lỗi thực tế, mã lỗi biến tần ErrXX, tỷ lệ sót lỗi..."
                    className="mt-1 w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 text-[13.5px] text-[var(--hp-ink)]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="tech-work" className="block text-[12px] font-medium text-[var(--hp-muted)]">
                    Hạng mục đã xử lý &amp; Kết quả
                  </label>
                  <textarea
                    id="tech-work"
                    rows={2}
                    value={techWorkDone}
                    onChange={(e) => setTechWorkDone(e.target.value)}
                    placeholder="Các bước căn chỉnh sóng RGB / độ nhạy / thay linh kiện..."
                    className="mt-1 w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 text-[13.5px] text-[var(--hp-ink)]"
                  />
                </div>
              </div>
            ) : null}
          </div>

          <div>
            <p className="mb-1.5 text-[12px] font-medium text-[var(--hp-muted)]">
              Nội dung chuẩn hóa sẵn sàng dán lên Base.vn
            </p>
            <pre
              id="tech-report-preview"
              className="hp-num whitespace-pre-wrap break-words rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5 font-sans text-[13px] leading-relaxed text-[var(--hp-ink)]"
            >
              {techPreview}
            </pre>
            <p className="hp-mono mt-1.5 truncate text-[11px] text-[var(--hp-muted)]">
              URL: {activeUrl.replace(/^https?:\/\//, "")}
            </p>
          </div>

          {/* Action Pair: Secondary "Gửi nhanh Telegram" + Primary "#0056b3" "Copy & Mở Base.vn" */}
          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <button
              type="button"
              id="btn-tech-send-telegram"
              disabled={sendingTg}
              onClick={() => void handleSendTelegram()}
              className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-4 text-[14px] font-semibold text-[var(--hp-ink)] transition-all hover:bg-[var(--hp-subpanel)] active:scale-[0.98] disabled:opacity-60"
            >
              <IconSend size={17} />
              <span>{sendingTg ? "Đang gửi…" : "Gửi nhanh Telegram"}</span>
            </button>

            <button
              type="button"
              id="btn-copy-open-tech-report"
              onClick={() =>
                void confirmBaseWorkflow(
                  techWorkflow,
                  { rawText: techPreview },
                  { contextSource: "base-docs", onToast },
                )
              }
              className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0056b3] px-4 text-[14px] font-semibold text-white transition-all hover:bg-[#004494] active:scale-[0.98] dark:bg-[#1d6fd1] dark:hover:bg-[#2c7ee0]"
            >
              <IconCopy size={17} />
              <span>Copy &amp; Mở Base.vn</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
