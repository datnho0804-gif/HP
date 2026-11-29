"use client";

import { useState } from "react";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { CalibrationHandbookPanel } from "@/components/field-lab/CalibrationHandbookPanel";
import { OpticalWaveSimulator } from "@/components/field-lab/OpticalWaveSimulator";
import { ElectricalSchematicSvg } from "@/components/field-lab/ElectricalSchematicSvg";
import { EjectorPinoutSvg } from "@/components/field-lab/EjectorPinoutSvg";
import { TroubleshootingWizardPanel, VncPasswordHelperPanel } from "@/components/field-lab/TroubleshootingAndVnc";

type FieldLabView = "handbook" | "optics" | "diagnostics";

export default function FieldLabPage() {
  const { isCustomer } = useUiPreferences();
  const [view, setView] = useState<FieldLabView>("handbook");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-[26px]">
          Canh chỉnh Máy tách màu &amp; Chẩn đoán Lỗi
        </h1>
        <p className="mt-0.5 text-sm text-[var(--hp-muted)]">
          Cẩm nang vận hành chuẩn Hợp Phát, mô phỏng C.kim &amp; Sóng nền 64–192, 14 chế độ màu, nước bắn 1–2 tầng và cây bắt bệnh tại xưởng.
        </p>
      </div>

      {/* Clean Segmented Sub-Nav */}
      <nav
        aria-label="Phân khu Canh chỉnh và Chẩn đoán"
        className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-1 shadow-xs"
      >
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-3">
          {(
            [
              { id: "handbook", label: "Cẩm nang Canh chỉnh & C.kim" },
              { id: "optics", label: "Sóng quang học & Sơ đồ Súng 1–8" },
              { id: "diagnostics", label: "Cây sự cố Yes/No · Tủ điện · VNC" },
            ] as const
          ).map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`btn-fieldlab-tab-${item.id}`}
                onClick={() => setView(item.id)}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm ${
                  active
                    ? "bg-[#0b4ea2] text-white shadow-xs"
                    : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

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
