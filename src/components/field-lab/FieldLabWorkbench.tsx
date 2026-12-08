"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  DEFAULT_TECHNICIAN_NAME,
  SETTING_KEYS,
  getDb,
  getSetting,
  newId,
  resolveTechnicianName,
  setSetting,
} from "@/lib/db";
import {
  buildOpticalBaseSummary,
  buildOpticalWaveformPaths,
  ELECTRICAL_BLOCKS,
  evaluateOpticalCalibration,
  getEjectorNumberOrder,
  OPTICAL_SPECS,
  RED_WAVE_PRESETS,
  type ElectricalBlockId,
  type ElectricalBlockSpec,
  type EjectorLayoutMode,
  type OpticalSeriesMode,
} from "@/lib/field-lab-rules";
import {
  buildXuatLenhText,
  recordMovement,
  suggestValveSeries,
  upsertSparePartItem,
} from "@/lib/spare-parts-log";
import { useBaseActionConfirm } from "@/components/providers/BaseActionConfirmProvider";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import {
  IconActivity,
  IconAlertTriangle,
  IconCheck,
  IconCheckCircle,
  IconChevronRight,
  IconCopy,
  IconCpu,
  IconGauge,
  IconPlus,
  IconRotateCcw,
  IconSend,
  IconShieldAlert,
  IconTrash,
  IconWind,
  IconWrench,
  IconZap,
} from "@/components/ui/NativeIcons";

export type FieldLabSubTabId = "optical" | "ejector" | "electrical";

export interface EjectorPartsLogEntry {
  id: string;
  timestamp: string;
  layoutMode: EjectorLayoutMode;
  machineCode: string;
  customerName?: string;
  valveSeriesLabel?: string;
  cloggedNozzles: number[];
  note: string;
  movementId?: string;
}

export interface FieldLabWorkbenchProps {
  defaultMachineCode?: string;
  initialSubTab?: FieldLabSubTabId;
}

const LAB_TABS: { id: FieldLabSubTabId; label: string; shortLabel: string }[] = [
  { id: "optical", label: "Canh Sóng & Pixel", shortLabel: "Canh Sóng" },
  { id: "ejector", label: "Bản đồ Súng hơi", shortLabel: "Súng hơi" },
  { id: "electrical", label: "Sơ đồ điện", shortLabel: "Sơ đồ điện" },
];

const OPTICAL_FIVE_STEPS = [
  "Vào màn hình kỹ thuật → chọn mục Sóng đầu để quan sát biểu đồ sóng chữ W thời gian thực.",
  "Đặt Sóng đỏ về mốc chuẩn (64 / 96 / 128 / 160 / 192) theo độ sáng nền nguyên liệu hiện tại.",
  "Nhấn Sửa đổi → chỉnh Điểm đầu nằm trong dải 25–35 và Điểm cuối nằm trong dải 989–999.",
  "Kiểm tra Tổng = Điểm đầu + Điểm cuối đạt đúng 1024 (dòng BF căn đều 2 nhánh L=512, R=513).",
  "Xác nhận đỉnh sóng Xanh dương nhô cao cân đối ở chính giữa, lưu cấu hình và gửi kết quả sang Base.vn.",
];

