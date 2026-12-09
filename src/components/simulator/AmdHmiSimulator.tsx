"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

// =============================================================================
// 1. DATA MODELS & REAL AMD 安美达 LINUX HMI CONSTANTS
// =============================================================================

export type CameraChannelType = "CHINH_TRUOC" | "CHINH_SAU" | "PHU_TRUOC" | "PHU_SAU";

export type HmiRoute =
  | "home"
  | "sensitivity_ai"
  | "sensitivity_basic"
  | "hsv_editor"
  | "feeder"
  | "dust_clean"
  | "valve_test"
  | "valve_delay"
  | "recipes"
  | "calibration";

export interface AiSensitivityChannel {
  id: string;
  channelNumber: number;
  viName: string;
  modelName: string;
  isEnabled: boolean;
  sensitivity: number;
  lowerLimit: number;
  reverseMode: boolean;
}

export interface BasicSensitivityChannel {
  id: string;
  name: string;
  isEnabled: boolean;
  value: number;
}

export interface HsvChannelConfig {
  impurityName: string;
  delayGroup: string;
  mode: "Tối" | "Sáng";
  size: number;
  spot: number;
  edgeCut: number;
  hueMin: number;
  hueMax: number;
  purityMin: number;
  purityMax: number;
  satMin: number;
  satMax: number;
  baseValues: number[];
}

export interface FeederConfig {
  mode: "chute" | "pass";
  chutes: number[]; // 5 máng (1..5)
  pass1Value: number;
}

export interface DustCleanConfig {
  blowCycleSec: number;
  intervalMin: number;
  mode: "timer" | "smart";
  oneWayOnly: boolean; // tick = 1 lần (1 chiều)
  cleanEjectOn: boolean; // Lau Eject On
  clearFeedData: boolean; // Xóa nguồn cấp dữ liệu
}

export interface ValveDelayConfig {
  delayMs: number;
  delay2Ms: number;
  blowTimeMs: number;
  contagion: number; // Lây nhiễm 0..16
  edgeCut: number;
  heavyMode: boolean;
  shapeSelect: boolean;
}

export interface CalibrationConfig {
  redWave: number;
  redGain: number;
  greenGain: number;
  blueGain: number;
  offsetEnabled: boolean;
  calibrateEnabled: boolean;
  pixelStart: number;
  pixelEnd: number;
  ejectStart: number;
  ejectEnd: number;
  isVerified: boolean;
}

export interface AmdRecipeEntry {
  id: string;
  name: string;
  savedAt: string;
  channelsByCamera: Record<CameraChannelType, AiSensitivityChannel[]>;
  hsv: HsvChannelConfig;
  feeder: FeederConfig;
  dustClean: DustCleanConfig;
  valveDelay: ValveDelayConfig;
  calibration: CalibrationConfig;
}

export interface AmdHmiSimulatorProps {
  onAskAiClicked: (jsonState: string, suggestedPrompt: string) => void;
  onBackClicked?: () => void;
  onSaveRecipe?: (recipe: AmdRecipeEntry) => void;
}

export const CAMERA_OPTIONS: ReadonlyArray<{ id: CameraChannelType; label: string }> = [
  { id: "CHINH_TRUOC", label: "Chính trước" },
  { id: "CHINH_SAU", label: "Chính sau" },
  { id: "PHU_TRUOC", label: "Phụ trước" },
  { id: "PHU_SAU", label: "Phụ sau" },
];

const ROUTE_MENU: ReadonlyArray<{ id: HmiRoute; label: string; shortLabel: string }> = [
  { id: "home", label: "Trang chủ", shortLabel: "Trang chủ" },
  { id: "sensitivity_ai", label: "Độ nhạy AI (11 kênh)", shortLabel: "Độ nhạy AI" },
  { id: "sensitivity_basic", label: "Độ nhạy cơ bản", shortLabel: "Cơ bản" },
  { id: "hsv_editor", label: "Chỉnh màu HSV-A", shortLabel: "HSV-A" },
  { id: "feeder", label: "Bộ rung cấp liệu", shortLabel: "Bộ rung" },
  { id: "dust_clean", label: "Lau kính & Thổi bụi", shortLabel: "Lau bụi" },
  { id: "valve_test", label: "Kiểm tra van (1–64)", shortLabel: "Test van" },
  { id: "valve_delay", label: "Độ trễ & Lây nhiễm", shortLabel: "Độ trễ" },
  { id: "recipes", label: "Quản lý Cấu hình", shortLabel: "Cấu hình" },
  { id: "calibration", label: "Hiệu chuẩn & Sóng đỏ", shortLabel: "Hiệu chuẩn" },
];

const STORAGE_KEY_RECIPES = "hopphat_amd_linux_hmi_recipes_v3";

