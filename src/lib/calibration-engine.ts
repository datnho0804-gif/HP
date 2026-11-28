/**
 * CALIBRATION ENGINE — hỗ trợ 2 hệ HMI: "windows" (RC/BS/BF đời cũ) ↔ "linux" (AMD NY3 đời mới).
 *
 * Toàn bộ hàm là thuần (pure) để Track B dùng trực tiếp với `useReducer`:
 *   const [state, dispatch] = useReducer(wizardReducer, createWizard("windows", { modelCode: "RC6" }));
 *   dispatch({ type: "COMMAND", text: "xuất luôn" });  // Windows: bỏ qua Bước 1
 *
 * Nhãn hiển thị lấy nguyên văn từ `HMI_PROFILES` (src/data/hmi-profiles.ts).
 */
import {
  HMI_PROFILES,
  getValveCount,
  inferHmiSystem,
  isBsBfCode,
  normalizeModelCode,
} from "@/data";
import type {
  CalibrationValue,
  CalibrationValues,
  HmiControl,
  HmiProfile,
  HmiSystem,
  Recipe,
  ValidationIssue,
  VisionReading,
  WizardAction,
  WizardContext,
  WizardState,
} from "@/types/contracts";
import { normalizeVi } from "./text";

export { inferHmiSystem };

// ============================================================================
// Profile & control lookup
// ============================================================================

export function getHmiProfile(system: HmiSystem): HmiProfile {
  return HMI_PROFILES[system];
}

/** Duyệt phẳng toàn bộ control (kể cả menu con), giữ thứ tự hiển thị. */
export function flattenControls(profile: HmiProfile): HmiControl[] {
  const out: HmiControl[] = [];
  const walk = (list: HmiControl[]) => {
    for (const c of list) {
      out.push(c);
      if (c.children) walk(c.children);
    }
  };
  walk(profile.controls);
  return out;
}

export function findControl(system: HmiSystem, controlId: string): HmiControl | null {
  return flattenControls(getHmiProfile(system)).find((c) => c.id === controlId) ?? null;
}

/** Đường dẫn nhãn menu từ gốc tới control, vd ["Súng hơi", "Lây nhiễm"]. */
export function getControlPath(system: HmiSystem, controlId: string): string[] {
  const search = (list: HmiControl[], trail: string[]): string[] | null => {
    for (const c of list) {
      const next = [...trail, c.label];
      if (c.id === controlId) return next;
      if (c.children) {
        const found = search(c.children, next);
        if (found) return found;
      }
    }
    return null;
  };
  return search(getHmiProfile(system).controls, []) ?? [];
}

/** Giá trị mặc định đã xác nhận (vd. Kích cỡ: 16, Chu kỳ thổi: 15 s, Thời gian cách: 8 phút). */
export function getDefaultValues(system: HmiSystem): CalibrationValues {
  const values: CalibrationValues = {};
  for (const c of flattenControls(getHmiProfile(system))) {
    if (c.default !== undefined) values[c.id] = c.default;
  }
  return values;
}

// ============================================================================
// Validation
// ============================================================================

export interface ValidationContext {
  modelCode?: string | null;
  valveCount?: number | null;
}

/** Linux "Kiểm tra nhanh" mặc định 1→192 (NY3) khi danh mục không có số van. */
export const DEFAULT_LINUX_VALVE_COUNT = 192;
export const WINDOWS_MEMORY_SLOTS = 40;

function validateControlValue(control: HmiControl, value: CalibrationValue): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const name = `"${control.label}"`;

  switch (control.kind) {
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        issues.push({ level: "error", controlId: control.id, message: `${name} phải là số.` });
        break;
      }
      if (control.integer && !Number.isInteger(value)) {
        issues.push({ level: "error", controlId: control.id, message: `${name} phải là số nguyên.` });
      }
      if (control.range && (value < control.range.min || value > control.range.max)) {
        issues.push({
          level: control.rangeLevel ?? "warning",
          controlId: control.id,
          message: `${name} = ${value} nằm ngoài dải ${control.range.min}–${control.range.max}.`,
        });
      }
      break;
    }
    case "enum": {
      const opts = control.options ?? [];
      if (typeof value !== "string") {
        issues.push({ level: "error", controlId: control.id, message: `${name} phải là một lựa chọn.` });
      } else if (opts.length > 0 && !opts.some((o) => o.value === value)) {
        issues.push({
          level: "error",
          controlId: control.id,
          message: `${name}: "${value}" không thuộc [${opts.map((o) => o.label).join(", ")}].`,
        });
      }
      break;
    }
    case "toggle": {
      if (typeof value !== "boolean") {
        issues.push({ level: "error", controlId: control.id, message: `${name} phải là bật/tắt.` });
      }
      break;
    }
    case "text":
    case "list": {
      if (typeof value !== "string" || value.trim() === "") {
        issues.push({ level: "error", controlId: control.id, message: `${name} không được để trống.` });
      }
      break;
    }
    default:
      break;
  }
  return issues;
}

