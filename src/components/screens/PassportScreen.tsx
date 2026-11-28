"use client";

import { useMemo, useState } from "react";
import { EFORM_DEFINITIONS, EFORM_TYPES, FAMILY_LABELS, MACHINES, normalizeModelCode } from "@/data";
import { buildWindowsMemoryMap, linuxModelNames } from "@/lib/calibration-engine";
import { SETTING_KEYS, getDb } from "@/lib/db";
import { EFORM_STATUS_LABELS, createEFormRecord, prefillEFormValues } from "@/lib/eform-engine";
import { PASSPORT_EVENT_LABELS, addPassportEvent, createPassport, updatePassport, validatePassport, type PassportInput } from "@/lib/passport";
import { formatDateVi } from "@/lib/text";
import type { EFormType, HmiSystem, MachinePassport, PassportEventKind } from "@/types/contracts";
import { readSetting, useLive } from "../hooks";
import { Icon } from "../icons";
import { usePassports } from "../PassportSelect";
import { Badge, Button, Card, EmptyState, Field, HmiBadge, IssueList, Loading, Notice, PageHeader, cx } from "../ui";

type Draft = {
  modelCode: string;
  serial: string;
  customerName: string;
  customerAddress: string;
  customerContact: string;
  installDate: string;
  warrantyUntil: string;
  hmiSystem: "" | HmiSystem;
  lanIp: string;
  notes: string;
};

const EMPTY_DRAFT: Draft = {
  modelCode: "",
  serial: "",
  customerName: "",
  customerAddress: "",
  customerContact: "",
  installDate: "",
  warrantyUntil: "",
  hmiSystem: "",
  lanIp: "",
  notes: "",
};

function toDraft(p: MachinePassport): Draft {
  return {
    modelCode: p.modelCode,
    serial: p.serial,
    customerName: p.customerName,
    customerAddress: p.customerAddress ?? "",
    customerContact: p.customerContact ?? "",
    installDate: p.installDate ?? "",
    warrantyUntil: p.warrantyUntil ?? "",
    hmiSystem: p.hmiSystem ?? "",
    lanIp: p.lanIp ?? "",
    notes: p.notes ?? "",
  };
}

function fromDraft(d: Draft): PassportInput {
  return {
    modelCode: d.modelCode,
    serial: d.serial,
    customerName: d.customerName,
    customerAddress: d.customerAddress.trim() || undefined,
    customerContact: d.customerContact.trim() || undefined,
    installDate: d.installDate || null,
    warrantyUntil: d.warrantyUntil || null,
    hmiSystem: d.hmiSystem || undefined,
    lanIp: d.lanIp.trim() || null,
    notes: d.notes.trim() || undefined,
  };
}