function formatNowShort(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mo = String(now.getMonth() + 1).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${dd}/${mo} · ${hh}:${mm}`;
}

/* ============================================================================
 * TAB 1: OpticalLabTab (Canh Sóng & Pixel — nối optical-validator.ts)
 * ========================================================================== */
function OpticalLabTab({
  defaultMachineCode,
  onSendToBase,
  onSendTelegram,
}: {
  defaultMachineCode: string;
  onSendToBase: (summaryText: string, machineLabel: string) => void;
  onSendTelegram: (summaryText: string, machineLabel: string) => void;
}) {
  const [seriesMode, setSeriesMode] = useState<OpticalSeriesMode>("RC_BS");
  const [redWave, setRedWave] = useState<number>(128);
  const [startPixel, setStartPixel] = useState<number>(30);
  const [endPixel, setEndPixel] = useState<number>(994);
  const [bfLeft, setBfLeft] = useState<number>(OPTICAL_SPECS.bfLeftTarget);
  const [bfRight, setBfRight] = useState<number>(OPTICAL_SPECS.bfRightTarget);

  const evalInput = useMemo(
    () => ({
      mode: seriesMode,
      redWave,
      startPixel,
      endPixel,
      bfLeft,
      bfRight,
    }),
    [seriesMode, redWave, startPixel, endPixel, bfLeft, bfRight],
  );

  const evaluation = useMemo(() => evaluateOpticalCalibration(evalInput), [evalInput]);
  const waveform = useMemo(() => buildOpticalWaveformPaths(evalInput), [evalInput]);

  const strokeColor =
    evaluation.status === "stable"
      ? "#0056b3"
      : evaluation.status === "warning"
        ? "#d97706"
        : "#dc2626";

  const statusTextClass =
    evaluation.status === "stable"
      ? "text-[#059669] dark:text-emerald-400"
      : evaluation.status === "warning"
        ? "text-[#d97706] dark:text-amber-400"
        : "text-[#dc2626] dark:text-red-400";

  const statusDotClass =
    evaluation.status === "stable"
      ? "bg-[#059669]"
      : evaluation.status === "warning"
        ? "bg-[#d97706]"
        : "bg-[#dc2626]";

  const handleResetStandard = () => {
    setRedWave(128);
    if (seriesMode === "RC_BS") {
      setStartPixel(30);
      setEndPixel(994);
    } else {
      setBfLeft(512);
      setBfRight(513);
    }
  };

  const machineLabel = seriesMode === "BF" ? "BF1200CJ-2FX" : defaultMachineCode;

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      {/* Left: Live W-Waveform SVG Chart + Series Switch + Inputs */}
      <div className="space-y-4 lg:col-span-7">
        {/* Live SVG W-Waveform Card */}
        <div className="overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--hp-border)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass}`} />
              <span className={`truncate text-[13px] font-semibold ${statusTextClass}`}>
                {evaluation.headline}
              </span>
            </div>

            <button
              type="button"
              onClick={handleResetStandard}
              className="flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--hp-border)] px-2.5 text-[11.5px] font-semibold text-[var(--hp-muted)] transition-colors hover:text-[var(--hp-ink)] sm:text-[12px]"
            >
              <IconRotateCcw size={13} />
              <span>Về chuẩn</span>
            </button>
          </div>

          <div className="bg-[var(--hp-subpanel)] p-4">
            <svg
              viewBox="0 0 320 148"
              role="img"
              aria-label={`Biểu đồ sóng chữ W: ${evaluation.headline}`}
              className="block h-auto w-full"
            >
              {[28, 56, 84, 112, 134].map((y, idx) => (
                <g key={y}>
                  <line
                    x1="16"
                    y1={y}
                    x2="304"
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                    strokeDasharray={idx === 2 ? "3 3" : undefined}
                  />
                </g>
              ))}

              <line
                x1="160"
                y1="14"
                x2="160"
                y2="136"
                className="stroke-slate-300 dark:stroke-slate-700"
                strokeWidth="1"
                strokeDasharray="4 4"
              />

              <path
                d={waveform.redPath}
                fill="none"
                stroke="#dc2626"
                strokeWidth="1.75"
                strokeOpacity="0.7"
                strokeDasharray="5 3"
              />

              <path
                d={waveform.bluePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <circle cx={waveform.centerX} cy={waveform.centerY} r="4.5" fill={strokeColor} />

              <text x="16" y="144" className="hp-mono fill-[#556378] text-[9px] dark:fill-[#94a3b8]">
                {seriesMode === "BF" ? `L=${bfLeft}` : `Đầu ${startPixel}`}
              </text>
              <text
                x="160"
                y="12"
                textAnchor="middle"
                className="hp-mono fill-[#556378] text-[9px] dark:fill-[#94a3b8]"
              >
                {seriesMode === "BF" ? "Tâm 2 nhánh BF" : `Tổng ${evaluation.pixelSum}/1024`}
              </text>
              <text
                x="304"
                y="144"
                textAnchor="end"
                className="hp-mono fill-[#556378] text-[9px] dark:fill-[#94a3b8]"
              >
                {seriesMode === "BF" ? `R=${bfRight}` : `Cuối ${endPixel}`}
              </text>
            </svg>

            <div className="hp-num mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--hp-muted)]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: strokeColor }} />
                  <span>Sóng Xanh (W)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#dc2626]" />
                  <span>Sóng Đỏ: {redWave}</span>
                </span>
              </div>
              <span>
                {evaluation.validator.passed
                  ? `Đạt chuẩn (${evaluation.validator.activePixelSpan} px)`
                  : "Cần cân lại tâm / vít nền"}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[var(--hp-border)] px-4 py-3 text-[12.5px] leading-relaxed text-[var(--hp-muted)]">
            <p>{evaluation.guidance}</p>
            {evaluation.validator.issues.length > 0 ? (
              <ul className="space-y-1 pt-0.5 text-[12px] text-[#dc2626] dark:text-red-400">
                {evaluation.validator.issues.slice(0, 2).map((iss, idx) => (
                  <li key={idx}>• {iss.message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>

        {/* Series Switch + Parameter Controls */}
        <div className="space-y-4 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-[var(--hp-ink)]">Chế độ dòng máy quang học</p>
              <p className="text-[12px] text-[var(--hp-muted)]">
                {seriesMode === "RC_BS"
                  ? "RC / BS · Điểm đầu (25–35) + Điểm cuối (989–999) = 1024"
                  : "BF · Cân tâm 2 nhánh độc lập L=512 · R=513"}
              </p>
            </div>
            <div
              role="group"
              aria-label="Chọn dòng máy RC BS hoặc BF"
              className="grid shrink-0 grid-cols-2 gap-1 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-1"
            >
              <button
                type="button"
                onClick={() => setSeriesMode("RC_BS")}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-[12px] font-semibold transition-colors ${
                  seriesMode === "RC_BS"
                    ? "bg-[#0f172a] text-white dark:bg-[#f1f5f9] dark:text-[#0f172a]"
                    : "text-[var(--hp-muted)]"
                }`}
              >
                RC / BS
              </button>
              <button
                type="button"
                onClick={() => setSeriesMode("BF")}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-[12px] font-semibold transition-colors ${
                  seriesMode === "BF"
                    ? "bg-[#0f172a] text-white dark:bg-[#f1f5f9] dark:text-[#0f172a]"
                    : "text-[var(--hp-muted)]"
                }`}
              >
                BF (L/R)
              </button>
            </div>
          </div>

          {/* Red Wave Slider & Preset Milestones (64, 96, 128, 160, 192) */}
          <div className="space-y-2.5 border-t border-[var(--hp-border)] pt-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="optical-red-wave" className="text-[13px] font-semibold text-[var(--hp-ink)]">
                Sóng đỏ (mốc chuẩn)
              </label>
              <input
                id="optical-red-wave"
                type="number"
                min={32}
                max={224}
                value={redWave}
                onChange={(e) => setRedWave(Number(e.target.value) || 64)}
                className="hp-mono min-h-[36px] w-20 rounded-lg border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-2.5 text-right text-[14px] font-semibold text-[var(--hp-ink)]"
              />
            </div>

            <input
              type="range"
              aria-label="Thanh kéo Sóng đỏ"
              min={64}
              max={192}
              step={1}
              value={Math.max(64, Math.min(192, redWave))}
              onChange={(e) => setRedWave(Number(e.target.value))}
              className="w-full accent-[#0056b3]"
            />

            <div className="grid grid-cols-5 gap-1.5">
              {RED_WAVE_PRESETS.map((preset) => {
                const active = redWave === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRedWave(preset)}
                    className={`hp-mono min-h-[40px] rounded-xl border text-[13px] font-semibold transition-colors active:scale-[0.98] ${
                      active
                        ? "border-[#0f172a] bg-[#0f172a] text-white dark:border-[#f1f5f9] dark:bg-[#f1f5f9] dark:text-[#0f172a]"
                        : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)]"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pixel Inputs: RC/BS vs BF */}
          {seriesMode === "RC_BS" ? (
            <div className="border-t border-[var(--hp-border)] pt-3">
              <div className="grid grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="text-[12px] font-medium text-[var(--hp-muted)]">Điểm đầu (25–35)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={startPixel}
                    onChange={(e) => setStartPixel(Number(e.target.value) || 0)}
                    className="hp-mono mt-1 min-h-[48px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[15px] font-semibold text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[12px] font-medium text-[var(--hp-muted)]">Điểm cuối (989–999)</span>
                  <input
                    type="number"
                    min={900}
                    max={1024}
                    value={endPixel}
                    onChange={(e) => setEndPixel(Number(e.target.value) || 0)}
                    className="hp-mono mt-1 min-h-[48px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[15px] font-semibold text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
                  />
                </label>

                <div className="block">
                  <span className="text-[12px] font-medium text-[var(--hp-muted)]">Tổng (= 1024)</span>
                  <div
                    className={`hp-mono mt-1 flex min-h-[48px] items-center justify-between rounded-xl border px-3 text-[15px] font-bold ${
                      evaluation.pixelSum === OPTICAL_SPECS.targetSum
                        ? "border-emerald-200 bg-emerald-50 text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-400"
                        : "border-amber-200 bg-amber-50 text-[#d97706] dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-400"
                    }`}
                  >
                    <span>{evaluation.pixelSum}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 border-t border-[var(--hp-border)] pt-3">
              <label className="block">
                <span className="text-[12px] font-medium text-[var(--hp-muted)]">Kênh Trái L (chuẩn 512)</span>
                <input
                  type="number"
                  min={480}
                  max={540}
                  value={bfLeft}
                  onChange={(e) => setBfLeft(Number(e.target.value) || 0)}
                  className="hp-mono mt-1 min-h-[48px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[15px] font-semibold text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[12px] font-medium text-[var(--hp-muted)]">Kênh Phải R (chuẩn 513)</span>
                <input
                  type="number"
                  min={480}
                  max={540}
                  value={bfRight}
                  onChange={(e) => setBfRight(Number(e.target.value) || 0)}
                  className="hp-mono mt-1 min-h-[48px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[15px] font-semibold text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Right: 5-step Sóng đầu -> Sửa đổi Guide + Action Pair (Base.vn + Telegram) */}
      <div className="space-y-4 lg:col-span-5">
        <div className="overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
          <div className="border-b border-[var(--hp-border)] px-4 py-3.5">
            <h2 className="text-[14px] font-semibold text-[var(--hp-ink)]">
              5 bước chỉnh Sóng đầu → Sửa đổi
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--hp-muted)]">
              Quy trình nhanh cho kỹ thuật viên tại xưởng
            </p>
          </div>
          <ol className="divide-y divide-[var(--hp-border)]">
            {OPTICAL_FIVE_STEPS.map((step, index) => (
              <li
                key={index}
                className="flex items-start gap-3 px-4 py-3 text-[13px] leading-relaxed text-[var(--hp-ink)]"
              >
                <span className="hp-mono mt-0.5 shrink-0 text-[12px] font-semibold text-[#0056b3] dark:text-blue-400">
                  0{index + 1}.
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
          <button
            type="button"
            id="btn-fieldlab-optical-send-base"
            onClick={() => onSendToBase(buildOpticalBaseSummary(evalInput), machineLabel)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-4 text-[14px] font-semibold text-white transition-all hover:bg-[#004494] active:scale-[0.98] dark:bg-[#1d6fd1] dark:hover:bg-[#2c7ee0]"
          >
            <IconCopy size={17} />
            <span>Gửi kết quả sang Base.vn</span>
          </button>

          <button
            type="button"
            id="btn-fieldlab-optical-send-telegram"
            onClick={() => onSendTelegram(buildOpticalBaseSummary(evalInput), machineLabel)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-4 text-[14px] font-semibold text-[var(--hp-ink)] transition-all hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
          >
            <IconSend size={17} />
            <span>Gửi nhanh Telegram</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * TAB 2: EjectorMapTab (Bản đồ Súng hơi 1–8 — nối spare-parts-log.ts + Dexie)
 * ========================================================================== */
function EjectorMapTab({
  defaultMachineCode,
  partsLogs,
  pendingMovementCount,
  onLogEjectorParts,
  onExportXuatLenh,
  onDeleteLog,
}: {
  defaultMachineCode: string;
  partsLogs: EjectorPartsLogEntry[];
  pendingMovementCount: number;
  onLogEjectorParts: (entry: {
    layoutMode: EjectorLayoutMode;
    machineCode: string;
    customerName: string;
    cloggedNozzles: number[];
    note: string;
  }) => void;
  onExportXuatLenh: (machineCode: string, customerName: string) => void;
  onDeleteLog: (entry: EjectorPartsLogEntry) => void;
}) {
  const [layoutMode, setLayoutMode] = useState<EjectorLayoutMode>("linear");
  const [cloggedSet, setCloggedSet] = useState<number[]>([]);
  const [machineCode, setMachineCode] = useState(defaultMachineCode);
  const [customerName, setCustomerName] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    setMachineCode(defaultMachineCode);
  }, [defaultMachineCode]);

  const { topRow, bottomRow } = useMemo(() => getEjectorNumberOrder(layoutMode), [layoutMode]);
  const valveHint = useMemo(() => suggestValveSeries(machineCode), [machineCode]);

  const toggleNozzle = (num: number) => {
    setCloggedSet((prev) =>
      prev.includes(num) ? prev.filter((item) => item !== num) : [...prev, num].sort((a, b) => a - b),
    );
  };

  const handleSaveLog = () => {
    if (cloggedSet.length === 0) return;
    onLogEjectorParts({
      layoutMode,
      machineCode: machineCode.trim() || defaultMachineCode,
      customerName: customerName.trim(),
      cloggedNozzles: cloggedSet,
      note: note.trim() || "Kẹt/nghẹt lỗ súng, cần vệ sinh khí sạch hoặc thay cuộn van.",
    });
    setNote("");
  };

  const renderNozzleButton = (num: number) => {
    const isClogged = cloggedSet.includes(num);
    return (
      <button
        key={num}
        type="button"
        onClick={() => toggleNozzle(num)}
        aria-pressed={isClogged}
        aria-label={`Súng số ${num} — ${isClogged ? "Đang đánh dấu kẹt/nghẹt" : "Bình thường"}`}
        className={`flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl border transition-all active:scale-[0.97] ${
          isClogged
            ? "border-[#dc2626] bg-red-50 text-[#dc2626] dark:border-red-500/70 dark:bg-red-950/40 dark:text-red-300"
            : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)] hover:border-slate-300"
        }`}
      >
        <span className="hp-mono text-[16px] font-bold leading-none">{num}</span>
        <span className="text-[11px] font-semibold leading-none">{isClogged ? "Kẹt" : "Đạt"}</span>
      </button>
    );
  };

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      {/* Left: Interactive 1-8 Manifold Map */}
      <div className="space-y-4 lg:col-span-7">
        <div className="space-y-4 rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--hp-ink)]">Sơ đồ đánh số súng hơi (1–8)</h2>
              <p className="text-[12px] text-[var(--hp-muted)]">
                Chạm trực tiếp vào số súng để đánh dấu lỗ kẹt &amp; ghi vào sổ vật tư xe (Dexie)
              </p>
            </div>

            <div
              role="group"
              aria-label="Chuyển kiểu đánh số súng thẳng hoặc chữ U"
              className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-1"
            >
              <button
                type="button"
                onClick={() => setLayoutMode("linear")}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-[12px] font-semibold transition-colors ${
                  layoutMode === "linear"
                    ? "bg-[#0f172a] text-white dark:bg-[#f1f5f9] dark:text-[#0f172a]"
                    : "text-[var(--hp-muted)]"
                }`}
              >
                Dạng Thẳng
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("u_shape")}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-[12px] font-semibold transition-colors ${
                  layoutMode === "u_shape"
                    ? "bg-[#0f172a] text-white dark:bg-[#f1f5f9] dark:text-[#0f172a]"
                    : "text-[var(--hp-muted)]"
                }`}
              >
                Dạng Chữ U
              </button>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3.5">
            <div className="flex items-start justify-between gap-2.5 text-[12px] text-[var(--hp-muted)] sm:items-center">
              <span className="inline-flex min-w-0 items-start gap-1.5 font-medium sm:items-center">
                <IconWind size={14} className="mt-0.5 shrink-0 sm:mt-0" />
                <span>
                  {layoutMode === "linear"
                    ? "Trình tự thẳng: 1 → 8 (Trái sang Phải)"
                    : "Trình tự chữ U: Hàng trên 1 → 4 · Vòng dưới 5 → 8"}
                </span>
              </span>
              <span className="hp-mono shrink-0 whitespace-nowrap font-semibold text-[#dc2626] dark:text-red-400">
                {cloggedSet.length}/8 kẹt
              </span>
            </div>

            {layoutMode === "linear" ? (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {topRow.map((num) => renderNozzleButton(num))}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-4 gap-2">{topRow.map((num) => renderNozzleButton(num))}</div>
                <div className="hp-mono flex items-center justify-end pr-4 text-[11px] text-[var(--hp-muted)]">
                  <span>4 ↓ 5 (vòng chữ U)</span>
                </div>
                <div className="grid grid-cols-4 gap-2">{bottomRow.map((num) => renderNozzleButton(num))}</div>
              </div>
            )}

            {valveHint ? (
              <div className="rounded-lg border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3 py-2 text-[12px] font-medium text-[var(--hp-blue)]">
                Gợi ý chuẩn linh kiện ({machineCode}): <strong>{valveHint.label}</strong>
                {valveHint.note ? ` · ${valveHint.note}` : ""}
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <label className="block">
              <span className="text-[12px] font-medium text-[var(--hp-muted)]">Model máy hiện trường</span>
              <input
                type="text"
                value={machineCode}
                onChange={(e) => setMachineCode(e.target.value)}
                placeholder="VD: P-LQL5 / RC5"
                className="hp-mono mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[14px] text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-medium text-[var(--hp-muted)]">Khách hàng / Xưởng</span>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="VD: Nhà máy Điều Bình Phước"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[14px] text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-[12px] font-medium text-[var(--hp-muted)]">Ghi chú tình trạng lỗ súng</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Xì khí liên tục, cần thay cụm van LD/LT"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 text-[14px] text-[var(--hp-ink)] focus:border-[#0056b3] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setCloggedSet([])}
              disabled={cloggedSet.length === 0}
              className="min-h-[48px] whitespace-nowrap rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-4 text-[13px] font-semibold text-[var(--hp-muted)] transition-all active:scale-[0.98] disabled:opacity-50"
            >
              Bỏ chọn
            </button>

            <button
              type="button"
              id="btn-fieldlab-log-ejector"
              onClick={handleSaveLog}
              disabled={cloggedSet.length === 0}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-4 text-[14px] font-semibold text-white transition-all hover:bg-[#004494] active:scale-[0.98] disabled:opacity-50 dark:bg-[#1d6fd1] dark:hover:bg-[#2c7ee0]"
            >
              <IconPlus size={17} />
              <span>
                {cloggedSet.length > 0
                  ? `Ghi nhật ký linh kiện (Súng ${cloggedSet.join(", ")})`
                  : "Chọn ít nhất 1 lỗ súng bị kẹt"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Right: Grouped Inset List of Parts Logs (synced with spare-parts-log.ts + Dexie) */}
      <div className="space-y-3 lg:col-span-5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[14px] font-semibold text-[var(--hp-ink)]">Nhật ký linh kiện súng hơi</h2>
          <span className="hp-num text-[12px] text-[var(--hp-muted)]">
            {partsLogs.length} ghi nhận
          </span>
        </div>

        {partsLogs.length === 0 ? (
          <div className="rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-6 text-center text-[13px] text-[var(--hp-muted)]">
            Chưa có ghi nhận lỗ súng kẹt nào trên thiết bị này. Chạm số súng bị kẹt bên trái để ghi thẳng vào sổ vật tư xe (`sparePartMovements`).
          </div>
        ) : (
          <div className="divide-y divide-[var(--hp-border)] overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
            {partsLogs.map((log) => (
              <div key={log.id} className="flex items-start justify-between gap-2 px-4 py-3.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="hp-num flex items-center justify-between gap-2 text-[12px]">
                    <span className="truncate font-semibold text-[var(--hp-ink)]">
                      {log.machineCode} · {log.layoutMode === "linear" ? "Dạng Thẳng" : "Dạng Chữ U"}
                    </span>
                    <span className="shrink-0 text-[var(--hp-muted)]">{log.timestamp}</span>
                  </div>
                  <p className="hp-mono text-[13px] font-semibold text-[#dc2626] dark:text-red-400">
                    Lỗ kẹt/nghẹt: Súng #{log.cloggedNozzles.join(", #")}
                    {log.valveSeriesLabel ? ` · ${log.valveSeriesLabel}` : ""}
                  </p>
                  {log.customerName ? (
                    <p className="text-[12px] font-medium text-[var(--hp-ink)]">{log.customerName}</p>
                  ) : null}
                  <p className="text-[13px] leading-snug text-[var(--hp-muted)]">{log.note}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteLog(log)}
                  aria-label={`Xoá ghi nhận ${log.machineCode}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--hp-muted)] transition-colors hover:bg-red-500/10 hover:text-red-600"
                >
                  <IconTrash size={15} />
                </button>
              </div>
            ))}
          </div>
        )}

        {pendingMovementCount > 0 ? (
          <button
            type="button"
            id="btn-fieldlab-export-xuat-lenh"
            onClick={() => onExportXuatLenh(machineCode.trim() || defaultMachineCode, customerName.trim())}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#0056b3]/40 bg-[var(--hp-blue-soft)] px-4 text-[13.5px] font-semibold text-[#0056b3] transition-all hover:bg-[#dcebfa] active:scale-[0.98] dark:text-blue-300"
          >
            <IconCopy size={16} />
            <span>Xuất lệnh vật tư sang Base.vn ({pendingMovementCount} dòng chờ)</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* ============================================================================
 * TAB 3: ElectricalTroubleshootTab (Sơ đồ điện & Cây bắt bệnh)
 * ========================================================================== */
function ElectricalTroubleshootTab({
  onOpenBaseIncident,
  onSendTelegramIncident,
}: {
  onOpenBaseIncident: (block: ElectricalBlockSpec) => void;
  onSendTelegramIncident: (block: ElectricalBlockSpec) => void;
}) {
  const [selectedId, setSelectedId] = useState<ElectricalBlockId>("psu_24_48");

  const activeBlock = useMemo(
    () => ELECTRICAL_BLOCKS.find((b) => b.id === selectedId) ?? ELECTRICAL_BLOCKS[0]!,
    [selectedId],
  );

  const svgNodeStyle = (id: ElectricalBlockId) => {
    const active = selectedId === id;
    return {
      rectClass: active
        ? "fill-[#0056b3] dark:fill-[#1d6fd1] stroke-[#0056b3] dark:stroke-[#60a5fa]"
        : "fill-white dark:fill-[#131c2e] stroke-[#cbd5e1] dark:stroke-[#334155]",
      titleClass: active
        ? "fill-white font-semibold"
        : "fill-[#0f172a] dark:fill-[#f1f5f9] font-semibold",
      subClass: active ? "fill-white/85" : "fill-[#556378] dark:fill-[#94a3b8]",
    };
  };

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      {/* Left: Interactive SVG Electrical Block Schematic + Touch List */}
      <div className="space-y-4 lg:col-span-6">
        <div className="overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--hp-border)] px-4 py-3.5">
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--hp-ink)]">Sơ đồ khối tủ điện tương tác</h2>
              <p className="text-[12px] text-[var(--hp-muted)]">
                Chạm trực tiếp từng khối để xem điện áp &amp; cây bắt bệnh
              </p>
            </div>
            <IconZap size={18} className="shrink-0 text-[#0056b3] dark:text-blue-400" />
          </div>

          <div className="bg-[var(--hp-subpanel)] p-3.5">
            <svg
              viewBox="0 0 340 246"
              role="img"
              aria-label="Sơ đồ khối tủ điện máy tách màu Hợp Phát"
              className="block h-auto w-full"
            >
              <path
                d="M 170 54 L 170 78 M 88 78 L 252 78 M 88 78 L 88 94 M 252 78 L 252 94 M 88 152 L 88 176 M 252 152 L 252 176"
                fill="none"
                className="stroke-slate-300 dark:stroke-slate-700"
                strokeWidth="2"
              />
              <text x="128" y="72" textAnchor="middle" className="hp-mono fill-[#556378] text-[9px] dark:fill-[#94a3b8]">
                +48V DC
              </text>
              <text x="212" y="72" textAnchor="middle" className="hp-mono fill-[#556378] text-[9px] dark:fill-[#94a3b8]">
                +24V DC
              </text>

              <g onClick={() => setSelectedId("psu_24_48")} className="cursor-pointer">
                <rect x="75" y="10" width="190" height="44" rx="10" strokeWidth="1.5" className={svgNodeStyle("psu_24_48").rectClass} />
                <text x="170" y="29" textAnchor="middle" className={`text-[11px] ${svgNodeStyle("psu_24_48").titleClass}`}>
                  Nguồn +24V / +48V
                </text>
                <text x="170" y="44" textAnchor="middle" className={`hp-mono text-[9px] ${svgNodeStyle("psu_24_48").subClass}`}>
                  Cấp nguồn tổng &amp; tiếp địa
                </text>
              </g>

              <g onClick={() => setSelectedId("ejector_board")} className="cursor-pointer">
                <rect x="12" y="94" width="152" height="58" rx="10" strokeWidth="1.5" className={svgNodeStyle("ejector_board").rectClass} />
                <text x="88" y="118" textAnchor="middle" className={`text-[10.5px] ${svgNodeStyle("ejector_board").titleClass}`}>
                  Mạch súng hơi
                </text>
                <text x="88" y="135" textAnchor="middle" className={`hp-mono text-[9px] ${svgNodeStyle("ejector_board").subClass}`}>
                  JZDCF64QDB-01A
                </text>
              </g>

              <g onClick={() => setSelectedId("relay_k4_wiper")} className="cursor-pointer">
                <rect x="176" y="94" width="152" height="58" rx="10" strokeWidth="1.5" className={svgNodeStyle("relay_k4_wiper").rectClass} />
                <text x="252" y="118" textAnchor="middle" className={`text-[10.5px] ${svgNodeStyle("relay_k4_wiper").titleClass}`}>
                  Relay K4 Lau kính
                </text>
                <text x="252" y="135" textAnchor="middle" className={`hp-mono text-[9px] ${svgNodeStyle("relay_k4_wiper").subClass}`}>
                  Cuộn hút 24V DC
                </text>
              </g>

              <g onClick={() => setSelectedId("inverter_inovance")} className="cursor-pointer">
                <rect x="12" y="176" width="152" height="58" rx="10" strokeWidth="1.5" className={svgNodeStyle("inverter_inovance").rectClass} />
                <text x="88" y="200" textAnchor="middle" className={`text-[10.5px] ${svgNodeStyle("inverter_inovance").titleClass}`}>
                  Biến tần Inovance
                </text>
                <text x="88" y="217" textAnchor="middle" className={`hp-mono text-[9px] ${svgNodeStyle("inverter_inovance").subClass}`}>
                  Điều tốc băng tải / rung
                </text>
              </g>

              <g onClick={() => setSelectedId("pressure_sensor")} className="cursor-pointer">
                <rect x="176" y="176" width="152" height="58" rx="10" strokeWidth="1.5" className={svgNodeStyle("pressure_sensor").rectClass} />
                <text x="252" y="200" textAnchor="middle" className={`text-[10.5px] ${svgNodeStyle("pressure_sensor").titleClass}`}>
                  Cảm biến áp suất
                </text>
                <text x="252" y="217" textAnchor="middle" className={`hp-mono text-[9px] ${svgNodeStyle("pressure_sensor").subClass}`}>
                  Ngưỡng &gt;= 0,4 MPa
                </text>
              </g>
            </svg>
          </div>

          <div className="divide-y divide-[var(--hp-border)] border-t border-[var(--hp-border)]">
            {ELECTRICAL_BLOCKS.map((block) => {
              const active = block.id === selectedId;
              return (
                <button
                  key={block.id}
                  type="button"
                  onClick={() => setSelectedId(block.id)}
                  aria-current={active ? "true" : undefined}
                  className={`flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors ${
                    active
                      ? "bg-[#0056b3]/[0.07] font-semibold text-[#0056b3] dark:bg-[#1d6fd1]/15 dark:text-blue-300"
                      : "font-medium text-[var(--hp-ink)] hover:bg-[var(--hp-subpanel)]"
                  }`}
                >
                  <span className="truncate text-[13.5px]">{block.shortLabel}</span>
                  <IconChevronRight size={16} className="shrink-0 opacity-70" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Selected Block Specs, Fault Tree & Safety Warning */}
      <div className="space-y-4 lg:col-span-6">
        <div className="overflow-hidden rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)]">
          <div className="space-y-1.5 border-b border-[var(--hp-border)] px-4 py-4">
            <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--hp-muted)]">
              {activeBlock.id === "pressure_sensor" ? (
                <IconGauge size={14} />
              ) : activeBlock.id === "ejector_board" ? (
                <IconCpu size={14} />
              ) : (
                <IconActivity size={14} />
              )}
              <span>Thông số khối tủ điện</span>
            </div>
            <h3 className="text-[16px] font-bold text-[var(--hp-ink)]">{activeBlock.title}</h3>
            <p className="hp-mono text-[13px] font-semibold text-[#0056b3] dark:text-blue-400">
              {activeBlock.nominalRating}
            </p>
            <p className="text-[12.5px] text-[var(--hp-muted)]">{activeBlock.statusNote}</p>
          </div>

          <div className="space-y-2.5 border-b border-[var(--hp-border)] px-4 py-3.5">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--hp-ink)]">
              <IconWrench size={15} className="text-[var(--hp-muted)]" />
              <span>Lỗi thường gặp &amp; điểm kiểm tra</span>
            </p>
            <ul className="space-y-2">
              {activeBlock.commonFaults.map((fault, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--hp-ink)]"
                >
                  <IconCheckCircle size={15} className="mt-1 shrink-0 text-[#059669] dark:text-emerald-400" />
                  <span>{fault}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-start gap-3 bg-red-50/70 px-4 py-3.5 dark:bg-red-950/25">
            <IconShieldAlert size={19} className="mt-0.5 shrink-0 text-[#dc2626] dark:text-red-400" />
            <div className="space-y-0.5">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#dc2626] dark:text-red-400">
                <IconAlertTriangle size={14} />
                <span>Cảnh báo an toàn tiếp địa &amp; khí nén</span>
              </p>
              <p className="text-[12.5px] leading-relaxed text-[var(--hp-ink)]">{activeBlock.safetyWarning}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            id="btn-fieldlab-electrical-send-telegram"
            onClick={() => onSendTelegramIncident(activeBlock)}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-4 text-[14px] font-semibold text-[var(--hp-ink)] transition-all hover:bg-[var(--hp-subpanel)] active:scale-[0.98]"
          >
            <IconSend size={17} />
            <span>Gửi Telegram</span>
          </button>

          <button
            type="button"
            id="btn-fieldlab-electrical-base-incident"
            onClick={() => onOpenBaseIncident(activeBlock)}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-4 text-[14px] font-semibold text-white transition-all hover:bg-[#004494] active:scale-[0.98] dark:bg-[#1d6fd1] dark:hover:bg-[#2c7ee0]"
          >
            <IconCopy size={17} />
            <span>Mở sự cố Base.vn</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * MAIN CONTAINER: FieldLabWorkbench
 * - Nối optical-validator.ts, spare-parts-log.ts + Dexie
 * - Bọc 100% nút Base.vn & Telegram qua BaseActionConfirmProvider
 * ========================================================================== */
export function FieldLabWorkbench({
  defaultMachineCode = "P-LQL5",
  initialSubTab = "optical",
}: FieldLabWorkbenchProps) {
  const { isCustomer } = useUiPreferences();
  const { confirmAction, confirmBaseWorkflow, confirmTelegramSend } = useBaseActionConfirm();
  const [activeTab, setActiveTab] = useState<FieldLabSubTabId>(initialSubTab);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialSubTab);
  }, [initialSubTab]);

  const liveData = useLiveQuery(async () => {
    const db = getDb();
    const [logsRow, pendingMovements] = await Promise.all([
      db.settings.get(SETTING_KEYS.fieldLabEjectorLogs),
      db.sparePartMovements.where("kind").equals("xuat-dung").toArray(),
    ]);
    const logs = Array.isArray(logsRow?.value) ? (logsRow.value as EjectorPartsLogEntry[]) : [];
    const pendingCount = pendingMovements.filter((m) => !m.exportedToXuatLenhAt).length;
    return { logs, pendingCount };
  }, []);

  const partsLogs = liveData?.logs ?? [];
  const pendingMovementCount = liveData?.pendingCount ?? 0;

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4500);
  }

  async function handleSendOpticalToBase(summaryText: string, machineLabel: string) {
    await confirmBaseWorkflow(
      "kiem_tra",
      { rawText: summaryText, modelCode: machineLabel },
      {
        contextSource: "field-lab-optical",
        onToast: showToast,
      },
    );
  }

  async function handleSendOpticalTelegram(summaryText: string, machineLabel: string) {
    const res = await confirmTelegramSend(summaryText, `Canh Sóng & Pixel · ${machineLabel}`);
    if (res) showToast(res.message);
  }

  async function handleLogEjectorParts(entry: {
    layoutMode: EjectorLayoutMode;
    machineCode: string;
    customerName: string;
    cloggedNozzles: number[];
    note: string;
  }) {
    const valve = suggestValveSeries(entry.machineCode);
    const partCode = valve ? `VAN-${valve.series}` : "VAN-SUNG-HP";
    const partName = valve ? `Van súng hơi ${valve.label}` : "Van súng hơi máy tách màu Hợp Phát";

    await confirmAction({
      title: `Ghi nhật ký linh kiện (${entry.machineCode})`,
      description:
        "Lưu vào Nhật ký súng hơi & sổ vật tư xe (sparePartMovements) để sẵn sàng Xuất lệnh Base.vn.",
      previewLines: [
        `Vật tư: ${partCode} — ${partName} (SL: ${entry.cloggedNozzles.length})`,
        `Bố trí: ${entry.layoutMode === "linear" ? "1–8 Dạng Thẳng" : "1–8 Dạng Chữ U"} · Súng #${entry.cloggedNozzles.join(", #")}`,
        entry.customerName ? `Khách hàng: ${entry.customerName}` : "Khách hàng: Chưa nhập",
        `Ghi chú: ${entry.note}`,
      ],
      confirmLabel: "Xác nhận thực hiện",
      cancelLabel: "Hủy",
      onConfirm: async () => {
        const db = getDb();
        const item = await upsertSparePartItem(db, {
          code: partCode,
          name: partName,
          unit: "cái",
          series: valve?.series ?? null,
          minOnVehicle: null,
          note: `Dùng cho dòng máy ${entry.machineCode}`,
        });
        const mvRes = await recordMovement(
          db,
          {
            itemId: item.id,
            kind: "xuat-dung",
            qty: entry.cloggedNozzles.length,
            customerName: entry.customerName || undefined,
            machineSerial: entry.machineCode,
            reason: `Field Lab · Súng #${entry.cloggedNozzles.join(", #")} (${entry.layoutMode === "linear" ? "Thẳng" : "Chữ U"})`,
            note: entry.note,
          },
          { allowWarnings: true },
        );

        const nextEntry: EjectorPartsLogEntry = {
          id: newId(),
          timestamp: formatNowShort(),
          layoutMode: entry.layoutMode,
          machineCode: entry.machineCode,
          customerName: entry.customerName || undefined,
          valveSeriesLabel: valve?.label,
          cloggedNozzles: entry.cloggedNozzles,
          note: entry.note,
          movementId: mvRes.ok ? mvRes.movement.id : undefined,
        };
        const updated = [nextEntry, ...partsLogs].slice(0, 50);
        await setSetting(db, SETTING_KEYS.fieldLabEjectorLogs, updated);
        showToast(
          `Đã ghi sổ vật tư ${partCode} (SL ${entry.cloggedNozzles.length} · Súng #${entry.cloggedNozzles.join(", #")}).`,
        );
      },
    });
  }

  async function handleExportXuatLenh(machineCode: string, customerName: string) {
    const db = getDb();
    const [items, allMovements, techNameRaw] = await Promise.all([
      db.sparePartItems.toArray(),
      db.sparePartMovements.where("kind").equals("xuat-dung").toArray(),
      getSetting<string>(db, SETTING_KEYS.technicianName, DEFAULT_TECHNICIAN_NAME),
    ]);
    const pending = allMovements.filter((m) => !m.exportedToXuatLenhAt);
    if (pending.length === 0) return;

    const text = buildXuatLenhText({
      movements: pending,
      items,
      technicianName: resolveTechnicianName(techNameRaw),
      customerName: customerName || undefined,
      machine: { modelCode: machineCode },
      reason: "Thay thế / bảo dưỡng súng hơi từ Field Lab",
    });

    await confirmBaseWorkflow(
      "xuat_lenh",
      { rawText: text, modelCode: machineCode, customerName: customerName || undefined },
      {
        contextSource: "field-lab-xuat-lenh",
        onToast: showToast,
      },
    );
  }

  async function handleDeleteEjectorLog(entry: EjectorPartsLogEntry) {
    const db = getDb();
    const updated = partsLogs.filter((item) => item.id !== entry.id);
    await setSetting(db, SETTING_KEYS.fieldLabEjectorLogs, updated);
    if (entry.movementId) {
      await db.sparePartMovements.delete(entry.movementId);
    }
  }

  function buildElectricalIncidentText(block: ElectricalBlockSpec): string {
    return [
      "[KHẮC PHỤC SỰ CỐ TỦ ĐIỆN — FIELD LAB HỢP PHÁT]",
      `Thiết bị: ${defaultMachineCode}`,
      `Khối tủ điện: ${block.title}`,
      `Định mức: ${block.nominalRating}`,
      `Điểm kiểm tra: ${block.commonFaults[0] ?? block.statusNote}`,
    ].join("\n");
  }

  async function handleOpenElectricalIncidentBase(block: ElectricalBlockSpec) {
    await confirmBaseWorkflow(
      "khac_phuc_su_co",
      { rawText: buildElectricalIncidentText(block), modelCode: defaultMachineCode },
      {
        contextSource: "field-lab-electrical",
        onToast: showToast,
      },
    );
  }

  async function handleSendElectricalTelegram(block: ElectricalBlockSpec) {
    const res = await confirmTelegramSend(
      buildElectricalIncidentText(block),
      `Sự cố tủ điện · ${block.shortLabel}`,
    );
    if (res) showToast(res.message);
  }

  return (
    <div className="space-y-4">
      {toast ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-200"
        >
          <IconCheck size={16} />
          <span>{toast}</span>
        </div>
      ) : null}

      {/* 3-Tab Segmented Switch */}
      <div
        role="tablist"
        aria-label="Các công cụ Field Lab chuyên sâu"
        className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-1"
      >
        {LAB_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              id={`btn-fieldlab-subtab-${tab.id}`}
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] truncate whitespace-nowrap rounded-lg px-2 text-[12.5px] font-semibold transition-colors sm:text-[13px] ${
                active
                  ? "bg-[#0f172a] text-white dark:bg-[#f1f5f9] dark:text-[#0f172a]"
                  : "text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
              }`}
            >
              <span className="sm:hidden">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "optical" ? (
        <OpticalLabTab
          defaultMachineCode={defaultMachineCode}
          onSendToBase={(summary, machine) => void handleSendOpticalToBase(summary, machine)}
          onSendTelegram={(summary, machine) => void handleSendOpticalTelegram(summary, machine)}
        />
      ) : null}

      {activeTab === "ejector" ? (
        <EjectorMapTab
          defaultMachineCode={defaultMachineCode}
          partsLogs={partsLogs}
          pendingMovementCount={pendingMovementCount}
          onLogEjectorParts={(entry) => void handleLogEjectorParts(entry)}
          onExportXuatLenh={(model, customer) => void handleExportXuatLenh(model, customer)}
          onDeleteLog={(entry) => void handleDeleteEjectorLog(entry)}
        />
      ) : null}

      {activeTab === "electrical" ? (
        isCustomer ? (
          <div className="rounded-xl border border-amber-400/60 bg-amber-500/12 p-4 text-sm font-semibold text-amber-900 dark:text-amber-200">
            <strong>Sơ đồ khối tủ điện tương tác</strong> là tài sản kỹ thuật nội bộ của Hợp Phát — đã tự động ẩn ở chế độ Khách hàng.
          </div>
        ) : (
          <ElectricalTroubleshootTab
            onOpenBaseIncident={(block) => void handleOpenElectricalIncidentBase(block)}
            onSendTelegramIncident={(block) => void handleSendElectricalTelegram(block)}
          />
        )
      ) : null}
    </div>
  );
}