/**
 * Kiểm tra bộ giá trị theo hệ HMI. Quy tắc đặc thù:
 *  - Windows "Canh biên": RC/BS 25–35 / 989–999; máy BF tham chiếu 512/513 (cảnh báo mức info).
 *  - Linux "Lây nhiễm" 0–16 (error).
 *  - Key không thuộc hệ HMI → warning (phát hiện nhầm Windows ↔ Linux).
 */
export function validateValues(
  system: HmiSystem,
  values: CalibrationValues,
  ctx: ValidationContext = {},
): ValidationIssue[] {
  const profile = getHmiProfile(system);
  const controls = new Map(flattenControls(profile).map((c) => [c.id, c]));
  const issues: ValidationIssue[] = [];
  const isBf = ctx.modelCode ? /^BF/.test(normalizeModelCode(ctx.modelCode)) : false;

  for (const [id, value] of Object.entries(values)) {
    const control = controls.get(id);
    if (!control) {
      const other: HmiSystem = system === "windows" ? "linux" : "windows";
      const inOther = findControl(other, id);
      issues.push({
        level: "warning",
        controlId: id,
        message: inOther
          ? `"${inOther.label}" thuộc HMI ${other}, không có trên HMI ${system}.`
          : `Thông số "${id}" không có trên HMI ${system}.`,
      });
      continue;
    }

    if (system === "windows" && isBf && (id === "canh-bien-dau" || id === "canh-bien-cuoi")) {
      // BF: bỏ dải RC/BS, so với tham chiếu 512/513.
      const ref = id === "canh-bien-dau" ? 512 : 513;
      const base = validateControlValue({ ...control, range: undefined }, value);
      issues.push(...base);
      if (base.length === 0 && value !== ref) {
        issues.push({
          level: "info",
          controlId: id,
          message: `"${control.label}" = ${String(value)} — tham chiếu máy BF là ${ref} (512/513).`,
        });
      }
      continue;
    }

    issues.push(...validateControlValue(control, value));
  }

  if (system === "windows") {
    const dau = values["canh-bien-dau"];
    const cuoi = values["canh-bien-cuoi"];
    if (typeof dau === "number" && typeof cuoi === "number" && dau >= cuoi) {
      issues.push({
        level: "error",
        controlId: "canh-bien-cuoi",
        message: `"Canh biên": giá trị đầu (${dau}) phải nhỏ hơn giá trị cuối (${cuoi}).`,
      });
    }
  }

  if (ctx.modelCode) {
    const inferred = inferHmiSystem(ctx.modelCode);
    if (inferred && inferred !== system) {
      issues.push({
        level: "warning",
        message: `Mã máy ${ctx.modelCode} thuộc HMI ${inferred}, đang hiệu chỉnh theo HMI ${system}.`,
      });
    }
  }

  return issues;
}

export function hasBlockingIssues(issues: ValidationIssue[]): boolean {
  return issues.some((i) => i.level === "error");
}

// ============================================================================
// Linux helpers: Điểm, bắn ngược, súng hơi, ĐK từ xa
// ============================================================================

/** Mốc "Điểm" gần nhất: 100 ≈ hạt tiêu, 240 ≈ hạt điều. */
export function describePoint(diem: number): { nearest: number; label: string; delta: number } {
  const refs = findControl("linux", "diem")?.references ?? [];
  let best = { nearest: Number.NaN, label: "", delta: Number.POSITIVE_INFINITY };
  for (const r of refs) {
    if (typeof r.value !== "number") continue;
    const delta = Math.abs(diem - r.value);
    if (delta < best.delta) best = { nearest: r.value, label: r.label, delta };
  }
  return best;
}

/** Linux: chế độ "Sáng" = bắn ngược. */
export function isReverseEject(values: CalibrationValues): boolean {
  return values["toi-sang"] === "sang";
}

export function resolveValveCount(ctx: ValidationContext): number {
  return ctx.valveCount ?? getValveCount(ctx.modelCode) ?? DEFAULT_LINUX_VALVE_COUNT;
}

