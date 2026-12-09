"use client";

import { useEffect, useMemo, useState } from 'react';
import {
  IconActivity as Activity,
  IconArrowLeft as ArrowLeft,
  IconFolder as FolderOpen,
  IconGauge as Gauge,
  IconGrid3x3 as Grid3X3,
  IconHome as Home,
  IconLayers as Layers,
  IconMinus as Minus,
  IconPlay as Play,
  IconPlus as Plus,
  IconPower as Power,
  IconRefreshCw as RefreshCw,
  IconSlidersHorizontal as SlidersHorizontal,
  IconSparkles as Sparkles,
  IconSquare as Square,
  IconWind as Wind,
} from "@/components/ui/NativeIcons";
import type {
  AiChannelCode,
  CameraBankId,
  CommodityId,
  HmiScreenId,
  HmiState,
  ValveTestMode,
  WiperMode,
} from '@/types/sorter3d';
import {
  COMMODITY_PROFILES,
  evaluateAirJetTiming,
  RED_WAVE_MILESTONES,
  SORTER_MACHINE_PRESETS,
} from '@/lib/sorter3d-model';

export interface HmiTouchscreenProps {
  hmi: HmiState;
  pressureMpa: number;
  glassDustPct: number;
  fireRateHz?: number;
  purityPct?: number;
  onUpdateHmi: (updater: (prev: HmiState) => HmiState) => void;
  onBeep: (variant?: 'tap' | 'confirm' | 'alert') => void;
}

const CAMERA_BANKS: { id: CameraBankId; label: string }[] = [
  { id: 'main_front', label: 'Chính trước' },
  { id: 'main_rear', label: 'Chính sau' },
  { id: 'sub_front', label: 'Phụ trước' },
  { id: 'sub_rear', label: 'Phụ sau' },
];

function hexNumberToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

interface OpticalWaveSvgProps {
  redWaveLevel: number;
  pixelStart: number;
  pixelEnd: number;
  isBfSplitEdge: boolean;
  glassDustPct: number;
  running: boolean;
  tick: number;
  compact?: boolean;
}

/**
 * Live AMD Linux AI CCD RGB + W-Curve Oscilloscope SVG.
 * Responds directly to redWaveLevel, pixelStart/End, dust attenuation, and running state.
 */
