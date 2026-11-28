"use client";

import { useMemo, useReducer, useState } from "react";
import { MACHINES, PENDING, inferHmiSystem } from "@/data";
import {
  buildWindowsMemoryMap,
  createWizard,
  describePoint,
  extractVncCode,
  findFreeMemorySlot,
  getControlPath,
  getHmiProfile,
  getLanRemoteDefaults,
  getStepControls,
  hasBlockingIssues,
  isReverseEject,
  linuxModelNames,
  quickTestSequence,
  recipeFromWizard,
  stepIssues,
  summarizeCalibration,
  validateRecipe,
  validateValveNumber,
  wizardReducer,
} from "@/lib/calibration-engine";
import { getDb, newId, nowIso } from "@/lib/db";
import { addPassportEvent, updatePassport } from "@/lib/passport";
import type {
  CalibrationSession,
  CalibrationValue,
  HmiControl,
  HmiSystem,
  Recipe,
  ValidationIssue,
  WizardState,
} from "@/types/contracts";
import { useLive } from "../hooks";
import { Icon } from "../icons";
import { PassportSelect } from "../PassportSelect";
import {
  Badge,
  Button,
  Card,
  CopyButton,
  Field,
  HmiBadge,
  IssueList,
  Notice,
  PageHeader,
  Segmented,
  StatusBadge,
  Toggle,
  cx,
} from "../ui";

interface WizardInit {
  system: HmiSystem;
  modelCode: string | null;
  passportId: string | null;
}

// ============================================================================
// Thiết lập
// ============================================================================

function Setup({ onStart }: { onStart: (init: WizardInit) => void }) {
  const [model, setModel] = useState("");
  const [passportId, setPassportId] = useState("");
  const [manual, setManual] = useState<HmiSystem>("windows");
  const inferred = model.trim() ? inferHmiSystem(model) : null;
  const system = inferred ?? manual;
  const codes = useMemo(() => MACHINES.filter((m) => m.hmiSystem).map((m) => m.code), []);

  return (
    <Card title="Chọn máy cần hiệu chỉnh">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onStart({ system, modelCode: model.trim() || null, passportId: passportId || null });
        }}
      >
        <PassportSelect
          id="cal-passport"
          value={passportId}
          onChange={(id, p) => {
            setPassportId(id);
            if (p) setModel(p.modelCode);
          }}
        />
        <Field label="Mã máy" htmlFor="cal-model" hint="Chọn trong danh mục hoặc gõ mã HMI BS/BF (vd. BS300DY-FX).">
          <input
            id="cal-model"
            className="input font-mono"
            list="cal-model-list"
            placeholder="RC6, NY3, BS300DY-FX…"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            autoComplete="off"
          />
          <datalist id="cal-model-list">
            {codes.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>

        {inferred ? (
          <Notice level="info" title={`Mã ${model.trim()} dùng ${inferred === "windows" ? "HMI Windows (RC/BS/BF đời cũ)" : "HMI Linux (AMD NY3)"}`} />
        ) : (
          <div className="flex flex-col gap-2">
            <p className="font-medium">
              {model.trim() ? `Chưa xác định hệ HMI cho "${model.trim()}" — chọn tay:` : "Hệ HMI:"}
            </p>
            <Segmented<HmiSystem>
              ariaLabel="Hệ HMI"
              value={manual}
              onChange={setManual}
              options={[
                { value: "windows", label: "HMI Windows" },
                { value: "linux", label: "HMI Linux" },
              ]}
            />
          </div>
        )}
        <Button type="submit" icon="chevronRight" className="self-start">
          Bắt đầu hiệu chỉnh
        </Button>
      </form>
    </Card>
  );
}

// ============================================================================
// Ô nhập theo loại control
// ============================================================================

