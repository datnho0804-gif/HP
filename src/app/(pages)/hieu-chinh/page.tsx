"use client";

import Link from "next/link";
import { Suspense, useEffect, useReducer, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { HMI_CODE_RANGE, MACHINES, PENDING, inferHmiSystem, normalizeModelCode } from "@/data";
import type { HmiControl, HmiSystem, Recipe } from "@/types/contracts";
import { IconZap } from "@/components/ui/NativeIcons";
import {
  DEFAULT_LINUX_VALVE_COUNT,
  createWizard,
  createWizardForModel,
  describePoint,
  getControlPath,
  getHmiProfile,
  getStepControls,
  hasBlockingIssues,
  isReverseEject,
  recipeFromWizard,
  resolveValveCount,
  stepIssues,
  summarizeCalibration,
  validateRecipe,
  wizardReducer,
} from "@/lib/calibration-engine";
import { getDb, newId, nowIso } from "@/lib/db";
import { HmiSystemBadge, StatusBadge, ValidationIssueList } from "@/components/ui/DataStatusPrimitives";
import { LinuxSideTools, WindowsSideTools } from "@/components/calibration/HmiSideTools";

function ControlField({
  system,
  control,
  value,
  onChange,
  onUnset,
}: {
  system: HmiSystem;
  control: HmiControl;
  value: number | string | boolean | undefined;
  onChange: (val: number | string | boolean) => void;
  onUnset: () => void;
}) {
  const path = getControlPath(system, control.id);
  const inputId = `ctrl-${system}-${control.id}`;

  const diemInfo =
    system === "linux" && control.id === "diem" && typeof value === "number" && Number.isFinite(value)
      ? describePoint(value)
      : null;

  return (
    <div className="hp-subpanel p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="block text-xs font-medium text-[var(--hp-muted)]">{path.join(" › ")}</span>
          <label htmlFor={inputId} className="text-base font-bold text-[var(--hp-ink)]">
            {control.label}
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {control.range ? (
            <span className="hp-num rounded border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2 py-0.5 text-xs font-semibold text-[var(--hp-ink-secondary)]">
              Dải: {control.range.min}–{control.range.max}
              {control.unit ? `\u00A0${control.unit}` : ""}
            </span>
          ) : null}
          <StatusBadge status={control.status} />
        </div>
      </div>

      {/* Render by HmiControlKind */}
      {control.kind === "number" ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              id={inputId}
              type="number"
              step={control.integer ? 1 : "any"}
              inputMode={control.integer ? "numeric" : "decimal"}
              value={typeof value === "number" ? String(value) : ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (raw === "") {
                  onUnset();
                  return;
                }
                const num = Number(raw);
                if (!Number.isNaN(num)) onChange(num);
              }}
              placeholder={control.default !== undefined ? `Chuẩn: ${String(control.default)}` : "Nhập giá trị số"}
              className="hp-input hp-mono flex-1 text-base font-semibold"
            />
            {control.unit ? (
              <span className="shrink-0 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-2.5 py-2.5 text-sm font-bold text-[var(--hp-ink-secondary)]">
                {control.unit}
              </span>
            ) : null}
            {value !== undefined ? (
              <button
                type="button"
                onClick={onUnset}
                className="hp-btn-ghost shrink-0 px-3 text-xs text-[var(--hp-muted)]"
              >
                Xoá
              </button>
            ) : null}
          </div>

          {/* Reference quick-set chips (e.g. BF 512/513 or Điểm 100/240) */}
          {control.references && control.references.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[var(--hp-muted)]">Mốc tham chiếu:</span>
              {control.references.map((ref) => (
                <button
                  key={`${control.id}-ref-${String(ref.value)}`}
                  type="button"
                  onClick={() => {
                    if (typeof ref.value === "number") onChange(ref.value);
                  }}
                  className="hp-chip hp-num !min-h-[44px] !px-3 text-xs border-[var(--hp-blue-border)] text-[var(--hp-blue)]"
                >
                  {String(ref.value)} ({ref.label})
                </button>
              ))}
            </div>
          ) : null}

          {diemInfo && Number.isFinite(diemInfo.nearest) ? (
            <p className="rounded-lg border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--hp-blue)] hp-num">
              Đối chiếu mốc Điểm: gần <strong>{diemInfo.nearest}</strong> ({diemInfo.label}), chênh lệch {diemInfo.delta}.
            </p>
          ) : null}
        </div>
      ) : null}

      {control.kind === "enum" ? (
        control.options && control.options.length > 0 ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {control.options.map((opt) => {
              const selected = value === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  id={`${inputId}-${opt.value}`}
                  onClick={() => onChange(opt.value)}
                  className={`hp-touch flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-base font-semibold transition-colors ${
                    selected
                      ? "border-transparent bg-[#0b4ea2] text-white"
                      : "border-[var(--hp-border-strong)] bg-[var(--hp-panel)] text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.note ? (
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-bold ${
                        selected
                          ? "bg-white/20 text-white"
                          : "bg-amber-500/15 text-amber-900 dark:text-amber-200"
                      }`}
                    >
                      {opt.note}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="rounded-lg border border-dashed border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-2 text-sm font-medium text-[var(--hp-ink-secondary)]">
              Danh sách tuỳ chọn trên máy: <strong className="text-[var(--hp-ink)]">{PENDING}</strong>
            </div>
            <input
              id={inputId}
              type="text"
              value={typeof value === "string" ? value : ""}
              onChange={(e) => {
                const v = e.target.value;
                if (!v.trim()) onUnset();
                else onChange(v);
              }}
              placeholder="Ghi chú chế độ đang chọn trên màn hình máy (không bắt buộc)"
              className="hp-input text-base"
            />
          </div>
        )
      ) : null}

      {control.kind === "toggle" ? (
        <div className="flex gap-2">
          <button
            type="button"
            id={`${inputId}-on`}
            onClick={() => onChange(true)}
            className={`hp-touch flex-1 rounded-xl border px-4 py-2 text-base font-bold transition-colors ${
              value === true
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-[var(--hp-border-strong)] bg-[var(--hp-panel)] text-[var(--hp-ink)] hover:border-emerald-500"
            }`}
          >
            Bật (ON)
          </button>
          <button
            type="button"
            id={`${inputId}-off`}
            onClick={() => onChange(false)}
            className={`hp-touch flex-1 rounded-xl border px-4 py-2 text-base font-bold transition-colors ${
              value === false
                ? "border-slate-700 bg-slate-700 text-white"
                : "border-[var(--hp-border-strong)] bg-[var(--hp-panel)] text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
            }`}
          >
            Tắt (OFF)
          </button>
        </div>
      ) : null}

      {control.kind === "text" || control.kind === "list" ? (
        <input
          id={inputId}
          type="text"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => {
            const v = e.target.value;
            if (!v.trim()) onUnset();
            else onChange(v);
          }}
          placeholder={
            control.kind === "list"
              ? "Nhập tên Cấu hình (Add Model), VD: Điều trắng W320"
              : "Nhập giá trị hiển thị trên màn hình"
          }
          className="hp-input text-base"
        />
      ) : null}

      {control.kind === "action" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3 py-2.5">
          <span className="text-sm font-medium text-[var(--hp-ink)]">
            Thao tác trực tiếp nút <strong>&ldquo;{control.label}&rdquo;</strong> trên màn hình HMI của máy.
          </span>
          <button
            type="button"
            id={`${inputId}-done`}
            onClick={() => onChange(value === true ? false : true)}
            className={`hp-touch rounded-xl border px-3 py-1.5 text-sm font-bold transition-colors ${
              value === true
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-[var(--hp-blue)] bg-[var(--hp-panel)] text-[var(--hp-blue)] hover:bg-[#0b4ea2] hover:text-white"
            }`}
          >
            {value === true ? "✓ Đã bấm trên HMI" : "Đánh dấu đã thực hiện"}
          </button>
        </div>
      ) : null}

      {control.note ? <p className="text-xs leading-relaxed text-[var(--hp-muted)]">{control.note}</p> : null}
    </div>
  );
}