/** "Kiểm tra van khí đơn": số van hợp lệ 1…N. */
export function validateValveNumber(valve: number, valveCount = DEFAULT_LINUX_VALVE_COUNT): ValidationIssue | null {
  if (!Number.isInteger(valve) || valve < 1 || valve > valveCount) {
    return { level: "error", controlId: "kiem-tra-van-khi-don", message: `Số van phải là số nguyên 1–${valveCount}.` };
  }
  return null;
}

/** "Kiểm tra nhanh": danh sách van chạy lần lượt (mặc định 1 → 192). */
export function quickTestSequence(valveCount = DEFAULT_LINUX_VALVE_COUNT, from = 1, to = valveCount): number[] {
  const start = Math.max(1, Math.floor(from));
  const end = Math.min(valveCount, Math.floor(to));
  const out: number[] = [];
  for (let v = start; v <= end; v++) out.push(v);
  return out;
}

export function getLanRemoteDefaults(): { ip: string; password: string; menuLabel: string } {
  const remote = HMI_PROFILES.linux.remote;
  if (remote.kind !== "lan") throw new Error("Profile Linux phải dùng ĐK từ xa (LAN).");
  return { ip: remote.defaultIp, password: remote.defaultPassword, menuLabel: remote.menuLabel };
}

// ============================================================================
// Windows helpers: Htrợ từ xa (VNC) & Cđ bộ nhớ
// ============================================================================

/** Lấy 4 số cuối từ mã "Htrợ từ xa" (chấp nhận khoảng trắng, gạch). */
export function extractVncCode(raw: string): { code: string | null; issue: ValidationIssue | null } {
  const remote = HMI_PROFILES.windows.remote;
  const digits = remote.kind === "vnc" ? remote.codeDigits : 4;
  const onlyDigits = raw.replace(/\D/g, "");
  if (onlyDigits.length < digits) {
    return {
      code: null,
      issue: { level: "error", controlId: "htro-tu-xa", message: `Cần tối thiểu ${digits} chữ số từ mã "Htrợ từ xa".` },
    };
  }
  return { code: onlyDigits.slice(-digits), issue: null };
}

/** Bản đồ 40 ô "Cđ bộ nhớ": index 0 ↔ ô 1. Chỉ lấy recipe Windows (của 1 passport nếu truyền). */
export function buildWindowsMemoryMap(recipes: Recipe[], passportId?: string | null): (Recipe | null)[] {
  const map: (Recipe | null)[] = Array.from({ length: WINDOWS_MEMORY_SLOTS }, () => null);
  for (const r of recipes) {
    if (r.hmiSystem !== "windows" || r.slot == null) continue;
    if (passportId !== undefined && r.passportId !== passportId) continue;
    if (r.slot >= 1 && r.slot <= WINDOWS_MEMORY_SLOTS) {
      const current = map[r.slot - 1];
      if (!current || current.updatedAt < r.updatedAt) map[r.slot - 1] = r;
    }
  }
  return map;
}

export function findFreeMemorySlot(recipes: Recipe[], passportId?: string | null): number | null {
  const idx = buildWindowsMemoryMap(recipes, passportId).findIndex((r) => r === null);
  return idx === -1 ? null : idx + 1;
}

/** Danh sách tên "Cấu hình" Linux (Add Model) đã sắp xếp. */
export function linuxModelNames(recipes: Recipe[], passportId?: string | null): string[] {
  return recipes
    .filter((r) => r.hmiSystem === "linux" && (passportId === undefined || r.passportId === passportId))
    .map((r) => r.name)
    .sort((a, b) => a.localeCompare(b, "vi"));
}

/** Kiểm tra recipe trước khi lưu: ô 1–40 (Windows) / tên duy nhất (Linux) trong cùng passport. */
export function validateRecipe(recipe: Recipe, others: Recipe[], ctx: ValidationContext = {}): ValidationIssue[] {
  const issues = validateValues(recipe.hmiSystem, recipe.values, ctx);
  const siblings = others.filter((o) => o.id !== recipe.id && o.passportId === recipe.passportId && o.hmiSystem === recipe.hmiSystem);

  if (recipe.hmiSystem === "windows") {
    if (recipe.slot == null || !Number.isInteger(recipe.slot) || recipe.slot < 1 || recipe.slot > WINDOWS_MEMORY_SLOTS) {
      issues.push({ level: "error", field: "slot", message: `"Cđ bộ nhớ" phải là ô 1–${WINDOWS_MEMORY_SLOTS}.` });
    } else if (siblings.some((s) => s.slot === recipe.slot)) {
      issues.push({ level: "warning", field: "slot", message: `Ô nhớ ${recipe.slot} đã có công thức — lưu sẽ ghi đè.` });
    }
  } else {
    const name = recipe.name.trim();
    if (!name) {
      issues.push({ level: "error", field: "name", message: 'Tên "Cấu hình" (Add Model) không được để trống.' });
    } else if (siblings.some((s) => normalizeVi(s.name) === normalizeVi(name))) {
      issues.push({ level: "warning", field: "name", message: `Tên cấu hình "${name}" đã tồn tại.` });
    }
    if (recipe.slot != null) {
      issues.push({ level: "warning", field: "slot", message: "HMI Linux không dùng ô nhớ số — bỏ qua slot." });
    }
  }
  return issues;
}

