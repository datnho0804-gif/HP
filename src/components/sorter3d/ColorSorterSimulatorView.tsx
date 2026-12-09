"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconCloudFog,
  IconRotateCcw,
  IconSparkles,
  IconVolume2,
  IconVolumeX,
} from "@/components/ui/NativeIcons";
import type {
  BatchQualityId,
  CameraPresetId,
  HmiState,
  SlowMoRate,
  SorterKpiSnapshot,
  SorterModelId,
} from "@/types/sorter3d";
import {
  BATCH_IMPURITY_RATES,
  buildSorter3dAiPrompt,
  COMMODITY_PROFILES,
  createInitialHmiState,
  getPurityTone,
  resolveSorterModelIdFromCode,
  SORTER_MACHINE_PRESETS,
  SORTER_MODEL_ORDER,
} from "@/lib/sorter3d-model";
import { SorterAudioEngine } from "@/lib/sorter3d-audio";
import { Sorter3DViewport } from "./Sorter3DViewport";
import { HmiTouchscreen } from "./HmiTouchscreen";

export interface ColorSorterSimulatorViewProps {
  initialModelId?: SorterModelId;
  initialModelCode?: string;
  onAskAiClicked?: (suggestedPrompt: string) => void;
}

export function ColorSorterSimulatorView({
  initialModelId,
  initialModelCode,
  onAskAiClicked,
}: ColorSorterSimulatorViewProps) {
  const resolvedInitialId = useMemo<SorterModelId>(
    () => initialModelId ?? resolveSorterModelIdFromCode(initialModelCode),
    [initialModelId, initialModelCode],
  );

  const [hmi, setHmi] = useState<HmiState>(() =>
    createInitialHmiState(resolvedInitialId),
  );
  const [batchQuality, setBatchQuality] = useState<BatchQualityId>("medium");
  const [xrayMode, setXrayMode] = useState(false);
  const [slowMo, setSlowMo] = useState<SlowMoRate>(1);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>("overview");
  const [glassDustPct, setGlassDustPct] = useState(4);
  const [resetCounterToken, setResetCounterToken] = useState(0);

  // Sync when navigating from MachineDetailModal with a different ?model=...
  const prevInitialIdRef = useRef<SorterModelId>(resolvedInitialId);
  useEffect(() => {
    if (prevInitialIdRef.current !== resolvedInitialId) {
      prevInitialIdRef.current = resolvedInitialId;
      setHmi(createInitialHmiState(resolvedInitialId));
      setCameraPreset("overview");
      setGlassDustPct(4);
      setResetCounterToken((t) => t + 1);
    }
  }, [resolvedInitialId]);

  // Procedural Web Audio API State (100% offline, zero external files)
  const audioRef = useRef<SorterAudioEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new SorterAudioEngine();
  }
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.55);

  const [kpi, setKpi] = useState<SorterKpiSnapshot>({
    purityPct: 99.4,
    carryoverPct: 1.6,
    defectRemovalPct: 97.2,
    fireRateHz: 24,
    pressureMpa: 0.692,
    glassDustPct: 4,
    throughputTph: 3.1,
    totalProcessed: 0,
  });

  useEffect(() => {
    const engine = audioRef.current;
    return () => {
      engine?.dispose();
    };
  }, []);

  const handleToggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    audioRef.current?.setEnabled(next);
    if (next) {
      audioRef.current?.playHmiBeep("confirm");
    }
  };

  const handleVolumeChange = (val: number) => {
    setAudioVolume(val);
    audioRef.current?.setVolume(val);
  };

  const handleSelectModel = (modelId: SorterModelId) => {
    audioRef.current?.playHmiBeep("confirm");
    setHmi(createInitialHmiState(modelId));
    setCameraPreset("overview");
    setGlassDustPct(4);
    setResetCounterToken((t) => t + 1);
  };

  const handleKpiUpdate = useCallback((snap: SorterKpiSnapshot) => {
    setKpi(snap);
    setGlassDustPct(snap.glassDustPct);
  }, []);

  const handleAddGlassDust = () => {
    audioRef.current?.playHmiBeep("alert");
    setGlassDustPct((prev) => Math.min(85, prev + 28));
  };

  const handleResetKpi = () => {
    audioRef.current?.playHmiBeep("tap");
    setResetCounterToken((t) => t + 1);
  };

  const handleAskAi = () => {
    if (!onAskAiClicked) return;
    audioRef.current?.playHmiBeep("confirm");
    onAskAiClicked(buildSorter3dAiPrompt(hmi, kpi));
  };

  const activePreset = SORTER_MACHINE_PRESETS[hmi.modelId];
  const purityTone = getPurityTone(kpi.purityPct);

  const purityValueClass = useMemo(() => {
    if (purityTone === "stable") return "text-[#059669] dark:text-emerald-400";
    if (purityTone === "warning") return "text-[#d97706] dark:text-amber-400";
    return "text-[#dc2626] dark:text-red-400";
  }, [purityTone]);

  return (
    <div className="space-y-4">
      {/* Top Model Selector Bar + Audio Controls */}
      <div className="rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-[11.5px] font-medium text-[var(--hp-muted)]">
              Mô phỏng 3D thời gian thực · Đồng bộ 2 chiều với HMI AMD 安美达
            </p>
            <h2 className="text-[18px] sm:text-[20px] font-bold tracking-tight text-[var(--hp-ink)]">
              Hệ thống Máy Tách Màu Công Nghiệp 3D &amp; HMI
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onAskAiClicked ? (
              <button
                type="button"
                id="btn-sim3d-ask-ai"
                onClick={handleAskAi}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] text-[12.5px] font-semibold text-[var(--hp-blue)] flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98] transition-colors hover:brightness-95"
              >
                <IconSparkles size={15} />
                <span>Hỏi AI Kỹ sư</span>
              </button>
            ) : null}

            {/* Procedural Web Audio Controls */}
            <button
              type="button"
              id="btn-sim3d-audio-toggle"
              onClick={handleToggleAudio}
              aria-pressed={audioEnabled}
              className={`min-h-[40px] px-3 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 border whitespace-nowrap active:scale-[0.98] transition-colors ${
                audioEnabled
                  ? "bg-[#0056B3] border-[#0056B3] text-white"
                  : "bg-[var(--hp-subpanel)] border-[var(--hp-border)] text-[var(--hp-ink)]"
              }`}
            >
              {audioEnabled ? (
                <IconVolume2 size={16} />
              ) : (
                <IconVolumeX size={16} />
              )}
              <span>{audioEnabled ? "Âm thanh: Bật" : "Bật âm khí nén"}</span>
            </button>

            <input
              type="range"
              aria-label="Âm lượng hệ thống khí nén"
              min={0}
              max={1}
              step={0.05}
              value={audioVolume}
              disabled={!audioEnabled}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              className="w-20 sm:w-24 accent-[#0056B3] disabled:opacity-40"
            />
          </div>
        </div>

        {/* 6 Representative AMD Models Quick Switcher */}
        <div
          role="tablist"
          aria-label="Chọn 6 dòng máy tách màu AMD đại diện"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5"
        >
          {SORTER_MODEL_ORDER.map((mid) => {
            const m = SORTER_MACHINE_PRESETS[mid];
            const active = hmi.modelId === mid;
            return (
              <button
                key={mid}
                type="button"
                role="tab"
                id={`btn-sim3d-model-${mid.toLowerCase()}`}
                aria-selected={active}
                onClick={() => handleSelectModel(mid)}
                className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition-all active:scale-[0.98] ${
                  active
                    ? "bg-[#0B3B75] border-[#0B3B75] text-white"
                    : "bg-[var(--hp-subpanel)] border-[var(--hp-border)] text-[var(--hp-ink)] hover:border-[#0056B3]"
                }`}
              >
                <p className="text-[12.5px] font-bold leading-tight truncate">
                  {m.code}
                </p>
                <p
                  className={`mt-0.5 text-[10.5px] leading-tight truncate ${
                    active ? "text-blue-200" : "text-[var(--hp-muted)]"
                  }`}
                >
                  {m.architecture === "belt"
                    ? "Băng tải · " + m.valveCount + " van"
                    : m.isDualStage
                      ? "2 Tầng · " + m.capacityLabel
                      : `${m.chuteCount} máng · ${m.capacityLabel}`}
                </p>
              </button>
            );
          })}
        </div>

        {/* Quick Commodity Strip for current model */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--hp-border)] text-[12px]">
          <span className="text-[var(--hp-muted)]">{activePreset.subtitle}</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[var(--hp-muted)] font-medium">Nguyên liệu:</span>
            {activePreset.supportedCommodities.map((cid) => {
              const prof = COMMODITY_PROFILES[cid];
              const active = hmi.commodityId === cid;
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => {
                    audioRef.current?.playHmiBeep("tap");
                    setHmi((prev) => ({
                      ...prev,
                      commodityId: cid,
                      recipeName: prof.recipeCode,
                    }));
                  }}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11.5px] font-semibold border transition-colors ${
                    active
                      ? "bg-[#0f172a] text-white border-[#0f172a] dark:bg-[#f1f5f9] dark:text-[#0f172a] dark:border-[#f1f5f9]"
                      : "bg-[var(--hp-panel)] border-[var(--hp-border)] text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  {prof.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Split-Screen Workspace: Left 7/12 (3D + KPI) | Right 5/12 (HMI Touchscreen) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* LEFT COLUMN (7/12): 3D Viewport + Real-Time KPI & Test Bar */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <Sorter3DViewport
            hmi={hmi}
            batchQuality={batchQuality}
            xrayMode={xrayMode}
            slowMo={slowMo}
            cameraPreset={cameraPreset}
            glassDustPct={glassDustPct}
            resetCounterToken={resetCounterToken}
            audioEngine={audioRef.current}
            onSelectCameraPreset={(p) => {
              audioRef.current?.playHmiBeep("tap");
              setCameraPreset(p);
            }}
            onToggleXray={() => {
              audioRef.current?.playHmiBeep("tap");
              setXrayMode((x) => !x);
            }}
            onSelectSlowMo={(r) => {
              audioRef.current?.playHmiBeep("tap");
              setSlowMo(r);
            }}
            onKpiUpdate={handleKpiUpdate}
            onGlassDustChange={setGlassDustPct}
          />

          {/* Real-Time KPI Bar */}
          <div className="rounded-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] overflow-hidden">
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--hp-border)]">
              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-[var(--hp-muted)] whitespace-nowrap">
                  Độ sạch Thành phẩm
                </p>
                <p className={`mt-0.5 hp-mono text-[17px] font-bold whitespace-nowrap ${purityValueClass}`}>
                  {kpi.purityPct.toFixed(1)}%
                </p>
              </div>
              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-[var(--hp-muted)] whitespace-nowrap">
                  Hao hụt hạt tốt
                </p>
                <p
                  className={`mt-0.5 hp-mono text-[17px] font-bold whitespace-nowrap ${
                    kpi.carryoverPct > 5
                      ? "text-[#d97706] dark:text-amber-400"
                      : "text-[var(--hp-ink)]"
                  }`}
                >
                  {kpi.carryoverPct.toFixed(1)}%
                </p>
              </div>
              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-[var(--hp-muted)] whitespace-nowrap">
                  Loại bỏ hạt lỗi
                </p>
                <p className="mt-0.5 hp-mono text-[17px] font-bold text-[#0056B3] dark:text-blue-400 whitespace-nowrap">
                  {kpi.defectRemovalPct.toFixed(1)}%
                </p>
              </div>
              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-[var(--hp-muted)] whitespace-nowrap">
                  Năng suất chạy máy
                </p>
                <p className="mt-0.5 hp-mono text-[17px] font-bold text-[var(--hp-ink)] whitespace-nowrap">
                  {kpi.throughputTph.toFixed(2)} tấn/h
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[var(--hp-border)] border-t border-[var(--hp-border)]">
              <div className="px-3.5 py-2">
                <p className="text-[11px] font-medium text-[var(--hp-muted)] whitespace-nowrap">
                  Tần suất bắn
                </p>
                <p className="mt-0.5 hp-mono text-[15px] font-bold text-[var(--hp-ink)] whitespace-nowrap">
                  {kpi.fireRateHz} Hz
                </p>
              </div>
              <div className="px-3.5 py-2">
                <p className="text-[11px] font-medium text-[var(--hp-muted)] whitespace-nowrap">
                  Áp suất khí động
                </p>
                <p className="mt-0.5 hp-mono text-[15px] font-bold text-[var(--hp-ink)] whitespace-nowrap">
                  {kpi.pressureMpa.toFixed(3)} MPa
                </p>
              </div>
              <div className="px-3.5 py-2">
                <p className="text-[11px] font-medium text-[var(--hp-muted)] whitespace-nowrap">
                  Độ bụi kính
                </p>
                <p
                  className={`mt-0.5 hp-mono text-[15px] font-bold whitespace-nowrap ${
                    glassDustPct >= 30
                      ? "text-[#d97706] dark:text-amber-400"
                      : "text-[var(--hp-ink)]"
                  }`}
                >
                  {Math.round(glassDustPct)}%
                </p>
              </div>
            </div>

            {/* Quick Test Controls Row */}
            <div className="px-3 py-2.5 bg-[var(--hp-subpanel)] border-t border-[var(--hp-border)] flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Chọn chất lượng lô nguyên liệu đầu vào"
                className="flex items-center gap-1.5 flex-wrap"
              >
                <span className="text-[11.5px] font-semibold text-[var(--hp-muted)] mr-0.5">
                  Lô đầu vào:
                </span>
                {(["clean", "medium", "poor"] as BatchQualityId[]).map((bid) => {
                  const item = BATCH_IMPURITY_RATES[bid];
                  const active = batchQuality === bid;
                  return (
                    <button
                      key={bid}
                      type="button"
                      onClick={() => {
                        audioRef.current?.playHmiBeep("tap");
                        setBatchQuality(bid);
                      }}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[11.5px] font-semibold border whitespace-nowrap transition-colors ${
                        active
                          ? "bg-[#0f172a] text-white border-[#0f172a] dark:bg-[#f1f5f9] dark:text-[#0f172a] dark:border-[#f1f5f9]"
                          : "bg-[var(--hp-panel)] border-[var(--hp-border)] text-[var(--hp-muted)]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  id="btn-sim3d-add-dust"
                  onClick={handleAddGlassDust}
                  className="min-h-[34px] px-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11.5px] font-semibold text-[#b45309] dark:text-amber-300 flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98]"
                >
                  <IconCloudFog size={14} />
                  <span>+ Bụi kính</span>
                </button>

                <button
                  type="button"
                  id="btn-sim3d-reset-kpi"
                  onClick={handleResetKpi}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] text-[11.5px] font-semibold text-[var(--hp-ink)] flex items-center gap-1.5 whitespace-nowrap active:scale-[0.98]"
                >
                  <IconRotateCcw size={13} />
                  <span>Reset KPI</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (5/12): Synchronized AMD HMI Touchscreen */}
        <div className="lg:col-span-5">
          <HmiTouchscreen
            hmi={hmi}
            pressureMpa={kpi.pressureMpa}
            glassDustPct={glassDustPct}
            fireRateHz={kpi.fireRateHz}
            purityPct={kpi.purityPct}
            onUpdateHmi={setHmi}
            onBeep={(variant) => audioRef.current?.playHmiBeep(variant)}
          />
        </div>
      </div>
    </div>
  );
}
