"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { HandbookTwoStepWizard } from "@/components/field-lab/HandbookTwoStepWizard";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { BaseReportActionButton } from "@/components/base/BaseHubSheet";

const TabFallback = () => (
  <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang tải công cụ canh chỉnh &amp; sơ đồ…</div>
);

const IterativeCalibrationWorkbench = dynamic(
  () => import("@/components/ai/IterativeCalibrationWorkbench").then((m) => m.IterativeCalibrationWorkbench),
  { ssr: false, loading: TabFallback },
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

type FieldLabView = "two-step" | "wizard" | "ai-calibration" | "handbook" | "optics" | "diagnostics";

function parseFieldLabTab(rawTab: string | null, hasModel: boolean): FieldLabView {
  const t = rawTab?.trim().toLowerCase() ?? "";
  if (t === "ai-calibration" || t === "calibration") return "ai-calibration";
  if (t === "handbook") return "handbook";
  if (t === "optics") return "optics";
  if (t === "diagnostics") return "diagnostics";
  if (t === "two-step") return "two-step";
  return hasModel ? "ai-calibration" : "two-step";
}

function speakVietnamese(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/[#*`>|_]/g, " ").replace(/\s+/g, " ");
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = "vi-VN";
  utter.rate = 1.02;
  window.speechSynthesis.speak(utter);
}

function FieldLabContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isCustomer } = useUiPreferences();

  const paramTab = searchParams.get("tab");
  const paramModel = searchParams.get("model")?.trim() || "";

  const [view, setView] = useState<FieldLabView>(() => parseFieldLabTab(paramTab, Boolean(paramModel)));
  const [modelCode, setModelCode] = useState<string>(paramModel || "P-LQL5");

  useEffect(() => {
    if (paramModel) setModelCode(paramModel);
    if (paramTab || paramModel) {
      setView(parseFieldLabTab(paramTab, Boolean(paramModel)));
    }
  }, [paramTab, paramModel]);

  const wizardHref = paramModel ? `/hieu-chinh?model=${encodeURIComponent(paramModel)}` : "/hieu-chinh";

  const fieldLabTabs = [
    { id: "two-step" as const, label: "Hiệu chỉnh 2 bước", shortLabel: "Hiệu chỉnh 2 bước" },
    { id: "wizard" as const, label: "Wizard Dual-HMI", shortLabel: "Wizard Dual-HMI", href: wizardHref },
    { id: "ai-calibration" as const, label: "Hiệu chỉnh lặp (AI)", shortLabel: "Hiệu chỉnh lặp (AI)" },
    { id: "handbook" as const, label: "Cẩm nang Canh chỉnh & C.kim", shortLabel: "Cẩm nang & C.kim" },
    { id: "optics" as const, label: "Sóng quang học & Sơ đồ Súng 1–8", shortLabel: "Sóng & Súng 1–8" },
    { id: "diagnostics" as const, label: "Cây sự cố Yes/No · Tủ điện · VNC", shortLabel: "Sự cố · Tủ điện · VNC" },
  ] as const;

  function askInAiChat(prompt: string) {
    router.push(`/ai-copilot?prompt=${encodeURIComponent(prompt)}`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hp-page-kicker">Canh chỉnh &amp; Lỗi</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
            Canh chỉnh Máy tách màu &amp; Chẩn đoán Lỗi
          </h1>
          <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
            Gom đủ 3 công cụ hiệu chỉnh (2 bước theo Cẩm nang, Wizard Dual-HMI, Hiệu chỉnh lặp AI), mô phỏng C.kim &amp; Sóng nền 64–192 và cây bắt bệnh tại xưởng.
          </p>
        </div>
        <BaseReportActionButton
          id="btn-fieldlab-send-base"
          contextSource="field-lab"
          defaultWorkflow={view === "diagnostics" ? "khac_phuc_su_co" : "kiem_tra"}
          // Chỉ điền dòng máy người dùng đã chọn (?model= hoặc ô chọn ở Hiệu chỉnh lặp); không tự viết "Hạng mục đã làm"
          prefill={paramModel || view === "ai-calibration" ? { modelCode } : {}}
        />
      </div>

      <SegmentedNav
        ariaLabel="Phân khu Canh chỉnh và Chẩn đoán"
        items={fieldLabTabs}
        activeId={view}
        onSelect={setView}
        idPrefix="btn-fieldlab-tab"
      />

      {view === "two-step" ? <HandbookTwoStepWizard /> : null}

      {view === "ai-calibration" ? (
        <IterativeCalibrationWorkbench
          modelCode={modelCode}
          onModelChange={setModelCode}
          onSpeak={speakVietnamese}
          onAskCloudAboutRound={askInAiChat}
        />
      ) : null}

      {/* View: Official Hopphat Operations & Calibration Handbook */}
      {view === "handbook" ? <CalibrationHandbookPanel /> : null}

      {/* View: Live Optical Wave & Pixel Simulator + Ejector 1-8 Pinout */}
      {view === "optics" ? (
        <div className="space-y-5">
          <OpticalWaveSimulator />
          <EjectorPinoutSvg />
        </div>
      ) : null}

      {/* View: Decision Trees + Internal Electrical Schematic & VNC Helper */}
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

export default function FieldLabPage() {
  return (
    <Suspense fallback={<TabFallback />}>
      <FieldLabContent />
    </Suspense>
  );
}