// ============================================================================
// Wizard (reducer thuần)
// ============================================================================

export function createWizard(
  system: HmiSystem,
  ctx: { modelCode?: string | null; valveCount?: number | null; values?: CalibrationValues } = {},
): WizardState {
  const profile = getHmiProfile(system);
  const context: WizardContext = {
    modelCode: ctx.modelCode ?? null,
    valveCount: ctx.valveCount ?? (system === "linux" ? resolveValveCount(ctx) : null),
  };
  const values = { ...getDefaultValues(system), ...(ctx.values ?? {}) };
  return {
    system,
    context,
    currentStep: 1,
    totalSteps: profile.wizard.steps.length,
    completedSteps: [],
    skippedSteps: [],
    values,
    issues: validateValues(system, values, context),
    finished: false,
    log: ["START"],
  };
}

/** Tạo wizard theo mã máy (tự suy hệ HMI). Trả null nếu chưa xác định được hệ HMI. */
export function createWizardForModel(modelCode: string, values?: CalibrationValues): WizardState | null {
  const system = inferHmiSystem(modelCode);
  return system ? createWizard(system, { modelCode, values }) : null;
}

export function getStepControls(state: WizardState, step = state.currentStep): HmiControl[] {
  const def = getHmiProfile(state.system).wizard.steps.find((s) => s.index === step);
  if (!def) return [];
  return def.controlIds
    .map((id) => findControl(state.system, id))
    .filter((c): c is HmiControl => c !== null);
}

export function stepIssues(state: WizardState, step = state.currentStep): ValidationIssue[] {
  const ids = new Set(getStepControls(state, step).map((c) => c.id));
  return state.issues.filter((i) => !i.controlId || ids.has(i.controlId));
}

/** Nhận diện lệnh nói/gõ tự do (không dấu, không phân biệt hoa thường). */
export function parseWizardCommand(system: HmiSystem, text: string): WizardAction | null {
  const t = normalizeVi(text);
  if (!t) return null;
  for (const cmd of getHmiProfile(system).wizard.skipCommands) {
    if (t === normalizeVi(cmd.phrase) || t.includes(normalizeVi(cmd.phrase))) return { type: "XUAT_LUON" };
  }
  if (/^(tiep|tiep tuc|next|buoc tiep)$/.test(t)) return { type: "NEXT" };
  if (/^(quay lai|lui|back|tro lai)$/.test(t)) return { type: "BACK" };
  if (/^(xong|hoan tat|ket thuc|finish|luu)$/.test(t)) return { type: "FINISH" };
  if (/^(lam lai|reset|bat dau lai)$/.test(t)) return { type: "RESET" };
  const goto = /^(?:buoc|step)\s*(\d+)$/.exec(t);
  if (goto?.[1]) return { type: "GOTO", step: Number(goto[1]) };
  return null;
}

function revalidate(state: WizardState, values: CalibrationValues): WizardState {
  return { ...state, values, issues: validateValues(state.system, values, state.context) };
}

function addUnique(list: number[], n: number): number[] {
  return list.includes(n) ? list : [...list, n].sort((a, b) => a - b);
}

