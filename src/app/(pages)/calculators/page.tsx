"use client";

import { useMemo, useState } from "react";
import type { CashewProcessStage, InfrastructureMachineSelection, PlatformHeightMm } from "@/types/contracts";
import { calculateInfrastructure, compressorPlan } from "@/lib/infrastructure-calc";
import { Tab2SubNav } from "@/components/machines/Tab2SubNav";

const MODEL_OPTIONS = [
  "NY3",
  "LQ4",
  "LMS4",
  "P-LQS4",
  "LM4",
  "RC1",
  "RC2",
  "RC3",
  "RC5",
  "RC7",
  "RC10",
  "RC12",
  "BS300DY-FX",
  "BS600DY-FX",
  "BS1200DY-FX",
  "BS1200DY-2FX",
  "BF1200CJ-FX",
  "BF1200CJ-2FX",
  "FX4805-BS",
  "KIX640 Pro",
  "LZB-120-M3",
];

export default function InfrastructureCalculatorsPage() {
  const [selections, setSelections] = useState<InfrastructureMachineSelection[]>([
    { modelCode: "LQ4", qty: 1 },
  ]);
  const [stage, setStage] = useState<CashewProcessStage>("nhan-trang");
  const [platformHeightMm, setPlatformHeightMm] = useState<PlatformHeightMm>(1800);
  const [includeDustSuction, setIncludeDustSuction] = useState<boolean>(true);

  const result = useMemo(
    () =>
      calculateInfrastructure({
        machines: selections,
        stage,
        platformHeightMm,
        includeDustSuction,
      }),
    [selections, stage, platformHeightMm, includeDustSuction],
  );

  function addMachineRow() {
    setSelections((prev) => [...prev, { modelCode: "NY3", qty: 1 }]);
  }

  function updateRow(idx: number, patch: Partial<InfrastructureMachineSelection>) {
    setSelections((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function removeRow(idx: number) {
    setSelections((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  }

  return (
    <div className="space-y-6">
      <Tab2SubNav />

      <div>
        <div className="hp-page-kicker">Thiết bị &amp; Hạ tầng</div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">Tính toán hạ tầng nhà máy ngành điều</h1>
        <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
          Tự động quy đổi công suất máy nén khí trục vít (10–60 HP), ổn áp kVA, gàu tải/băng tải, quạt hút bụi và tiêu chuẩn tiếp địa.
        </p>
      </div>

      {/* Mandatory Grounding Safety Banner */}
      <div
        role="alert"
        className="rounded-lg border-2 border-[#ef4444] bg-[#ef4444]/10 p-4 text-sm font-bold text-[#991b1b] dark:text-[#fca5a5]"
      >
        ⚡ {result.groundingWarning}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Configuration Inputs */}
        <section aria-labelledby="infra-input-heading" className="hp-panel p-4 sm:p-5 space-y-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 id="infra-input-heading" className="text-lg font-bold">
              1. Cấu hình tổ hợp thiết bị lắp đặt
            </h2>
            <button
              type="button"
              id="btn-add-infra-machine"
              onClick={addMachineRow}
              className="hp-touch rounded-md border border-[#0b4ea2] px-3 py-1.5 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]"
            >
              + Thêm máy
            </button>
          </div>

          <div className="space-y-2.5">
            {selections.map((row, idx) => (
              <div key={idx} className="hp-subpanel flex items-center gap-2 p-2.5">
                <select
                  aria-label={`Chọn model máy thứ ${idx + 1}`}
                  value={row.modelCode}
                  onChange={(e) => updateRow(idx, { modelCode: e.target.value })}
                  className="hp-touch hp-mono flex-1 rounded-md border border-[var(--hp-border-strong)] px-2.5 py-2 text-sm font-bold"
                >
                  {MODEL_OPTIONS.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>

                <label className="sr-only" htmlFor={`infra-qty-${idx}`}>
                  Số lượng máy
                </label>
                <input
                  id={`infra-qty-${idx}`}
                  type="number"
                  min={1}
                  max={20}
                  value={row.qty}
                  onChange={(e) => {
                    const parsed = Math.trunc(Number(e.target.value));
                    const clamped = Number.isFinite(parsed) ? Math.min(20, Math.max(1, parsed)) : 1;
                    updateRow(idx, { qty: clamped });
                  }}
                  className="hp-touch hp-mono w-20 rounded-md border border-[var(--hp-border-strong)] px-2 py-2 text-center text-base font-bold"
                />

                {selections.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    aria-label="Xoá dòng máy"
                    className="hp-touch rounded-md border border-[var(--hp-border)] px-3 py-2 text-xs font-bold text-[#ef4444]"
                  >
                    Xoá
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          {/* Stage Selector: Nhân sống vs Nhân trắng */}
          <div className="space-y-2 pt-2 border-t border-[var(--hp-border)]">
            <span className="block text-sm font-bold">2. Công đoạn chế biến hạt điều:</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="stage-nhan-trang"
                onClick={() => setStage("nhan-trang")}
                className={`hp-touch rounded-md border px-3 py-2.5 text-sm font-bold ${
                  stage === "nhan-trang"
                    ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                    : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                }`}
              >
                Nhân trắng (Chống bể)
              </button>
              <button
                type="button"
                id="stage-nhan-song"
                onClick={() => setStage("nhan-song")}
                className={`hp-touch rounded-md border px-3 py-2.5 text-sm font-bold ${
                  stage === "nhan-song"
                    ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                    : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                }`}
              >
                Nhân sống / Sau chẻ
              </button>
            </div>
          </div>

          {/* Platform Height: 400 / 600 / 1800 mm */}
          <div className="space-y-2">
            <span className="block text-sm font-bold">3. Chiều cao chân đế / sàn thao tác:</span>
            <div className="grid grid-cols-3 gap-2">
              {([400, 600, 1800] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setPlatformHeightMm(h)}
                  className={`hp-touch hp-num rounded-md border px-3 py-2 text-sm font-bold ${
                    platformHeightMm === h
                      ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                      : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                  }`}
                >
                  {h.toLocaleString("vi-VN")} mm
                </button>
              ))}
            </div>
          </div>

          {/* Dust Suction Option */}
          <label className="hp-touch hp-subpanel flex items-center gap-3 p-3 text-sm font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={includeDustSuction}
              onChange={(e) => setIncludeDustSuction(e.target.checked)}
              className="h-[22px] w-[22px] shrink-0 accent-[#0b4ea2]"
            />
            <span>Trang bị hệ thống Quạt hút bụi túi vải trung tâm (khuyến nghị)</span>
          </label>
        </section>

        {/* Right: Calculated Infrastructure Outputs */}
        <section aria-labelledby="infra-output-heading" className="hp-panel p-4 sm:p-5 space-y-4 lg:col-span-6">
          <h2 id="infra-output-heading" className="text-lg font-bold">
            Thông số hạ tầng khuyến nghị
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-md border-2 border-[#0b4ea2] bg-[#0b4ea2]/10 p-3.5">
              <span className="block text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                Máy nén khí trục vít tối thiểu
              </span>
              <span id="out-compressor-hp" className="hp-num mt-1 block text-2xl font-bold">
                {compressorPlan(result.minCompressorHp).label}{" "}
                <span className="text-sm font-normal text-[var(--hp-muted)]">(tổng ≥ {result.minCompressorHp} HP)</span>
              </span>
              <span className="mt-1 block text-xs text-[var(--hp-ink-secondary)]">
                Áp chuẩn: {result.airPressureMpaRange} · Báo lỗi &lt; {result.lowPressureAlarmMpa} MPa
              </span>
            </div>

            <div className="rounded-md border border-[#10b981] bg-[#10b981]/10 p-3.5">
              <span className="block text-xs font-bold text-[#047857] dark:text-[#34d399]">
                Ổn áp riêng cho máy bắn màu
              </span>
              <span id="out-stabilizer-kva" className="hp-num mt-1 block text-2xl font-bold">
                {result.stabilizerKva} kVA
              </span>
              <span className="mt-1 block text-xs text-[var(--hp-ink-secondary)] hp-num">
                Tổng tải cụm máy bắn màu: {result.totalMachinePowerKw.toLocaleString("vi-VN")} kW
              </span>
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="hp-subpanel p-3">
              <span className="block text-xs font-bold text-[var(--hp-muted)]">Cấp liệu đầu vào (Gàu tải vs Băng tải):</span>
              <strong className="block mt-0.5 text-base">{result.elevatorBeltWidthMm}</strong>
              <p className="mt-1 text-xs text-[var(--hp-ink-secondary)]">{result.conveyorRecommendation}</p>
            </div>

            <div className="hp-subpanel p-3">
              <span className="block text-xs font-bold text-[var(--hp-muted)]">Hệ thống xử lý bụi lụa:</span>
              <strong className="block mt-0.5 text-base">{result.dustSystemRecommendation}</strong>
            </div>

            <div className="hp-subpanel p-3">
              <span className="block text-xs font-bold text-[var(--hp-muted)]">
                Yêu cầu mặt bằng &amp; Sàn thao tác ({platformHeightMm.toLocaleString("vi-VN")} mm):
              </span>
              <p className="mt-1 text-sm text-[var(--hp-ink-secondary)]">{result.platformNote}</p>
            </div>
          </div>

          {result.warnings.length > 0 ? (
            <ul className="space-y-1.5">
              {result.warnings.map((w, i) => (
                <li
                  key={i}
                  className="rounded border border-[#f59e0b] bg-[#f59e0b]/15 px-3 py-2 text-xs font-semibold text-[#92400e] dark:text-[#fcd34d]"
                >
                  ▲ {w}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </div>
  );
}