function CalibrationWorkbench() {
  const searchParams = useSearchParams();
  const initialModelParam = searchParams.get("model")?.trim() ?? "";

  const [modelInput, setModelInput] = useState<string>(initialModelParam || "RC6");
  const [ambiguousModel, setAmbiguousModel] = useState<string | null>(() => {
    if (!initialModelParam) return null;
    return inferHmiSystem(initialModelParam) === null ? initialModelParam : null;
  });

  type LocalAction =
    | { type: "INIT"; nextState: ReturnType<typeof createWizard> }
    | Parameters<typeof wizardReducer>[1];

  const [activeState, localDispatch] = useReducer(
    (prev: ReturnType<typeof createWizard>, action: LocalAction) => {
      if (action.type === "INIT") return action.nextState;
      return wizardReducer(prev, action);
    },
    undefined,
    () => {
      if (initialModelParam) {
        const fromModel = createWizardForModel(initialModelParam);
        if (fromModel) return fromModel;
        return createWizard("windows", { modelCode: initialModelParam });
      }
      return createWizard("windows", { modelCode: "RC6" });
    },
  );

  const [commandText, setCommandText] = useState("");
  const [recipeProduct, setRecipeProduct] = useState("");
  const [recipeCustomName, setRecipeCustomName] = useState("");
  const [recipeNotes, setRecipeNotes] = useState("");
  const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const recipes = useLiveQuery(() => getDb().recipes.orderBy("updatedAt").reverse().toArray(), []) ?? [];

  function setWizardDirect(nextState: ReturnType<typeof createWizard>) {
    localDispatch({ type: "INIT", nextState });
  }

  // Re-sync if URL query param changes
  useEffect(() => {
    if (!initialModelParam) return;
    setModelInput(initialModelParam);
    const autoWizard = createWizardForModel(initialModelParam);
    if (autoWizard) {
      setAmbiguousModel(null);
      localDispatch({ type: "INIT", nextState: autoWizard });
    } else {
      setAmbiguousModel(initialModelParam);
      localDispatch({ type: "INIT", nextState: createWizard("windows", { modelCode: initialModelParam }) });
    }
  }, [initialModelParam]);

  function applyModelCode(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = modelInput.trim() ? normalizeModelCode(modelInput) : "";
    setSaveFeedback(null);
    if (!cleaned) {
      setAmbiguousModel(null);
      setWizardDirect(createWizard(activeState.system, { modelCode: null }));
      return;
    }
    const autoWizard = createWizardForModel(cleaned);
    if (autoWizard) {
      setAmbiguousModel(null);
      setWizardDirect(autoWizard);
    } else {
      setAmbiguousModel(cleaned);
    }
  }

  const activeProfile = getHmiProfile(activeState.system);
  const activeStepDef = activeProfile.wizard.steps.find((s) => s.index === activeState.currentStep);
  const activeControls = getStepControls(activeState);
  const activeStepIssues = stepIssues(activeState);
  const activeReverseEject = activeState.system === "linux" && isReverseEject(activeState.values);
  const summaryText = summarizeCalibration(activeState.system, activeState.values);

  function handleCommandSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!commandText.trim()) return;
    localDispatch({ type: "COMMAND", text: commandText });
    setCommandText("");
  }

  function handleLoadRecipe(recipe: Recipe) {
    setSaveFeedback({ ok: true, text: `Đã nạp công thức "${recipe.name}" vào Wizard.` });
    setWizardDirect(
      createWizard(recipe.hmiSystem, {
        modelCode: activeState.context.modelCode,
        values: recipe.values,
      }),
    );
  }

  async function handleSaveRecipe(e: React.FormEvent) {
    e.preventDefault();
    setSaveFeedback(null);

    const draftBase = recipeFromWizard(activeState, {
      passportId: null,
      name: recipeCustomName || undefined,
      product: recipeProduct || undefined,
      notes: recipeNotes || undefined,
    });

    const now = nowIso();
    const existingSlotRecipe =
      activeState.system === "windows" && draftBase.slot !== null
        ? recipes.find((r) => r.hmiSystem === "windows" && r.passportId === null && r.slot === draftBase.slot)
        : undefined;

    const candidate: Recipe = {
      ...draftBase,
      id: existingSlotRecipe?.id ?? newId(),
      createdAt: existingSlotRecipe?.createdAt ?? now,
      updatedAt: now,
    };

    const issues = validateRecipe(candidate, recipes, activeState.context);
    if (hasBlockingIssues(issues)) {
      const errMsg = issues
        .filter((i) => i.level === "error")
        .map((i) => i.message)
        .join(" ");
      setSaveFeedback({ ok: false, text: errMsg });
      return;
    }

    const db = getDb();
    await db.recipes.put(candidate);
    await db.calibrationSessions.add({
      id: newId(),
      passportId: null,
      system: activeState.system,
      modelCode: activeState.context.modelCode,
      values: { ...activeState.values },
      skippedSteps: [...activeState.skippedSteps],
      issues: [...activeState.issues],
      recipeId: candidate.id,
      notes: recipeNotes || undefined,
      startedAt: now,
      finishedAt: activeState.finished ? now : null,
      createdAt: now,
      updatedAt: now,
    });

    setSaveFeedback({
      ok: true,
      text:
        activeState.system === "windows"
          ? `Đã lưu công thức vào Cđ bộ nhớ ô #${candidate.slot} (${candidate.name}).`
          : `Đã lưu Cấu hình "${candidate.name}" vào thiết bị.`,
    });
  }

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      setCopiedSummary(false);
    }
  }

  const selectedSlot =
    activeState.system === "windows" && typeof activeState.values["cd-bo-nho"] === "number"
      ? activeState.values["cd-bo-nho"]
      : null;
  const linuxValveCount = resolveValveCount(activeState.context) || DEFAULT_LINUX_VALVE_COUNT;

  return (
    <div className="space-y-6">
      {/* Page Header & Active System Identity Banner */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            id="btn-back-field-lab"
            href="/field-lab"
            className="hp-btn-ghost inline-flex !min-h-[44px] items-center gap-1.5 px-3 text-xs font-semibold text-[var(--hp-blue)]"
          >
            ← Canh chỉnh &amp; Lỗi
          </Link>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="hp-page-kicker">Canh chỉnh &amp; Lỗi · Wizard Dual-HMI</div>
            <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">Wizard hiệu chỉnh Dual-HMI</h1>
            <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
              Tên nút và menu hiển thị đúng nguyên văn trên màn hình máy thực tế.
            </p>
          </div>

          {/* Direct System Switcher */}
          <div className="hp-segment" role="radiogroup" aria-label="Chọn hệ màn hình HMI">
            <button
              type="button"
              role="radio"
              id="btn-switch-hmi-windows"
              aria-checked={activeState.system === "windows"}
              aria-selected={activeState.system === "windows"}
              onClick={() => {
                setAmbiguousModel(null);
                setSaveFeedback(null);
                setWizardDirect(
                  createWizard("windows", {
                    modelCode: inferHmiSystem(modelInput) === "linux" ? "RC6" : modelInput.trim() || "RC6",
                  }),
                );
                if (inferHmiSystem(modelInput) === "linux") setModelInput("RC6");
              }}
              className="hp-segment-item"
            >
              HMI Windows (2 bước)
            </button>
            <button
              type="button"
              role="radio"
              id="btn-switch-hmi-linux"
              aria-checked={activeState.system === "linux"}
              aria-selected={activeState.system === "linux"}
              onClick={() => {
                setAmbiguousModel(null);
                setSaveFeedback(null);
                setWizardDirect(
                  createWizard("linux", {
                    modelCode: inferHmiSystem(modelInput) === "windows" ? "NY3" : modelInput.trim() || "NY3",
                  }),
                );
                if (inferHmiSystem(modelInput) === "windows") setModelInput("NY3");
              }}
              className="hp-segment-item"
            >
              HMI Linux (4 bước)
            </button>
          </div>
        </div>

        {/* Model Selector & Unmistakable Active HMI Banner */}
        <div
          className={`rounded-2xl border-2 p-4 space-y-3 ${
            activeState.system === "windows"
              ? "border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)]"
              : "border-emerald-500/50 bg-emerald-500/10"
          }`}
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <HmiSystemBadge system={activeState.system} size="lg" />
                {activeState.context.modelCode ? (
                  <span className="rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-2.5 py-1 text-sm font-bold text-[var(--hp-ink)]">
                    Máy: <code className="hp-mono">{activeState.context.modelCode}</code>
                  </span>
                ) : null}
                <StatusBadge status={activeProfile.wizard.status} />
              </div>
              <p className="text-sm font-semibold text-[var(--hp-ink)]">
                {activeProfile.title} — Áp dụng: {activeProfile.appliesTo}
              </p>
              {activeProfile.wizard.note ? (
                <p className="text-xs text-[var(--hp-ink-secondary)]">{activeProfile.wizard.note}</p>
              ) : null}
            </div>

            <form onSubmit={applyModelCode} className="flex flex-wrap items-center gap-2">
              <label htmlFor="wizard-model-input" className="sr-only">
                Mã model máy
              </label>
              <input
                id="wizard-model-input"
                list="hp-machine-codes"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value)}
                placeholder="Nhập mã máy (RC6, NY3, BF1200...)"
                className="hp-input hp-mono !w-44 sm:!w-52 text-sm font-semibold"
              />
              <datalist id="hp-machine-codes">
                {MACHINES.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.familyLabel}
                  </option>
                ))}
                <option value={HMI_CODE_RANGE.from}>Dải BS/BF (HMI Windows)</option>
                <option value={HMI_CODE_RANGE.to}>Dải BS/BF (HMI Windows)</option>
              </datalist>
              <button
                type="submit"
                id="btn-apply-model"
                className="hp-btn-primary !min-h-[46px] px-4 text-sm"
              >
                Chọn máy
              </button>
            </form>
          </div>

          {/* Prompt when selected model has unknown HMI system (e.g. P-LQL5, LM4) */}
          {ambiguousModel ? (
            <div
              role="alert"
              className="rounded-xl border border-amber-400/60 bg-amber-500/12 p-3 text-sm text-amber-900 dark:text-amber-200 space-y-2"
            >
              <p className="font-semibold">
                ▲ Mã máy <code className="hp-mono">{ambiguousModel}</code> chưa xác nhận hệ HMI ({PENDING}). Vui lòng chọn
                đúng hệ màn hình đang lắp trên máy:
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWizardDirect(createWizard("windows", { modelCode: ambiguousModel }));
                    setAmbiguousModel(null);
                  }}
                  className="hp-btn-primary !min-h-[44px] px-3.5 text-sm"
                >
                  Dùng HMI Windows cho {ambiguousModel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWizardDirect(createWizard("linux", { modelCode: ambiguousModel }));
                    setAmbiguousModel(null);
                  }}
                  className="hp-touch rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-bold text-white hover:bg-emerald-800"
                >
                  Dùng HMI Linux cho {ambiguousModel}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Reverse Eject High-Visibility Alert on Linux */}
      {activeReverseEject ? (
        <div
          role="status"
          className="rounded-xl border-2 border-amber-500/70 bg-amber-500/12 px-4 py-3 text-base font-bold text-amber-900 dark:text-amber-200"
        >
          ▲ Lưu ý vận hành HMI Linux: Đang chọn &ldquo;Sáng&rdquo; = BẮN NGƯỢC — kiểm tra kỹ cửa thành phẩm và cửa phế!
        </div>
      ) : null}

      {/* Main 2-Column Layout on Desktop */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left / Primary Wizard Column */}
        <div className="space-y-4 lg:col-span-7">
          {/* Stepper Navigation */}
          <nav aria-label="Các bước hiệu chỉnh" className="hp-panel p-3">
            <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {activeProfile.wizard.steps.map((step) => {
                const isCurrent = activeState.currentStep === step.index;
                const isCompleted = activeState.completedSteps.includes(step.index);
                const isSkipped = activeState.skippedSteps.includes(step.index);

                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      id={`wizard-step-${step.index}`}
                      onClick={() => localDispatch({ type: "GOTO", step: step.index })}
                      className={`hp-touch flex w-full flex-col items-start justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                        isCurrent
                          ? "border-2 border-[var(--hp-blue)] bg-[var(--hp-blue-soft)] text-[var(--hp-ink)]"
                          : isSkipped
                            ? "border-dashed border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] text-[var(--hp-muted)]"
                            : isCompleted
                              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                              : "border-[var(--hp-border)] bg-[var(--hp-panel)] text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)]"
                      }`}
                    >
                      <span className="text-sm font-bold">{step.title}</span>
                      <span className="mt-0.5 text-xs font-medium">
                        {isCurrent
                          ? "● Đang thao tác"
                          : isSkipped
                            ? "⤳ Đã bỏ qua (xuất luôn)"
                            : isCompleted
                              ? "✓ Đã hoàn thành"
                              : "Chưa mở"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* Quick Command Bar ("xuất luôn", "tiếp", "quay lại"...) */}
          <form onSubmit={handleCommandSubmit} className="hp-panel p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="wizard-command-input" className="text-sm font-bold text-[var(--hp-ink)]">
                Lệnh điều khiển nhanh {activeState.system === "windows" ? '(gõ "xuất luôn" để bỏ qua Bước 1)' : ""}:
              </label>
              {activeState.system === "windows" && activeState.currentStep === 1 ? (
                <button
                  type="button"
                  id="btn-xuat-luon"
                  onClick={() => localDispatch({ type: "XUAT_LUON" })}
                  className="hp-touch inline-flex items-center gap-1.5 rounded-xl border border-amber-500/60 bg-amber-500/12 px-3.5 py-1.5 text-sm font-bold text-amber-900 transition-transform hover:bg-amber-500/20 active:scale-[0.98] dark:text-amber-200"
                >
                  <IconZap size={16} />
                  <span>Xuất luôn (Bỏ qua Bước 1 → Bước 2)</span>
                </button>
              ) : null}
            </div>

            <div className="flex gap-2">
              <input
                id="wizard-command-input"
                type="text"
                value={commandText}
                onChange={(e) => setCommandText(e.target.value)}
                placeholder={
                  activeState.system === "windows"
                    ? 'Nhập lệnh: "xuất luôn", "tiếp", "quay lại", "hoàn tất"...'
                    : 'Nhập lệnh: "tiếp", "quay lại", "bước 3", "hoàn tất"...'
                }
                className="hp-input flex-1 text-base"
              />
              <button
                type="submit"
                id="btn-run-command"
                className="hp-btn-primary shrink-0 px-4 text-sm"
              >
                Chạy lệnh
              </button>
            </div>
          </form>

          {/* Active Step Controls Card */}
          {activeStepDef ? (
            <section aria-labelledby="active-step-heading" className="hp-panel p-4 sm:p-5 space-y-4">
              <div className="border-b border-[var(--hp-border)] pb-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="active-step-heading" className="text-xl font-bold text-[var(--hp-ink)]">
                    {activeStepDef.title}
                  </h2>
                  <span className="hp-num rounded-lg bg-[var(--hp-subpanel)] px-2.5 py-1 text-xs font-bold text-[var(--hp-ink-secondary)] ring-1 ring-[var(--hp-border)]">
                    Bước {activeState.currentStep}/{activeState.totalSteps}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[var(--hp-muted)]">{activeStepDef.description}</p>
              </div>

              <div className="space-y-3">
                {activeControls.map((ctrl) => (
                  <ControlField
                    key={`${activeState.system}-${ctrl.id}`}
                    system={activeState.system}
                    control={ctrl}
                    value={activeState.values[ctrl.id]}
                    onChange={(val) => localDispatch({ type: "SET_VALUE", controlId: ctrl.id, value: val })}
                    onUnset={() => localDispatch({ type: "UNSET_VALUE", controlId: ctrl.id })}
                  />
                ))}
              </div>

              <ValidationIssueList issues={activeStepIssues} title="Kiểm tra thông số bước hiện tại:" />

              {/* Wizard Step Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hp-border)] pt-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    id="btn-wizard-back"
                    disabled={activeState.currentStep <= 1}
                    onClick={() => localDispatch({ type: "BACK" })}
                    className="hp-btn-ghost px-4 text-base disabled:opacity-45"
                  >
                    Quay lại
                  </button>
                  <button
                    type="button"
                    id="btn-wizard-reset"
                    onClick={() => {
                      setSaveFeedback(null);
                      localDispatch({ type: "RESET" });
                    }}
                    className="hp-btn-ghost px-3.5 text-sm text-[var(--hp-muted)]"
                  >
                    Làm lại
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {activeState.system === "windows" && activeState.currentStep === 1 ? (
                    <button
                      type="button"
                      onClick={() => localDispatch({ type: "XUAT_LUON" })}
                      className="hp-touch rounded-xl border border-amber-500/70 bg-amber-500/12 px-4 py-2.5 text-base font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-500/20"
                    >
                      Xuất luôn
                    </button>
                  ) : null}

                  {activeState.currentStep < activeState.totalSteps ? (
                    <button
                      type="button"
                      id="btn-wizard-next"
                      onClick={() => localDispatch({ type: "NEXT" })}
                      className="hp-btn-primary px-5 text-base"
                    >
                      Bước tiếp theo
                    </button>
                  ) : (
                    <button
                      type="button"
                      id="btn-wizard-finish"
                      onClick={() => localDispatch({ type: "FINISH" })}
                      className="hp-touch rounded-xl bg-emerald-700 px-5 py-2.5 text-base font-bold text-white hover:bg-emerald-800"
                    >
                      Hoàn tất hiệu chỉnh
                    </button>
                  )}
                </div>
              </div>
            </section>
          ) : null}

          {/* Summary & Save Recipe Panel */}
          <section aria-labelledby="save-recipe-heading" className="hp-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="save-recipe-heading" className="text-lg font-bold text-[var(--hp-ink)]">
                Tóm tắt thông số &amp; Lưu bộ nhớ công thức
              </h2>
              {activeState.finished ? (
                <span className="rounded-lg border border-emerald-500/50 bg-emerald-500/12 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  ✓ Đã hoàn tất kiểm tra Wizard
                </span>
              ) : null}
            </div>

            <div className="hp-subpanel p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--hp-muted)]">Bản tóm tắt theo nhãn HMI:</span>
                <button
                  type="button"
                  id="btn-copy-calibration-summary"
                  onClick={handleCopySummary}
                  className="hp-btn-ghost !min-h-[44px] px-3 text-xs"
                >
                  {copiedSummary ? "✓ Đã sao chép" : "Sao chép tóm tắt"}
                </button>
              </div>
              <pre className="hp-num font-sans whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--hp-ink)]">
                {summaryText}
              </pre>
            </div>

            {saveFeedback ? (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
                  saveFeedback.ok
                    ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200"
                    : "border-red-500/50 bg-red-500/12 text-red-800 dark:text-red-200"
                }`}
              >
                {saveFeedback.ok ? "✓ " : "[!] "}
                {saveFeedback.text}
              </div>
            ) : null}

            <form onSubmit={handleSaveRecipe} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="recipe-name-input" className="mb-1 block text-sm font-bold text-[var(--hp-ink)]">
                  {activeState.system === "windows" ? "Nhãn gợi nhớ cho ô nhớ:" : 'Tên Cấu hình ("Add Model"):'}
                </label>
                <input
                  id="recipe-name-input"
                  type="text"
                  value={
                    activeState.system === "linux" && !recipeCustomName && typeof activeState.values["cau-hinh"] === "string"
                      ? activeState.values["cau-hinh"]
                      : recipeCustomName
                  }
                  onChange={(e) => {
                    setRecipeCustomName(e.target.value);
                    if (activeState.system === "linux") {
                      localDispatch({ type: "SET_VALUE", controlId: "cau-hinh", value: e.target.value });
                    }
                  }}
                  placeholder={activeState.system === "windows" ? "VD: Điều W320 sạch" : "Bắt buộc trên HMI Linux"}
                  className="hp-input text-base"
                />
              </div>

              <div>
                <label htmlFor="recipe-product-input" className="mb-1 block text-sm font-bold text-[var(--hp-ink)]">
                  Sản phẩm / Nguyên liệu:
                </label>
                <input
                  id="recipe-product-input"
                  type="text"
                  value={recipeProduct}
                  onChange={(e) => setRecipeProduct(e.target.value)}
                  placeholder="VD: Nhân điều trắng W240 / W320"
                  className="hp-input text-base"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="recipe-notes-input" className="mb-1 block text-sm font-bold text-[var(--hp-ink)]">
                  Ghi chú hiện trường:
                </label>
                <input
                  id="recipe-notes-input"
                  type="text"
                  value={recipeNotes}
                  onChange={(e) => setRecipeNotes(e.target.value)}
                  placeholder="Ghi chú độ ẩm hạt, áp suất khí..."
                  className="hp-input text-base"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  id="btn-save-recipe"
                  className="hp-btn-primary w-full px-5 text-base sm:w-auto"
                >
                  {activeState.system === "windows"
                    ? `Lưu vào Cđ bộ nhớ${selectedSlot ? ` (Ô #${selectedSlot})` : ""}`
                    : "Lưu Cấu hình (Add Model)"}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right / Auxiliary Field Tools Column */}
        <div className="lg:col-span-5">
          {activeState.system === "windows" ? (
            <WindowsSideTools
              recipes={recipes}
              selectedSlot={selectedSlot}
              dispatch={localDispatch}
              onLoadRecipe={handleLoadRecipe}
            />
          ) : (
            <LinuxSideTools
              recipes={recipes}
              valveCount={linuxValveCount}
              dispatch={localDispatch}
              onLoadRecipe={handleLoadRecipe}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default function CalibrationPage() {
  return (
    <Suspense
      fallback={
        <div className="hp-panel p-6 text-base font-medium text-[var(--hp-muted)]">
          Đang khởi tạo bàn hiệu chỉnh Dual-HMI…
        </div>
      }
    >
      <CalibrationWorkbench />
    </Suspense>
  );
}
