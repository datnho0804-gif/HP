"use client";

import { Suspense, useEffect, useReducer, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { HMI_CODE_RANGE, MACHINES, PENDING, inferHmiSystem, normalizeModelCode } from "@/data";
import type { HmiControl, HmiSystem, Recipe } from "@/types/contracts";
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
    <div className="rounded-md border border-[#cbd5e1] bg-[#f8fafc] p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="block text-xs font-medium text-[#475569]">{path.join(" › ")}</span>
          <label htmlFor={inputId} className="text-base font-bold text-[#0f172a]">
            {control.label}
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {control.range ? (
            <span className="hp-num rounded border border-[#cbd5e1] bg-white px-2 py-0.5 text-xs font-semibold text-[#334155]">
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
              className="hp-touch hp-mono flex-1 rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
            />
            {control.unit ? (
              <span className="shrink-0 rounded border border-[#e2e8f0] bg-white px-2.5 py-2 text-sm font-bold text-[#334155]">
                {control.unit}
              </span>
            ) : null}
            {value !== undefined ? (
              <button
                type="button"
                onClick={onUnset}
                className="hp-touch shrink-0 rounded-md border border-[#cbd5e1] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:bg-[#f1f5f9]"
              >
                Xoá
              </button>
            ) : null}
          </div>

          {/* Reference quick-set chips (e.g. BF 512/513 or Điểm 100/240) */}
          {control.references && control.references.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#475569]">Mốc tham chiếu:</span>
              {control.references.map((ref) => (
                <button
                  key={`${control.id}-ref-${String(ref.value)}`}
                  type="button"
                  onClick={() => {
                    if (typeof ref.value === "number") onChange(ref.value);
                  }}
                  className="hp-touch rounded border border-[#0072ce] bg-white px-2.5 py-1 text-xs font-bold text-[#00559b] hover:bg-[#eaf3fc] hp-num"
                >
                  {String(ref.value)} ({ref.label})
                </button>
              ))}
            </div>
          ) : null}

          {diemInfo && Number.isFinite(diemInfo.nearest) ? (
            <p className="rounded border border-[#8ec2f2] bg-[#eaf3fc] px-2.5 py-1.5 text-xs font-semibold text-[#00559b] hp-num">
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
                  className={`hp-touch flex items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-left text-base font-semibold transition-colors ${
                    selected
                      ? "border-[#0072ce] bg-[#0072ce] text-white"
                      : "border-[#94a3b8] bg-white text-[#0f172a] hover:bg-[#eaf3fc]"
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.note ? (
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-bold ${
                        selected ? "bg-white/20 text-white" : "bg-[#fffbeb] text-[#92400e]"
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
            <div className="rounded border border-dashed border-[#94a3b8] bg-white px-3 py-2 text-sm font-medium text-[#334155]">
              Danh sách tuỳ chọn trên máy: <strong>{PENDING}</strong>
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
              className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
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
            className={`hp-touch flex-1 rounded-md border px-4 py-2 text-base font-bold ${
              value === true
                ? "border-[#166534] bg-[#166534] text-white"
                : "border-[#94a3b8] bg-white text-[#0f172a] hover:bg-[#f0fdf4]"
            }`}
          >
            Bật (ON)
          </button>
          <button
            type="button"
            id={`${inputId}-off`}
            onClick={() => onChange(false)}
            className={`hp-touch flex-1 rounded-md border px-4 py-2 text-base font-bold ${
              value === false
                ? "border-[#334155] bg-[#334155] text-white"
                : "border-[#94a3b8] bg-white text-[#0f172a] hover:bg-[#f1f5f9]"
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
          className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
        />
      ) : null}

      {control.kind === "action" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#8ec2f2] bg-[#eaf3fc] px-3 py-2.5">
          <span className="text-sm font-medium text-[#0f172a]">
            Thao tác trực tiếp nút <strong>&ldquo;{control.label}&rdquo;</strong> trên màn hình HMI của máy.
          </span>
          <button
            type="button"
            id={`${inputId}-done`}
            onClick={() => onChange(value === true ? false : true)}
            className={`hp-touch rounded-md border px-3 py-1.5 text-sm font-bold ${
              value === true
                ? "border-[#166534] bg-[#166534] text-white"
                : "border-[#0072ce] bg-white text-[#0072ce] hover:bg-[#0072ce] hover:text-white"
            }`}
          >
            {value === true ? "✓ Đã bấm trên HMI" : "Đánh dấu đã thực hiện"}
          </button>
        </div>
      ) : null}

      {control.note ? <p className="text-xs leading-relaxed text-[#475569]">{control.note}</p> : null}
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
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="hp-page-kicker">AI Kỹ sư · Hiệu chỉnh</div>
            <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">Wizard hiệu chỉnh Dual-HMI</h1>
            <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
              Tên nút và menu hiển thị đúng nguyên văn trên màn hình máy thực tế.
            </p>
          </div>

          {/* Direct System Switcher */}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Chọn hệ màn hình HMI">
            <button
              type="button"
              id="btn-switch-hmi-windows"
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
              className={`hp-touch rounded-md border px-3.5 py-2 text-sm font-bold transition-colors ${
                activeState.system === "windows"
                  ? "border-[#0072ce] bg-[#0072ce] text-white"
                  : "border-[#cbd5e1] bg-white text-[#0f172a] hover:bg-[#eaf3fc]"
              }`}
            >
              HMI Windows (2 bước)
            </button>
            <button
              type="button"
              id="btn-switch-hmi-linux"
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
              className={`hp-touch rounded-md border px-3.5 py-2 text-sm font-bold transition-colors ${
                activeState.system === "linux"
                  ? "border-[#065f46] bg-[#065f46] text-white"
                  : "border-[#cbd5e1] bg-white text-[#0f172a] hover:bg-[#ecfdf5]"
              }`}
            >
              HMI Linux (4 bước)
            </button>
          </div>
        </div>

        {/* Model Selector & Unmistakable Active HMI Banner */}
        <div
          className={`rounded-lg border-2 p-4 space-y-3 ${
            activeState.system === "windows"
              ? "border-[#0072ce] bg-[#eaf3fc]"
              : "border-[#059669] bg-[#ecfdf5]"
          }`}
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <HmiSystemBadge system={activeState.system} size="lg" />
                {activeState.context.modelCode ? (
                  <span className="rounded border border-[#94a3b8] bg-white px-2.5 py-1 text-sm font-bold text-[#0f172a]">
                    Máy: <code className="hp-mono">{activeState.context.modelCode}</code>
                  </span>
                ) : null}
                <StatusBadge status={activeProfile.wizard.status} />
              </div>
              <p className="text-sm font-semibold text-[#0f172a]">
                {activeProfile.title} — Áp dụng: {activeProfile.appliesTo}
              </p>
              {activeProfile.wizard.note ? (
                <p className="text-xs text-[#334155]">{activeProfile.wizard.note}</p>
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
                className="hp-touch hp-mono w-44 sm:w-52 rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-sm font-semibold text-[#0f172a]"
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
                className="hp-touch rounded-md bg-[#0f172a] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#1e293b]"
              >
                Chọn máy
              </button>
            </form>
          </div>

          {/* Prompt when selected model has unknown HMI system (e.g. P-LQL5, LM4) */}
          {ambiguousModel ? (
            <div
              role="alert"
              className="rounded-md border border-[#fcd34d] bg-[#fffbeb] p-3 text-sm text-[#92400e] space-y-2"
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
                  className="hp-touch rounded-md bg-[#0072ce] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#00559b]"
                >
                  Dùng HMI Windows cho {ambiguousModel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWizardDirect(createWizard("linux", { modelCode: ambiguousModel }));
                    setAmbiguousModel(null);
                  }}
                  className="hp-touch rounded-md bg-[#065f46] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#047857]"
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
          className="rounded-md border-2 border-[#f59e0b] bg-[#fffbeb] px-4 py-3 text-base font-bold text-[#92400e]"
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
                      className={`hp-touch flex w-full flex-col items-start justify-between rounded-md border px-3 py-2 text-left transition-colors ${
                        isCurrent
                          ? "border-2 border-[#0072ce] bg-[#eaf3fc] text-[#0f172a]"
                          : isSkipped
                            ? "border-dashed border-[#94a3b8] bg-[#f8fafc] text-[#475569]"
                            : isCompleted
                              ? "border-[#86efac] bg-[#f0fdf4] text-[#166534]"
                              : "border-[#cbd5e1] bg-white text-[#334155] hover:bg-[#f8fafc]"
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
              <label htmlFor="wizard-command-input" className="text-sm font-bold text-[#0f172a]">
                Lệnh điều khiển nhanh {activeState.system === "windows" ? '(gõ "xuất luôn" để bỏ qua Bước 1)' : ""}:
              </label>
              {activeState.system === "windows" && activeState.currentStep === 1 ? (
                <button
                  type="button"
                  id="btn-xuat-luon"
                  onClick={() => localDispatch({ type: "XUAT_LUON" })}
                  className="hp-touch rounded-md border-2 border-[#d97706] bg-[#fffbeb] px-3.5 py-1.5 text-sm font-bold text-[#92400e] hover:bg-[#fef3c7]"
                >
                  ⚡ Xuất luôn (Bỏ qua Bước 1 → Bước 2)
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
                className="hp-touch flex-1 rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
              />
              <button
                type="submit"
                id="btn-run-command"
                className="hp-touch shrink-0 rounded-md bg-[#0f172a] px-4 py-2 text-sm font-bold text-white hover:bg-[#1e293b]"
              >
                Chạy lệnh
              </button>
            </div>
          </form>

          {/* Active Step Controls Card */}
          {activeStepDef ? (
            <section aria-labelledby="active-step-heading" className="hp-panel p-4 sm:p-5 space-y-4">
              <div className="border-b border-[#e2e8f0] pb-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="active-step-heading" className="text-xl font-bold text-[#0f172a]">
                    {activeStepDef.title}
                  </h2>
                  <span className="hp-num rounded bg-[#f1f5f9] px-2.5 py-1 text-xs font-bold text-[#334155]">
                    Bước {activeState.currentStep}/{activeState.totalSteps}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#475569]">{activeStepDef.description}</p>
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e8f0] pt-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    id="btn-wizard-back"
                    disabled={activeState.currentStep <= 1}
                    onClick={() => localDispatch({ type: "BACK" })}
                    className="hp-touch rounded-md border border-[#cbd5e1] bg-white px-4 py-2.5 text-base font-semibold text-[#0f172a] hover:bg-[#f1f5f9] disabled:opacity-45"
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
                    className="hp-touch rounded-md border border-[#cbd5e1] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#475569] hover:bg-[#f1f5f9]"
                  >
                    Làm lại
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {activeState.system === "windows" && activeState.currentStep === 1 ? (
                    <button
                      type="button"
                      onClick={() => localDispatch({ type: "XUAT_LUON" })}
                      className="hp-touch rounded-md border border-[#d97706] bg-[#fffbeb] px-4 py-2.5 text-base font-bold text-[#92400e] hover:bg-[#fef3c7]"
                    >
                      Xuất luôn
                    </button>
                  ) : null}

                  {activeState.currentStep < activeState.totalSteps ? (
                    <button
                      type="button"
                      id="btn-wizard-next"
                      onClick={() => localDispatch({ type: "NEXT" })}
                      className="hp-touch rounded-md bg-[#0072ce] px-5 py-2.5 text-base font-bold text-white hover:bg-[#00559b]"
                    >
                      Bước tiếp theo
                    </button>
                  ) : (
                    <button
                      type="button"
                      id="btn-wizard-finish"
                      onClick={() => localDispatch({ type: "FINISH" })}
                      className="hp-touch rounded-md bg-[#166534] px-5 py-2.5 text-base font-bold text-white hover:bg-[#14532d]"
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
              <h2 id="save-recipe-heading" className="text-lg font-bold text-[#0f172a]">
                Tóm tắt thông số &amp; Lưu bộ nhớ công thức
              </h2>
              {activeState.finished ? (
                <span className="rounded border border-[#86efac] bg-[#f0fdf4] px-2.5 py-1 text-xs font-bold text-[#166534]">
                  ✓ Đã hoàn tất kiểm tra Wizard
                </span>
              ) : null}
            </div>

            <div className="rounded-md border border-[#cbd5e1] bg-[#f8fafc] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#475569]">Bản tóm tắt theo nhãn HMI:</span>
                <button
                  type="button"
                  id="btn-copy-calibration-summary"
                  onClick={handleCopySummary}
                  className="hp-touch rounded border border-[#94a3b8] bg-white px-3 py-1 text-xs font-bold text-[#0f172a] hover:bg-[#eaf3fc]"
                >
                  {copiedSummary ? "✓ Đã sao chép" : "Sao chép tóm tắt"}
                </button>
              </div>
              <pre className="hp-num font-sans whitespace-pre-wrap break-words text-sm leading-relaxed text-[#0f172a]">
                {summaryText}
              </pre>
            </div>

            {saveFeedback ? (
              <div
                role="status"
                className={`rounded-md border px-3.5 py-2.5 text-sm font-semibold ${
                  saveFeedback.ok
                    ? "border-[#86efac] bg-[#f0fdf4] text-[#166534]"
                    : "border-[#fca5a5] bg-[#fef2f2] text-[#991b1b]"
                }`}
              >
                {saveFeedback.ok ? "✓ " : "[!] "}
                {saveFeedback.text}
              </div>
            ) : null}

            <form onSubmit={handleSaveRecipe} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="recipe-name-input" className="mb-1 block text-sm font-bold text-[#0f172a]">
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
                  className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                />
              </div>

              <div>
                <label htmlFor="recipe-product-input" className="mb-1 block text-sm font-bold text-[#0f172a]">
                  Sản phẩm / Nguyên liệu:
                </label>
                <input
                  id="recipe-product-input"
                  type="text"
                  value={recipeProduct}
                  onChange={(e) => setRecipeProduct(e.target.value)}
                  placeholder="VD: Nhân điều trắng W240 / W320"
                  className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="recipe-notes-input" className="mb-1 block text-sm font-bold text-[#0f172a]">
                  Ghi chú hiện trường:
                </label>
                <input
                  id="recipe-notes-input"
                  type="text"
                  value={recipeNotes}
                  onChange={(e) => setRecipeNotes(e.target.value)}
                  placeholder="Ghi chú độ ẩm hạt, áp suất khí..."
                  className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  id="btn-save-recipe"
                  className="hp-touch w-full rounded-md bg-[#0072ce] px-4 py-2.5 text-base font-bold text-white hover:bg-[#00559b] sm:w-auto"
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
        <div className="hp-panel p-6 text-base font-medium text-[#475569]">
          Đang khởi tạo bàn hiệu chỉnh Dual-HMI…
        </div>
      }
    >
      <CalibrationWorkbench />
    </Suspense>
  );
}
