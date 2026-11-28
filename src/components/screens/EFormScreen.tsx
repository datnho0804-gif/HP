"use client";

import { useMemo, useState } from "react";
import { EFORM_DEFINITIONS, EFORM_TYPES, PENDING, findInverterFault } from "@/data";
import { SETTING_KEYS, getDb, nowIso } from "@/lib/db";
import {
  EFORM_PASSPORT_EVENT,
  EFORM_STATUS_LABELS,
  buildEFormText,
  createEFormRecord,
  eformSummary,
  prefillEFormValues,
  validateEForm,
} from "@/lib/eform-engine";
import { addPassportEvent } from "@/lib/passport";
import { pendingXuatLenhMovements } from "@/lib/spare-parts-log";
import { formatDateVi } from "@/lib/text";
import type { EFormFieldDef, EFormFieldValue, EFormRecord, EFormStatus, EFormType, ValidationIssue } from "@/types/contracts";
import { BaseLinkAction, baseLinkByKey } from "../BaseLinks";
import { readSetting, useLive } from "../hooks";
import { PassportSelect } from "../PassportSelect";
import { Badge, Button, Card, CopyButton, EmptyState, Field, IssueList, Loading, Notice, PageHeader, StatusBadge, Toggle, cx } from "../ui";

const SOURCE_HINT: Record<NonNullable<EFormFieldDef["source"]>, string> = {
  "sample-calculator": "Tự điền từ Tính mẫu",
  passport: "Tự điền từ Passport",
  "spare-parts": "Có thể điền từ Vật tư",
  settings: "Tự điền từ Cài đặt",
  calibration: "Từ Hiệu chỉnh",
};

function FieldInput({
  field,
  value,
  onChange,
  error,
}: {
  field: EFormFieldDef;
  value: EFormFieldValue | undefined;
  onChange: (v: EFormFieldValue) => void;
  error?: string;
}) {
  const id = `ef-${field.id}`;
  const str = value === null || value === undefined ? "" : String(value);
  let control: React.ReactNode;
  switch (field.type) {
    case "textarea":
      control = <textarea id={id} className="input" value={str} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} />;
      break;
    case "number":
    case "percent":
      control = (
        <div className="flex items-center gap-2">
          <input
            id={id}
            className="input font-mono"
            type="text"
            inputMode="decimal"
            value={str}
            onChange={(e) => {
              const t = e.target.value.trim().replace(",", ".");
              onChange(t === "" ? null : Number.isFinite(Number(t)) ? Number(t) : e.target.value);
            }}
            aria-invalid={error ? true : undefined}
          />
          {field.unit && <span className="text-slate-700">{field.unit}</span>}
        </div>
      );
      break;
    case "date":
      control = <input id={id} className="input" type="date" value={str} onChange={(e) => onChange(e.target.value || null)} aria-invalid={error ? true : undefined} />;
      break;
    case "datetime":
      control = <input id={id} className="input" type="datetime-local" value={str} onChange={(e) => onChange(e.target.value || null)} />;
      break;
    case "select":
      control = (
        <select id={id} className="input" value={str} onChange={(e) => onChange(e.target.value || null)} aria-invalid={error ? true : undefined}>
          <option value="">— Chọn —</option>
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {field.id === "heHmi" ? (o === "windows" ? "HMI Windows" : "HMI Linux") : o}
            </option>
          ))}
        </select>
      );
      break;
    case "checkbox":
      return <Toggle id={id} checked={value === true} onChange={(v) => onChange(v)} label={field.label} />;
    default:
      control = <input id={id} className="input" value={str} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} />;
  }
  const hint = [field.source ? SOURCE_HINT[field.source] : null, field.note].filter(Boolean).join(" · ") || undefined;
  return (
    <Field label={field.label} htmlFor={id} required={field.required} hint={hint} error={error}>
      {control}
      {field.id === "maLoi" && typeof value === "string" && findInverterFault(value) && (
        <p className="text-sm text-brand-dark">Biến tần Inovance: {findInverterFault(value)?.name} (xem Chẩn đoán)</p>
      )}
    </Field>
  );
}

