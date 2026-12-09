export type SorterModelId =
  | "AMD_RC5"
  | "AMD_NY3E"
  | "AMD_BS1200"
  | "AMD_BF1200"
  | "AMD_PLQL5"
  | "AMD_LM2";

export type MachineArchitecture = "chute" | "belt" | "dual_stage";

export type CommodityId =
  | "cashew_white"
  | "coffee_fresh"
  | "rice_white"
  | "cashew_premium"
  | "cashew_testa"
  | "plastic_recycled"
  | "cashew_afi"
  | "cashew_raw";

export type AiChannelCode =
  | "DEN_TO"
  | "VO_LUA"
  | "LUA_NHO"
  | "WS_LP"
  | "DAU"
  | "TEO"
  | "SK"
  | "VANG_DAM"
  | "VANG_NHAT"
  | "DO_MAT"
  | "NAM_TIM";

export type HmiScreenId =
  | "home"
  | "sensitivity"
  | "feeder"
  | "ejector"
  | "valve_test"
  | "dust_clean"
  | "optical"
  | "config";

export type CameraPresetId = "overview" | "optical" | "ejector" | "chute_out";

export type CameraBankId = "main_front" | "main_rear" | "sub_front" | "sub_rear";

export type ValveTestMode = "single" | "sweep" | "signal";

export type WiperMode = "one_way" | "two_way";

export type SlowMoRate = 1 | 0.25 | 0.1;

export type BatchQualityId = "clean" | "medium" | "poor";

export interface AiChannelConfig {
  code: AiChannelCode;
  label: string;
  desc: string;
  enabled: boolean;
  sensitivity: number; // 0..100
  colorHex: number;
}

export interface CommodityProfile {
  id: CommodityId;
  name: string;
  recipeCode: string;
  goodColorHex: number;
  goodVariationHex: number;
  defectPalette: Record<AiChannelCode, number>;
  kernelScale: [number, number, number];
  isCurvedCashew: boolean;
}

export interface SorterMachinePreset {
  id: SorterModelId;
  code: string;
  shortName: string;
  subtitle: string;
  architecture: MachineArchitecture;
  chuteCount: number;
  valveCount: number;
  cameraSpec: string;
  capacityRange: [number, number]; // min..max t/h
  capacityLabel: string;
  compressorHp?: number;
  defaultCommodity: CommodityId;
  supportedCommodities: CommodityId[];
  defaultRecipe: string;
  hmiPlatformLabel: string;
  defaultDelayMs: number;
  defaultBlowTimeMs: number;
  defaultPixelStart: number;
  defaultPixelEnd: number;
  isBfSplitEdge: boolean;
  hasHsvControl: boolean;
  hasBeltInverter: boolean;
  isDualStage: boolean;
  defaultHeavyMode: boolean;
  defaultSizeThreshold: number;
  ledAccentHex: number;
}

export interface HmiState {
  modelId: SorterModelId;
  commodityId: CommodityId;
  recipeName: string;
  activeScreen: HmiScreenId;
  running: boolean;
  feederOn: boolean;
  ejectorOn: boolean;
  reverseMode: boolean;
  cameraBank: CameraBankId;
  channels: AiChannelConfig[];
  hsvHueShift: number; // -30..30 (NY3-E)
  hsvSaturation: number; // 0..100
  chuteVibrations: number[]; // per-chute 0..100
  beltFrequencyHz: number; // 25..65 Hz (BS / BF)
  delayMs: number; // 0.8..4.0 ms (ideal 2.2)
  blowTimeMs: number; // 0.8..4.5 ms
  contamination: number; // 0..16
  heavyMode: boolean;
  sizeThreshold: number; // 1..32 (16 for BS)
  valveTestChute: number; // 1..N
  valveTestNumber: number; // 1..64
  valveTestMode: ValveTestMode;
  valveTestActive: boolean;
  wiperMode: WiperMode;
  wiperIntervalMin: number;
  dustCleanTriggerId: number;
  redWaveLevel: number; // 64..192
  pixelStart: number; // 25..35 or 512
  pixelEnd: number; // 989..999 or 513
}

export interface SorterKpiCounters {
  goodToGood: number;
  defectToGood: number;
  goodToReject: number;
  defectToReject: number;
  stage2RecoveredGood: number;
}

export interface SorterKpiSnapshot {
  purityPct: number;
  carryoverPct: number;
  defectRemovalPct: number;
  fireRateHz: number;
  pressureMpa: number;
  glassDustPct: number;
  throughputTph: number;
  totalProcessed: number;
}

export interface DetectionEvaluation {
  matchedDefect: boolean;
  shouldFire: boolean;
  falsePositiveGood: boolean;
}

export interface AirJetTimingEvaluation {
  willHit: boolean;
  timingStatus: "early" | "optimal" | "late";
  verticalOffset: number; // + above kernel, - below kernel
  impulseStrength: number;
  adjacentCarryoverProb: number;
}
