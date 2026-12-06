"use client";

import { useEffect, useMemo, useState } from "react";
import {
  SYMPTOM_OPTIONS,
  buildInitialCalibrationRound,
  findCalibrationModel,
  getAllCalibrationModels,
  recalibrateFromFeedback,
  type CalibrationRound,
  type CalibrationSymptomId,
} from "@/lib/calibration-advisor";
import { assetPath } from "@/lib/asset-path";
import { getDb, newId, nowIso } from "@/lib/db";

interface IterativeCalibrationWorkbenchProps {
  modelCode: string;
  onModelChange: (code: string) => void;
  onSpeak?: (text: string) => void;
  onAskCloudAboutRound?: (prompt: string) => void;
}

export function IterativeCalibrationWorkbench({
  modelCode,
  onModelChange,
  onSpeak,
  onAskCloudAboutRound,
}: IterativeCalibrationWorkbenchProps) {
  const allModels = useMemo(() => getAllCalibrationModels(), []);
  const selectedModel = useMemo(() => findCalibrationModel(modelCode), [modelCode]);

  const groupedModels = useMemo(() => {
    const groups = new Map<string, typeof allModels>();
    for (const m of allModels) {
      const list = groups.get(m.groupLabel) ?? [];
      list.push(m);
      groups.set(m.groupLabel, list);
    }
    return Array.from(groups.entries());
  }, [allModels]);

  // Round 1 input parameters
  const [material, setMaterial] = useState(selectedModel.defaultMaterial);
  const [targetDefect, setTargetDefect] = useState(selectedModel.defaultTarget);
  const [sortBySize, setSortBySize] = useState(false);
  const [defectRatioBand, setDefectRatioBand] = useState<"low" | "medium" | "high">("low");
  const [dusty, setDusty] = useState(false);
  const [airPressureMpa, setAirPressureMpa] = useState(0.7);
  const [bagTargetKg, setBagTargetKg] = useState(22.68);

  // Rounds history (Round 1 → Round 2 → Round 3...)
  const [rounds, setRounds] = useState<CalibrationRound[]>(() => [
    buildInitialCalibrationRound({
      modelCode: selectedModel.code,
      material: selectedModel.defaultMaterial,
      targetDefect: selectedModel.defaultTarget,
    }),
  ]);
  const [activeRoundIndex, setActiveRoundIndex] = useState(0);

  // Trial feedback state for closed-loop reasoning
  const [selectedSymptoms, setSelectedSymptoms] = useState<CalibrationSymptomId[]>([]);
  const [defectEscapePct, setDefectEscapePct] = useState<string>("");
  const [goodRejectPct, setGoodRejectPct] = useState<string>("");
  const [measuredAirMpa, setMeasuredAirMpa] = useState<string>("");
  const [weightErrorG, setWeightErrorG] = useState<string>("");
  const [engineerNote, setEngineerNote] = useState<string>("");

  // Save to 40-slot Recipe state
  const [recipeSlot, setRecipeSlot] = useState<number>(1);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // When model changes, reset material/target defaults & compute fresh Round 1
  useEffect(() => {
    const m = findCalibrationModel(modelCode);
    setMaterial(m.defaultMaterial);
    setTargetDefect(m.defaultTarget);
    const r1 = buildInitialCalibrationRound({
      modelCode: m.code,
      material: m.defaultMaterial,
      targetDefect: m.defaultTarget,
      sortBySize: false,
      defectRatioBand: "low",
      dusty: false,
      airPressureMpa: 0.7,
      bagTargetKg: 22.68,
    });
    setRounds([r1]);
    setActiveRoundIndex(0);
    setSelectedSymptoms([]);
    setDefectEscapePct("");
    setGoodRejectPct("");
    setMeasuredAirMpa("");
    setWeightErrorG("");
    setEngineerNote("");
    setSaveNotice(null);
  }, [modelCode]);

  const currentRound = rounds[activeRoundIndex] ?? rounds[rounds.length - 1];
  const latestRound = rounds[rounds.length - 1];

  const relevantSymptoms = useMemo(
    () =>
      SYMPTOM_OPTIONS.filter(
        (s) => s.families === "all" || s.families.includes(selectedModel.family),
      ),
    [selectedModel.family],
  );

  function handleGenerateRound1(e?: React.FormEvent) {
    e?.preventDefault();
    const r1 = buildInitialCalibrationRound({
      modelCode: selectedModel.code,
      material,
      targetDefect,
      sortBySize,
      defectRatioBand,
      dusty,
      airPressureMpa,
      bagTargetKg,
    });
    setRounds([r1]);
    setActiveRoundIndex(0);
    setSelectedSymptoms([]);
    setSaveNotice(null);
  }

  function toggleSymptom(id: CalibrationSymptomId) {
    setSelectedSymptoms((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handleRunRecalibration(e: React.FormEvent) {
    e.preventDefault();
    const nextRound = recalibrateFromFeedback(latestRound, {
      symptoms: selectedSymptoms,
      defectEscapePct: defectEscapePct.trim() ? Number(defectEscapePct.replace(",", ".")) : null,
      goodRejectPct: goodRejectPct.trim() ? Number(goodRejectPct.replace(",", ".")) : null,
      measuredAirMpa: measuredAirMpa.trim() ? Number(measuredAirMpa.replace(",", ".")) : null,
      weightErrorG: weightErrorG.trim() ? Number(weightErrorG.replace(",", ".")) : null,
      engineerNote: engineerNote.trim(),
    });
    const nextList = [...rounds, nextRound];
    setRounds(nextList);
    setActiveRoundIndex(nextList.length - 1);
    setSelectedSymptoms([]);
    setEngineerNote("");
    setSaveNotice(null);
  }

  async function handleSaveAchievedRecipe() {
    try {
      const db = getDb();
      const now = nowIso();
      const valuesRecord: Record<string, string | number | boolean> = {};
      for (const p of currentRound.params) {
        valuesRecord[p.id] = p.value;
      }

      const hmiSystem = currentRound.family === "chute-linux-ai" ? "linux" : "windows";
      const recipeId = newId();
      await db.recipes.put({
        id: recipeId,
        passportId: null,
        name: `${currentRound.modelCode} · ${material.slice(0, 32)} (Vòng ${currentRound.roundNo})`,
        hmiSystem,
        slot: hmiSystem === "windows" ? recipeSlot : null,
        product: material,
        values: valuesRecord,
        notes: `${currentRound.diagnosis} | Mục tiêu: ${targetDefect} | ${currentRound.reasoningSteps.join(" ")}`,
        createdAt: now,
        updatedAt: now,
      });

      await db.calibrationSessions.put({
        id: newId(),
        passportId: null,
        system: hmiSystem,
        modelCode: currentRound.modelCode,
        values: valuesRecord,
        skippedSteps: [],
        issues: [],
        recipeId,
        notes: `Đạt chuẩn sau ${currentRound.roundNo} vòng hiệu chỉnh (${currentRound.channelSummary}).`,
        startedAt: now,
        finishedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      setSaveNotice(
        `Đã lưu bộ thông số ĐẠT của ${currentRound.modelCode} (Vòng ${currentRound.roundNo}) vào Ô nhớ #${recipeSlot} trong 40 Ô nhớ Recipe!`,
      );
    } catch (err) {
      setSaveNotice(`Không thể lưu Recipe: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const isPacker = selectedModel.family === "vacuum-packer";
  const isCompressor = selectedModel.family === "screw-compressor";

  return (
    <section
      id="iterative-calibration-workbench"
      aria-labelledby="iterative-cal-heading"
      className="hp-panel p-4 sm:p-5 space-y-5"
    >
      {/* Header + Model Preview */}
      <div className="flex flex-col gap-3 border-b border-[var(--hp-border)] pb-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          {selectedModel.image ? (
            <div className="hp-photo-stage hidden h-14 w-18 shrink-0 items-center justify-center rounded-xl border border-[var(--hp-border)] p-1 sm:flex">
              <img
                src={assetPath(selectedModel.image)}
                alt={selectedModel.code}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : null}
          <div>
            <h2 id="iterative-cal-heading" className="text-lg font-bold sm:text-xl">
              Hướng dẫn &amp; Hiệu chuẩn thông minh đủ 30 model Hợp Phát
            </h2>
            <p className="text-xs text-[var(--hp-muted)] sm:text-sm">
              Xuất rõ từng bước menu + bảng thông số nhập máy → hỏi kết quả thực tế → suy luận điều chỉnh Vòng 2, 3 đến khi đạt chuẩn.
            </p>
          </div>
        </div>

        <span className="hp-mono shrink-0 self-start rounded-lg bg-[var(--hp-blue-soft)] px-2.5 py-1 text-xs font-bold text-[var(--hp-blue)] md:self-center">
          {allModels.length} model · Vòng lặp đóng
        </span>
      </div>

      {/* Step A: Model & Material Configuration */}
      <form onSubmit={handleGenerateRound1} className="hp-subpanel p-3.5 sm:p-4 space-y-3.5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label htmlFor="cal-model-select" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              1. Chọn đúng dòng máy cần hiệu chuẩn ({allModels.length} máy):
            </label>
            <select
              id="cal-model-select"
              value={selectedModel.code}
              onChange={(e) => onModelChange(e.target.value)}
              className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm font-bold"
            >
              {groupedModels.map(([groupName, items]) => (
                <optgroup key={groupName} label={groupName}>
                  {items.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cal-material-input" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              2. Nguyên liệu / Thành phẩm cần giữ:
            </label>
            <input
              id="cal-material-input"
              type="text"
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="cal-defect-input" className="mb-1 block text-xs font-bold text-[var(--hp-ink)]">
              3. Tạp chất cần loại / Mục tiêu đạt chuẩn:
            </label>
            <input
              id="cal-defect-input"
              type="text"
              value={targetDefect}
              onChange={(e) => setTargetDefect(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-sm"
            />
          </div>
        </div>

        {/* Context fine-tuning controls */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {!isPacker && !isCompressor ? (
            <>
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 py-2 font-semibold">
                <input
                  id="cal-sort-size"
                  type="checkbox"
                  checked={sortBySize}
                  onChange={(e) => setSortBySize(e.target.checked)}
                  className="h-[22px] w-[22px] shrink-0 accent-[#0b4ea2]"
                />
                <span>Tách kích cỡ / bể mảnh (Kênh Xanh lam)</span>
              </label>

              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 py-2 font-semibold">
                <input
                  type="checkbox"
                  checked={dusty}
                  onChange={(e) => setDusty(e.target.checked)}
                  className="h-[22px] w-[22px] shrink-0 accent-[#0b4ea2]"
                />
                <span>Nhiều bụi lụa</span>
              </label>

              <label className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 py-1 font-semibold">
                <span>Phế đầu vào:</span>
                <select
                  value={defectRatioBand}
                  onChange={(e) => setDefectRatioBand(e.target.value as "low" | "medium" | "high")}
                  className="hp-touch min-h-[44px] rounded border-none bg-transparent px-1 font-bold text-[var(--hp-blue)]"
                >
                  <option value="low">&lt; 8% (Chuẩn)</option>
                  <option value="medium">8% – 20%</option>
                  <option value="high">&gt; 25% (Nặng)</option>
                </select>
              </label>
            </>
          ) : null}

          {isPacker ? (
            <label className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 py-1 font-semibold">
              <span>Khối lượng bao đích (kg):</span>
              <input
                type="number"
                step="0.01"
                min="10"
                max="25"
                value={bagTargetKg}
                onChange={(e) => setBagTargetKg(Number(e.target.value) || 22.68)}
                className="hp-touch hp-mono min-h-[44px] w-20 rounded border border-[var(--hp-border-strong)] px-2 text-xs font-bold"
              />
            </label>
          ) : null}

          <label className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 py-1 font-semibold">
            <span>Áp khí hiện có (MPa):</span>
            <input
              type="number"
              step="0.05"
              min="0.3"
              max="1.0"
              value={airPressureMpa}
              onChange={(e) => setAirPressureMpa(Number(e.target.value) || 0.7)}
              className="hp-touch hp-mono min-h-[44px] w-20 rounded border border-[var(--hp-border-strong)] px-2 text-xs font-bold"
            />
          </label>

          <button
            type="submit"
            id="btn-generate-round1"
            className="ml-auto inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0056b3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004494]"
          >
            Tính lại thông số Vòng 1
          </button>
        </div>
      </form>

      {/* Round History Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {rounds.map((r, idx) => (
            <button
              key={r.roundNo}
              type="button"
              onClick={() => setActiveRoundIndex(idx)}
              className={`inline-flex min-h-[44px] items-center rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                idx === activeRoundIndex
                  ? "bg-[#0056b3] text-white shadow-xs"
                  : "border border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink-secondary)] hover:text-[var(--hp-ink)]"
              }`}
            >
              Vòng {r.roundNo}
              {r.readyToSave ? " ✓ Đạt" : r.changes.length > 0 ? ` (${r.changes.length} Δ)` : " (Khởi điểm)"}
            </button>
          ))}
        </div>

        {onSpeak ? (
          <button
            type="button"
            onClick={() =>
              onSpeak(
                `Hướng dẫn hiệu chuẩn vòng ${currentRound.roundNo} cho máy ${currentRound.modelCode}. ${currentRound.diagnosis}. ` +
                  currentRound.steps
                    .map((s) => `Bước ${s.stepNo}: ${s.actionTitle}, nhập ${s.valuesToEnter}.`)
                    .join(" "),
              )
            }
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3.5 py-2 text-xs font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
          >
            🔊 Đọc hướng dẫn Vòng {currentRound.roundNo}
          </button>
        ) : null}
      </div>

      {/* Reasoning Summary + Channel */}
      <div className="rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] p-3.5 sm:p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-[var(--hp-blue)]">
            Suy luận kỹ thuật — Vòng {currentRound.roundNo} ({currentRound.modelCode})
          </div>
          <span className="rounded-md bg-[var(--hp-panel)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hp-ink-secondary)]">
            {currentRound.hmiLabel}
          </span>
        </div>
        <p className="text-xs font-semibold text-[var(--hp-ink)] sm:text-sm">{currentRound.diagnosis}</p>
        <p className="text-xs text-[var(--hp-ink-secondary)]">
          <strong>Kênh / Chế độ:</strong> {currentRound.channelSummary}
        </p>
        <ul className="space-y-1 pt-1 text-xs text-[var(--hp-ink)]">
          {currentRound.reasoningSteps.map((step, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="hp-mono font-bold text-[var(--hp-blue)]">{i + 1}.</span>
              <span>{step}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Delta Changes Table (Highlighted on Round 2+) */}
      {currentRound.changes.length > 0 ? (
        <div id="calibration-delta-box" className="rounded-xl border border-amber-400/60 bg-amber-500/10 p-3.5 sm:p-4 space-y-2.5">
          <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
            Thông số cần điều chỉnh ngay ở Vòng {currentRound.roundNo} (So với Vòng {currentRound.roundNo - 1})
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {currentRound.changes.map((c) => (
              <div
                key={c.paramId}
                className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-3 space-y-1"
              >
                <div className="text-xs font-bold text-[var(--hp-ink)]">{c.label}</div>
                <div className="hp-mono text-sm font-bold text-[var(--hp-blue)]">
                  <span className="line-through opacity-55">{c.oldValue}</span> → {c.newValue}
                  {c.unit ? ` ${c.unit}` : ""}
                </div>
                <div className="text-[11px] font-medium text-[var(--hp-muted)]">Menu: {c.hmiPath}</div>
                <div className="text-xs text-[var(--hp-ink-secondary)]">{c.reason}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Full Concrete Parameter Table to Enter into the Machine */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-bold text-[var(--hp-ink)]">
          Bảng thông số đầy đủ nhập vào máy {currentRound.modelCode} (Vòng {currentRound.roundNo})
        </h3>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {currentRound.params.map((p) => {
            const changed = currentRound.changes.some((c) => c.paramId === p.id);
            return (
              <div
                key={p.id}
                className={`rounded-xl border p-3 space-y-1 ${
                  changed
                    ? "border-[var(--hp-blue)] bg-[var(--hp-blue-soft)]/50"
                    : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--hp-muted)]">{p.label}</span>
                  {changed ? (
                    <span className="shrink-0 rounded bg-[#0b4ea2] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Mới chỉnh
                    </span>
                  ) : null}
                </div>
                <div className="hp-mono text-base font-bold text-[var(--hp-ink)]">
                  {p.value}
                  {p.unit ? ` ${p.unit}` : ""}
                </div>
                <div className="text-[11px] font-semibold text-[var(--hp-blue)]">{p.hmiPath}</div>
                <p className="text-[11px] leading-relaxed text-[var(--hp-ink-secondary)]">{p.why}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Step-by-Step HMI Execution Guide */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-bold text-[var(--hp-ink)]">Các bước thao tác trực tiếp trên máy</h3>
        <ol className="space-y-2">
          {currentRound.steps.map((s) => (
            <li
              key={s.stepNo}
              className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 space-y-1.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="hp-num inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0b4ea2] text-xs font-bold text-white">
                  {s.stepNo}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {s.menuPath.map((node, i) => (
                    <span key={`${s.stepNo}-${node}`} className="inline-flex items-center gap-1">
                      {i > 0 ? <span className="text-xs text-[var(--hp-muted)]">→</span> : null}
                      <code className="rounded bg-[var(--hp-panel)] px-2 py-0.5 text-xs font-bold text-[var(--hp-blue)] border border-[var(--hp-border)]">
                        {node}
                      </code>
                    </span>
                  ))}
                </div>
              </div>
              <div className="text-xs font-bold text-[var(--hp-ink)] sm:text-sm">
                {s.actionTitle}: <span className="hp-mono text-[var(--hp-blue)]">{s.valuesToEnter}</span>
              </div>
              <p className="text-xs text-[var(--hp-ink-secondary)]">{s.detail}</p>
            </li>
          ))}
        </ol>
      </div>

      {/* Physical Checks & Safety Notes */}
      {currentRound.physicalChecks.length > 0 || currentRound.safetyNotes.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {currentRound.physicalChecks.length > 0 ? (
            <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 space-y-1.5">
              <div className="text-xs font-bold text-[var(--hp-ink)]">Kiểm tra cơ khí / phần cứng kèm theo</div>
              <ul className="space-y-1 text-xs text-[var(--hp-ink-secondary)]">
                {currentRound.physicalChecks.map((c, i) => (
                  <li key={i}>• {c}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {currentRound.safetyNotes.length > 0 ? (
            <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 space-y-1.5">
              <div className="text-xs font-bold text-amber-900 dark:text-amber-200">Lưu ý an toàn &amp; vận hành</div>
              <ul className="space-y-1 text-xs text-amber-900 dark:text-amber-200">
                {currentRound.safetyNotes.map((n, i) => (
                  <li key={i}>▲ {n}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* CLOSED-LOOP TRIAL FEEDBACK PANEL — AI asks engineer for result & proposes next round */}
      <form
        id="calibration-feedback-form"
        onSubmit={handleRunRecalibration}
        className="rounded-2xl border-2 border-[var(--hp-blue)] bg-[var(--hp-panel)] p-4 sm:p-5 space-y-4"
      >
        <div className="space-y-1">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--hp-blue)]">
            Hỏi kết quả chạy thử &amp; Suy luận hiệu chỉnh vòng tiếp theo
          </div>
          <p className="text-sm font-semibold text-[var(--hp-ink)]">{latestRound.nextQuestion}</p>
        </div>

        {/* Multi-select symptom chips */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[var(--hp-muted)]">
            Nếu CHƯA ĐẠT, chọn triệu chứng thực tế bạn quan sát được (có thể chọn nhiều mục):
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {relevantSymptoms.map((sym) => {
              const active = selectedSymptoms.includes(sym.id);
              return (
                <button
                  key={sym.id}
                  type="button"
                  data-symptom={sym.id}
                  onClick={() => toggleSymptom(sym.id)}
                  className={`flex min-h-[44px] flex-col items-start justify-center rounded-xl border p-2.5 text-left transition-all ${
                    active
                      ? "border-[#0056b3] bg-[var(--hp-blue-soft)] text-[var(--hp-ink)]"
                      : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink-secondary)] hover:border-[var(--hp-blue-border)]"
                  }`}
                >
                  <span className="text-xs font-bold">
                    {active ? "✓ " : ""}
                    {sym.label}
                  </span>
                  <span className="mt-0.5 text-[11px] text-[var(--hp-muted)]">{sym.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quantitative measurements */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {!isPacker && !isCompressor ? (
            <>
              <div>
                <label htmlFor="fb-defect-pct" className="mb-1 block text-xs font-semibold text-[var(--hp-muted)]">
                  % Tạp chất còn sót (tuỳ chọn):
                </label>
                <input
                  id="fb-defect-pct"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={defectEscapePct}
                  onChange={(e) => setDefectEscapePct(e.target.value)}
                  placeholder="VD: 3.5"
                  className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="fb-good-reject-pct" className="mb-1 block text-xs font-semibold text-[var(--hp-muted)]">
                  % Hạt tốt lẫn trong phế (tuỳ chọn):
                </label>
                <input
                  id="fb-good-reject-pct"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={goodRejectPct}
                  onChange={(e) => setGoodRejectPct(e.target.value)}
                  placeholder="VD: 5.0"
                  className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] px-3 text-sm"
                />
              </div>
            </>
          ) : null}

          {isPacker ? (
            <div>
              <label htmlFor="fb-weight-err" className="mb-1 block text-xs font-semibold text-[var(--hp-muted)]">
                Độ lệch cân trung bình (±g):
              </label>
              <input
                id="fb-weight-err"
                type="number"
                step="1"
                value={weightErrorG}
                onChange={(e) => setWeightErrorG(e.target.value)}
                placeholder="VD: +35 hoặc -25"
                className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] px-3 text-sm"
              />
            </div>
          ) : null}

          <div>
            <label htmlFor="fb-air-mpa" className="mb-1 block text-xs font-semibold text-[var(--hp-muted)]">
              Áp khí đo thực tế khi chạy (MPa):
            </label>
            <input
              id="fb-air-mpa"
              type="number"
              step="0.05"
              min="0.1"
              max="1.2"
              value={measuredAirMpa}
              onChange={(e) => setMeasuredAirMpa(e.target.value)}
              placeholder="VD: 0.68"
              className="hp-mono min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] px-3 text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="fb-engineer-note" className="mb-1 block text-xs font-semibold text-[var(--hp-muted)]">
            Mô tả thêm tình trạng thực tế (tuỳ chọn):
          </label>
          <input
            id="fb-engineer-note"
            type="text"
            value={engineerNote}
            onChange={(e) => setEngineerNote(e.target.value)}
            placeholder="VD: Hạt sâu chấm nhỏ vẫn lọt 3%, van bắn hơi trễ vào đuôi hạt..."
            className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] px-3 text-sm"
          />
        </div>

        {/* Action Row: Recalibrate Next Round OR Save Achieved Recipe */}
        <div className="flex flex-col gap-3 border-t border-[var(--hp-border)] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              id="btn-recalibrate-next-round"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0056b3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004494] sm:text-sm"
            >
              <span>Chưa đạt → AI suy luận Vòng {latestRound.roundNo + 1}</span>
              <span aria-hidden="true">→</span>
            </button>

            {onAskCloudAboutRound ? (
              <button
                type="button"
                onClick={() => {
                  const summary = `Máy ${latestRound.modelCode} (Vòng ${latestRound.roundNo}). Thông số hiện nhập: ${latestRound.params.map((p) => `${p.label}=${p.value}${p.unit}`).join(", ")}. Triệu chứng thực tế: ${selectedSymptoms.join(", ") || engineerNote || "cần phân tích sâu thêm"}. % sót=${defectEscapePct || "?"}, % bắn nhầm=${goodRejectPct || "?"}. Hãy suy luận chuyên sâu nguyên nhân và đề xuất thông số tối ưu hơn.`;
                  onAskCloudAboutRound(summary);
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3.5 py-2 text-xs font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
              >
                Hỏi AI Agent phân tích sâu thêm
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[var(--hp-muted)]">
              <span>Ô nhớ:</span>
              <input
                type="number"
                min={1}
                max={40}
                value={recipeSlot}
                onChange={(e) => setRecipeSlot(Math.min(40, Math.max(1, Number(e.target.value) || 1)))}
                className="hp-touch hp-mono min-h-[44px] w-16 rounded-lg border border-[var(--hp-border-strong)] px-2 text-center text-xs font-bold"
              />
            </label>
            <button
              type="button"
              id="btn-save-calibrated-recipe"
              onClick={handleSaveAchievedRecipe}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 sm:text-sm"
            >
              ✓ Đã đạt — Lưu Recipe
            </button>
          </div>
        </div>

        {saveNotice ? (
          <div
            id="calibration-save-notice"
            role="status"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
          >
            {saveNotice}
          </div>
        ) : null}
      </form>
    </section>
  );
}