export function clampNumber(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function validateCalibration(cal: CalibrationConfig): string[] {
  const errors: string[] = [];
  if (cal.redWave < 64 || cal.redWave > 192) {
    errors.push(`Sóng đỏ (${cal.redWave}) nằm ngoài dải chuẩn 64–192.`);
  }
  const sum = cal.pixelStart + cal.pixelEnd;
  const is1024 =
    cal.pixelStart >= 25 &&
    cal.pixelStart <= 35 &&
    cal.pixelEnd >= 989 &&
    cal.pixelEnd <= 999 &&
    sum === 1024;
  const is2048 =
    cal.pixelStart >= 35 &&
    cal.pixelStart <= 60 &&
    cal.pixelEnd >= 1988 &&
    cal.pixelEnd <= 2013 &&
    sum === 2048;

  if (!is1024 && !is2048) {
    errors.push(
      `Biên Pixel lệch chuẩn (Đầu=${cal.pixelStart}, Cuối=${cal.pixelEnd}, Tổng=${sum}; chuẩn RC/BS=1024 hoặc cam 2048px=2048).`
    );
  }
  if (cal.ejectStart < 1 || cal.ejectEnd > 64 || cal.ejectStart > cal.ejectEnd) {
    errors.push(`Ánh xạ van ejectstart–ejectend (${cal.ejectStart}–${cal.ejectEnd}) không hợp lệ (1–64).`);
  }
  return errors;
}

// =============================================================================
// 2. AUTHENTIC FACTORY MOCK DATA (FROM REAL AMD 安美达 DO MAT MACHINE)
// =============================================================================

const REAL_11_CHANNELS_TEMPLATE: ReadonlyArray<{
  num: number;
  viName: string;
  modelName: string;
  isEnabled: boolean;
  sensitivity: number;
  lowerLimit: number;
}> = [
  { num: 1, viName: "DEN TO", modelName: "ahei_bigblack", isEnabled: false, sensitivity: 10, lowerLimit: 30 },
  { num: 2, viName: "VO LUA", modelName: "pi_skin", isEnabled: false, sensitivity: 45, lowerLimit: 30 },
  { num: 3, viName: "LUA NHO", modelName: "opi_smallskin", isEnabled: false, sensitivity: 30, lowerLimit: 30 },
  { num: 4, viName: "WS LP", modelName: "lan_LP", isEnabled: false, sensitivity: 50, lowerLimit: 30 },
  { num: 5, viName: "DAU", modelName: "you_oil", isEnabled: true, sensitivity: 10, lowerLimit: 30 },
  { num: 6, viName: "TEO", modelName: "zhou_atrophy", isEnabled: false, sensitivity: 18, lowerLimit: 30 },
  { num: 7, viName: "sk", modelName: "sk", isEnabled: false, sensitivity: 10, lowerLimit: 30 },
  { num: 8, viName: "VANG DAM", modelName: "g_darkyellow", isEnabled: false, sensitivity: 20, lowerLimit: 30 },
  { num: 9, viName: "VANG NHAT", modelName: "ng_lighyellow", isEnabled: false, sensitivity: 50, lowerLimit: 30 },
  { num: 10, viName: "DO MAT", modelName: "zang_dusty", isEnabled: true, sensitivity: 20, lowerLimit: 30 },
  { num: 11, viName: "NAM TIM", modelName: "color", isEnabled: false, sensitivity: 50, lowerLimit: 30 },
];

export function createInitialChannelsByCamera(): Record<
  CameraChannelType,
  AiSensitivityChannel[]
> {
  const build = (prefix: string) =>
    REAL_11_CHANNELS_TEMPLATE.map((t) => ({
      id: `${prefix}_${t.num}`,
      channelNumber: t.num,
      viName: t.viName,
      modelName: t.modelName,
      isEnabled: t.isEnabled,
      sensitivity: t.sensitivity,
      lowerLimit: t.lowerLimit,
      reverseMode: false,
    }));

  return {
    CHINH_TRUOC: build("ct"),
    CHINH_SAU: build("cs"),
    PHU_TRUOC: build("pt"),
    PHU_SAU: build("ps"),
  };
}

function createInitialBasicChannels(): BasicSensitivityChannel[] {
  return [
    { id: "basic_den", name: "DEN", isEnabled: true, value: 20 },
    { id: "basic_vang", name: "VANG", isEnabled: false, value: 82 },
  ];
}

function createInitialHsv(): HsvChannelConfig {
  return {
    impurityName: "HSV-A",
    delayGroup: "Trì hoãn2",
    mode: "Sáng",
    size: 16,
    spot: 80,
    edgeCut: 0,
    hueMin: 19.9,
    hueMax: 150.0,
    purityMin: 50,
    purityMax: 100,
    satMin: 0,
    satMax: 255,
    baseValues: [0, 0, 0, 0, 0, 0, 0],
  };
}

function createInitialFeeder(): FeederConfig {
  return {
    mode: "chute",
    chutes: [0, 0, 50, 50, 0],
    pass1Value: 0,
  };
}

function createInitialDustClean(): DustCleanConfig {
  return {
    blowCycleSec: 16,
    intervalMin: 30,
    mode: "timer",
    oneWayOnly: false,
    cleanEjectOn: false,
    clearFeedData: false,
  };
}

function createInitialValveDelay(): ValveDelayConfig {
  return {
    delayMs: 2.2,
    delay2Ms: 5.5,
    blowTimeMs: 0.5,
    contagion: 0,
    edgeCut: 0,
    heavyMode: false,
    shapeSelect: false,
  };
}

function createInitialCalibration(): CalibrationConfig {
  return {
    redWave: 128,
    redGain: 0,
    greenGain: 4,
    blueGain: 2,
    offsetEnabled: true,
    calibrateEnabled: true,
    pixelStart: 30,
    pixelEnd: 994,
    ejectStart: 1,
    ejectEnd: 64,
    isVerified: true,
  };
}

function createFactoryRecipes(): AmdRecipeEntry[] {
  const baseChannels = createInitialChannelsByCamera();
  const baseHsv = createInitialHsv();
  const baseFeeder = createInitialFeeder();
  const baseDust = createInitialDustClean();
  const baseDelay = createInitialValveDelay();
  const baseCal = createInitialCalibration();

  const list: Array<{ id: string; name: string; savedAt: string }> = [
    { id: "r_do_mat", name: "DO MAT", savedAt: "2026/12/02 10:34:24" },
    { id: "r_4", name: "4TACH BE TRONG SAU", savedAt: "2026/06/26 17:52:24" },
    { id: "r_5", name: "5VOT LUA", savedAt: "2026/11/29 11:12:58" },
    { id: "r_6", name: "6LUA KIM", savedAt: "2026/05/19 12:03:48" },
    { id: "r_13", name: "13WS SAU VANG", savedAt: "2026/11/10 17:27:14" },
    { id: "r_19", name: "19TRANG 1 WS NHA", savedAt: "2026/12/01 17:16:39" },
    { id: "r_cp", name: "BAN CAPHE TUOI", savedAt: "2026/12/05 15:48:24" },
  ];

  return list.map((item) => ({
    ...item,
    channelsByCamera: baseChannels,
    hsv: baseHsv,
    feeder: baseFeeder,
    dustClean: baseDust,
    valveDelay: baseDelay,
    calibration: baseCal,
  }));
}

// =============================================================================
// 3. TYPED WEB AUDIO SYNTHESIZER (PNEUMATIC VALVE & DUST BLOW)
// =============================================================================

type AudioContextCtor = typeof AudioContext;

function getAudioCtxCtor(): AudioContextCtor | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext
  );
}

function playAirSound(
  ref: React.MutableRefObject<AudioContext | null>,
  durationSec = 0.085,
  freqHz = 3200
) {
  const Ctor = getAudioCtxCtor();
  if (!Ctor) return;
  if (!ref.current) ref.current = new Ctor();
  const ctx = ref.current;
  if (ctx.state === "suspended") void ctx.resume();

  const bufferSize = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    const progress = i / bufferSize;
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - progress, 1.6) * 0.45;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freqHz;
  filter.Q.value = 0.9;

  const gain = ctx.createGain();
  gain.gain.value = 0.7;

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start();
}

// =============================================================================
// 4. INDUSTRIAL UI SUB-COMPONENTS (HSV COLOR WHEEL + STEPPER)
// =============================================================================