export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  const log = [...state.log, action.type];
  switch (action.type) {
    case "SET_VALUE": {
      const next = revalidate(state, { ...state.values, [action.controlId]: action.value });
      return { ...next, finished: false, log };
    }
    case "UNSET_VALUE": {
      const values = { ...state.values };
      delete values[action.controlId];
      return { ...revalidate(state, values), finished: false, log };
    }
    case "NEXT": {
      if (state.currentStep >= state.totalSteps) return { ...state, log };
      return {
        ...state,
        completedSteps: addUnique(state.completedSteps, state.currentStep),
        currentStep: state.currentStep + 1,
        log,
      };
    }
    case "BACK":
      return { ...state, currentStep: Math.max(1, state.currentStep - 1), finished: false, log };
    case "GOTO": {
      const step = Math.min(Math.max(1, Math.floor(action.step)), state.totalSteps);
      return { ...state, currentStep: step, finished: false, log };
    }
    case "XUAT_LUON": {
      const cmd = getHmiProfile(state.system).wizard.skipCommands.find((c) => c.fromStep === state.currentStep)
        ?? getHmiProfile(state.system).wizard.skipCommands[0];
      if (!cmd) {
        return {
          ...state,
          issues: [
            ...state.issues.filter((i) => i.field !== "command"),
            { level: "info", field: "command", message: `HMI ${state.system} không có lệnh "xuất luôn".` },
          ],
          log,
        };
      }
      const skipped: number[] = [];
      for (let s = cmd.fromStep; s < cmd.toStep; s++) if (!state.completedSteps.includes(s)) skipped.push(s);
      return {
        ...state,
        currentStep: cmd.toStep,
        skippedSteps: skipped.reduce(addUnique, state.skippedSteps),
        finished: false,
        log,
      };
    }
    case "COMMAND": {
      const parsed = parseWizardCommand(state.system, action.text);
      if (!parsed || parsed.type === "COMMAND") {
        return {
          ...state,
          issues: [
            ...state.issues.filter((i) => i.field !== "command"),
            { level: "info", field: "command", message: `Không hiểu lệnh "${action.text}".` },
          ],
          log,
        };
      }
      const cleared = { ...state, issues: state.issues.filter((i) => i.field !== "command") };
      return wizardReducer(cleared, parsed);
    }
    case "FINISH": {
      const issues = validateValues(state.system, state.values, state.context);
      if (hasBlockingIssues(issues)) return { ...state, issues, finished: false, log };
      return {
        ...state,
        issues,
        completedSteps: state.skippedSteps.includes(state.currentStep)
          ? state.completedSteps
          : addUnique(state.completedSteps, state.currentStep),
        finished: true,
        log,
      };
    }
    case "RESET":
      return { ...createWizard(state.system, state.context), log: [...log] };
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}

// ============================================================================
// Tóm tắt & chuyển đổi
// ============================================================================

function formatValue(control: HmiControl, value: CalibrationValue): string {
  if (control.kind === "enum") {
    const opt = control.options?.find((o) => o.value === value);
    if (opt) return opt.note ? `${opt.label} (${opt.note})` : opt.label;
  }
  if (control.kind === "toggle") return value ? "Bật" : "Tắt";
  return control.unit ? `${String(value)} ${control.unit}` : String(value);
}

/** Văn bản tóm tắt theo đúng nhãn HMI — dùng cho ghi chú E-Form / Passport. */
export function summarizeCalibration(system: HmiSystem, values: CalibrationValues): string {
  const profile = getHmiProfile(system);
  const lines: string[] = [`[${profile.title}]`];
  for (const c of flattenControls(profile)) {
    const v = values[c.id];
    if (v === undefined) continue;
    lines.push(`- ${getControlPath(system, c.id).join(" › ")}: ${formatValue(c, v)}`);
  }
  if (system === "linux" && isReverseEject(values)) lines.push("- Lưu ý: chế độ Sáng = bắn ngược.");
  return lines.join("\n");
}

/** Chuyển kết quả wizard thành Recipe (chưa có id/timestamps). */
export function recipeFromWizard(
  state: WizardState,
  meta: { passportId: string | null; name?: string; product?: string; notes?: string },
): Omit<Recipe, "id" | "createdAt" | "updatedAt"> {
  const slotValue = state.values["cd-bo-nho"];
  const linuxName = state.values["cau-hinh"];
  return {
    passportId: meta.passportId,
    hmiSystem: state.system,
    slot: state.system === "windows" && typeof slotValue === "number" ? slotValue : null,
    name:
      meta.name?.trim() ||
      (state.system === "linux" && typeof linuxName === "string" ? linuxName.trim() : "") ||
      (typeof slotValue === "number" ? `Ô nhớ ${slotValue}` : "Chưa đặt tên"),
    product: meta.product,
    values: { ...state.values },
    notes: meta.notes,
  };
}

