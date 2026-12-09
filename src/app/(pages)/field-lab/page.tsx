"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { HandbookTwoStepWizard } from "@/components/field-lab/HandbookTwoStepWizard";
import { SegmentedNav } from "@/components/ui/SegmentedNav";
import { BaseReportActionButton } from "@/components/base/BaseHubSheet";
import { IconCamera } from "@/components/ui/NativeIcons";
import { resolveSorterModelIdFromCode } from "@/lib/sorter3d-model";

const TabFallback = () => (
  <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang tải công cụ canh chỉnh &amp; sơ đồ…</div>
);

const Sorter3dFallback = () => (
  <div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">
    Đang khởi tạo mô phỏng 3D máy tách màu &amp; màn hình HMI AMD…
  </div>
);

const FieldLabWorkbench = dynamic(
  () => import("@/components/field-lab/FieldLabWorkbench").then((m) => m.FieldLabWorkbench),
  { ssr: false, loading: TabFallback },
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

const AmdHmiSimulator = dynamic(
  () => import("@/components/simulator/AmdHmiSimulator").then((m) => m.AmdHmiSimulator),
  { ssr: false, loading: TabFallback },
);

const ColorSorterSimulatorView = dynamic(
  () => import("@/components/sorter3d/ColorSorterSimulatorView").then((m) => m.ColorSorterSimulatorView),
  { ssr: false, loading: Sorter3dFallback },
);

const CashewVisionGraderSheet = dynamic(
  () => import("@/components/field-lab/CashewVisionGraderSheet").then((m) => m.CashewVisionGraderSheet),
  { ssr: false },
);

type FieldLabView =
  | "field-lab"
  | "sorter-3d"
  | "amd-hmi"
  | "two-step"
  | "wizard"
  | "ai-calibration"
  | "handbook"
  | "optics"
  | "diagnostics";

function parseFieldLabTab(rawTab: string | null, hasModel: boolean): FieldLabView {
  const t = rawTab?.trim().toLowerCase() ?? "";
  if (t === "sorter-3d" || t === "sorter3d" || t === "sim3d" || t === "3d" || t === "mo-phong-3d") {
    return "sorter-3d";
  }
  if (t === "amd-hmi" || t === "hmi" || t === "simulator") {
    return "amd-hmi";
  }
  if (t === "field-lab" || t === "lab" || t === "optical" || t === "ejector" || t === "electrical") {
    return "field-lab";
  }
  if (t === "ai-calibration" || t === "calibration") return "ai-calibration";
  if (t === "handbook") return "handbook";
  if (t === "optics") return "optics";
  if (t === "diagnostics") return "diagnostics";
  if (t === "two-step") return "two-step";
  return hasModel ? "ai-calibration" : "field-lab";
}

function parseFieldLabSubTab(rawTab: string | null): "optical" | "ejector" | "electrical" {
  const t = rawTab?.trim().toLowerCase() ?? "";
  if (t === "ejector") return "ejector";
  if (t === "electrical") return "electrical";
  return "optical";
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
  const [cashewSheetOpen, setCashewSheetOpen] = useState(false);

  useEffect(() => {
    if (paramModel) setModelCode(paramModel);
    if (paramTab || paramModel) {
      setView(parseFieldLabTab(paramTab, Boolean(paramModel)));
    }
  }, [paramTab, paramModel]);

  const wizardHref = paramModel ? `/hieu-chinh?model=${encodeURIComponent(paramModel)}` : "/hieu-chinh";

  const fieldLabTabs = [
    { id: "field-lab" as const, label: "Field Lab (Sóng · Súng · Tủ điện)", shortLabel: "Field Lab" },
    { id: "sorter-3d" as const, label: "Mô phỏng 3D Máy Tách Màu & HMI", shortLabel: "Mô phỏng 3D" },
    { id: "amd-hmi" as const, label: "Mô phỏng HMI Linux (AMD 安美达)", shortLabel: "HMI AMD" },
    { id: "two-step" as const, label: "Hiệu chỉnh 2 bước", shortLabel: "Hiệu chỉnh 2 bước" },
    { id: "wizard" as const, label: "Wizard Dual-HMI", shortLabel: "Wizard Dual-HMI", href: wizardHref },
    { id: "ai-calibration" as const, label: "Hiệu chỉnh lặp (AI)", shortLabel: "Hiệu chỉnh lặp (AI)" },
    { id: "handbook" as const, label: "Cẩm nang Canh chỉnh & C.kim", shortLabel: "Cẩm nang & C.kim" },
    { id: "optics" as const, label: "Sóng quang học & Sơ đồ Súng 1–8", shortLabel: "Mô phỏng nâng cao" },
    { id: "diagnostics" as const, label: "Cây sự cố Yes/No · Tủ điện · VNC", shortLabel: "Sự cố · VNC" },
  ] as const;

  function askInAiChat(prompt: string) {
    router.push(`/ai-copilot?prompt=${encodeURIComponent(prompt)}`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[12px] font-medium text-[var(--hp-muted)]">
            Phòng thực hành hiện trường · Quang học, Súng hơi &amp; Tủ điện
          </p>
          <h1 className="mt-0.5 text-[22px] font-bold leading-tight tracking-tight text-[var(--hp-ink)] sm:text-[26px]">
            Field Lab — Canh chỉnh Chuyên sâu
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-fieldlab-cashew-afi"
            onClick={() => setCashewSheetOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3.5 text-xs font-bold text-[var(--hp-blue)] transition hover:opacity-90 active:scale-[0.98]"
          >
            <IconCamera size={16} />
            <span>Chấm mẫu hạt điều (AFI Offline)</span>
          </button>
          <BaseReportActionButton
            id="btn-fieldlab-send-base"
            contextSource="field-lab"
            defaultWorkflow={view === "diagnostics" ? "khac_phuc_su_co" : "kiem_tra"}
            prefill={paramModel || view === "ai-calibration" ? { modelCode } : {}}
          />
        </div>
      </div>

      <CashewVisionGraderSheet
        isOpen={cashewSheetOpen}
        onClose={() => setCashewSheetOpen(false)}
        machineModel={modelCode}
      />

      <SegmentedNav
        ariaLabel="Phân khu Canh chỉnh và Chẩn đoán"
        items={fieldLabTabs}
        activeId={view}
        onSelect={setView}
        idPrefix="btn-fieldlab-tab"
      />

      {view === "field-lab" ? (
        <FieldLabWorkbench
          defaultMachineCode={modelCode}
          initialSubTab={parseFieldLabSubTab(paramTab)}
        />
      ) : null}

      {view === "sorter-3d" ? (
        <ColorSorterSimulatorView
          initialModelId={resolveSorterModelIdFromCode(paramModel || undefined)}
          onAskAiClicked={(suggestedPrompt) => askInAiChat(suggestedPrompt)}
        />
      ) : null}

      {view === "amd-hmi" ? (
        <AmdHmiSimulator
          onAskAiClicked={(_jsonState, suggestedPrompt) => askInAiChat(suggestedPrompt)}
          onBackClicked={() => setView("field-lab")}
        />
      ) : null}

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
