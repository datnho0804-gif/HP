"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import type { PdfExportResult } from "@/lib/native-pdf-export";
import { BaseCheckinCard } from "./BaseCheckinCard";
import { BaseLinkGrid } from "./BaseLinkGrid";
import { BasePrefixNotice } from "./BasePrefixNotice";
import { BaseReportComposer } from "./BaseReportComposer";
import { BaseHrmRules, BaseHsttReminders } from "./BaseRulesPanels";
import { BaseTrackTab } from "./BaseTrackTab";
import { PdfSavedToast } from "./PdfSavedToast";
import { useBaseContext } from "./useBaseContext";

const WorkbenchFallback = () => (
  <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang tải biểu mẫu HRM / HSTT…</div>
);

const HptHrmHsttWorkbench = dynamic(
  () => import("@/components/reports/HptHrmHsttWorkbench").then((m) => m.HptHrmHsttWorkbench),
  { ssr: false, loading: WorkbenchFallback },
);

type BaseDocsTab = "ky-thuat" | "don-tu" | "hstt" | "theo-doi";

const TABS = [
  { id: "ky-thuat" as const, label: "Kỹ thuật · 5 luồng Workflow", shortLabel: "Kỹ thuật" },
  { id: "don-tu" as const, label: "Đơn từ HRM · Check-in", shortLabel: "Đơn từ HRM" },
  { id: "hstt" as const, label: "Hồ sơ thanh toán (HSTT)", shortLabel: "Hồ sơ HSTT" },
  { id: "theo-doi" as const, label: "Theo dõi & Gần đây", shortLabel: "Theo dõi" },
] as const;

function parseTab(raw: string | null): BaseDocsTab {
  return TABS.find((t) => t.id === raw)?.id ?? "ky-thuat";
}

/** Phân hệ "Hồ sơ & Giấy tờ Base.vn" (#030). Mọi thứ chạy offline trừ bước mở trang Base. */
export function BaseDocsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramTab = searchParams.get("tab");
  const [tab, setTab] = useState<BaseDocsTab>(() => parseTab(paramTab));
  const [pdf, setPdf] = useState<PdfExportResult | null>(null);
  const { workflowPrefix, technicianName, loaded } = useBaseContext();

  useEffect(() => {
    if (paramTab) setTab(parseTab(paramTab));
  }, [paramTab]);

  function selectTab(next: BaseDocsTab) {
    setTab(next);
    router.replace(`/base-docs?tab=${next}`, { scroll: false });
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="hp-page-kicker">Hồ sơ &amp; Giấy tờ</div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">Hồ sơ &amp; Giấy tờ Base.vn</h1>
        <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
          Soạn sẵn nội dung báo cáo, đơn từ, hồ sơ thanh toán ngay cả khi mất mạng → 1 chạm sao chép &amp; mở Base để dán. App không
          lưu tài khoản hay mật khẩu Base: bạn đăng nhập Base trong trình duyệt.
        </p>
      </div>

      <SegmentedNav ariaLabel="Phân khu Hồ sơ Base.vn" items={TABS} activeId={tab} onSelect={selectTab} idPrefix="btn-basedocs-tab" />

      {tab === "ky-thuat" ? (
        <div className="space-y-4">
          {loaded ? <BasePrefixNotice workflowPrefix={workflowPrefix} /> : null}
          <section aria-labelledby="base-report-heading" className="hp-panel space-y-3 p-4">
            <div>
              <h2 id="base-report-heading" className="text-[16px] font-bold">
                Soạn nhanh báo cáo kỹ thuật
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--hp-muted)]">
                Chọn luồng, điền thông tin, xem trước rồi bấm 1 lần để sao chép &amp; mở Base. Bản sao được lưu ở tab Theo dõi.
              </p>
            </div>
            <BaseReportComposer workflowPrefix={workflowPrefix} technicianName={technicianName} source="base-docs" />
          </section>
          <section aria-labelledby="base-links-heading" className="hp-panel space-y-3 p-4">
            <h2 id="base-links-heading" className="text-[16px] font-bold">
              7 cổng Base.vn của Hợp Phát
            </h2>
            <BaseLinkGrid workflowPrefix={workflowPrefix} />
          </section>
        </div>
      ) : null}

      {tab === "don-tu" ? (
        <div className="space-y-4">
          <BaseCheckinCard />
          <BaseHrmRules />
          <HptHrmHsttWorkbench
            key="hrm"
            category="hrm"
            heading="Tạo đơn Base HRM 2026 (tiêu đề chuẩn · xuất PDF)"
            defaultEmployeeName={technicianName}
            defaultProjectCode=""
            defaultCustomerName=""
            defaultCustomerAddress=""
            sharedEngineerSignature={null}
            onPdfExported={setPdf}
          />
        </div>
      ) : null}

      {tab === "hstt" ? (
        <div className="space-y-4">
          <BaseHsttReminders />
          <HptHrmHsttWorkbench
            key="hstt"
            category="hstt"
            heading="Hồ sơ thanh toán · 7 Phụ lục HPT-TCKT-QTTT001 (mã HSTT · dự toán công tác phí · PDF)"
            defaultEmployeeName={technicianName}
            defaultProjectCode=""
            defaultCustomerName=""
            defaultCustomerAddress=""
            sharedEngineerSignature={null}
            onPdfExported={setPdf}
          />
        </div>
      ) : null}

      {tab === "theo-doi" ? <BaseTrackTab workflowPrefix={workflowPrefix} /> : null}

      {pdf ? <PdfSavedToast result={pdf} onClose={() => setPdf(null)} /> : null}
    </div>
  );
}