function HmiStepper({
  value,
  min = 0,
  max = 99,
  step = 1,
  disabled = false,
  onChange,
  label,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  onChange: (next: number) => void;
  label: string;
}) {
  const dec = () => onChange(Number(clampNumber(value - step, min, max).toFixed(1)));
  const inc = () => onChange(Number(clampNumber(value + step, min, max).toFixed(1)));

  return (
    <div className="flex items-center gap-1" aria-label={label}>
      <button
        type="button"
        disabled={disabled || value <= min}
        onClick={dec}
        aria-label={`Giảm ${label}`}
        className="flex h-11 w-11 items-center justify-center rounded-[4px] bg-[#60A5FA] text-xl font-extrabold text-[#003D82] active:bg-[#3B82F6] disabled:opacity-40"
      >
        −
      </button>
      <div className="flex h-11 min-w-[56px] items-center justify-center rounded-[4px] border border-[#CBD5E1] bg-white px-2 font-mono text-sm font-bold text-[#0F172A] tabular-nums">
        {value}
      </div>
      <button
        type="button"
        disabled={disabled || value >= max}
        onClick={inc}
        aria-label={`Tăng ${label}`}
        className="flex h-11 w-11 items-center justify-center rounded-[4px] bg-[#60A5FA] text-xl font-extrabold text-[#003D82] active:bg-[#3B82F6] disabled:opacity-40"
      >
        +
      </button>
    </div>
  );
}

/**
 * Bánh xe màu HSV 0°–90°–180°–270° mô phỏng trực quan trang 20 máy AMD (HSV-A)
 */
