"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { HandbookTwoStepWizard } from "@/components/field-lab/HandbookTwoStepWizard";
import { SegmentedNav } from "@/components/ui/SegmentedNav";

const TabFallback = () => (
  <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang tải công cụ canh chỉnh &amp; sơ đồ…</div>
);

const CalibrationHandbookPanel = dynamic(
  () => import("@/components/field-lab/CalibrationHandbookPanel").then((m) => m.CalibrationHandbookPanel),
  { ssr: false, loading: TabFallback },
);

const OpticalWaveSimulator = dynamic(
  () => import("@/components/field-lab/OpticalWaveSimulator").then((m) => m.OpticalWaveSimulator),
  { ssr: false, loading: TabFallback },
);

const EjectorPinoutSvg = dynamic(
  () => import("@/components/field-lab/EjectorPinoutSvg").then((m) => m.EjectorPinoutSvg),
  { ssr: false, loading: TabFallback },
);

const ElectricalSchematicSvg = dynamic(
  () => import("@/components/field-lab/ElectricalSchematicSvg").then((m) => m.ElectricalSchematicSvg),
  { ssr: false, loading: TabFallback },
);

const TroubleshootingWizardPanel = dynamic(
  () => import("@/components/field-lab/TroubleshootingAndVnc").then((m) => m.TroubleshootingWizardPanel),
  { ssr: false, loading: TabFallback },
);

const VncPasswordHelperPanel = dynamic(
  () => import("@/components/field-lab/TroubleshootingAndVnc").then((m) => m.VncPasswordHelperPanel),
  { ssr: false, loading: TabFallback },
);

type FieldLabView = "two-step" | "handbook" | "optics" | "diagnostics";

const FIELD_LAB_TABS = [
  { id: "two-step", label: "Hiệu chỉnh 2 bước", shortLabel: "Hiệu chỉnh 2 bước" },
  { id: "handbook", label: "Cẩm nang Canh chỉnh & C.kim", shortLabel: "Cẩm nang & C.kim" },
  { id: "optics", label: "Sóng quang học & Sơ đồ Súng 1–8", shortLabel: "Sóng & Súng 1–8" },
  { id: "diagnostics", label: "Cây sự cố Yes/No · Tủ điện · VNC", shortLabel: "Sự cố · Tủ điện · VNC" },
] as const;

export default function FieldLabPage() {
  const { isCustomer } = useUiPreferences();
  const [view, setView] = useState<FieldLabView>("two-step");

  return (
    <div className="space-y-5">
      <div>
        <div className="hp-page-kicker">Canh chỉnh &amp; Lỗi</div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
          Canh chỉnh Máy tách màu &amp; Chẩn đoán Lỗi
        </h1>
        <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
          Hiệu chỉnh 2 bước theo Cẩm nang Hợp Phát, mô phỏng C.kim &amp; Sóng nền 64–192, 14 chế độ màu, nước bắn 1–2 tầng và cây bắt bệnh tại xưởng.
        </p>
      </div>

      <SegmentedNav
        ariaLabel="Phân khu Canh chỉnh và Chẩn đoán"
        items={FIELD_LAB_TABS}
        activeId={view}
        onSelect={setView}
        idPrefix="btn-fieldlab-tab"
      />

      {view === "two-step" ? <HandbookTwoStepWizard /> : null}

      {/* View 1: Official Hopphat Operations & Calibration Handbook */}
      {view === "handbook" ? <CalibrationHandbookPanel /> : null}

      {/* View 2: Live Optical Wave & Pixel Simulator + Ejector 1-8 Pinout */}
      {view === "optics" ? (
        <div className="space-y-5">
          <OpticalWaveSimulator />
          <EjectorPinoutSvg />
        </div>
      ) : null}

      {/* View 3: Decision Trees + Internal Electrical Schematic & VNC Helper */}
      {view === "diagnostics" ? (
        <div className="space-y-5">
          <TroubleshootingWizardPanel />
          {isCustomer ? (
            <div
              id="customer-restricted-fieldlab-notice"
              className="rounded-xl border border-amber-400/60 bg-amber-500/12 p-4 text-sm font-semibold text-amber-900 dark:text-amber-200"
            >
              <strong>Sơ đồ nguyên lý tủ điện</strong> và <strong>Máy tính mật khẩu kỹ thuật VNC nâng cao</strong> là tài sản kỹ thuật nội bộ của Hợp Phát — đã tự động ẩn ở chế độ Khách hàng.
            </div>
          ) : (
            <>
              <ElectricalSchematicSvg />
              <VncPasswordHelperPanel />
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