function PassportForm({ initial, onSave, onCancel, submitLabel }: { initial: Draft; onSave: (d: Draft) => Promise<void>; onCancel?: () => void; submitLabel: string }) {
  const [d, setD] = useState<Draft>(initial);
  const [tried, setTried] = useState(false);
  const issues = validatePassport(fromDraft(d));
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setD((s) => ({ ...s, [k]: e.target.value }));
  const err = (f: string) => (tried ? issues.find((i) => i.field === f && i.level === "error")?.message : undefined);
  const codes = useMemo(() => MACHINES.map((m) => m.code), []);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setTried(true);
        if (issues.some((i) => i.level === "error")) return;
        await onSave(d);
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Mã máy" htmlFor="pp-model" required error={err("modelCode")}>
          <input id="pp-model" className="input font-mono" list="pp-model-list" value={d.modelCode} onChange={set("modelCode")} autoComplete="off" />
          <datalist id="pp-model-list">
            {codes.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Số serial" htmlFor="pp-serial">
          <input id="pp-serial" className="input font-mono" value={d.serial} onChange={set("serial")} />
        </Field>
        <Field label="Khách hàng" htmlFor="pp-cust" required error={err("customerName")}>
          <input id="pp-cust" className="input" value={d.customerName} onChange={set("customerName")} />
        </Field>
        <Field label="Liên hệ" htmlFor="pp-contact">
          <input id="pp-contact" className="input" value={d.customerContact} onChange={set("customerContact")} />
        </Field>
        <Field label="Địa chỉ lắp đặt" htmlFor="pp-addr" className="sm:col-span-2">
          <input id="pp-addr" className="input" value={d.customerAddress} onChange={set("customerAddress")} />
        </Field>
        <Field label="Ngày lắp đặt" htmlFor="pp-install">
          <input id="pp-install" className="input" type="date" value={d.installDate} onChange={set("installDate")} />
        </Field>
        <Field label="Bảo hành đến" htmlFor="pp-warranty">
          <input id="pp-warranty" className="input" type="date" value={d.warrantyUntil} onChange={set("warrantyUntil")} />
        </Field>
        <Field label="Hệ HMI" htmlFor="pp-hmi" hint="Để trống ⇒ tự suy theo mã máy.">
          <select id="pp-hmi" className="input" value={d.hmiSystem} onChange={set("hmiSystem")}>
            <option value="">Tự động</option>
            <option value="windows">HMI Windows</option>
            <option value="linux">HMI Linux</option>
          </select>
        </Field>
        <Field label="IP ĐK từ xa (Linux)" htmlFor="pp-ip" hint="Bỏ trống nếu dùng mặc định 192.168.1.100.">
          <input id="pp-ip" className="input font-mono" inputMode="decimal" value={d.lanIp} onChange={set("lanIp")} />
        </Field>
        <Field label="Ghi chú" htmlFor="pp-notes" className="sm:col-span-2">
          <textarea id="pp-notes" className="input" value={d.notes} onChange={set("notes")} />
        </Field>
      </div>
      {tried && <IssueList issues={issues.filter((i) => i.level !== "error")} />}
      {!tried && issues.some((i) => i.level === "info") && <IssueList issues={issues.filter((i) => i.level === "info")} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" icon="check">
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Huỷ
          </Button>
        )}
      </div>
    </form>
  );
}

function BoardVersions({ p }: { p: MachinePassport }) {
  const [board, setBoard] = useState("");
  const [version, setVersion] = useState("");
  const rows = p.boardVersions ?? [];
  const save = (boardVersions: NonNullable<MachinePassport["boardVersions"]>) => getDb().passports.put(updatePassport(p, { boardVersions }));
  return (
    <Card title="TT phiên bản (HMI Linux › i)">
      {rows.length === 0 ? (
        <p className="mb-2 text-slate-600">Chưa ghi nhận bo mạch nào.</p>
      ) : (
        <ul className="mb-3 flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={`${r.board}-${i}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <span>
                <span className="font-semibold">{r.board}</span> {r.version && <span className="font-mono text-sm">{r.version}</span>}
              </span>
              <span className="flex gap-2">
                <Button variant={r.ok ? "primary" : "danger"} onClick={() => save(rows.map((x, k) => (k === i ? { ...x, ok: !x.ok } : x)))}>
                  {r.ok ? "✓ Đạt" : "✗ Chưa đạt"}
                </Button>
                <Button variant="ghost" icon="trash" aria-label={`Xoá ${r.board}`} onClick={() => save(rows.filter((_, k) => k !== i))} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!board.trim()) return;
          await save([...rows, { board: board.trim(), ok: true, version: version.trim() || undefined }]);
          setBoard("");
          setVersion("");
        }}
      >
        <Field label="Tên bo" htmlFor="bv-board" className="min-w-32 flex-1">
          <input id="bv-board" className="input" value={board} onChange={(e) => setBoard(e.target.value)} />
        </Field>
        <Field label="Phiên bản" htmlFor="bv-ver" className="min-w-32 flex-1">
          <input id="bv-ver" className="input font-mono" value={version} onChange={(e) => setVersion(e.target.value)} />
        </Field>
        <Button type="submit" variant="secondary" icon="plus">
          Thêm bo
        </Button>
      </form>
    </Card>
  );
}