function OpticalWaveSvg({
  redWaveLevel,
  pixelStart,
  pixelEnd,
  isBfSplitEdge,
  glassDustPct,
  running,
  tick,
  compact = false,
}: OpticalWaveSvgProps) {
  const width = 360;
  const height = compact ? 86 : 142;
  const padX = 10;
  const padY = 10;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const isCalibrated = isBfSplitEdge
    ? pixelStart === 512 && pixelEnd === 513
    : pixelStart >= 25 &&
      pixelStart <= 35 &&
      pixelEnd >= 989 &&
      pixelEnd <= 999 &&
      pixelStart + pixelEnd === 1024;

  const dustFactor = Math.min(1, glassDustPct / 70);

  const { redPath, greenPath, bluePath } = useMemo(() => {
    const samples = 64;
    const rPts: string[] = [];
    const gPts: string[] = [];
    const bPts: string[] = [];
    const phase = running ? tick * 0.45 : 0;

    for (let i = 0; i <= samples; i++) {
      const u = i / samples; // 0..1 across 1024px CCD sensor
      const x = padX + u * plotW;

      // W-curve profile: edges slightly lower, center arch raised cleanly when calibrated
      const edgeTaper = Math.sin(u * Math.PI);
      const wDip = Math.cos(u * Math.PI * 4) * 0.08;
      const centerLift = isCalibrated ? 0.16 * Math.pow(edgeTaper, 1.5) : -0.05;

      // Simulated kernel shadow dips moving across sensor when running
      let defectDip = 0;
      if (running) {
        const dipCenter1 = ((phase * 0.17) % 0.84) + 0.08;
        const dipCenter2 = (((phase * 0.23) + 0.52) % 0.84) + 0.08;
        const d1 = Math.exp(-Math.pow((u - dipCenter1) / 0.028, 2));
        const d2 = Math.exp(-Math.pow((u - dipCenter2) / 0.022, 2));
        defectDip = d1 * 0.28 + d2 * 0.22;
      }

      // Dust adds jagged attenuation noise
      const noise =
        dustFactor * 0.11 * Math.sin(i * 1.9 + phase * 1.4) - dustFactor * 0.18;

      const baseR = (redWaveLevel / 255) * 0.88;
      const rNorm = Math.max(
        0.08,
        Math.min(0.95, baseR + wDip * 0.45 - defectDip * 0.85 + noise),
      );
      const gNorm = Math.max(
        0.1,
        Math.min(0.95, baseR + 0.06 + wDip * 0.6 - defectDip * 0.92 + noise),
      );
      const bNorm = Math.max(
        0.12,
        Math.min(
          0.97,
          baseR + 0.1 + centerLift + wDip * 0.7 - defectDip * 0.65 + noise * 0.8,
        ),
      );

      const yR = padY + (1 - rNorm) * plotH;
      const yG = padY + (1 - gNorm) * plotH;
      const yB = padY + (1 - bNorm) * plotH;

      rPts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yR.toFixed(1)}`);
      gPts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yG.toFixed(1)}`);
      bPts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yB.toFixed(1)}`);
    }

    return {
      redPath: rPts.join(' '),
      greenPath: gPts.join(' '),
      bluePath: bPts.join(' '),
    };
  }, [redWaveLevel, isCalibrated, dustFactor, running, tick, plotW, plotH]);

  const thresholdY = padY + (1 - (redWaveLevel / 255) * 0.88) * plotH;
  const startX =
    padX + (Math.max(0, Math.min(1024, pixelStart)) / 1024) * plotW;
  const endX = padX + (Math.max(0, Math.min(1024, pixelEnd)) / 1024) * plotW;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Biểu đồ sóng quang học CCD RGB và biên pixel"
    >
      <rect x={0} y={0} width={width} height={height} rx={6} fill="#040d1a" />
      {/* Oscilloscope Grid Lines */}
      {[0.25, 0.5, 0.75].map((ratio) => (
        <line
          key={`h-${ratio}`}
          x1={padX}
          y1={padY + plotH * ratio}
          x2={width - padX}
          y2={padY + plotH * ratio}
          stroke="#0f2948"
          strokeWidth={1}
        />
      ))}
      {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
        <line
          key={`v-${ratio}`}
          x1={padX + plotW * ratio}
          y1={padY}
          x2={padX + plotW * ratio}
          y2={height - padY}
          stroke="#0f2948"
          strokeWidth={1}
        />
      ))}

      {/* Red Wave Target Threshold Line */}
      <line
        x1={padX}
        y1={thresholdY}
        x2={width - padX}
        y2={thresholdY}
        stroke="#ef4444"
        strokeWidth={1}
        strokeDasharray="4 3"
        opacity={0.75}
      />

      {/* Pixel Edge Cursors */}
      <line
        x1={startX}
        y1={padY}
        x2={startX}
        y2={height - padY}
        stroke={isCalibrated ? '#10b981' : '#f59e0b'}
        strokeWidth={1.3}
        strokeDasharray="2 2"
      />
      <line
        x1={endX}
        y1={padY}
        x2={endX}
        y2={height - padY}
        stroke={isCalibrated ? '#10b981' : '#f59e0b'}
        strokeWidth={1.3}
        strokeDasharray="2 2"
      />

      {/* Live R / G / B CCD Waveforms */}
      <path d={redPath} fill="none" stroke="#f87171" strokeWidth={1.5} opacity={0.92} />
      <path d={greenPath} fill="none" stroke="#34d399" strokeWidth={1.45} opacity={0.85} />
      <path
        d={bluePath}
        fill="none"
        stroke={isCalibrated ? '#38bdf8' : '#fbbf24'}
        strokeWidth={1.85}
      />

      {/* Pixel Scale Footer */}
      {!compact && (
        <g fontSize="8.5" fill="#64748b" fontFamily="monospace">
          <text x={padX} y={height - 2}>0px</text>
          <text x={padX + plotW * 0.5 - 10} y={height - 2}>512px</text>
          <text x={width - padX - 28} y={height - 2}>1024px</text>
        </g>
      )}
    </svg>
  );
}

interface EjectorTimingDiagramProps {
  delayMs: number;
  blowTimeMs: number;
  timingStatus: 'early' | 'optimal' | 'late';
}

/**
 * Authentic AMD Ejector Timing Crosshair Diagram showing falling kernel vs air-jet cone.
 */
function EjectorTimingDiagram({
  delayMs,
  blowTimeMs,
  timingStatus,
}: EjectorTimingDiagramProps) {
  // Ideal 2.2ms sits at y=58; early (<2.2) shifts jet UP, late (>2.2) shifts jet DOWN
  const delta = delayMs - 2.2;
  const jetY = Math.max(24, Math.min(92, 58 + delta * 18));
  const coneHalfH = Math.max(7, Math.min(20, blowTimeMs * 4.5));
  const isHit = timingStatus === 'optimal';

  return (
    <svg
      viewBox="0 0 320 112"
      className="w-full h-auto block rounded-lg border border-[#1a3a66] bg-[#040d1a]"
      role="img"
      aria-label="Sơ đồ căn tâm tia khí nén và hạt rơi theo độ trễ mili-giây"
    >
      {/* Trajectory vertical guide */}
      <line x1={186} y1={8} x2={186} y2={104} stroke="#1d4ed8" strokeDasharray="3 3" strokeWidth={1.2} />
      {/* Camera Scan Line */}
      <line x1={146} y1={18} x2={228} y2={18} stroke="#38bdf8" strokeWidth={1.5} />
      <text x={232} y={21} fill="#7dd3fc" fontSize="9" fontFamily="monospace">
        CAMERA SCAN
      </text>

      {/* Air Nozzle Block on left */}
      <rect x={14} y={jetY - 9} width={54} height={18} rx={3} fill="#1e3a5f" stroke="#38bdf8" strokeWidth={1} />
      <text x={22} y={jetY + 3} fill="#e0f2fe" fontSize="8.5" fontFamily="monospace">
        VALVE
      </text>

      {/* Compressed Air Cone */}
      <polygon
        points={`68,${jetY - 3} 186,${jetY - coneHalfH} 186,${jetY + coneHalfH} 68,${jetY + 3}`}
        fill={isHit ? '#38bdf8' : '#f59e0b'}
        opacity={0.28}
      />
      <line
        x1={68}
        y1={jetY}
        x2={186}
        y2={jetY}
        stroke={isHit ? '#38bdf8' : '#fbbf24'}
        strokeWidth={1.5}
        strokeDasharray="4 2"
      />

      {/* Target Defect Kernel centered at (186, 58) */}
      <ellipse
        cx={186}
        cy={58}
        rx={12}
        ry={16}
        fill={isHit ? '#ef4444' : '#f97316'}
        stroke="#fef2f2"
        strokeWidth={1.2}
      />
      <line x1={170} y1={58} x2={202} y2={58} stroke="#ffffff" strokeWidth={0.8} opacity={0.65} />

      {/* Status Readout on right */}
      <text x={218} y={53} fill={isHit ? '#34d399' : '#f87171'} fontSize="10" fontWeight="700" fontFamily="monospace">
        {isHit ? 'KHỚP TÂM' : timingStatus === 'early' ? 'BẮN SỚM' : 'BẮN TRỄ'}
      </text>
      <text x={218} y={67} fill="#94a3b8" fontSize="9" fontFamily="monospace">
        Delay {delayMs.toFixed(1)} ms
      </text>
      <text x={218} y={80} fill="#94a3b8" fontSize="9" fontFamily="monospace">
        Thổi  {blowTimeMs.toFixed(1)} ms
      </text>
    </svg>
  );
}

export function HmiTouchscreen({
  hmi,
  pressureMpa,
  glassDustPct,
  fireRateHz = 24,
  purityPct = 99.4,
  onUpdateHmi,
  onBeep,
}: HmiTouchscreenProps) {
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('vi-VN', { hour12: false }),
  );
  const [selectedChannelCode, setSelectedChannelCode] =
    useState<AiChannelCode>('DO_MAT');
  const [waveTick, setWaveTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(new Date().toLocaleTimeString('vi-VN', { hour12: false }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!hmi.running) return;
    const anim = window.setInterval(() => {
      setWaveTick((t) => (t + 1) % 1000);
    }, 220);
    return () => window.clearInterval(anim);
  }, [hmi.running]);

  const preset = SORTER_MACHINE_PRESETS[hmi.modelId];
  const commodity = COMMODITY_PROFILES[hmi.commodityId];
  const timingInfo = evaluateAirJetTiming({
    delayMs: hmi.delayMs,
    blowTimeMs: hmi.blowTimeMs,
    contamination: hmi.contamination,
    heavyMode: hmi.heavyMode,
  });

  const hasAlarm =
    pressureMpa < 0.62 || glassDustPct >= 35 || !timingInfo.willHit;

  const navTo = (screen: HmiScreenId) => {
    onBeep('tap');
    onUpdateHmi((prev) => ({
      ...prev,
      activeScreen: screen,
      valveTestActive: screen === 'valve_test' ? prev.valveTestActive : false,
    }));
  };

  const toggleRunning = () => {
    onBeep(hmi.running ? 'alert' : 'confirm');
    onUpdateHmi((prev) => ({
      ...prev,
      running: !prev.running,
      valveTestActive: false,
    }));
  };

  const toggleFeeder = () => {
    onBeep('tap');
    onUpdateHmi((prev) => ({ ...prev, feederOn: !prev.feederOn }));
  };

  const toggleEjector = () => {
    onBeep('tap');
    onUpdateHmi((prev) => ({ ...prev, ejectorOn: !prev.ejectorOn }));
  };

  const triggerInstantWiper = () => {
    onBeep('confirm');
    onUpdateHmi((prev) => ({
      ...prev,
      dustCleanTriggerId: prev.dustCleanTriggerId + 1,
    }));
  };

  const selectedChannel =
    hmi.channels.find((c) => c.code === selectedChannelCode) ?? hmi.channels[0];

  const adjustChannelSensitivity = (code: AiChannelCode, delta: number) => {
    onBeep('tap');
    onUpdateHmi((prev) => ({
      ...prev,
      channels: prev.channels.map((c) =>
        c.code === code
          ? { ...c, sensitivity: Math.max(0, Math.min(100, c.sensitivity + delta)) }
          : c,
      ),
    }));
  };

  const toggleChannelEnabled = (code: AiChannelCode) => {
    onBeep('tap');
    onUpdateHmi((prev) => ({
      ...prev,
      channels: prev.channels.map((c) =>
        c.code === code ? { ...c, enabled: !c.enabled } : c,
      ),
    }));
  };

  const setAllVibrations = (delta: number) => {
    onBeep('tap');
    onUpdateHmi((prev) => ({
      ...prev,
      chuteVibrations: prev.chuteVibrations.map((v) =>
        Math.max(0, Math.min(100, v + delta)),
      ),
    }));
  };

  const setSingleVibration = (idx: number, value: number) => {
    onBeep('tap');
    onUpdateHmi((prev) => ({
      ...prev,
      chuteVibrations: prev.chuteVibrations.map((v, i) =>
        i === idx ? Math.max(0, Math.min(100, value)) : v,
      ),
    }));
  };

  const handleSelectCommodity = (commodityId: CommodityId) => {
    onBeep('confirm');
    const prof = COMMODITY_PROFILES[commodityId];
    onUpdateHmi((prev) => ({
      ...prev,
      commodityId,
      recipeName: prof.recipeCode,
    }));
  };

  const screenTitleMap: Record<HmiScreenId, string> = {
    home: 'Trang chủ hệ thống',
    sensitivity: 'Độ nhạy AI (11 kênh)',
    feeder: preset.hasBeltInverter ? 'Biến tần Băng tải (Hz)' : 'Cân bằng Bộ rung',
    ejector: 'Súng hơi & Căn tâm Độ trễ',
    valve_test: 'Ma trận Test Van 1–64',
    dust_clean: 'Thổi bụi & Lau kính quang học',
    optical: 'Sóng nền RGB & Biên Pixel',
    config: 'Bộ nhớ Mẫu & Nguyên liệu',
  };

  const avgVib = Math.round(
    hmi.chuteVibrations.reduce((s, v) => s + v, 0) /
      Math.max(1, hmi.chuteVibrations.length),
  );

  return (
    <section
      aria-label="Màn hình cảm ứng HMI AMD mô phỏng"
      className="rounded-[20px] bg-[#161e2b] p-3 border-2 border-[#2a3648] shadow-md flex flex-col h-full min-h-[560px] select-none"
    >
      {/* Top CNC Aluminum Bezel Screws & Model Etching */}
      <div className="flex items-center justify-between px-1 pb-2 text-[10px] hp-mono tracking-wider text-slate-400">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-[#0b1018] border border-slate-600 inline-block"
          />
          <span className="font-bold text-slate-300">AMD 安美达 · HOPPHAT</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-slate-400 hidden sm:inline">LINUX AI 6.0 HMI</span>
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-[#0b1018] border border-slate-600 inline-block"
          />
        </div>
      </div>

      {/* Recessed High-Contrast Industrial LCD Screen */}
      <div className="rounded-xl bg-[#07162b] border-2 border-[#030914] overflow-hidden flex flex-col flex-1 text-slate-100">
        {/* OS Top Status Bar */}
        <div className="bg-[#0b2750] px-3 py-2 flex items-center justify-between gap-2 border-b border-[#1c4a8a]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-[#0056B3] border border-sky-300/35 text-[10.5px] font-extrabold tracking-wide text-white whitespace-nowrap">
              AMD
            </span>
            <div className="min-w-0 leading-tight">
              <p className="text-[12px] font-bold text-white truncate">
                {preset.code} · {hmi.recipeName}
              </p>
              <p className="text-[10px] text-sky-200/80 truncate">
                {preset.hmiPlatformLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 hp-mono text-[11px]">
            <div className="flex flex-col items-end leading-tight">
              <span
                className={`font-bold ${
                  pressureMpa < 0.62 ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {pressureMpa.toFixed(3)} MPa
              </span>
              <span className="text-[9.5px] text-slate-300">38.4°C · {clockText}</span>
            </div>
          </div>
        </div>

        {/* Sub-screen Navigation Bar */}
        {hmi.activeScreen !== 'home' && (
          <div className="bg-[#0e366d] px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-[#1f559e]">
            <button
              type="button"
              onClick={() => navTo('home')}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#071f42] hover:bg-[#051733] border border-sky-400/30 text-[11.5px] font-semibold text-white flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98]"
            >
              <ArrowLeft size={14} strokeWidth={2} />
              <span>Trang chủ</span>
            </button>
            <h2 className="text-[12.5px] font-bold text-white truncate">
              {screenTitleMap[hmi.activeScreen]}
            </h2>
            {hmi.activeScreen === 'ejector' ? (
              <button
                type="button"
                onClick={() => navTo('valve_test')}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#0056B3] hover:bg-[#004494] border border-sky-300/40 text-[11px] font-semibold text-white whitespace-nowrap"
              >
                Test 64 van
              </button>
            ) : hmi.activeScreen === 'valve_test' ? (
              <button
                type="button"
                onClick={() => navTo('ejector')}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#0056B3] hover:bg-[#004494] border border-sky-300/40 text-[11px] font-semibold text-white whitespace-nowrap"
              >
                Căn độ trễ
              </button>
            ) : (
              <span
                className={`px-2 py-0.5 rounded hp-mono text-[10.5px] font-bold whitespace-nowrap ${
                  hmi.running
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                    : 'bg-red-950 text-red-300 border border-red-500/40'
                }`}
              >
                {hmi.running ? 'RUN' : 'STOP'}
              </span>
            )}
          </div>
        )}

        {/* LCD Screen Viewport Body */}
        <div className="flex-1 p-2.5 overflow-y-auto space-y-2.5">
          {/* ================= SCREEN 1: AUTHENTIC AMD HOME DASHBOARD ================= */}
          {hmi.activeScreen === 'home' && (
            <div className="space-y-2.5">
              {/* Live Optical CCD Monitor + AI Vision Telemetry Strip */}
              <div className="rounded-xl bg-[#040e1d] border border-[#193d70] p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10.5px] hp-mono px-0.5">
                  <span className="text-sky-300 font-semibold flex items-center gap-1.5 whitespace-nowrap">
                    <Activity size={13} strokeWidth={2} />
                    <span>CCD AI LIVE · {preset.code}</span>
                  </span>
                  <span
                    className={`whitespace-nowrap ${
                      hasAlarm ? 'text-amber-300 font-bold' : 'text-emerald-300 font-bold'
                    }`}
                  >
                    {purityPct.toFixed(1)}% · {fireRateHz} Hz
                  </span>
                </div>

                <OpticalWaveSvg
                  redWaveLevel={hmi.redWaveLevel}
                  pixelStart={hmi.pixelStart}
                  pixelEnd={hmi.pixelEnd}
                  isBfSplitEdge={preset.isBfSplitEdge}
                  glassDustPct={glassDustPct}
                  running={hmi.running}
                  tick={waveTick}
                  compact
                />

                {/* Real-Time Mini Telemetry Strip */}
                <div className="grid grid-cols-4 gap-1 pt-0.5 text-center hp-mono">
                  <div className="rounded bg-[#0a1d38] border border-[#153563] py-1 px-1">
                    <p className="text-[9px] text-slate-400">ĐỘ TRỄ</p>
                    <p
                      className={`text-[11.5px] font-bold ${
                        timingInfo.willHit ? 'text-sky-300' : 'text-red-400'
                      }`}
                    >
                      {hmi.delayMs.toFixed(1)}ms
                    </p>
                  </div>
                  <div className="rounded bg-[#0a1d38] border border-[#153563] py-1 px-1">
                    <p className="text-[9px] text-slate-400">
                      {preset.hasBeltInverter ? 'BĂNG TẢI' : 'BỘ RUNG'}
                    </p>
                    <p className="text-[11.5px] font-bold text-white">
                      {preset.hasBeltInverter ? `${hmi.beltFrequencyHz}Hz` : `${avgVib}%`}
                    </p>
                  </div>
                  <div className="rounded bg-[#0a1d38] border border-[#153563] py-1 px-1">
                    <p className="text-[9px] text-slate-400">SÓNG ĐỎ</p>
                    <p className="text-[11.5px] font-bold text-rose-300">
                      {hmi.redWaveLevel}
                    </p>
                  </div>
                  <div className="rounded bg-[#0a1d38] border border-[#153563] py-1 px-1">
                    <p className="text-[9px] text-slate-400">BỤI KÍNH</p>
                    <p
                      className={`text-[11.5px] font-bold ${
                        glassDustPct >= 30 ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {Math.round(glassDustPct)}%
                    </p>
                  </div>
                </div>
              </div>

              {/* 8 Authentic AMD Industrial Menu Tiles (2x4 Spacious Grid — Zero Truncation) */}
              <div className="grid grid-cols-2 gap-2">
                {[
                  {
                    id: 'sensitivity' as const,
                    title: 'Độ nhạy AI',
                    sub: `${hmi.channels.filter((c) => c.enabled).length}/11 kênh`,
                    icon: SlidersHorizontal,
                    accent: 'bg-[#0056B3] text-white',
                  },
                  {
                    id: 'feeder' as const,
                    title: preset.hasBeltInverter ? 'Băng tải' : 'Bộ rung',
                    sub: preset.hasBeltInverter
                      ? `${hmi.beltFrequencyHz} Hz`
                      : `${preset.chuteCount} máng rung`,
                    icon: Gauge,
                    accent: 'bg-[#0284c7] text-white',
                  },
                  {
                    id: 'ejector' as const,
                    title: 'Súng hơi',
                    sub: `Trễ ${hmi.delayMs.toFixed(1)} ms`,
                    icon: Wind,
                    accent: timingInfo.willHit
                      ? 'bg-[#1d4ed8] text-white'
                      : 'bg-[#dc2626] text-white',
                  },
                  {
                    id: 'valve_test' as const,
                    title: 'Test Van 1–64',
                    sub: `${preset.valveCount} béc khí`,
                    icon: Grid3X3,
                    accent: 'bg-[#0d9488] text-white',
                  },
                  {
                    id: 'dust_clean' as const,
                    title: 'Thổi bụi kính',
                    sub:
                      hmi.wiperMode === 'two_way' ? 'Lau 2 chiều' : 'Lau 1 chiều',
                    icon: Sparkles,
                    accent:
                      glassDustPct >= 30
                        ? 'bg-[#d97706] text-white'
                        : 'bg-[#0369a1] text-white',
                  },
                  {
                    id: 'optical' as const,
                    title: 'Sóng & Pixel',
                    sub: preset.isBfSplitEdge
                      ? `L${hmi.pixelStart} / R${hmi.pixelEnd}`
                      : `${hmi.pixelStart} / ${hmi.pixelEnd}`,
                    icon: Activity,
                    accent: 'bg-[#be123c] text-white',
                  },
                  {
                    id: 'config' as const,
                    title: 'Bộ nhớ Mẫu',
                    sub: hmi.recipeName,
                    icon: FolderOpen,
                    accent: 'bg-[#334155] text-white',
                  },
                ].map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => navTo(tile.id)}
                      className="min-h-[58px] rounded-xl bg-[#0d2344] hover:bg-[#13305c] border border-[#1e467c] hover:border-sky-400/70 px-2.5 py-2 flex items-center gap-2.5 text-left active:scale-[0.98] transition-all"
                    >
                      <div
                        className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${tile.accent}`}
                      >
                        <Icon size={16} strokeWidth={1.9} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-bold text-white leading-tight whitespace-nowrap truncate">
                          {tile.title}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-sky-200/85 whitespace-nowrap truncate hp-mono">
                          {tile.sub}
                        </p>
                      </div>
                    </button>
                  );
                })}

                {/* 8th Direct Industrial Tile: Reverse Sorting Toggle */}
                <button
                  type="button"
                  aria-pressed={hmi.reverseMode}
                  onClick={() => {
                    onBeep('confirm');
                    onUpdateHmi((p) => ({ ...p, reverseMode: !p.reverseMode }));
                  }}
                  className={`min-h-[58px] rounded-xl border px-2.5 py-2 flex items-center gap-2.5 text-left active:scale-[0.98] transition-all ${
                    hmi.reverseMode
                      ? 'bg-[#78350f] border-amber-400 text-white'
                      : 'bg-[#0d2344] hover:bg-[#13305c] border-[#1e467c] hover:border-sky-400/70 text-white'
                  }`}
                >
                  <div
                    className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                      hmi.reverseMode
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-[#1e3a5f] text-sky-200'
                    }`}
                  >
                    <RefreshCw size={16} strokeWidth={1.9} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-bold leading-tight whitespace-nowrap truncate">
                      Đảo ngược
                    </p>
                    <p className="mt-0.5 text-[10.5px] hp-mono whitespace-nowrap truncate text-sky-200/90">
                      {hmi.reverseMode ? 'Bắn hạt tốt' : 'Thuận (Lỗi)'}
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* ================= SCREEN 2: AI SENSITIVITY (11 CHANNELS) ================= */}
          {hmi.activeScreen === 'sensitivity' && (
            <div className="space-y-2.5">
              {/* Camera Bank Switcher + Reverse Mode */}
              <div className="space-y-2">
                <div
                  role="group"
                  aria-label="Chọn mặt camera"
                  className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#040e1d] border border-[#1a3c6b]"
                >
                  {CAMERA_BANKS.map((cam) => {
                    const active = hmi.cameraBank === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => {
                          onBeep('tap');
                          onUpdateHmi((p) => ({ ...p, cameraBank: cam.id }));
                        }}
                        className={`min-h-[32px] px-1 rounded text-[11px] font-semibold whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[#0056B3] text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {cam.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 px-0.5">
                  <span className="text-[11px] text-sky-200/85">
                    {hmi.reverseMode
                      ? 'Chế độ Đảo ngược: Bắn hạt tốt sang phế'
                      : 'Chế độ Thuận: Bắn hạt lỗi sang phế'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onBeep('confirm');
                      onUpdateHmi((p) => ({ ...p, reverseMode: !p.reverseMode }));
                    }}
                    aria-pressed={hmi.reverseMode}
                    className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
                      hmi.reverseMode
                        ? 'bg-amber-600 border-amber-400 text-white'
                        : 'bg-[#0d2344] border-[#1f4980] text-sky-100'
                    }`}
                  >
                    <RefreshCw size={12} strokeWidth={2} />
                    <span>Đảo ngược</span>
                  </button>
                </div>
              </div>

              {/* 11 AI Defect Channels Grid with Real Color Swatches */}
              <div className="grid grid-cols-3 gap-1.5">
                {hmi.channels.map((ch) => {
                  const selected = selectedChannel.code === ch.code;
                  const swatch = hexNumberToCss(
                    commodity.defectPalette[ch.code] ?? ch.colorHex,
                  );
                  return (
                    <button
                      key={ch.code}
                      type="button"
                      onClick={() => {
                        onBeep('tap');
                        setSelectedChannelCode(ch.code);
                      }}
                      className={`min-h-[48px] px-2 py-1.5 rounded-lg border text-left transition-all ${
                        selected
                          ? 'border-sky-400 bg-[#123668]'
                          : 'border-[#1a3c6b] bg-[#0b1f3d] hover:border-[#2c5fa3]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 rounded-sm border border-white/40 shrink-0"
                            style={{ backgroundColor: swatch }}
                          />
                          <span className="text-[10.5px] font-bold text-white truncate">
                            {ch.label}
                          </span>
                        </span>
                        <span
                          className={`text-[9.5px] font-bold ${
                            ch.enabled ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                        >
                          {ch.enabled ? 'ON' : 'OFF'}
                        </span>
                      </div>
                      <p
                        className={`mt-0.5 hp-mono text-[13px] font-bold ${
                          ch.sensitivity > 65 ? 'text-amber-300' : 'text-sky-300'
                        }`}
                      >
                        {ch.sensitivity}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Fine Industrial Stepper Box */}
              <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-bold text-white truncate">
                      {selectedChannel.label} — {selectedChannel.desc}
                    </p>
                    <p className="text-[10.5px] text-sky-200/80 truncate">
                      {selectedChannel.sensitivity > 65
                        ? 'Cảnh báo: Độ nhạy > 65 dễ tăng hao hụt hạt tốt'
                        : selectedChannel.sensitivity < 28
                          ? 'Cảnh báo: Độ nhạy thấp dễ lọt hạt lỗi sang thành phẩm'
                          : 'Vùng độ nhạy cân bằng tối ưu độ sạch và thu hồi'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleChannelEnabled(selectedChannel.code)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[11.5px] font-bold whitespace-nowrap ${
                      selectedChannel.enabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-700 text-slate-200'
                    }`}
                  >
                    {selectedChannel.enabled ? 'Đang bật' : 'Đã tắt'}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Giảm độ nhạy 5 đơn vị"
                    onClick={() => adjustChannelSensitivity(selectedChannel.code, -5)}
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#143058] hover:bg-[#1a3e70] text-[12px] hp-mono font-bold text-white active:scale-[0.96]"
                  >
                    -5
                  </button>
                  <button
                    type="button"
                    aria-label="Giảm độ nhạy 1 đơn vị"
                    onClick={() => adjustChannelSensitivity(selectedChannel.code, -1)}
                    className="min-h-[38px] min-w-[36px] rounded-lg bg-[#143058] hover:bg-[#1a3e70] text-white flex items-center justify-center active:scale-[0.96]"
                  >
                    <Minus size={14} strokeWidth={2.2} />
                  </button>
                  <input
                    type="range"
                    aria-label={`Độ nhạy kênh ${selectedChannel.label}`}
                    min={0}
                    max={100}
                    value={selectedChannel.sensitivity}
                    onChange={(e) =>
                      adjustChannelSensitivity(
                        selectedChannel.code,
                        Number(e.target.value) - selectedChannel.sensitivity,
                      )
                    }
                    className="flex-1 accent-[#38bdf8]"
                  />
                  <button
                    type="button"
                    aria-label="Tăng độ nhạy 1 đơn vị"
                    onClick={() => adjustChannelSensitivity(selectedChannel.code, 1)}
                    className="min-h-[38px] min-w-[36px] rounded-lg bg-[#0056B3] hover:bg-[#0267d4] text-white flex items-center justify-center active:scale-[0.96]"
                  >
                    <Plus size={14} strokeWidth={2.2} />
                  </button>
                  <button
                    type="button"
                    aria-label="Tăng độ nhạy 5 đơn vị"
                    onClick={() => adjustChannelSensitivity(selectedChannel.code, 5)}
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#0056B3] hover:bg-[#0267d4] text-[12px] hp-mono font-bold text-white active:scale-[0.96]"
                  >
                    +5
                  </button>
                </div>

                {preset.hasHsvControl && (
                  <div className="pt-2 border-t border-[#1a3c6b] grid grid-cols-2 gap-2.5">
                    <label className="block text-[10.5px]">
                      <span className="text-sky-200 font-semibold">
                        HSV-A Sắc độ (Hue): {hmi.hsvHueShift}°
                      </span>
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        value={hmi.hsvHueShift}
                        onChange={(e) =>
                          onUpdateHmi((p) => ({
                            ...p,
                            hsvHueShift: Number(e.target.value),
                          }))
                        }
                        className="mt-1 w-full accent-[#38bdf8]"
                      />
                    </label>
                    <label className="block text-[10.5px]">
                      <span className="text-sky-200 font-semibold">
                        HSV-A Bão hòa (Sat): {hmi.hsvSaturation}%
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={hmi.hsvSaturation}
                        onChange={(e) =>
                          onUpdateHmi((p) => ({
                            ...p,
                            hsvSaturation: Number(e.target.value),
                          }))
                        }
                        className="mt-1 w-full accent-[#38bdf8]"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= SCREEN 3: FEEDER VIBRATOR / BELT INVERTER ================= */}
          {hmi.activeScreen === 'feeder' && (
            <div className="space-y-2.5">
              {preset.hasBeltInverter ? (
                <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-3.5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[13px] font-bold text-white">
                        Biến tần Inovance · Băng tải ({preset.code})
                      </p>
                      <p className="text-[11px] text-sky-200/80">
                        Vận tốc dài đồng bộ trục lăn · Tối ưu chống vỡ hạt
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#040e1d] border border-sky-500/40 px-3 py-1.5 text-right">
                      <p className="hp-mono text-[20px] font-bold text-sky-300 leading-none">
                        {hmi.beltFrequencyHz.toFixed(1)}
                      </p>
                      <p className="text-[9.5px] hp-mono text-slate-400">Hz</p>
                    </div>
                  </div>

                  <input
                    type="range"
                    aria-label="Tần số biến tần băng tải Hz"
                    min={25}
                    max={65}
                    value={hmi.beltFrequencyHz}
                    onChange={(e) =>
                      onUpdateHmi((p) => ({
                        ...p,
                        beltFrequencyHz: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-[#38bdf8]"
                  />

                  <div className="grid grid-cols-3 gap-2">
                    {[35, 45, 58].map((hz) => (
                      <button
                        key={hz}
                        type="button"
                        onClick={() => {
                          onBeep('tap');
                          onUpdateHmi((p) => ({ ...p, beltFrequencyHz: hz }));
                        }}
                        className={`min-h-[40px] rounded-lg hp-mono text-[13px] font-bold border ${
                          hmi.beltFrequencyHz === hz
                            ? 'bg-[#0056B3] text-white border-sky-300'
                            : 'bg-[#07162b] border-[#1a3c6b] text-slate-200'
                        }`}
                      >
                        {hz} Hz
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-sky-100">
                      Cân bằng cấp liệu {preset.chuteCount} máng rung
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAllVibrations(-10)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#0d2344] border border-[#1f4980] text-[12px] font-bold text-white"
                      >
                        -10%
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllVibrations(10)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#0056B3] text-white text-[12px] font-bold"
                      >
                        +10%
                      </button>
                    </div>
                  </div>

                  {/* Bar-Chart Chute Load Visualizer */}
                  <div className="rounded-xl bg-[#040e1d] border border-[#1a3c6b] p-2.5 grid gap-2" style={{ gridTemplateColumns: `repeat(${hmi.chuteVibrations.length}, minmax(0, 1fr))` }}>
                    {hmi.chuteVibrations.map((val, idx) => (
                      <div key={idx} className="flex flex-col items-center gap-1">
                        <span className="hp-mono text-[10.5px] font-bold text-sky-300">
                          {val}%
                        </span>
                        <div className="w-full h-16 rounded bg-[#0c2140] flex items-end overflow-hidden p-0.5">
                          <div
                            className="w-full rounded-sm bg-[#0284c7] transition-all"
                            style={{ height: `${Math.max(4, val)}%` }}
                          />
                        </div>
                        <span className="hp-mono text-[10px] text-slate-400">
                          CH{idx + 1}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] divide-y divide-[#153461] overflow-hidden">
                    {hmi.chuteVibrations.map((val, idx) => (
                      <div
                        key={idx}
                        className="px-3 py-2 flex items-center justify-between gap-3"
                      >
                        <span className="text-[12px] font-bold text-white whitespace-nowrap w-14">
                          Máng {idx + 1}
                        </span>
                        <input
                          type="range"
                          aria-label={`Độ rung Máng ${idx + 1}`}
                          min={0}
                          max={100}
                          value={val}
                          onChange={(e) =>
                            setSingleVibration(idx, Number(e.target.value))
                          }
                          className="flex-1 accent-[#38bdf8]"
                        />
                        <span className="hp-mono text-[12.5px] font-bold text-sky-300 w-10 text-right">
                          {val}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= SCREEN 4: EJECTOR & DELAY TIMING ================= */}
          {hmi.activeScreen === 'ejector' && (
            <div className="space-y-2.5">
              {/* Visual Air-Jet Timing Crosshair */}
              <EjectorTimingDiagram
                delayMs={hmi.delayMs}
                blowTimeMs={hmi.blowTimeMs}
                timingStatus={timingInfo.timingStatus}
              />

              {/* Delay Control Card */}
              <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-bold text-white">
                      Độ trễ bắn (Delay) · Chuẩn 2.2 ms
                    </p>
                    <p
                      className={`text-[10.5px] font-medium ${
                        timingInfo.timingStatus === 'optimal'
                          ? 'text-emerald-300'
                          : 'text-red-300'
                      }`}
                    >
                      {timingInfo.timingStatus === 'optimal'
                        ? 'Khớp tâm hạt — tia khí đẩy trúng vào cửa Phế phẩm'
                        : timingInfo.timingStatus === 'early'
                          ? 'Bắn sớm (< 1.6 ms) — tia khí chớp phía trên hạt'
                          : 'Bắn trễ (> 2.8 ms) — tia khí chớp dưới thân hạt'}
                    </p>
                  </div>
                  <span className="hp-mono text-[15px] font-bold text-sky-300 whitespace-nowrap">
                    {hmi.delayMs.toFixed(1)} ms
                  </span>
                </div>

                <input
                  type="range"
                  aria-label="Độ trễ bắn delayMs"
                  min={0.8}
                  max={4.0}
                  step={0.1}
                  value={hmi.delayMs}
                  onChange={(e) =>
                    onUpdateHmi((p) => ({ ...p, delayMs: Number(e.target.value) }))
                  }
                  className="w-full accent-[#38bdf8]"
                />

                <div className="grid grid-cols-3 gap-1.5 text-[11px] hp-mono">
                  <button
                    type="button"
                    onClick={() => {
                      onBeep('tap');
                      onUpdateHmi((p) => ({ ...p, delayMs: 1.2 }));
                    }}
                    className="min-h-[32px] rounded-lg bg-[#07162b] border border-[#1a3c6b] hover:border-red-400 text-slate-200"
                  >
                    Sớm 1.2ms
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onBeep('confirm');
                      onUpdateHmi((p) => ({ ...p, delayMs: 2.2 }));
                    }}
                    className="min-h-[32px] rounded-lg bg-[#0056B3] border border-sky-300/40 font-bold text-white"
                  >
                    Chuẩn 2.2ms
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onBeep('tap');
                      onUpdateHmi((p) => ({ ...p, delayMs: 3.3 }));
                    }}
                    className="min-h-[32px] rounded-lg bg-[#07162b] border border-[#1a3c6b] hover:border-red-400 text-slate-200"
                  >
                    Trễ 3.3ms
                  </button>
                </div>
              </div>

              {/* Blow Time & Contamination */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-bold text-white">Thời gian thổi</span>
                    <span className="hp-mono font-bold text-sky-300">
                      {hmi.blowTimeMs.toFixed(1)} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Thời gian thổi blowTimeMs"
                    min={0.8}
                    max={4.5}
                    step={0.1}
                    value={hmi.blowTimeMs}
                    onChange={(e) =>
                      onUpdateHmi((p) => ({
                        ...p,
                        blowTimeMs: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-[#38bdf8]"
                  />
                </div>

                <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-bold text-white">Lây nhiễm</span>
                    <span className="hp-mono font-bold text-sky-300">
                      {hmi.contamination}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Lây nhiễm van kế cận"
                    min={0}
                    max={16}
                    step={1}
                    value={hmi.contamination}
                    onChange={(e) =>
                      onUpdateHmi((p) => ({
                        ...p,
                        contamination: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-[#38bdf8]"
                  />
                </div>
              </div>

              {/* Heavy Mode + Size Threshold */}
              <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-2.5 flex items-center justify-between gap-2.5">
                <div>
                  <p className="text-[12px] font-bold text-white">
                    Vật nặng (Heavy) · Cỡ {hmi.sizeThreshold}
                  </p>
                  <p className="text-[10.5px] text-sky-200/80">
                    Tăng xung áp lực đẩy hạt nặng / vỏ lụa
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onBeep('confirm');
                    onUpdateHmi((p) => ({ ...p, heavyMode: !p.heavyMode }));
                  }}
                  aria-pressed={hmi.heavyMode}
                  className={`min-h-[36px] px-3 rounded-lg text-[11.5px] font-bold whitespace-nowrap ${
                    hmi.heavyMode
                      ? 'bg-[#0056B3] text-white border border-sky-300/40'
                      : 'bg-[#142c52] text-slate-300 border border-[#244678]'
                  }`}
                >
                  {hmi.heavyMode ? 'Heavy: BẬT' : 'Heavy: TẮT'}
                </button>
              </div>
            </div>
          )}

          {/* ================= SCREEN 5: 64-VALVE INTERACTIVE LED TEST MATRIX ================= */}
          {hmi.activeScreen === 'valve_test' && (
            <div className="space-y-2.5">
              {/* Top Valve Test Control Bar */}
              <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <select
                    aria-label="Chọn máng kiểm tra van"
                    value={hmi.valveTestChute}
                    onChange={(e) => {
                      onBeep('tap');
                      onUpdateHmi((p) => ({
                        ...p,
                        valveTestChute: Number(e.target.value),
                      }));
                    }}
                    className="min-h-[36px] rounded-lg border border-[#234d85] bg-[#040e1d] px-2.5 text-[12px] font-bold text-white"
                  >
                    {Array.from({ length: preset.chuteCount }, (_, i) => i + 1).map(
                      (ch) => (
                        <option key={ch} value={ch}>
                          {preset.hasBeltInverter ? `Dàn băng #${ch}` : `Máng #${ch}`}
                        </option>
                      ),
                    )}
                  </select>

                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'single', label: 'Đơn' },
                        { id: 'sweep', label: 'Quét' },
                        { id: 'signal', label: 'Tín hiệu' },
                      ] as { id: ValveTestMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onBeep('tap');
                          onUpdateHmi((p) => ({ ...p, valveTestMode: m.id }));
                        }}
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold border ${
                          hmi.valveTestMode === m.id
                            ? 'bg-[#0056B3] text-white border-sky-300/50'
                            : 'bg-[#07162b] border-[#1a3c6b] text-slate-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10.5px] hp-mono text-sky-200 px-0.5">
                  <span className="whitespace-nowrap">
                    CH#{hmi.valveTestChute} · VAN #{hmi.valveTestNumber} (JZDCF64)
                  </span>
                  <span className="text-emerald-300 whitespace-nowrap">Chạm van để bắn 3D</span>
                </div>

                {/* 8x8 Interactive 64-Valve LED Matrix Grid */}
                <div
                  role="group"
                  aria-label="Ma trận 64 van khí nén"
                  className="grid grid-cols-8 gap-1 p-1.5 rounded-lg bg-[#040d1a] border border-[#163661]"
                >
                  {Array.from({ length: 64 }, (_, i) => i + 1).map((vNum) => {
                    const selected = hmi.valveTestNumber === vNum;
                    return (
                      <button
                        key={vNum}
                        type="button"
                        aria-label={`Van số ${vNum}`}
                        aria-pressed={selected}
                        onClick={() => {
                          onBeep('tap');
                          onUpdateHmi((p) => ({
                            ...p,
                            valveTestNumber: vNum,
                          }));
                        }}
                        className={`h-7 rounded text-[10.5px] hp-mono font-bold transition-all active:scale-[0.94] ${
                          selected
                            ? 'bg-[#38bdf8] text-[#041022] shadow-sm ring-1 ring-white'
                            : 'bg-[#0c2140] text-slate-300 hover:bg-[#163766] hover:text-white'
                        }`}
                      >
                        {vNum}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onBeep(hmi.valveTestActive ? 'alert' : 'confirm');
                    onUpdateHmi((p) => ({
                      ...p,
                      valveTestActive: !p.valveTestActive,
                    }));
                  }}
                  className={`w-full min-h-[42px] rounded-xl text-[12.5px] font-bold text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-colors ${
                    hmi.valveTestActive
                      ? 'bg-[#dc2626] hover:bg-red-700'
                      : 'bg-[#0056B3] hover:bg-[#0267d4]'
                  }`}
                >
                  {hmi.valveTestActive ? (
                    <>
                      <Square size={14} strokeWidth={2.2} />
                      <span>Dừng chế độ bắn test liên tục</span>
                    </>
                  ) : (
                    <>
                      <Play size={14} strokeWidth={2.2} />
                      <span>Chạy bắn test tự động ({hmi.valveTestMode === 'sweep' ? 'Quét 1→64' : `Van #${hmi.valveTestNumber}`})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ================= SCREEN 6: DUST CLEANING & GLASS WIPER ================= */}
          {hmi.activeScreen === 'dust_clean' && (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-bold text-white">
                      Độ bụi kính buồng quang học
                    </p>
                    <p className="text-[11px] text-sky-200/80">
                      Bụi cao làm suy giảm biên độ sóng nền CCD &amp; bắn nhầm
                    </p>
                  </div>
                  <span
                    className={`hp-mono text-[20px] font-bold ${
                      glassDustPct >= 30 ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {Math.round(glassDustPct)}%
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="h-2.5 rounded-full bg-[#040e1d] overflow-hidden border border-[#1a3c6b]">
                  <div
                    className={`h-full transition-all ${
                      glassDustPct >= 35
                        ? 'bg-amber-400'
                        : glassDustPct >= 18
                          ? 'bg-sky-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.min(100, Math.round(glassDustPct))}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'one_way', label: 'Lau 1 chiều' },
                      { id: 'two_way', label: 'Lau 2 chiều (Kép)' },
                    ] as { id: WiperMode; label: string }[]
                  ).map((wm) => (
                    <button
                      key={wm.id}
                      type="button"
                      onClick={() => {
                        onBeep('tap');
                        onUpdateHmi((p) => ({ ...p, wiperMode: wm.id }));
                      }}
                      className={`min-h-[38px] rounded-lg text-[12px] font-bold border ${
                        hmi.wiperMode === wm.id
                          ? 'bg-[#0056B3] text-white border-sky-300/50'
                          : 'bg-[#07162b] border-[#1a3c6b] text-slate-300'
                      }`}
                    >
                      {wm.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-sky-100">
                    Chu kỳ gạt tự động (Relay K4)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[10, 15, 30].map((min) => (
                      <button
                        key={min}
                        type="button"
                        onClick={() => {
                          onBeep('tap');
                          onUpdateHmi((p) => ({ ...p, wiperIntervalMin: min }));
                        }}
                        className={`min-h-[32px] px-2.5 rounded-lg hp-mono font-bold border ${
                          hmi.wiperIntervalMin === min
                            ? 'bg-[#0056B3] text-white border-sky-300/50'
                            : 'bg-[#07162b] border-[#1a3c6b] text-slate-300'
                        }`}
                      >
                        {min}p
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={triggerInstantWiper}
                  className="w-full min-h-[44px] rounded-xl bg-[#0056B3] hover:bg-[#0267d4] text-white text-[13px] font-bold flex items-center justify-center gap-2 active:scale-[0.98]"
                >
                  <Sparkles size={15} strokeWidth={2} />
                  <span>Thổi bụi ngay (Kích hoạt cần gạt kính 3D)</span>
                </button>
              </div>
            </div>
          )}

          {/* ================= SCREEN 7: OPTICAL WAVEFORM & PIXEL CALIBRATION ================= */}
          {hmi.activeScreen === 'optical' && (
            <div className="space-y-2.5">
              {/* Full-size Live RGB Oscilloscope */}
              <div className="rounded-xl bg-[#040e1d] border border-[#1d467d] p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] hp-mono px-0.5">
                  <span className="text-sky-300 font-bold">
                    DAO ĐỘNG KÝ CCD RGB · CHỮ W
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-red-400">R</span>
                    <span className="text-emerald-400">G</span>
                    <span className="text-sky-400">B</span>
                  </span>
                </div>
                <OpticalWaveSvg
                  redWaveLevel={hmi.redWaveLevel}
                  pixelStart={hmi.pixelStart}
                  pixelEnd={hmi.pixelEnd}
                  isBfSplitEdge={preset.isBfSplitEdge}
                  glassDustPct={glassDustPct}
                  running={hmi.running}
                  tick={waveTick}
                />
              </div>

              <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] p-2.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold text-white flex items-center gap-1.5">
                    <Activity size={14} strokeWidth={2} className="text-rose-400" />
                    <span>Mốc Sóng đỏ nền (64–192)</span>
                  </span>
                  <span className="hp-mono text-[14px] font-bold text-rose-300">
                    {hmi.redWaveLevel}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {RED_WAVE_MILESTONES.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        onBeep('tap');
                        onUpdateHmi((p) => ({ ...p, redWaveLevel: lvl }));
                      }}
                      className={`min-h-[36px] rounded-lg hp-mono text-[12px] font-bold border ${
                        hmi.redWaveLevel === lvl
                          ? 'bg-[#0056B3] text-white border-sky-300/60'
                          : 'bg-[#07162b] border-[#1a3c6b] text-slate-300'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                <div className="pt-2 border-t border-[#183b6b] grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="text-[10.5px] font-semibold text-sky-200">
                      {preset.isBfSplitEdge ? 'Mép L (512)' : 'Biên đầu (25–35)'}
                    </span>
                    <input
                      type="number"
                      value={hmi.pixelStart}
                      onChange={(e) =>
                        onUpdateHmi((p) => ({
                          ...p,
                          pixelStart: Number(e.target.value) || 0,
                        }))
                      }
                      className="mt-1 w-full min-h-[38px] rounded-lg border border-[#234d85] bg-[#040e1d] px-2 hp-mono text-[13.5px] font-bold text-white"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10.5px] font-semibold text-sky-200">
                      {preset.isBfSplitEdge ? 'Mép R (513)' : 'Biên cuối (989–999)'}
                    </span>
                    <input
                      type="number"
                      value={hmi.pixelEnd}
                      onChange={(e) =>
                        onUpdateHmi((p) => ({
                          ...p,
                          pixelEnd: Number(e.target.value) || 0,
                        }))
                      }
                      className="mt-1 w-full min-h-[38px] rounded-lg border border-[#234d85] bg-[#040e1d] px-2 hp-mono text-[13.5px] font-bold text-white"
                    />
                  </label>
                  <div>
                    <span className="text-[10.5px] font-semibold text-sky-200">
                      {preset.isBfSplitEdge ? 'Chuẩn BF' : 'Tổng (=1024)'}
                    </span>
                    <div
                      className={`mt-1 min-h-[38px] rounded-lg border px-2 flex items-center justify-center hp-mono text-[13px] font-bold ${
                        (
                          preset.isBfSplitEdge
                            ? hmi.pixelStart === 512 && hmi.pixelEnd === 513
                            : hmi.pixelStart + hmi.pixelEnd === 1024
                        )
                          ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-300'
                          : 'border-amber-500/60 bg-amber-950/60 text-amber-300'
                      }`}
                    >
                      {preset.isBfSplitEdge
                        ? hmi.pixelStart === 512 && hmi.pixelEnd === 513
                          ? 'CHUẨN'
                          : 'LỆCH'
                        : hmi.pixelStart + hmi.pixelEnd}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= SCREEN 8: CONFIG / RECIPE MEMORY ================= */}
          {hmi.activeScreen === 'config' && (
            <div className="space-y-2.5">
              <p className="text-[11.5px] font-semibold text-sky-200">
                Bộ nhớ chế độ tách mẫu tương thích · {preset.code}
              </p>
              <div className="rounded-xl bg-[#0b1f3d] border border-[#1d467d] divide-y divide-[#153461] overflow-hidden">
                {preset.supportedCommodities.map((cid, idx) => {
                  const prof = COMMODITY_PROFILES[cid];
                  const active = hmi.commodityId === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => handleSelectCommodity(cid)}
                      className={`w-full min-h-[52px] px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-colors ${
                        active ? 'bg-[#123668]' : 'hover:bg-[#102b54]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-[#040e1d] border border-[#244e87] hp-mono text-[10.5px] font-bold text-sky-300">
                          M0{idx + 1}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-3.5 w-3.5 rounded-full border border-white/40 shrink-0"
                          style={{
                            backgroundColor: hexNumberToCss(prof.goodColorHex),
                          }}
                        />
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-bold text-white truncate">
                            {prof.name}
                          </p>
                          <p className="text-[10.5px] hp-mono text-sky-200/75 truncate">
                            {prof.recipeCode}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold whitespace-nowrap px-2 py-0.5 rounded ${
                          active
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#07162b] text-sky-200 border border-[#1d467d]'
                        }`}
                      >
                        {active ? 'Đang chạy' : 'Nạp mẫu'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Persistent 5-Button Industrial AMD Bottom Dock */}
        <div className="bg-[#092145] px-2 py-2 border-t border-[#1c4a8a] grid grid-cols-5 gap-1.5">
          <button
            type="button"
            onClick={toggleRunning}
            aria-pressed={hmi.running}
            className={`min-h-[44px] rounded-lg px-1 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition-colors ${
              hmi.running
                ? 'bg-[#059669] hover:bg-emerald-700 text-white'
                : 'bg-[#dc2626] hover:bg-red-700 text-white'
            }`}
          >
            <Power size={14} strokeWidth={2.2} />
            <span className="whitespace-nowrap">
              {hmi.running ? 'Vận hành' : 'Đang tắt'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleFeeder}
            aria-pressed={hmi.feederOn}
            className={`min-h-[44px] rounded-lg px-1 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 border active:scale-[0.97] transition-colors ${
              hmi.feederOn && hmi.running
                ? 'bg-[#0056B3] border-sky-300/50 text-white'
                : 'bg-[#061833] border-[#183a6b] text-slate-300'
            }`}
          >
            <Layers size={14} strokeWidth={2} />
            <span className="whitespace-nowrap">Lưu lượng</span>
          </button>

          <button
            type="button"
            onClick={toggleEjector}
            aria-pressed={hmi.ejectorOn}
            className={`min-h-[44px] rounded-lg px-1 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 border active:scale-[0.97] transition-colors ${
              hmi.ejectorOn && hmi.running
                ? 'bg-[#0056B3] border-sky-300/50 text-white'
                : 'bg-[#061833] border-[#183a6b] text-slate-300'
            }`}
          >
            <Wind size={14} strokeWidth={2} />
            <span className="whitespace-nowrap">Súng hơi</span>
          </button>

          <button
            type="button"
            onClick={triggerInstantWiper}
            className={`min-h-[44px] rounded-lg px-1 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 border active:scale-[0.97] transition-colors ${
              glassDustPct >= 30
                ? 'bg-amber-600 border-amber-300/60 text-white'
                : 'bg-[#061833] hover:bg-[#0e2a54] border-[#183a6b] text-sky-200'
            }`}
          >
            <Sparkles size={14} strokeWidth={2} />
            <span className="whitespace-nowrap">Lau kính</span>
          </button>

          <button
            type="button"
            onClick={() => navTo('home')}
            aria-current={hmi.activeScreen === 'home' ? 'page' : undefined}
            className={`min-h-[44px] rounded-lg px-1 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 border active:scale-[0.97] transition-colors ${
              hmi.activeScreen === 'home'
                ? 'bg-[#123668] border-sky-400/60 text-white'
                : 'bg-[#061833] hover:bg-[#0e2a54] border-[#183a6b] text-sky-200'
            }`}
          >
            <Home size={14} strokeWidth={2} />
            <span className="whitespace-nowrap">Trang chủ</span>
          </button>
        </div>
      </div>

      {/* Bottom CNC Hardware Bezel Chin with Physical Status LEDs */}
      <div className="flex items-center justify-between px-1.5 pt-2 text-[9.5px] hp-mono text-slate-400">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-emerald-400 inline-block"
            />
            <span>PWR</span>
          </span>
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full inline-block ${
                hmi.running ? 'bg-sky-400' : 'bg-slate-600'
              }`}
            />
            <span>RUN</span>
          </span>
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full inline-block ${
                hasAlarm ? 'bg-red-500' : 'bg-slate-700'
              }`}
            />
            <span>ALM</span>
          </span>
        </div>

        <span className="text-slate-400">IP65 INDUSTRIAL TOUCH · 15.6&quot;</span>
      </div>
    </section>
  );
}