/** Ghép nhãn trên ảnh HMI (Vision) với control, kiểm dải số. */
export function matchReadingsToControls(
  system: HmiSystem,
  readings: VisionReading[],
  ctx: ValidationContext = {},
): { matched: { reading: VisionReading; control: HmiControl; value: CalibrationValue }[]; issues: ValidationIssue[] } {
  const controls = flattenControls(getHmiProfile(system));
  const byLabel = new Map(controls.map((c) => [normalizeVi(c.label), c]));
  const matched: { reading: VisionReading; control: HmiControl; value: CalibrationValue }[] = [];
  const values: CalibrationValues = {};

  for (const reading of readings) {
    const key = normalizeVi(reading.label.replace(/[:：]\s*$/, ""));
    const control =
      byLabel.get(key) ?? controls.find((c) => key.startsWith(normalizeVi(c.label)) && c.kind === "number");
    if (!control) continue;
    let value: CalibrationValue = reading.value;
    if (control.kind === "number") {
      const n = Number(reading.value.replace(",", ".").replace(/[^\d.-]/g, ""));
      if (!Number.isFinite(n)) continue;
      value = n;
    }
    matched.push({ reading, control, value });
    values[control.id] = value;
  }
  return { matched, issues: validateValues(system, values, ctx) };
}

/** BS/BF được hỗ trợ trên HMI Windows (dải mã BS300DY-FX … BF1200CJ-2FX). */
export function isWindowsBsBf(modelCode: string): boolean {
  return isBsBfCode(modelCode);
}

// ============================================================================
// Strict 2-Step AI/Rule Calibration Proposal & 5-Step HMI Guide
// ============================================================================

import type {
  CalibrationStep1Input,
  CalibrationStep1Proposal,
  CalibrationStep2Guide,
} from "@/types/contracts";

export function proposeStep1Calibration(input: CalibrationStep1Input): CalibrationStep1Proposal {
  const cleanedCode = input.modelCode.trim() ? normalizeModelCode(input.modelCode) : "RC6";
  const hmiSystem: HmiSystem = inferHmiSystem(cleanedCode) ?? "windows";

  const defectNorm = normalizeVi(input.rejectDefect);
  const keepNorm = normalizeVi(input.keepProduct);
  const isSizeTask =
    input.sortBySize ||
    defectNorm.includes("co") ||
    defectNorm.includes("kich thuoc") ||
    defectNorm.includes("be") ||
    defectNorm.includes("manh") ||
    defectNorm.includes("tam");

  const colorChannel: CalibrationStep1Proposal["colorChannel"] = isSizeTask
    ? "Xanh lam"
    : defectNorm.includes("vang") || defectNorm.includes("lua") || keepNorm.includes("trang")
      ? "Trắng"
      : "Đỏ + Xanh lục";

  const colorChannelReason = isSizeTask
    ? "BẮT BUỘC chọn kênh Xanh lam khi phân loại theo kích cỡ / hạt bể mảnh để tạo tương phản biên dạng cao nhất trên tấm nền."
    : colorChannel === "Trắng"
      ? "Chọn phổ Trắng tổng hợp để tách hạt điều nhân trắng sạch khỏi đốm vàng, xém lụa và chấm đen."
      : "Kết hợp Đỏ + Xanh lục tăng độ nhạy tách vỏ lụa sẫm và hạt sâu trên nhân sống.";

  const nuocBan =
    keepNorm.includes("song") || defectNorm.includes("vo")
      ? "Nước 1 — Tách thô nhân sống / vỏ lụa"
      : isSizeTask
        ? "Nước 2 — Tách tinh & phân cỡ hạt"
        : "Nước 1 chuẩn — Giữ nhân điều sạch, bắn tạp chất & hạt chấm";

  const suggestedModes =
    hmiSystem === "linux"
      ? ["Chính trước + Chính sau", "Tối (bắn hạt sẫm) / Sáng (bắn ngược khi tỷ lệ lỗi cao)", "Màu / Chọn hình"]
      : [
          "Chế độ bắn khác màu (Tối hơn nền)",
          isSizeTask ? "Kết hợp lọc hình dạng / Kích cỡ: 16" : "Phân tích thông minh đa điểm",
        ];

  return {
    modelCode: cleanedCode,
    hmiSystem,
    nuocBan,
    colorChannel,
    colorChannelReason,
    suggestedModes,
    bypassedStep1: input.xuatLuon,
    confirmQuestions: [
      {
        id: "q-ty-le-loi",
        question: "1. Tỷ lệ hạt phế đầu vào ước tính đang ở mức nào?",
        options: ["Dưới 8% (bắn thuận chuẩn)", "8% – 20% (giảm nhẹ tốc độ rung)", "Trên 25% (cân nhắc bắn ngược / 2 nước)"],
        defaultAnswer: "Dưới 8% (bắn thuận chuẩn)",
      },
      {
        id: "q-do-am-bui",
        question: "2. Tình trạng bụi lụa & độ khô bề mặt hạt điều?",
        options: ["Hạt khô sạch, ít bụi", "Nhiều bụi bột lụa (tăng chu kỳ lau kính / hút bụi)"],
        defaultAnswer: "Hạt khô sạch, ít bụi",
      },
      {
        id: "q-ap-khi",
        question: "3. Áp suất khí nén thực tế tại đồng hồ máy đã đạt 0,6–0,8 MPa chưa?",
        options: ["Đã đạt 0,6–0,8 MPa", "Đang hơi yếu (~0,45–0,55 MPa)"],
        defaultAnswer: "Đã đạt 0,6–0,8 MPa",
      },
    ],
  };
}

