"use client";

import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { OpticalWaveSimulator } from "@/components/field-lab/OpticalWaveSimulator";
import { ElectricalSchematicSvg } from "@/components/field-lab/ElectricalSchematicSvg";
import { EjectorPinoutSvg } from "@/components/field-lab/EjectorPinoutSvg";
import { TroubleshootingWizardPanel, VncPasswordHelperPanel } from "@/components/field-lab/TroubleshootingAndVnc";

export default function FieldLabPage() {
  const { isCustomer } = useUiPreferences();

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--hp-border)] pb-4">
        <h1 className="text-2xl font-bold sm:text-3xl">Phòng Lab Canh chỉnh Quang học &amp; Chẩn đoán Lỗi</h1>
        <p className="mt-1 text-base text-[var(--hp-muted)]">
          Trực quan hoá sóng RGB 64–192, canh biên Pixel chữ W, sơ đồ chân súng hơi 1–8 và cây xử lý sự cố từng bước.
        </p>
      </div>

      {/* 1. Live Optical Wave & Pixel Simulator */}
      <OpticalWaveSimulator />

      {/* 2. Ejector 1-8 Pinout Mapper */}
      <EjectorPinoutSvg />

      {/* 3. Interactive Troubleshooting Decision Trees */}
      <TroubleshootingWizardPanel />

      {/* 4 & 5. Internal Engineering Modules (Strictly hidden when role === 'customer') */}
      {isCustomer ? (
        <div
          id="customer-restricted-fieldlab-notice"
          className="rounded-lg border border-[#f59e0b] bg-[#f59e0b]/15 p-4 text-sm font-semibold text-[#92400e] dark:text-[#fcd34d]"
        >
          🔒 <strong>Sơ đồ nguyên lý tủ điện</strong> và <strong>Máy tính mật khẩu kỹ thuật VNC nâng cao</strong> là tài sản kỹ thuật nội bộ của Hợp Phát — đã tự động ẩn ở chế độ Khách hàng. Liên hệ bộ phận kỹ thuật Hợp Phát khi cần hỗ trợ chuyên sâu.
        </div>
      ) : (
        <>
          <ElectricalSchematicSvg />
          <VncPasswordHelperPanel />
        </>
      )}
    </div>
  );
}