function Events({ p }: { p: MachinePassport }) {
  const [kind, setKind] = useState<PassportEventKind>("khac");
  const [summary, setSummary] = useState("");
  return (
    <Card title="Dòng sự kiện">
      <form
        className="mb-3 grid gap-2 sm:grid-cols-[12rem_1fr_auto] sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!summary.trim()) return;
          await getDb().passports.put(addPassportEvent(p, { kind, summary }));
          setSummary("");
        }}
      >
        <Field label="Loại" htmlFor="ev-kind">
          <select id="ev-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as PassportEventKind)}>
            {Object.entries(PASSPORT_EVENT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Nội dung" htmlFor="ev-sum">
          <input id="ev-sum" className="input" value={summary} onChange={(e) => setSummary(e.target.value)} />
        </Field>
        <Button type="submit" variant="secondary" icon="plus">
          Ghi
        </Button>
      </form>
      {p.events.length === 0 ? (
        <p className="text-slate-600">Chưa có sự kiện.</p>
      ) : (
        <ol className="flex flex-col gap-2 border-l-2 border-brand-100 pl-4">
          {p.events.map((e) => (
            <li key={e.id}>
              <p className="text-sm text-slate-600">
                {formatDateVi(e.at)} · <span className="font-semibold text-slate-800">{PASSPORT_EVENT_LABELS[e.kind]}</span>
              </p>
              <p>{e.summary}</p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Linked({ p }: { p: MachinePassport }) {
  const data = useLive(
    async (db) => ({
      recipes: await db.recipes.where("passportId").equals(p.id).toArray(),
      eforms: await db.eforms.where("passportId").equals(p.id).reverse().sortBy("updatedAt"),
    }),
    [p.id],
  );
  const [type, setType] = useState<EFormType>("phieu-kiem-tra-bao-duong");
  const [msg, setMsg] = useState<string | null>(null);
  if (!data) return <Loading />;
  const used = buildWindowsMemoryMap(data.recipes, p.id)
    .map((r, i) => (r ? { slot: i + 1, name: r.name } : null))
    .filter((x): x is { slot: number; name: string } => x !== null);
  const names = linuxModelNames(data.recipes, p.id);

  return (
    <>
      <Card title="Công thức đã lưu">
        {used.length === 0 && names.length === 0 ? (
          <p className="text-slate-600">Chưa có — lưu từ màn Hiệu chỉnh.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {used.map((u) => (
              <li key={u.slot}>
                <Badge tone="brand">
                  Ô {u.slot}: {u.name}
                </Badge>
              </li>
            ))}
            {names.map((n) => (
              <li key={n}>
                <Badge tone="brand">Cấu hình: {n}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="E-Form của máy">
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <Field label="Loại E-Form" htmlFor="pp-ef-type" className="min-w-48 flex-1">
            <select id="pp-ef-type" className="input" value={type} onChange={(e) => setType(e.target.value as EFormType)}>
              {EFORM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EFORM_DEFINITIONS[t].title}
                </option>
              ))}
            </select>
          </Field>
          <Button
            icon="plus"
            onClick={async () => {
              const technicianName = await readSetting<string>(SETTING_KEYS.technicianName, "");
              const rec = createEFormRecord(type, { passportId: p.id, values: prefillEFormValues(EFORM_DEFINITIONS[type], { passport: p, technicianName }) });
              await getDb().eforms.add(rec);
              setMsg(`Đã tạo nháp ${EFORM_DEFINITIONS[type].title} — mở mục E-Form để điền tiếp.`);
            }}
          >
            Tạo nháp
          </Button>
        </div>
        {msg && <Notice level="info">{msg}</Notice>}
        {data.eforms.length > 0 && (
          <ul className="mt-3 flex flex-col divide-y divide-slate-100">
            {data.eforms.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {EFORM_DEFINITIONS[e.type].shortTitle} · {formatDateVi(e.updatedAt)}
                </span>
                <Badge tone={e.status === "nhap" ? "amber" : "green"}>{EFORM_STATUS_LABELS[e.status]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Detail({ p, onBack }: { p: MachinePassport; onBack: () => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" icon="chevronLeft" className="self-start lg:hidden" onClick={onBack}>
        Danh sách
      </Button>
      <Card
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.modelCode} <span className="font-mono text-base font-normal text-slate-600">S/N {p.serial || "—"}</span>
          </span>
        }
        actions={
          !editing && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Sửa
            </Button>
          )
        }
      >
        {editing ? (
          <PassportForm
            initial={toDraft(p)}
            submitLabel="Lưu thay đổi"
            onCancel={() => setEditing(false)}
            onSave={async (d) => {
              const input = fromDraft(d);
              const fresh = createPassport(input);
              await getDb().passports.put(updatePassport(p, { ...input, modelCode: fresh.modelCode, family: fresh.family, hmiSystem: fresh.hmiSystem }));
              setEditing(false);
            }}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-1.5">
              <HmiBadge system={p.hmiSystem} />
              {p.family && <Badge>{FAMILY_LABELS[p.family]}</Badge>}
              {p.remoteSupportCode && <Badge tone="slate">Htrợ từ xa: {p.remoteSupportCode}</Badge>}
            </div>
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-slate-600">Khách hàng</dt>
                <dd className="font-medium">{p.customerName}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">Liên hệ</dt>
                <dd>{p.customerContact || "—"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-sm text-slate-600">Địa chỉ</dt>
                <dd>{p.customerAddress || "—"}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">Lắp đặt</dt>
                <dd>{p.installDate ? formatDateVi(p.installDate) : "—"}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">Bảo hành đến</dt>
                <dd>{p.warrantyUntil ? formatDateVi(p.warrantyUntil) : "—"}</dd>
              </div>
              {p.hmiSystem === "linux" && (
                <div>
                  <dt className="text-sm text-slate-600">IP ĐK từ xa</dt>
                  <dd className="font-mono">{p.lanIp || "192.168.1.100 (mặc định)"}</dd>
                </div>
              )}
            </dl>
            {p.notes && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2">{p.notes}</p>}
          </div>
        )}
      </Card>
      <Linked p={p} />
      <Events p={p} />
      {p.hmiSystem !== "windows" && <BoardVersions p={p} />}
      <Button
        variant="danger"
        icon="trash"
        className="self-start"
        onClick={async () => {
          if (!window.confirm(`Xoá passport ${p.modelCode} — ${p.customerName}? Công thức và E-Form đã tạo vẫn được giữ.`)) return;
          await getDb().passports.delete(p.id);
          onBack();
        }}
      >
        Xoá passport
      </Button>
    </div>
  );
}

export function PassportScreen() {
  const passports = usePassports();
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const current = passports?.find((p) => p.id === selected) ?? null;

  const list = useMemo(() => {
    if (!passports) return [];
    const k = normalizeModelCode(q);
    return passports.filter((p) => !k || normalizeModelCode(`${p.modelCode} ${p.serial} ${p.customerName}`).includes(k));
  }, [passports, q]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Passport máy"
        subtitle="Hồ sơ từng máy tại khách hàng: thông tin, công thức, E-Form, sự kiện."
        actions={
          <Button
            icon="plus"
            onClick={() => {
              setCreating(true);
              setSelected(null);
            }}
          >
            Thêm passport
          </Button>
        }
      />

      {creating && (
        <Card title="Passport mới">
          <PassportForm
            initial={EMPTY_DRAFT}
            submitLabel="Tạo passport"
            onCancel={() => setCreating(false)}
            onSave={async (d) => {
              const p = createPassport(fromDraft(d));
              await getDb().passports.add(p);
              setCreating(false);
              setSelected(p.id);
            }}
          />
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[20rem_1fr]">
        <div className={cx("flex flex-col gap-3", current && "hidden lg:flex")}>
          <label className="relative block">
            <span className="sr-only">Tìm passport</span>
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input className="input pl-10" placeholder="Mã máy, serial, khách hàng" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          {!passports ? (
            <Loading />
          ) : passports.length === 0 ? (
            <EmptyState title="Chưa có passport" action={<Button icon="plus" onClick={() => setCreating(true)}>Thêm passport</Button>}>
              Tạo hồ sơ cho từng máy để gắn công thức, E-Form và lịch sử.
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-2">
              {list.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(p.id);
                      setCreating(false);
                    }}
                    aria-current={p.id === selected ? "true" : undefined}
                    className={cx(
                      "flex w-full min-h-14 flex-col items-start rounded-xl border bg-white px-3 py-2 text-left",
                      p.id === selected ? "border-brand ring-2 ring-brand/20" : "border-slate-200 hover:border-brand/50",
                    )}
                  >
                    <span className="font-semibold">
                      {p.modelCode} <span className="font-mono text-sm font-normal text-slate-600">{p.serial}</span>
                    </span>
                    <span className="text-sm text-slate-700">{p.customerName}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={cx(!current && "hidden lg:block")}>
          {current ? (
            <Detail key={current.id} p={current} onBack={() => setSelected(null)} />
          ) : (
            passports && passports.length > 0 && <EmptyState title="Chọn một passport">Chọn máy ở danh sách bên trái để xem chi tiết.</EmptyState>
          )}
        </div>
      </div>
    </div>
  );
}