export function buildStep2HmiGuide(
  input: CalibrationStep1Input,
  proposal: CalibrationStep1Proposal,
  answers: Record<string, string> = {},
): CalibrationStep2Guide {
  const dusty = (answers["q-do-am-bui"] ?? "").includes("bụi");
  const lowAir = (answers["q-ap-khi"] ?? "").includes("yếu");

  if (proposal.hmiSystem === "linux") {
    return {
      modelCode: proposal.modelCode,
      hmiSystem: "linux",
      steps: [
        {
          stepNo: 1,
          buttonPath: ["Độ nhạy", "Chính trước/sau", "Tối / Sáng"],
          parameterSummary: `Chọn Chính trước/sau · Chế độ Tối · Kênh ưu tiên: ${proposal.colorChannel}`,
          detail: `Kiểm tra camera mặt sau (bo TDB64-02A DIP #8 = ON). Lưu ý nếu chuyển sang "Sáng" máy sẽ chạy Bắn ngược.`,
        },
        {
          stepNo: 2,
          buttonPath: ["Độ nhạy", "Kích thước: 16", "Điểm"],
          parameterSummary: "Kích thước: 16 · Điểm ≈ 240 (chuẩn hạt điều)",
          detail: `Giữ Kích thước: 16; đặt Điểm khởi đầu quanh 240 (100 ≈ hạt tiêu, 240 ≈ hạt điều) để tách "${input.rejectDefect || "hạt lỗi"}" khỏi "${input.keepProduct || "nhân điều tốt"}".`,
        },
        {
          stepNo: 3,
          buttonPath: ["Tốc độ", "Súng hơi", "Lây nhiễm"],
          parameterSummary: "Tốc độ: Theo số lần · Lây nhiễm: 0–16",
          detail: `Chạy "Kiểm tra nhanh" (1 → 192 van) xác nhận không nghẹt béc; chỉnh Thời gian trễ & TG thổi khớp tâm rơi hạt.`,
        },
        {
          stepNo: 4,
          buttonPath: ["Thổi bụi", "Chu kỳ thổi", "Thời gian cách"],
          parameterSummary: dusty ? "Chu kỳ thổi: 15 s · Thời gian cách: 5 phút · Lau Eject On" : "Chu kỳ thổi: 15 s · Thời gian cách: 8 phút",
          detail: dusty
            ? "Nguyên liệu nhiều bụi lụa: rút ngắn Thời gian cách và bật Lau Eject On để giữ sạch mặt kính."
            : "Giữ thông số chuẩn Hợp Phát: Chu kỳ thổi 15 s, Thời gian cách 8 phút.",
        },
        {
          stepNo: 5,
          buttonPath: ["Cấu hình", "Add Model", "Vận hành/Tắt"],
          parameterSummary: `Lưu tên Cấu hình "${input.keepProduct || "Dieu-W320"}"`,
          detail: `Bấm "Add Model" lưu công thức mới, sau đó bật "Vận hành/Tắt" chạy lấy mẫu 500 g kiểm chứng.`,
        },
      ],
      safetyNotes: [
        ...(lowAir ? ["Áp khí đang dưới 0,6 MPa — xả nước bình tích áp và kiểm tra lọc 1 µm trước khi chốt nghiệm thu!"] : []),
        "Luôn cân đối chứng mẫu Thành phẩm & Phế phẩm trong công cụ Tính mẫu trước khi bàn giao.",
      ],
    };
  }

  return {
    modelCode: proposal.modelCode,
    hmiSystem: "windows",
    steps: [
      {
        stepNo: 1,
        buttonPath: ["Cài đặt thông số", "Chế độ bắn", "Chế độ"],
        parameterSummary: `${proposal.nuocBan} · Kênh màu: ${proposal.colorChannel}`,
        detail: `${proposal.colorChannelReason} Mở menu Cài đặt thông số → Chế độ bắn → chọn đúng Chế độ phân loại cho "${input.keepProduct || "Nhân điều"}" / loại "${input.rejectDefect || "Phế phẩm"}".`,
      },
      {
        stepNo: 2,
        buttonPath: ["Cài đặt thông số", "Kích cỡ: 16", "C.kim", "Giới hạn độ sáng dưới: 10–20"],
        parameterSummary: "Kích cỡ: 16 · Giới hạn độ sáng dưới: 10–20 · Tinh chỉnh C.kim",
        detail:
          "Đặt chuẩn Kích cỡ: 16 và Giới hạn độ sáng dưới: 10–20 để khử nhiễu bóng rìa hạt; điều chỉnh C.kim vừa đủ bắt đốm lỗi mà không kéo hạt trắng tốt theo phế.",
      },
      {
        stepNo: 3,
        buttonPath: ["Phân tích thông minh", "Sóng nền", "Canh biên"],
        parameterSummary: isBsBfCode(proposal.modelCode) && /^BF/.test(proposal.modelCode)
          ? "Sóng nền: 64–192 · Canh biên BF: 512 / 513"
          : "Sóng nền: 64–192 · Canh biên RC/BS: 25–35 & 989–999",
        detail:
          "Cho nguyên liệu chảy thực tế qua máng và bấm Phân tích thông minh để khóa vùng màu hạt lỗi; kiểm tra Sóng nền nằm gọn trong 64–192.",
      },
      {
        stepNo: 4,
        buttonPath: ["Cài đặt thông số", "Độ trễ mới / Mở mới / Giữ mới"],
        parameterSummary: lowAir
          ? "Kiểm tra Độ trễ mới & tăng nhẹ Mở mới bù áp khí thấp"
          : "Tinh chỉnh Độ trễ mới / Mở mới / Giữ mới theo quỹ đạo hạt rơi",
        detail:
          "Quan sát khay phế: nếu bắn trễ vào đuôi hạt thì giảm Độ trễ mới; nếu phế kéo theo nhiều hạt tốt thì giảm nhẹ Mở mới / Giữ mới.",
      },
      {
        stepNo: 5,
        buttonPath: ["Cđ bộ nhớ"],
        parameterSummary: "Lưu vào ô nhớ trống (1–40) trong Cđ bộ nhớ",
        detail:
          "Chọn 1 ô trong 40 ô Cđ bộ nhớ để lưu cố định công thức, ghi lại số ô nhớ vào Passport máy & Biên bản Chạy thử.",
      },
    ],
    safetyNotes: [
      ...(proposal.bypassedStep1 ? ['Đang bật chế độ "Xuất luôn" — đã bỏ qua bước hỏi xác nhận, vào thẳng quy trình thao tác nút HMI.'] : []),
      ...(dusty ? ["Nguyên liệu nhiều bụi lụa: kiểm tra gạt lau kính & quạt hút bụi 5 HP / 10 HP trước khi khóa độ nhạy."] : []),
      ...(lowAir ? ["CẢNH BÁO: Áp khí dưới 0,6 MPa dễ làm hụt hơi khi bắn loạt — kiểm tra máy nén & lọc tinh 1 µm!"] : []),
    ],
  };
}

/**
 * Máy tính mật khẩu kỹ thuật nâng cao & 4 số cuối VNC ("Htrợ từ xa").
 * Ví dụ chuẩn: mã hiển thị "6010-0784-1291-0301"
 *  - 4 số cuối VNC: "0301"
 *  - Mật khẩu nâng cao (+0110 mod 10000): (0301 + 110) = "0411"
 */
export function computeVncAdvancedPassword(rawInput: string): {
  valid: boolean;
  rawLast4: string | null;
  advancedPassword: string | null;
  error?: string;
} {
  const digits = rawInput.replace(/\D/g, "");
  if (digits.length < 4) {
    return {
      valid: false,
      rawLast4: null,
      advancedPassword: null,
      error: "Nhập tối thiểu 4 chữ số cuối trên màn hình HMI (ví dụ: 6010-0784-1291-0301).",
    };
  }
  const rawLast4 = digits.slice(-4);
  const computed = (Number.parseInt(rawLast4, 10) + 110) % 10000;
  return {
    valid: true,
    rawLast4,
    advancedPassword: String(computed).padStart(4, "0"),
  };
}