function ControlInput({
  control,
  system,
  value,
  onSet,
  onUnset,
  linuxNames,
}: {
  control: HmiControl;
  system: HmiSystem;
  value: CalibrationValue | undefined;
  onSet: (v: CalibrationValue) => void;
  onUnset: () => void;
  linuxNames: string[];
}) {
  const id = `ctl-${control.id}`;
  const path = getControlPath(system, control.id);
  const meta: string[] = [];
  if (control.range) meta.push(`Dải ${control.range.min}–${control.range.max}`);
  if (control.default !== undefined) meta.push(`Mặc định ${String(control.default)}${control.unit ? ` ${control.unit}` : ""}`);

  let input: React.ReactNode;
  switch (control.kind) {
    case "number":
      input = (
        <div className="flex items-center gap-2">
          <input
            id={id}
            className="input max-w-48 font-mono text-lg"
            type="number"
            inputMode="decimal"
            step={control.integer ? 1 : "any"}
            value={typeof value === "number" ? value : ""}
            onChange={(e) => {
              if (e.target.value === "") onUnset();
              else {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) onSet(n);
              }
            }}
          />
          {control.unit && <span className="text-slate-700">{control.unit}</span>}
        </div>
      );
      break;
    case "enum":
      input =
        control.options && control.options.length > 0 ? (
          <Segmented
            ariaLabel={control.label}
            value={typeof value === "string" ? value : ""}
            onChange={(v) => onSet(v)}
            options={control.options.map((o) => ({ value: o.value, label: o.note ? `${o.label} (${o.note})` : o.label }))}
          />
        ) : (
          <input
            id={id}
            className="input"
            placeholder="Ghi đúng chế độ trên màn hình"
            value={typeof value === "string" ? value : ""}
            onChange={(e) => (e.target.value ? onSet(e.target.value) : onUnset())}
          />
        );
      break;
    case "toggle":
      input = <Toggle id={id} checked={value === true} onChange={(v) => onSet(v)} label={value === true ? "Bật" : "Tắt"} />;
      break;
    case "text":
    case "list":
      input = (
        <div className="flex flex-col gap-2">
          <input
            id={id}
            className="input"
            placeholder={control.id === "cau-hinh" ? 'Tên model trong "Cấu hình" (Add Model)' : ""}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => (e.target.value ? onSet(e.target.value) : onUnset())}
          />
          {control.id === "cau-hinh" && linuxNames.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <span className="text-sm text-slate-600">Đã có:</span>
              {linuxNames.map((n) => (
                <button key={n} type="button" className="min-h-9 rounded-full border border-slate-300 px-3 text-sm" onClick={() => onSet(n)}>
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>
      );
      break;
    case "action":
      input = (
        <Button variant={value === true ? "primary" : "secondary"} icon={value === true ? "check" : undefined} onClick={() => (value === true ? onUnset() : onSet(true))}>
          {value === true ? "Đã thao tác trên máy" : `Đánh dấu đã bấm "${control.label}"`}
        </Button>
      );
      break;
    default:
      input = null;
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <label htmlFor={control.kind === "enum" && control.options?.length ? undefined : id} className="text-lg font-semibold">
            {control.label}
          </label>
          {path.length > 1 && <p className="text-sm text-slate-600">{path.join(" › ")}</p>}
        </div>
        {control.status !== "verified" && <StatusBadge status={control.status} />}
      </div>
      {input}
      {meta.length > 0 && <p className="text-sm text-slate-700">{meta.join(" · ")}</p>}
      {control.references && control.references.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">Tham chiếu:</span>
          {control.references.map((r) => (
            <button
              key={`${r.value}-${r.label}`}
              type="button"
              className="min-h-9 rounded-full border border-brand/40 bg-brand-50 px-3 text-sm font-medium text-brand-dark"
              onClick={() => typeof r.value === "number" && onSet(r.value)}
            >
              {r.value} {r.label}
            </button>
          ))}
        </div>
      )}
      {control.id === "diem" && typeof value === "number" && (
        <p className="text-sm text-slate-700">
          Gần mốc {describePoint(value).nearest} ({describePoint(value).label}).
        </p>
      )}
      {control.id === "toi-sang" && value === "sang" && <Notice level="warning">Chế độ Sáng = bắn ngược.</Notice>}
      {control.note && <p className={cx("text-sm", control.status === "pending" ? "text-amber-900" : "text-slate-600")}>{control.note}</p>}
    </div>
  );
}

// ============================================================================
// Công cụ phụ
// ============================================================================

function MemoryGrid({ recipes, passportId, selected, onPick }: { recipes: Recipe[]; passportId: string | null; selected?: number; onPick: (slot: number) => void }) {
  const map = buildWindowsMemoryMap(recipes, passportId);
  const free = findFreeMemorySlot(recipes, passportId);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-slate-700">
        Ô có chấm xanh đã lưu công thức{passportId ? " cho máy này" : ""}. Ô trống đầu tiên: {free ?? "hết ô trống"}.
      </p>
      <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-10">
        {map.map((r, i) => {
          const slot = i + 1;
          return (
            <button
              key={slot}
              type="button"
              title={r ? `${slot}: ${r.name}` : `Ô ${slot} trống`}
              aria-label={r ? `Ô ${slot}: ${r.name}` : `Ô ${slot} trống`}
              aria-pressed={selected === slot}
              onClick={() => onPick(slot)}
              className={cx(
                "relative grid h-11 place-items-center rounded-md border font-mono text-sm font-semibold",
                selected === slot ? "border-brand bg-brand text-white" : r ? "border-green-300 bg-green-50 text-green-900" : "border-slate-200 bg-white text-slate-700",
              )}
            >
              {slot}
              {r && selected !== slot && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-green-600" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function VncHelper({ passportId }: { passportId: string | null }) {
  const [raw, setRaw] = useState("");
  const [saved, setSaved] = useState(false);
  const { code, issue } = extractVncCode(raw);
  return (
    <Card title='Htrợ từ xa (VNC)'>
      <p className="mb-2 text-slate-700">Bấm nút &quot;Htrợ từ xa&quot; trên HMI, gõ mã hiển thị, đọc 4 số cuối cho kỹ sư hỗ trợ.</p>
      <Field label="Mã trên màn hình" htmlFor="vnc-raw">
        <input id="vnc-raw" className="input font-mono" inputMode="numeric" value={raw} onChange={(e) => setRaw(e.target.value)} />
      </Field>
      {raw && (code ? <p className="mt-3 text-center font-mono text-5xl font-bold tracking-widest text-brand-dark">{code}</p> : issue && <IssueList issues={[issue]} />)}
      {code && passportId && (
        <Button
          variant="secondary"
          className="mt-3"
          icon={saved ? "check" : undefined}
          onClick={async () => {
            const db = getDb();
            const p = await db.passports.get(passportId);
            if (p) await db.passports.put(updatePassport(p, { remoteSupportCode: code }));
            setSaved(true);
          }}
        >
          {saved ? "Đã lưu vào Passport" : "Lưu vào Passport"}
        </Button>
      )}
    </Card>
  );
}

function QuickTest({ valveCount }: { valveCount: number }) {
  const [marks, setMarks] = useState<Record<number, "ok" | "fail">>({});
  const [single, setSingle] = useState("");
  const seq = quickTestSequence(valveCount);
  const ok = Object.values(marks).filter((m) => m === "ok").length;
  const fail = Object.entries(marks).filter(([, m]) => m === "fail").map(([v]) => Number(v));
  const singleIssue = single ? validateValveNumber(Number(single), valveCount) : null;
  return (
    <Card title={`Súng hơi — Kiểm tra nhanh 1 → ${valveCount}`}>
      <p className="mb-2 text-slate-700">Chạm 1 lần = đạt (xanh), 2 lần = lỗi (đỏ), 3 lần = xoá.</p>
      <p className="mb-2 font-medium">
        Đạt {ok}/{valveCount} · Lỗi {fail.length}
        {fail.length > 0 && <span className="text-red-800"> (van {fail.sort((a, b) => a - b).join(", ")})</span>}
      </p>
      <div className="grid max-h-72 grid-cols-8 gap-1 overflow-y-auto sm:grid-cols-12 lg:grid-cols-16">
        {seq.map((v) => (
          <button
            key={v}
            type="button"
            aria-label={`Van ${v}${marks[v] ? `: ${marks[v] === "ok" ? "đạt" : "lỗi"}` : ""}`}
            onClick={() =>
              setMarks((m) => {
                const next = { ...m };
                if (!m[v]) next[v] = "ok";
                else if (m[v] === "ok") next[v] = "fail";
                else delete next[v];
                return next;
              })
            }
            className={cx(
              "h-10 rounded border font-mono text-xs font-semibold",
              marks[v] === "ok" ? "border-green-400 bg-green-100 text-green-900" : marks[v] === "fail" ? "border-red-400 bg-red-100 text-red-900" : "border-slate-200 bg-white",
            )}
          >
            {v}
          </button>
        ))}
      </div>
      <Field label="Kiểm tra van khí đơn — số van" htmlFor="single-valve" className="mt-3" error={singleIssue?.message}>
        <input id="single-valve" className="input max-w-40 font-mono" type="number" inputMode="numeric" value={single} onChange={(e) => setSingle(e.target.value)} />
      </Field>
    </Card>
  );
}

function LanRemote() {
  const d = getLanRemoteDefaults();
  return (
    <Card title={`i › ${d.menuLabel}`}>
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-sm text-slate-600">IP mặc định</dt>
          <dd className="font-mono text-xl font-bold">{d.ip}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-600">Mật khẩu</dt>
          <dd className="font-mono text-xl font-bold">{d.password}</dd>
        </div>
      </dl>
      <div className="mt-2 flex flex-wrap gap-2">
        <CopyButton text={d.ip} label="Sao chép IP" />
      </div>
    </Card>
  );
}

// ============================================================================
// Lưu kết quả
// ============================================================================

function SavePanel({ state, init, startedAt, recipes, onDone }: { state: WizardState; init: WizardInit; startedAt: string; recipes: Recipe[]; onDone: () => void }) {
  const [name, setName] = useState("");
  const [product, setProduct] = useState("");
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [needConfirm, setNeedConfirm] = useState(false);
  const [saved, setSaved] = useState<Recipe | null>(null);
  const summary = summarizeCalibration(state.system, state.values);

  async function save(force: boolean) {
    const base = recipeFromWizard(state, { passportId: init.passportId, name, product: product || undefined });
    const now = nowIso();
    const sameSlot = state.system === "windows" ? recipes.find((r) => r.hmiSystem === "windows" && r.slot === base.slot) : undefined;
    const sameName = state.system === "linux" ? recipes.find((r) => r.hmiSystem === "linux" && r.name.trim().toLowerCase() === base.name.trim().toLowerCase()) : undefined;
    const existing = sameSlot ?? sameName;
    const recipe: Recipe = { ...base, id: newId(), createdAt: now, updatedAt: now };
    const found = validateRecipe(recipe, recipes, { modelCode: init.modelCode });
    setIssues(found);
    if (hasBlockingIssues(found)) return;
    if (!force && found.some((i) => i.level === "warning")) {
      setNeedConfirm(true);
      return;
    }
    const toSave: Recipe = existing ? { ...recipe, id: existing.id, createdAt: existing.createdAt } : recipe;
    const db = getDb();
    const session: CalibrationSession = {
      id: newId(),
      passportId: init.passportId,
      system: state.system,
      modelCode: init.modelCode,
      values: state.values,
      skippedSteps: state.skippedSteps,
      issues: state.issues,
      recipeId: toSave.id,
      startedAt,
      finishedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction("rw", [db.recipes, db.calibrationSessions, db.passports], async () => {
      await db.recipes.put(toSave);
      await db.calibrationSessions.add(session);
      if (init.passportId) {
        const p = await db.passports.get(init.passportId);
        if (p) {
          const where = toSave.slot != null ? `ô nhớ ${toSave.slot}` : `cấu hình "${toSave.name}"`;
          await db.passports.put(addPassportEvent(p, { kind: "hieu-chinh", summary: `${getHmiProfile(state.system).title} — ${where}` }));
        }
      }
    });
    setSaved(toSave);
    setNeedConfirm(false);
  }

  if (saved) {
    return (
      <Card title="Đã lưu công thức">
        <Notice level="info" title={saved.slot != null ? `Cđ bộ nhớ — ô ${saved.slot}: ${saved.name}` : `Cấu hình: ${saved.name}`}>
          Đã ghi phiên hiệu chỉnh{init.passportId ? " và sự kiện vào Passport" : ""}.
        </Notice>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyButton text={summary} label="Sao chép tóm tắt" />
          <Button onClick={onDone} icon="plus">
            Hiệu chỉnh máy khác
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card title="Hoàn tất — lưu công thức">
      <pre className="mb-3 overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{summary}</pre>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={state.system === "windows" ? "Nhãn gợi nhớ (tùy chọn)" : "Tên cấu hình"} htmlFor="rcp-name" hint={state.system === "linux" ? "Bỏ trống ⇒ dùng tên đã nhập ở bước Cấu hình." : undefined}>
          <input id="rcp-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Sản phẩm" htmlFor="rcp-product">
          <input id="rcp-product" className="input" placeholder="vd. Hạt điều W320" value={product} onChange={(e) => setProduct(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3">
        <IssueList issues={issues} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {needConfirm ? (
          <Button onClick={() => save(true)} icon="check">
            Vẫn lưu (ghi đè)
          </Button>
        ) : (
          <Button onClick={() => save(false)} icon="check">
            Lưu công thức
          </Button>
        )}
        <CopyButton text={summary} label="Sao chép tóm tắt" />
      </div>
    </Card>
  );
}

// ============================================================================
// Wizard
// ============================================================================

function Wizard({ init, onReset }: { init: WizardInit; onReset: () => void }) {
  const [state, dispatch] = useReducer(wizardReducer, init, (i) => createWizard(i.system, { modelCode: i.modelCode }));
  const [startedAt] = useState(() => nowIso());
  const [command, setCommand] = useState("");
  const profile = getHmiProfile(state.system);
  const step = profile.wizard.steps[state.currentStep - 1];
  const controls = getStepControls(state);
  const issues = stepIssues(state);
  const recipes = useLive(
    (db) => (init.passportId ? db.recipes.where("passportId").equals(init.passportId).toArray() : db.recipes.filter((r) => r.passportId === null).toArray()),
    [init.passportId],
  );
  const linuxNames = linuxModelNames(recipes ?? [], init.passportId);
  const hasSkip = profile.wizard.skipCommands.some((c) => c.fromStep === state.currentStep);
  const isLast = state.currentStep === state.totalSteps;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <HmiBadge system={state.system} />
            {init.modelCode && <Badge tone="slate">Máy {init.modelCode}</Badge>}
            {profile.wizard.status === "pending" && <Badge tone="amber">Luồng đề xuất</Badge>}
          </div>
          <Button variant="ghost" onClick={onReset}>
            Đổi máy
          </Button>
        </div>
        <ol className="mt-3 flex flex-wrap gap-2" aria-label="Các bước">
          {profile.wizard.steps.map((s) => {
            const done = state.completedSteps.includes(s.index);
            const skipped = state.skippedSteps.includes(s.index);
            const cur = s.index === state.currentStep;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "GOTO", step: s.index })}
                  aria-current={cur ? "step" : undefined}
                  className={cx(
                    "flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm font-medium",
                    cur ? "border-brand bg-brand text-white" : done ? "border-green-300 bg-green-50 text-green-900" : skipped ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-300 bg-white",
                  )}
                >
                  <span className="font-bold">{s.index}</span>
                  {done ? "Xong" : skipped ? "Bỏ qua" : cur ? "Đang làm" : "Chưa làm"}
                </button>
              </li>
            );
          })}
        </ol>
      </Card>

      {step && (
        <Card title={step.title}>
          <p className="mb-3 text-slate-700">{step.description}</p>
          {profile.wizard.status === "pending" && profile.wizard.note && <p className="mb-3 text-sm text-amber-900">{profile.wizard.note}</p>}
          <div className="flex flex-col gap-3">
            {controls.map((c) => (
              <div key={c.id}>
                <ControlInput
                  control={c}
                  system={state.system}
                  value={state.values[c.id]}
                  onSet={(v) => dispatch({ type: "SET_VALUE", controlId: c.id, value: v })}
                  onUnset={() => dispatch({ type: "UNSET_VALUE", controlId: c.id })}
                  linuxNames={linuxNames}
                />
                {c.id === "cd-bo-nho" && recipes && (
                  <div className="mt-2">
                    <MemoryGrid
                      recipes={recipes}
                      passportId={init.passportId}
                      selected={typeof state.values["cd-bo-nho"] === "number" ? (state.values["cd-bo-nho"] as number) : undefined}
                      onPick={(slot) => dispatch({ type: "SET_VALUE", controlId: "cd-bo-nho", value: slot })}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {issues.length > 0 && (
            <div className="mt-3">
              <IssueList issues={issues} />
            </div>
          )}

          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!command.trim()) return;
              dispatch({ type: "COMMAND", text: command });
              setCommand("");
            }}
          >
            <label htmlFor="wiz-cmd" className="sr-only">
              Lệnh nhanh
            </label>
            <input
              id="wiz-cmd"
              className="input"
              placeholder={state.system === "windows" ? 'Lệnh: "xuất luôn", "tiếp", "quay lại", "bước 2"' : 'Lệnh: "tiếp", "quay lại", "bước 3"'}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
            />
            <Button type="submit" variant="secondary" icon="send" aria-label="Gửi lệnh" />
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="ghost" icon="chevronLeft" disabled={state.currentStep === 1} onClick={() => dispatch({ type: "BACK" })}>
              Quay lại
            </Button>
            {hasSkip && (
              <Button variant="secondary" onClick={() => dispatch({ type: "XUAT_LUON" })}>
                Xuất luôn (bỏ qua Bước {state.currentStep})
              </Button>
            )}
            {!isLast ? (
              <Button icon="chevronRight" onClick={() => dispatch({ type: "NEXT" })}>
                Tiếp
              </Button>
            ) : (
              <Button icon="check" onClick={() => dispatch({ type: "FINISH" })}>
                Hoàn tất
              </Button>
            )}
          </div>
        </Card>
      )}

      {state.finished && recipes && <SavePanel state={state} init={init} startedAt={startedAt} recipes={recipes} onDone={onReset} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {state.system === "windows" ? (
          <VncHelper passportId={init.passportId} />
        ) : (
          <>
            <LanRemote />
            <Card title="Lưu ý HMI Linux">
              <ul className="list-disc pl-5 text-slate-800">
                <li>Tối / Sáng: Sáng = bắn ngược{isReverseEject(state.values) ? " (đang chọn Sáng)" : ""}.</li>
                <li>Lây nhiễm: 0–16.</li>
                <li>Thổi bụi chuẩn: Chu kỳ thổi 15 s, Thời gian cách 8 phút.</li>
                <li>Ngưỡng Khí áp (i › Trạng thái): {PENDING}.</li>
              </ul>
            </Card>
          </>
        )}
      </div>
      {state.system === "linux" && <QuickTest valveCount={state.context.valveCount ?? 192} />}
    </div>
  );
}

export function CalibrationScreen() {
  const [init, setInit] = useState<WizardInit | null>(null);
  const [key, setKey] = useState(0);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Hiệu chỉnh máy"
        subtitle={
          <span className="inline-flex items-center gap-1">
            <Icon name="sliders" size={18} /> Dual-HMI: Windows (RC/BS/BF đời cũ) ↔ Linux (AMD NY3)
          </span>
        }
      />
      {init ? (
        <Wizard
          key={key}
          init={init}
          onReset={() => {
            setInit(null);
            setKey((k) => k + 1);
          }}
        />
      ) : (
        <Setup onStart={setInit} />
      )}
    </div>
  );
}