function HsvColorWheel({
  hueMin,
  hueMax,
}: {
  hueMin: number;
  hueMax: number;
}) {
  const cx = 96;
  const cy = 96;
  const r = 74;

  const toRad = (deg: number) => (-deg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(toRad(hueMin));
  const y1 = cy + r * Math.sin(toRad(hueMin));
  const x2 = cx + r * Math.cos(toRad(hueMax));
  const y2 = cy + r * Math.sin(toRad(hueMax));
  const span = ((hueMax - hueMin) % 360 + 360) % 360;
  const largeArc = span > 180 ? 1 : 0;

  return (
    <div className="relative flex flex-col items-center justify-center">
      <div className="relative h-[192px] w-[192px]">
        <div
          className="absolute left-[22px] top-[22px] h-[148px] w-[148px] rounded-full border border-[#64748B]"
          style={{
            background:
              "conic-gradient(from 90deg, #ff0000, #ff00ff, #0000ff, #00ffff, #00ff00, #ffff00, #ff0000)",
          }}
        />
        <svg viewBox="0 0 192 192" className="relative h-full w-full">
          {/* Vùng chọn Hue (Quạt màu đang bắn) */}
          <path
            d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 0 ${x2} ${y2} Z`}
            fill="rgba(255,255,255,0.28)"
            stroke="#0F172A"
            strokeWidth="2"
            strokeDasharray="4 2"
          />
          {/* Ô vuông tâm hiển thị sắc độ mẫu */}
          <rect
            x={cx - 24}
            y={cy - 24}
            width="48"
            height="48"
            rx="2"
            fill={`hsl(${(hueMin + hueMax) / 2}, 70%, 45%)`}
            stroke="#334155"
            strokeWidth="1.5"
          />
          <text x={cx} y="14" textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">
            90
          </text>
          <text x={cx} y="188" textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">
            270
          </text>
          <text x="10" y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">
            180
          </text>
          <text x="182" y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">
            0
          </text>
        </svg>
      </div>
    </div>
  );
}

// =============================================================================
// 5. MAIN FACTORY-AUTHENTIC AMD 安美达 LINUX HMI SIMULATOR
// =============================================================================

export function AmdHmiSimulator({
  onAskAiClicked,
  onBackClicked,
  onSaveRecipe,
}: AmdHmiSimulatorProps) {
  // -- Navigation & Top Bar State --
  const [route, setRoute] = useState<HmiRoute>("sensitivity_ai");
  const [activeRecipeName, setActiveRecipeName] = useState<string>("DO MAT");
  const [selectedCamera, setSelectedCamera] =
    useState<CameraChannelType>("CHINH_SAU");
  const [showSystemInfo, setShowSystemInfo] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Hydration-safe 2-line clock
  const [timeText, setTimeText] = useState("--:--:--");
  const [dateText, setDateText] = useState("----/--/--");

  // -- Machine Operating State --
  const [isMachineRunning, setIsMachineRunning] = useState(true);
  const [isFeederOn, setIsFeederOn] = useState(true);
  const [isAirGunOn, setIsAirGunOn] = useState(true);
  const [airPressureMpa] = useState(0.705);

  // -- Sub-Screen States --
  const [channelsByCamera, setChannelsByCamera] = useState(
    createInitialChannelsByCamera
  );
  const [globalLowerLimit, setGlobalLowerLimit] = useState<number>(5);
  const [basicChannels, setBasicChannels] = useState(createInitialBasicChannels);
  const [hsv, setHsv] = useState<HsvChannelConfig>(createInitialHsv);
  const [feeder, setFeeder] = useState<FeederConfig>(createInitialFeeder);
  const [dustClean, setDustClean] = useState<DustCleanConfig>(createInitialDustClean);
  const [valveDelay, setValveDelay] = useState<ValveDelayConfig>(
    createInitialValveDelay
  );
  const [calibration, setCalibration] = useState<CalibrationConfig>(
    createInitialCalibration
  );
  const [calErrors, setCalErrors] = useState<string[]>([]);

  // -- Valve Test Form (Exact Page 4 & 16) --
  const [valveChute, setValveChute] = useState(1);
  const [valveNumber, setValveNumber] = useState(1);
  const [valveModeSingle, setValveModeSingle] = useState(true);
  const [valveModeFast, setValveModeFast] = useState(false);
  const [valveModeSignal, setValveModeSignal] = useState(false);
  const [isValveRunning, setIsValveRunning] = useState(false);
  const valveTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // -- Recipes List (Exact Page 5 & 17) --
  const [recipes, setRecipes] = useState<AmdRecipeEntry[]>(createFactoryRecipes);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>("r_do_mat");
  const [sameModelChecked, setSameModelChecked] = useState<boolean>(true);
  const [newRecipeName, setNewRecipeName] = useState<string>("");

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  // Clock hydration
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      setTimeText(`${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`);
      setDateText(`${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Load saved recipes from localStorage after mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_RECIPES);
      if (raw) {
        const parsed = JSON.parse(raw) as AmdRecipeEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecipes(parsed);
        }
      }
    } catch {
      // Bỏ qua nếu dữ liệu cục bộ không hợp lệ
    }
  }, []);

  useEffect(() => {
    return () => {
      if (valveTimerRef.current !== null) {
        window.clearInterval(valveTimerRef.current);
      }
    };
  }, []);

  const persistRecipes = (nextList: AmdRecipeEntry[]) => {
    setRecipes(nextList);
    try {
      window.localStorage.setItem(STORAGE_KEY_RECIPES, JSON.stringify(nextList));
    } catch {
      // Bỏ qua nếu đầy bộ nhớ
    }
  };

  const currentAiChannels = channelsByCamera[selectedCamera];
  const selectedCameraLabel = useMemo(
    () => CAMERA_OPTIONS.find((c) => c.id === selectedCamera)?.label ?? selectedCamera,
    [selectedCamera]
  );

  const updateAiChannel = (
    id: string,
    fn: (ch: AiSensitivityChannel) => AiSensitivityChannel
  ) => {
    setChannelsByCamera((prev) => ({
      ...prev,
      [selectedCamera]: prev[selectedCamera].map((ch) => (ch.id === id ? fn(ch) : ch)),
    }));
  };

  const handleSyncAllCameras = () => {
    const source = channelsByCamera[selectedCamera];
    setChannelsByCamera({
      CHINH_TRUOC: source.map((c) => ({ ...c, id: `ct_${c.channelNumber}` })),
      CHINH_SAU: source.map((c) => ({ ...c, id: `cs_${c.channelNumber}` })),
      PHU_TRUOC: source.map((c) => ({ ...c, id: `pt_${c.channelNumber}` })),
      PHU_SAU: source.map((c) => ({ ...c, id: `ps_${c.channelNumber}` })),
    });
    notify(`Đã liên đồng bộ hóa 11 kênh từ [${selectedCameraLabel}] sang cả 4 camera.`);
  };

  const handleStopValveTest = useCallback(() => {
    if (valveTimerRef.current !== null) {
      window.clearInterval(valveTimerRef.current);
      valveTimerRef.current = null;
    }
    setIsValveRunning(false);
  }, []);

  const handleStartValveTest = () => {
    handleStopValveTest();
    setIsValveRunning(true);

    if (valveModeFast) {
      // Kiểm tra nhanh: quét tuần tự 1 -> 64 rồi nhảy cửa kế tiếp
      let curChute = valveChute;
      let curValve = valveNumber;
      if (isAirGunOn) playAirSound(audioCtxRef);
      valveTimerRef.current = window.setInterval(() => {
        curValve += 1;
        if (curValve > 64) {
          curValve = 1;
          curChute = curChute >= 5 ? 1 : curChute + 1;
        }
        setValveChute(curChute);
        setValveNumber(curValve);
        if (isAirGunOn) playAirSound(audioCtxRef, 0.06, 3500);
      }, 240);
      notify(`Đang quét nhanh van súng từ Máng ${valveChute} — Van #${valveNumber}.`);
      return;
    }

    if (valveModeSignal) {
      // Kiểm tra tín hiệu liên tục trên van đang chọn
      if (isAirGunOn) playAirSound(audioCtxRef, 0.09, 2900);
      valveTimerRef.current = window.setInterval(() => {
        if (isAirGunOn) playAirSound(audioCtxRef, 0.07, 2900);
      }, 450);
      notify(`Đang phát xung tín hiệu liên tục Máng ${valveChute} — Van #${valveNumber}.`);
      return;
    }

    // Chế độ đơn (single): bắn 1 phát rồi dừng
    if (isAirGunOn) playAirSound(audioCtxRef, 0.1, 3200);
    window.setTimeout(() => setIsValveRunning(false), 320);
    notify(`Đã kích bắn đơn Máng ${valveChute} — Van #${valveNumber}.`);
  };

  const handleTriggerDustBlow = () => {
    if (isAirGunOn) playAirSound(audioCtxRef, 0.35, 1900);
    notify(
      `Đã kích thổi bụi cần gạt (${dustClean.oneWayOnly ? "1 chiều" : "2 chiều"}, chu kỳ ${dustClean.blowCycleSec}s).`
    );
  };

  const handleVerifyCalibration = () => {
    const errs = validateCalibration(calibration);
    setCalErrors(errs);
    setCalibration((prev) => ({ ...prev, isVerified: errs.length === 0 }));
    if (errs.length === 0) {
      notify("Hiệu chuẩn quang học & biên Pixel ĐẠT CHUẨN AMD!");
    } else {
      notify(`Phát hiện ${errs.length} cảnh báo lệch chuẩn hiệu chuẩn.`);
    }
  };

  const handleLoadRecipe = (entry: AmdRecipeEntry) => {
    setSelectedRecipeId(entry.id);
    setActiveRecipeName(entry.name);
    setChannelsByCamera(entry.channelsByCamera);
    setHsv(entry.hsv);
    setFeeder(entry.feeder);
    setDustClean(entry.dustClean);
    setValveDelay(entry.valveDelay);
    setCalibration(entry.calibration);
    setCalErrors(validateCalibration(entry.calibration));
    notify(`Đã nạp cấu hình [${entry.name}].`);
  };

  const handleSaveNewRecipe = () => {
    const cleanName = (newRecipeName || activeRecipeName || "CAU HINH MOI").trim().toUpperCase();
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const savedAt = `${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    const entry: AmdRecipeEntry = {
      id: `r_${Date.now()}`,
      name: cleanName,
      savedAt,
      channelsByCamera,
      hsv,
      feeder,
      dustClean,
      valveDelay,
      calibration,
    };

    const next = [entry, ...recipes.filter((r) => r.name !== cleanName)];
    persistRecipes(next);
    setSelectedRecipeId(entry.id);
    setActiveRecipeName(entry.name);
    setNewRecipeName("");
    onSaveRecipe?.(entry);
    notify(`Đã lưu cấu hình [${entry.name}] vào bộ nhớ HMI.`);
  };

  const handleDeleteRecipe = (id: string) => {
    const next = recipes.filter((r) => r.id !== id);
    if (next.length === 0) {
      notify("Cần giữ lại ít nhất 1 cấu hình mặc định.");
      return;
    }
    persistRecipes(next);
    if (selectedRecipeId === id && next[0]) {
      setSelectedRecipeId(next[0].id);
    }
    notify("Đã xóa cấu hình khỏi danh sách.");
  };

  const handleAskAi = () => {
    const snapshot = {
      machine: "AMD 安美达 Linux HMI",
      activeRecipeName,
      route,
      selectedCamera,
      airPressureMpa,
      operating: { isMachineRunning, isFeederOn, isAirGunOn },
      activeAiChannels: currentAiChannels
        .filter((c) => c.isEnabled)
        .map((c) => ({
          channel: c.channelNumber,
          viName: c.viName,
          modelName: c.modelName,
          sensitivity: c.sensitivity,
          lowerLimit: c.lowerLimit,
          reverseMode: c.reverseMode,
        })),
      globalLowerLimit,
      basicChannels,
      hsv,
      feeder,
      dustClean,
      valveDelay,
      calibration,
      calibrationErrors: validateCalibration(calibration),
    };

    const enabledList = snapshot.activeAiChannels
      .map((c) => `${c.viName}(${c.sensitivity})`)
      .join(", ");
    const suggestedPrompt = `Đánh giá cấu hình HMI Linux AMD [${activeRecipeName}] trên cam ${selectedCameraLabel} (áp khí ${airPressureMpa} MPa, kênh bật: ${enabledList || "chưa bật kênh"}, sóng đỏ ${calibration.redWave}, biên pixel ${calibration.pixelStart}–${calibration.pixelEnd}) và đề xuất bước tinh chỉnh giảm sót phế.`;

    onAskAiClicked(JSON.stringify(snapshot, null, 2), suggestedPrompt);
  };

  const activeRouteMeta = ROUTE_MENU.find((r) => r.id === route) ?? ROUTE_MENU[0]!;

  return (
    <div className="overflow-hidden rounded-2xl border border-[#1E3A5F] bg-[#E2E8F0] text-[#0F172A] shadow-xl">
      {/* =================================================================== */}
      {/* TOP BAR — CHUẨN MÀN HÌNH HMI LINUX AMD 安美达                        */}
      {/* =================================================================== */}
      <header className="flex flex-wrap items-center justify-between gap-2 bg-[#0B3B75] px-3 py-2 text-white">
        <div className="flex items-center gap-2">
          {onBackClicked ? (
            <button
              type="button"
              onClick={onBackClicked}
              className="flex h-10 items-center justify-center rounded-lg bg-white/10 px-2.5 text-xs font-bold hover:bg-white/20"
            >
              ← Thoát
            </button>
          ) : null}
          <div>
            <div className="flex items-center gap-1.5 text-sm font-extrabold tracking-wide">
              <span>AMD 安美达</span>
              <span className="rounded bg-[#22C55E] px-1.5 py-0.5 text-[10px] font-black text-[#052E16]">
                LINUX HMI
              </span>
            </div>
            <div className="text-[11px] text-sky-200">
              Cấu hình: <strong className="text-white">{activeRecipeName}</strong> · {activeRouteMeta.label}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`rounded-lg px-2.5 py-1 text-center font-mono text-xs font-bold tabular-nums ${
              airPressureMpa >= 0.6 && airPressureMpa <= 0.8
                ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
                : "bg-red-500/30 text-red-100 ring-1 ring-red-400"
            }`}
          >
            {airPressureMpa.toFixed(3)} MPa
          </div>
          <button
            type="button"
            onClick={() => setShowSystemInfo((v) => !v)}
            className="h-10 rounded-lg bg-white/10 px-2.5 text-xs font-bold hover:bg-white/20"
            aria-expanded={showSystemInfo}
          >
            TT Hệ thống
          </button>
          <div className="text-right font-mono text-[11px] leading-tight text-sky-100 tabular-nums">
            <div className="font-bold text-white">{timeText}</div>
            <div>{dateText}</div>
          </div>
        </div>
      </header>

      {/* SYSTEM INFO DRAWER */}
      {showSystemInfo ? (
        <div className="grid grid-cols-2 gap-2 border-b border-[#CBD5E1] bg-[#0F294A] px-3 py-2 text-xs text-sky-100 sm:grid-cols-4">
          <div>
            <span className="text-sky-300">Hệ điều hành:</span> Linux Embedded NY3
          </div>
          <div>
            <span className="text-sky-300">Cam đang chọn:</span> {selectedCameraLabel}
          </div>
          <div>
            <span className="text-sky-300">Ánh xạ van:</span> {calibration.ejectStart}–{calibration.ejectEnd}
          </div>
          <div>
            <span className="text-sky-300">Trạng thái:</span>{" "}
            {isMachineRunning ? "Đang chạy" : "Tạm dừng"}
          </div>
        </div>
      ) : null}

      {/* ROUTE TABS (THANH CHUYỂN NHANH 10 MÀN HÌNH HMI) */}
      <nav
        aria-label="Menu màn hình HMI AMD"
        className="flex gap-1 overflow-x-auto border-b border-[#CBD5E1] bg-[#CBD5E1] px-2 py-1.5"
      >
        {ROUTE_MENU.map((item) => {
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              className={`min-h-[38px] shrink-0 rounded-md px-3 text-xs font-bold transition ${
                active
                  ? "bg-[#0056B3] text-white shadow-sm"
                  : "bg-white text-[#1E293B] hover:bg-slate-100"
              }`}
            >
              {item.shortLabel}
            </button>
          );
        })}
      </nav>

      {/* TOAST BANNER */}
      {toastMsg ? (
        <div
          role="status"
          className="border-b border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-[#0056B3]"
        >
          {toastMsg}
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* MAIN HMI VIEWPORT                                                   */}
      {/* =================================================================== */}
      <div className="min-h-[420px] p-3 sm:p-4">
        {/* 1. HOME */}
        {route === "home" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {ROUTE_MENU.filter((r) => r.id !== "home").map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRoute(item.id)}
                  className="flex min-h-[76px] flex-col items-start justify-center rounded-xl border border-[#CBD5E1] bg-white p-3 text-left shadow-sm transition hover:border-[#0056B3] hover:bg-sky-50 active:scale-[0.98]"
                >
                  <span className="text-sm font-extrabold text-[#0B3B75]">{item.label}</span>
                  <span className="mt-1 text-[11px] text-slate-500">Chạm để mở màn hình</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#CBD5E1] bg-white p-3">
              <button
                type="button"
                onClick={() => setIsMachineRunning((v) => !v)}
                className={`min-h-[48px] rounded-lg text-xs font-extrabold text-white ${
                  isMachineRunning ? "bg-emerald-600" : "bg-slate-500"
                }`}
              >
                Máy: {isMachineRunning ? "CHẠY" : "DỪNG"}
              </button>
              <button
                type="button"
                onClick={() => setIsFeederOn((v) => !v)}
                className={`min-h-[48px] rounded-lg text-xs font-extrabold text-white ${
                  isFeederOn ? "bg-[#0056B3]" : "bg-slate-500"
                }`}
              >
                Rung: {isFeederOn ? "BẬT" : "TẮT"}
              </button>
              <button
                type="button"
                onClick={() => setIsAirGunOn((v) => !v)}
                className={`min-h-[48px] rounded-lg text-xs font-extrabold text-white ${
                  isAirGunOn ? "bg-amber-600" : "bg-slate-500"
                }`}
              >
                Súng hơi: {isAirGunOn ? "BẬT" : "TẮT"}
              </button>
            </div>
          </div>
        ) : null}

        {/* 2. SENSITIVITY AI (11 CHANNELS x 4 CAMERAS) */}
        {route === "sensitivity_ai" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CBD5E1] bg-white p-2.5">
              <div className="flex flex-wrap gap-1.5">
                {CAMERA_OPTIONS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setSelectedCamera(cam.id)}
                    className={`min-h-[40px] rounded-lg px-3 text-xs font-bold ${
                      selectedCamera === cam.id
                        ? "bg-[#0056B3] text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <span>Giới hạn chung:</span>
                  <HmiStepper
                    value={globalLowerLimit}
                    min={0}
                    max={99}
                    onChange={setGlobalLowerLimit}
                    label="Giới hạn chung"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSyncAllCameras}
                  className="min-h-[44px] rounded-lg bg-[#0B3B75] px-3 text-xs font-bold text-white active:scale-[0.98]"
                >
                  Liên đồng bộ 4 cam
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {currentAiChannels.map((ch) => (
                <div
                  key={ch.id}
                  className={`flex flex-col gap-2 rounded-xl border p-2.5 ${
                    ch.isEnabled
                      ? "border-[#0056B3] bg-white shadow-sm"
                      : "border-[#CBD5E1] bg-slate-50/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateAiChannel(ch.id, (c) => ({ ...c, isEnabled: !c.isEnabled }))
                      }
                      className={`flex min-h-[38px] items-center gap-2 rounded-lg px-2.5 text-left text-xs font-extrabold ${
                        ch.isEnabled
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      <span>#{ch.channelNumber}</span>
                      <span>{ch.viName}</span>
                      <span className="font-mono text-[10px] opacity-80">({ch.modelName})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateAiChannel(ch.id, (c) => ({ ...c, reverseMode: !c.reverseMode }))
                      }
                      className={`min-h-[36px] rounded-md border px-2 text-[11px] font-bold ${
                        ch.reverseMode
                          ? "border-amber-500 bg-amber-100 text-amber-900"
                          : "border-slate-300 bg-white text-slate-600"
                      }`}
                    >
                      {ch.reverseMode ? "Đảo: BẬT" : "Đảo: TẮT"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-600">Độ nhạy:</span>
                      <HmiStepper
                        value={ch.sensitivity}
                        min={0}
                        max={99}
                        disabled={!ch.isEnabled}
                        onChange={(v) =>
                          updateAiChannel(ch.id, (c) => ({ ...c, sensitivity: v }))
                        }
                        label={`Độ nhạy ${ch.viName}`}
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-600">Giới hạn:</span>
                      <HmiStepper
                        value={ch.lowerLimit}
                        min={0}
                        max={99}
                        disabled={!ch.isEnabled}
                        onChange={(v) =>
                          updateAiChannel(ch.id, (c) => ({ ...c, lowerLimit: v }))
                        }
                        label={`Giới hạn ${ch.viName}`}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* 3. SENSITIVITY BASIC */}
        {route === "sensitivity_basic" ? (
          <div className="space-y-3">
            {basicChannels.map((ch) => (
              <div
                key={ch.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CBD5E1] bg-white p-3.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    setBasicChannels((prev) =>
                      prev.map((c) => (c.id === ch.id ? { ...c, isEnabled: !c.isEnabled } : c))
                    )
                  }
                  className={`min-h-[44px] rounded-lg px-4 text-sm font-extrabold ${
                    ch.isEnabled ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {ch.name} · {ch.isEnabled ? "ĐANG BẬT" : "TẮT"}
                </button>
                <HmiStepper
                  value={ch.value}
                  min={0}
                  max={99}
                  disabled={!ch.isEnabled}
                  onChange={(v) =>
                    setBasicChannels((prev) =>
                      prev.map((c) => (c.id === ch.id ? { ...c, value: v } : c))
                    )
                  }
                  label={`Độ nhạy cơ bản ${ch.name}`}
                />
              </div>
            ))}
          </div>
        ) : null}

        {/* 4. HSV EDITOR */}
        {route === "hsv_editor" ? (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#CBD5E1] bg-white p-3.5 lg:grid-cols-12">
            <div className="flex flex-col items-center justify-center gap-2 lg:col-span-5">
              <div className="text-xs font-extrabold text-[#0B3B75]">
                {hsv.impurityName} · {hsv.delayGroup} ({hsv.mode})
              </div>
              <HsvColorWheel hueMin={hsv.hueMin} hueMax={hsv.hueMax} />
              <div className="flex gap-2">
                {(["Sáng", "Tối"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setHsv((p) => ({ ...p, mode: m }))}
                    className={`min-h-[40px] rounded-lg px-4 text-xs font-bold ${
                      hsv.mode === m ? "bg-[#0056B3] text-white" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    Chế độ {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:col-span-7">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2">
                <span className="text-xs font-bold">Hue Min (°)</span>
                <HmiStepper
                  value={hsv.hueMin}
                  min={0}
                  max={360}
                  step={1}
                  onChange={(v) => setHsv((p) => ({ ...p, hueMin: v }))}
                  label="Hue Min"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2">
                <span className="text-xs font-bold">Hue Max (°)</span>
                <HmiStepper
                  value={hsv.hueMax}
                  min={0}
                  max={360}
                  step={1}
                  onChange={(v) => setHsv((p) => ({ ...p, hueMax: v }))}
                  label="Hue Max"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2">
                <span className="text-xs font-bold">Kích thước (Size)</span>
                <HmiStepper
                  value={hsv.size}
                  min={1}
                  max={64}
                  onChange={(v) => setHsv((p) => ({ ...p, size: v }))}
                  label="Kích thước"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2">
                <span className="text-xs font-bold">Điểm (Spot)</span>
                <HmiStepper
                  value={hsv.spot}
                  min={0}
                  max={255}
                  step={5}
                  onChange={(v) => setHsv((p) => ({ ...p, spot: v }))}
                  label="Điểm"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2">
                <span className="text-xs font-bold">Cắt cạnh (Edge)</span>
                <HmiStepper
                  value={hsv.edgeCut}
                  min={0}
                  max={20}
                  onChange={(v) => setHsv((p) => ({ ...p, edgeCut: v }))}
                  label="Cắt cạnh"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2">
                <span className="text-xs font-bold">Độ thuần (Min)</span>
                <HmiStepper
                  value={hsv.purityMin}
                  min={0}
                  max={100}
                  step={2}
                  onChange={(v) => setHsv((p) => ({ ...p, purityMin: v }))}
                  label="Độ thuần Min"
                />
              </div>
            </div>
          </div>
        ) : null}

        {/* 5. FEEDER (5 MÁNG RUNG) */}
        {route === "feeder" ? (
          <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFeeder((p) => ({ ...p, mode: "chute" }))}
                  className={`min-h-[42px] rounded-lg px-4 text-xs font-bold ${
                    feeder.mode === "chute" ? "bg-[#0056B3] text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  Theo từng máng (1–5)
                </button>
                <button
                  type="button"
                  onClick={() => setFeeder((p) => ({ ...p, mode: "pass" }))}
                  className={`min-h-[42px] rounded-lg px-4 text-xs font-bold ${
                    feeder.mode === "pass" ? "bg-[#0056B3] text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  Theo tầng (Pass 1)
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsFeederOn((v) => !v)}
                className={`min-h-[42px] rounded-lg px-4 text-xs font-extrabold text-white ${
                  isFeederOn ? "bg-emerald-600" : "bg-slate-500"
                }`}
              >
                Rung cấp liệu: {isFeederOn ? "ĐANG BẬT" : "TẮT"}
              </button>
            </div>

            {feeder.mode === "chute" ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {feeder.chutes.map((val, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5"
                  >
                    <span className="text-xs font-bold">Máng rung #{idx + 1} (%)</span>
                    <HmiStepper
                      value={val}
                      min={0}
                      max={99}
                      onChange={(next) =>
                        setFeeder((p) => ({
                          ...p,
                          chutes: p.chutes.map((c, i) => (i === idx ? next : c)),
                        }))
                      }
                      label={`Máng rung ${idx + 1}`}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3">
                <span className="text-xs font-bold">Tổng cấp liệu Tầng 1 (%)</span>
                <HmiStepper
                  value={feeder.pass1Value}
                  min={0}
                  max={99}
                  onChange={(v) => setFeeder((p) => ({ ...p, pass1Value: v }))}
                  label="Tổng cấp liệu Tầng 1"
                />
              </div>
            )}
          </div>
        ) : null}

        {/* 6. DUST CLEAN */}
        {route === "dust_clean" ? (
          <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Chu kỳ thổi (giây)</span>
                <HmiStepper
                  value={dustClean.blowCycleSec}
                  min={5}
                  max={60}
                  onChange={(v) => setDustClean((p) => ({ ...p, blowCycleSec: v }))}
                  label="Chu kỳ thổi"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Thời gian cách (phút)</span>
                <HmiStepper
                  value={dustClean.intervalMin}
                  min={1}
                  max={120}
                  onChange={(v) => setDustClean((p) => ({ ...p, intervalMin: v }))}
                  label="Thời gian cách"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(["timer", "smart"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDustClean((p) => ({ ...p, mode: m }))}
                  className={`min-h-[42px] rounded-lg px-4 text-xs font-bold ${
                    dustClean.mode === m ? "bg-[#0056B3] text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {m === "timer" ? "Hẹn giờ (Timer)" : "Thông minh (Smart)"}
                </button>
              ))}
              <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={dustClean.oneWayOnly}
                  onChange={(e) => setDustClean((p) => ({ ...p, oneWayOnly: e.target.checked }))}
                />
                Lau 1 lần (1 chiều)
              </label>
              <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={dustClean.cleanEjectOn}
                  onChange={(e) => setDustClean((p) => ({ ...p, cleanEjectOn: e.target.checked }))}
                />
                Lau Eject On
              </label>
              <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={dustClean.clearFeedData}
                  onChange={(e) =>
                    setDustClean((p) => ({ ...p, clearFeedData: e.target.checked }))
                  }
                />
                Xóa nguồn cấp dữ liệu
              </label>
            </div>

            <button
              type="button"
              onClick={handleTriggerDustBlow}
              className="min-h-[48px] w-full rounded-xl bg-[#0056B3] px-4 text-sm font-extrabold text-white active:scale-[0.99]"
            >
              Kích thổi bụi &amp; lau kính ngay
            </button>
          </div>
        ) : null}

        {/* 7. VALVE TEST (1..64) */}
        {route === "valve_test" ? (
          <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Máng (1–5)</span>
                <HmiStepper
                  value={valveChute}
                  min={1}
                  max={5}
                  onChange={setValveChute}
                  label="Máng kiểm tra van"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Số van (1–64)</span>
                <HmiStepper
                  value={valveNumber}
                  min={1}
                  max={64}
                  onChange={setValveNumber}
                  label="Số van"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setValveModeSingle(true);
                  setValveModeFast(false);
                  setValveModeSignal(false);
                }}
                className={`min-h-[42px] rounded-lg px-3.5 text-xs font-bold ${
                  valveModeSingle ? "bg-[#0056B3] text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                Bắn đơn (Single)
              </button>
              <button
                type="button"
                onClick={() => {
                  setValveModeSingle(false);
                  setValveModeFast(true);
                  setValveModeSignal(false);
                }}
                className={`min-h-[42px] rounded-lg px-3.5 text-xs font-bold ${
                  valveModeFast ? "bg-[#0056B3] text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                Quét nhanh (1→64)
              </button>
              <button
                type="button"
                onClick={() => {
                  setValveModeSingle(false);
                  setValveModeFast(false);
                  setValveModeSignal(true);
                }}
                className={`min-h-[42px] rounded-lg px-3.5 text-xs font-bold ${
                  valveModeSignal ? "bg-[#0056B3] text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                Phát tín hiệu liên tục
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleStartValveTest}
                className="min-h-[48px] rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white active:scale-[0.98]"
              >
                {isValveRunning ? "Đang kích van…" : "Bắt đầu kiểm tra"}
              </button>
              <button
                type="button"
                onClick={handleStopValveTest}
                className="min-h-[48px] rounded-xl bg-red-600 px-4 text-sm font-extrabold text-white active:scale-[0.98]"
              >
                Dừng kiểm tra
              </button>
            </div>
          </div>
        ) : null}

        {/* 8. VALVE DELAY & CONTAGION */}
        {route === "valve_delay" ? (
          <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Trì hoãn 1 (ms)</span>
                <HmiStepper
                  value={valveDelay.delayMs}
                  min={0}
                  max={20}
                  step={0.1}
                  onChange={(v) => setValveDelay((p) => ({ ...p, delayMs: v }))}
                  label="Trì hoãn 1"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Trì hoãn 2 (ms)</span>
                <HmiStepper
                  value={valveDelay.delay2Ms}
                  min={0}
                  max={20}
                  step={0.1}
                  onChange={(v) => setValveDelay((p) => ({ ...p, delay2Ms: v }))}
                  label="Trì hoãn 2"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Thời gian thổi (ms)</span>
                <HmiStepper
                  value={valveDelay.blowTimeMs}
                  min={0.1}
                  max={5}
                  step={0.1}
                  onChange={(v) => setValveDelay((p) => ({ ...p, blowTimeMs: v }))}
                  label="Thời gian thổi"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Lây nhiễm (0–16)</span>
                <HmiStepper
                  value={valveDelay.contagion}
                  min={0}
                  max={16}
                  onChange={(v) => setValveDelay((p) => ({ ...p, contagion: v }))}
                  label="Lây nhiễm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={valveDelay.heavyMode}
                  onChange={(e) => setValveDelay((p) => ({ ...p, heavyMode: e.target.checked }))}
                />
                Chế độ hạt nặng (Heavy)
              </label>
              <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={valveDelay.shapeSelect}
                  onChange={(e) => setValveDelay((p) => ({ ...p, shapeSelect: e.target.checked }))}
                />
                Phân loại hình dạng (Shape)
              </label>
            </div>
          </div>
        ) : null}

        {/* 9. RECIPES */}
        {route === "recipes" ? (
          <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newRecipeName}
                onChange={(e) => setNewRecipeName(e.target.value)}
                placeholder="Tên cấu hình mới (VD: W320 TACH LUA)"
                className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-3 text-xs font-semibold"
              />
              <label className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={sameModelChecked}
                  onChange={(e) => setSameModelChecked(e.target.checked)}
                />
                Cùng model AI
              </label>
              <button
                type="button"
                onClick={handleSaveNewRecipe}
                className="min-h-[44px] rounded-lg bg-[#0056B3] px-4 text-xs font-extrabold text-white active:scale-[0.98]"
              >
                Lưu cấu hình
              </button>
            </div>

            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {recipes.map((r) => {
                const selected = selectedRecipeId === r.id;
                return (
                  <div
                    key={r.id}
                    className={`flex flex-wrap items-center justify-between gap-2 p-2.5 ${
                      selected ? "bg-sky-50" : "bg-white"
                    }`}
                  >
                    <div>
                      <div className="text-xs font-extrabold text-[#0B3B75]">{r.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{r.savedAt}</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleLoadRecipe(r)}
                        className="min-h-[38px] rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white"
                      >
                        Nạp
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRecipe(r.id)}
                        className="min-h-[38px] rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* 10. CALIBRATION */}
        {route === "calibration" ? (
          <div className="space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Sóng đỏ (64–192)</span>
                <HmiStepper
                  value={calibration.redWave}
                  min={0}
                  max={255}
                  step={4}
                  onChange={(v) => setCalibration((p) => ({ ...p, redWave: v }))}
                  label="Sóng đỏ"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Gain Đỏ / Lục / Lam</span>
                <div className="flex gap-1 font-mono text-xs font-bold">
                  <span className="rounded bg-red-100 px-2 py-1 text-red-700">R:{calibration.redGain}</span>
                  <span className="rounded bg-emerald-100 px-2 py-1 text-emerald-700">G:{calibration.greenGain}</span>
                  <span className="rounded bg-blue-100 px-2 py-1 text-blue-700">B:{calibration.blueGain}</span>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Pixel Đầu (25–35)</span>
                <HmiStepper
                  value={calibration.pixelStart}
                  min={0}
                  max={100}
                  onChange={(v) => setCalibration((p) => ({ ...p, pixelStart: v }))}
                  label="Pixel Đầu"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Pixel Cuối (989–999)</span>
                <HmiStepper
                  value={calibration.pixelEnd}
                  min={900}
                  max={2048}
                  onChange={(v) => setCalibration((p) => ({ ...p, pixelEnd: v }))}
                  label="Pixel Cuối"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Eject Start (1–64)</span>
                <HmiStepper
                  value={calibration.ejectStart}
                  min={1}
                  max={64}
                  onChange={(v) => setCalibration((p) => ({ ...p, ejectStart: v }))}
                  label="Eject Start"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                <span className="text-xs font-bold">Eject End (1–64)</span>
                <HmiStepper
                  value={calibration.ejectEnd}
                  min={1}
                  max={64}
                  onChange={(v) => setCalibration((p) => ({ ...p, ejectEnd: v }))}
                  label="Eject End"
                />
              </div>
            </div>

            {calErrors.length > 0 ? (
              <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800 space-y-1">
                {calErrors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                ✓ Biên Pixel ({calibration.pixelStart} + {calibration.pixelEnd} ={" "}
                {calibration.pixelStart + calibration.pixelEnd}) &amp; Sóng đỏ ({calibration.redWave}) đạt chuẩn AMD.
              </div>
            )}

            <button
              type="button"
              onClick={handleVerifyCalibration}
              className="min-h-[48px] w-full rounded-xl bg-[#0056B3] px-4 text-sm font-extrabold text-white active:scale-[0.99]"
            >
              Kiểm tra &amp; Xác thực hiệu chuẩn
            </button>
          </div>
        ) : null}
      </div>

      {/* =================================================================== */}
      {/* BOTTOM CONTROL BAR — HỎI AI KỸ SƯ TỪ TRẠNG THÁI HMI THỰC TẾ         */}
      {/* =================================================================== */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CBD5E1] bg-[#0B3B75] px-3 py-2 text-white">
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              isMachineRunning ? "bg-emerald-400" : "bg-amber-400"
            }`}
          />
          <span className="font-semibold">
            {isMachineRunning ? "Đang vận hành" : "Tạm dừng"} · Cam: {selectedCameraLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={handleAskAi}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#38BDF8] px-4 text-xs font-extrabold text-[#06284F] shadow-sm transition hover:bg-[#7DD3FC] active:scale-[0.98]"
        >
          <span>Hỏi AI Kỹ sư về cấu hình này →</span>
        </button>
      </footer>
    </div>
  );
}

export default AmdHmiSimulator;