function Editor({ record, onClose }: { record: EFormRecord; onClose: () => void }) {
  const def = EFORM_DEFINITIONS[record.type];
  const [values, setValues] = useState<Record<string, EFormFieldValue>>(record.values);
  const [dirty, setDirty] = useState(false);
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);
  const issues = useMemo(() => validateEForm(def, values), [def, values]);
  const errorOf = (id: string) => (tried ? issues.find((i) => i.field === id && i.level === "error")?.message : undefined);
  const current: EFormRecord = { ...record, values };
  const text = buildEFormText(current, def);


  async function persist(patch: Partial<EFormRecord> = {}) {
    const db = getDb();
    const next: EFormRecord = { ...record, ...patch, values, updatedAt: nowIso() };
    await db.eforms.put(next);
    setDirty(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    return next;
  }

  async function finish() {
    setTried(true);
    if (issues.some((i) => i.level === "error")) return;
    const next = await persist({ status: "hoan-tat" });
    if (next.passportId && record.status === "nhap") {
      const db = getDb();
      const p = await db.passports.get(next.passportId);
      if (p) await db.passports.put(addPassportEvent(p, { kind: EFORM_PASSPORT_EVENT[next.type], summary: `${def.title} hoàn tất`, eformId: next.id }));
    }
  }

  async function fillSpareParts(fieldId: string) {
    const db = getDb();
    const [pending, items] = await Promise.all([pendingXuatLenhMovements(db), db.sparePartItems.toArray()]);
    const byId = new Map(items.map((i) => [i.id, i]));
    const lines = pending.map((m) => {
      const it = byId.get(m.itemId);
      return `${it?.code ?? "?"} — ${it?.name ?? "?"} × ${m.qty} ${it?.unit ?? ""}`.trim();
    });
    setValues((v) => ({ ...v, [fieldId]: lines.length ? lines.join("\n") : "(Không có vật tư xuất dùng chưa xuất lệnh)" }));
    setDirty(true);
  }

  return (
    <div className="flex flex-col gap-4">
      <Card
        title={def.title}
        actions={
          <Button variant="ghost" icon="chevronLeft" onClick={onClose}>
            Danh sách
          </Button>
        }
      >
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Badge tone={record.status === "nhap" ? "amber" : "green"}>{EFORM_STATUS_LABELS[record.status]}</Badge>
          <StatusBadge status={def.status} />
          {def.baseLinkKey && <Badge tone="brand">Base.vn: {baseLinkByKey(def.baseLinkKey).label}</Badge>}
        </div>
        {def.note && <p className="mb-3 text-sm text-amber-900">{def.note}</p>}
        <form
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void persist();
          }}
        >
          {def.fields.map((f) => (
            <div key={f.id} className={cx(f.type === "textarea" && "sm:col-span-2")}>
              <FieldInput
                field={f}
                value={values[f.id]}
                error={errorOf(f.id)}
                onChange={(v) => {
                  setValues((s) => ({ ...s, [f.id]: v }));
                  setDirty(true);
                }}
              />
              {f.source === "spare-parts" && (
                <Button variant="ghost" className="mt-1" icon="box" onClick={() => fillSpareParts(f.id)}>
                  Điền từ vật tư xuất dùng
                </Button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" variant={dirty ? "primary" : "secondary"} icon={saved ? "check" : undefined}>
              {saved ? "Đã lưu" : "Lưu nháp"}
            </Button>
            {record.status === "nhap" && (
              <Button variant="secondary" icon="check" onClick={finish}>
                Hoàn tất
              </Button>
            )}
          </div>
        </form>
        {tried && issues.length > 0 && (
          <div className="mt-3">
            <IssueList issues={issues as ValidationIssue[]} />
          </div>
        )}
      </Card>

      <Card title="Gửi sang Base.vn">
        <p className="mb-2 text-slate-700">Sao chép văn bản, mở quy trình Base.vn tương ứng rồi dán vào.</p>
        <pre className="mb-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{text}</pre>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={text} label="Sao chép văn bản" variant="primary" />
          {def.baseLinkKey && <BaseLinkAction link={baseLinkByKey(def.baseLinkKey)} compact />}
          {record.status !== "da-gui-base" && (
            <Button
              variant="secondary"
              onClick={async () => {
                setTried(true);
                if (issues.some((i) => i.level === "error")) return;
                await persist({ status: "da-gui-base", submittedToBaseAt: nowIso() });
              }}
            >
              Đánh dấu đã gửi Base.vn
            </Button>
          )}
        </div>
        {record.submittedToBaseAt && <p className="mt-2 text-sm text-slate-600">Đã gửi: {formatDateVi(record.submittedToBaseAt)}</p>}
      </Card>

      <Button
        variant="danger"
        icon="trash"
        className="self-start"
        onClick={async () => {
          if (!window.confirm(`Xoá ${def.title} này?`)) return;
          await getDb().eforms.delete(record.id);
          onClose();
        }}
      >
        Xoá E-Form
      </Button>
    </div>
  );
}

type TypeFilter = EFormType | "all";
type StatusFilter = EFormStatus | "all";

export function EFormScreen() {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [newType, setNewType] = useState<EFormType>("phieu-mo-may");
  const [newPassport, setNewPassport] = useState("");
  const records = useLive((db) => db.eforms.orderBy("updatedAt").reverse().toArray());
  const open = records?.find((r) => r.id === openId) ?? null;

  const list = (records ?? []).filter((r) => (typeFilter === "all" || r.type === typeFilter) && (statusFilter === "all" || r.status === statusFilter));

  async function createNew() {
    const db = getDb();
    const passport = newPassport ? ((await db.passports.get(newPassport)) ?? null) : null;
    const technicianName = await readSetting<string>(SETTING_KEYS.technicianName, "");
    const rec = createEFormRecord(newType, { passportId: newPassport || null, values: prefillEFormValues(EFORM_DEFINITIONS[newType], { passport, technicianName }) });
    await db.eforms.add(rec);
    setOpenId(rec.id);
  }

  if (open) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="E-Form" subtitle={eformSummary(open)} />
        <Editor key={open.id} record={open} onClose={() => setOpenId(null)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="E-Form" subtitle="7 biểu mẫu hiện trường — lưu nháp offline, hoàn tất rồi gửi sang Base.vn." />

      <Card title="Tạo E-Form mới">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Loại biểu mẫu" htmlFor="ef-new-type">
            <select id="ef-new-type" className="input" value={newType} onChange={(e) => setNewType(e.target.value as EFormType)}>
              {EFORM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EFORM_DEFINITIONS[t].title}
                </option>
              ))}
            </select>
          </Field>
          <PassportSelect id="ef-new-passport" value={newPassport} onChange={(id) => setNewPassport(id)} />
        </div>
        <p className="mt-2 text-sm text-slate-600">{EFORM_DEFINITIONS[newType].description}</p>
        <Button className="mt-3" icon="plus" onClick={createNew}>
          Tạo nháp
        </Button>
      </Card>

      <div className="flex flex-col gap-2">
        <div className="-mx-4 overflow-x-auto px-4">
          <div className="flex w-max gap-2" role="tablist" aria-label="Lọc loại E-Form">
            {(["all", ...EFORM_TYPES] as TypeFilter[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={typeFilter === t}
                onClick={() => setTypeFilter(t)}
                className={cx(
                  "min-h-11 whitespace-nowrap rounded-full border px-4 font-medium",
                  typeFilter === t ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-800",
                )}
              >
                {t === "all" ? "Tất cả" : EFORM_DEFINITIONS[t].shortTitle}
              </button>
            ))}
          </div>
        </div>
        <select aria-label="Lọc trạng thái" className="input max-w-60" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
          <option value="all">Mọi trạng thái</option>
          {Object.entries(EFORM_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>

      {!records ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState title={records.length === 0 ? "Chưa có E-Form nào" : "Không có E-Form phù hợp bộ lọc"}>
          E-Form cũng được tạo từ màn Tính mẫu (BB Chạy thử, Form lưu mẫu) và từ Passport máy.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {list.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setOpenId(r.id)}
                className="flex w-full min-h-16 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left hover:border-brand/50"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">{EFORM_DEFINITIONS[r.type].title}</span>
                  <span className="block truncate text-sm text-slate-700">{eformSummary(r)}</span>
                  <span className="block text-sm text-slate-500">Cập nhật {formatDateVi(r.updatedAt)}</span>
                </span>
                <Badge tone={r.status === "nhap" ? "amber" : r.status === "hoan-tat" ? "green" : "brand"}>{EFORM_STATUS_LABELS[r.status]}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Notice level="info">Khung trường E-Form là đề xuất — mẫu chính thức: {PENDING}.</Notice>
    </div>
  );
}
