"use client";

import { useEffect, useMemo, useState } from "react";
import { SETTING_KEYS, getDb } from "@/lib/db";
import {
  MOVEMENT_LABELS,
  buildXuatLenhText,
  computeVehicleStock,
  markExportedToXuatLenh,
  recordMovement,
  suggestValveSeries,
  upsertSparePartItem,
} from "@/lib/spare-parts-log";
import { formatDateVi } from "@/lib/text";
import type { SparePartItem, SparePartMovementKind, ValidationIssue, ValveSeries } from "@/types/contracts";
import { BaseLinkAction, baseLinkByKey } from "../BaseLinks";
import { useLive, useSetting } from "../hooks";
import { Badge, Button, Card, CopyButton, EmptyState, Field, IssueList, Loading, Notice, PageHeader, Segmented, cx } from "../ui";

type Tab = "ton" | "ghi" | "xuat" | "danh-muc";

function ItemForm({ onDone, initial }: { onDone: () => void; initial?: SparePartItem }) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [unit, setUnit] = useState(initial?.unit ?? "cái");
  const [series, setSeries] = useState<"" | ValveSeries>(initial?.series ?? "");
  const [min, setMin] = useState(initial?.minOnVehicle != null ? String(initial.minOnVehicle) : "");
  const [model, setModel] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const suggestion = model.trim() ? suggestValveSeries(model) : null;
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!code.trim() || !name.trim()) {
          setErr("Cần mã và tên vật tư.");
          return;
        }
        try {
          await upsertSparePartItem(getDb(), {
            id: initial?.id,
            code,
            name: name.trim(),
            unit: unit.trim() || "cái",
            series: series || null,
            minOnVehicle: min.trim() === "" ? null : Number(min),
          });
          onDone();
        } catch {
          setErr("Mã vật tư đã tồn tại.");
        }
      }}
    >
      <Field label="Mã vật tư" htmlFor="it-code" required>
        <input id="it-code" className="input font-mono uppercase" value={code} onChange={(e) => setCode(e.target.value)} />
      </Field>
      <Field label="Tên vật tư" htmlFor="it-name" required>
        <input id="it-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Đơn vị" htmlFor="it-unit">
        <input id="it-unit" className="input" value={unit} onChange={(e) => setUnit(e.target.value)} />
      </Field>
      <Field label="Tồn tối thiểu trên xe" htmlFor="it-min">
        <input id="it-min" className="input" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} />
      </Field>
      <Field label="Dòng van" htmlFor="it-series">
        <select id="it-series" className="input" value={series} onChange={(e) => setSeries(e.target.value as "" | ValveSeries)}>
          <option value="">Không phải van</option>
          <option value="LD">LD (máy BS/BF)</option>
          <option value="LT">LT (máy RC)</option>
        </select>
      </Field>
      <Field label="Gợi ý dòng van theo mã máy" htmlFor="it-model" hint={suggestion ? `→ ${suggestion.label}` : model.trim() ? "Chưa có quy tắc cho mã này" : "vd. RC6, BS300DY-FX"}>
        <input id="it-model" className="input font-mono" value={model} onChange={(e) => setModel(e.target.value)} />
      </Field>
      {err && (
        <div className="sm:col-span-2">
          <Notice level="error">{err}</Notice>
        </div>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" icon="check">
          {initial ? "Lưu" : "Thêm vật tư"}
        </Button>
        {initial && (
          <Button variant="ghost" onClick={onDone}>
            Huỷ
          </Button>
        )}
      </div>
    </form>
  );
}

function MovementForm({ items }: { items: SparePartItem[] }) {
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [kind, setKind] = useState<SparePartMovementKind>("nap-xe");
  const [qty, setQty] = useState("1");
  const [customer, setCustomer] = useState("");
  const [serial, setSerial] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    if (!itemId && items[0]) setItemId(items[0].id);
  }, [items, itemId]);

  async function submit(allowWarnings: boolean) {
    const res = await recordMovement(
      getDb(),
      {
        itemId,
        kind,
        qty: Number(qty.replace(",", ".")),
        customerName: customer.trim() || undefined,
        machineSerial: serial.trim() || undefined,
        reason: reason.trim() || undefined,
        note: note.trim() || undefined,
      },
      { allowWarnings },
    );
    if (res.ok) {
      setIssues(res.warnings);
      setConfirm(false);
      setOk(`Đã ghi: ${MOVEMENT_LABELS[kind]} ${qty} ${items.find((i) => i.id === itemId)?.unit ?? ""}`);
      setQty("1");
      setNote("");
    } else {
      setIssues(res.issues);
      setOk(null);
      setConfirm(!res.issues.some((i) => i.level === "error"));
    }
  }

  if (items.length === 0) return <EmptyState title="Chưa có vật tư">Thêm vật tư ở tab Danh mục vật tư trước.</EmptyState>;

  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(false);
      }}
    >
      <Field label="Vật tư" htmlFor="mv-item" className="sm:col-span-2">
        <select id="mv-item" className="input" value={itemId} onChange={(e) => setItemId(e.target.value)}>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.code} — {i.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="sm:col-span-2">
        <Segmented<SparePartMovementKind>
          ariaLabel="Loại ghi nhận"
          value={kind}
          onChange={setKind}
          options={(Object.keys(MOVEMENT_LABELS) as SparePartMovementKind[]).map((k) => ({ value: k, label: MOVEMENT_LABELS[k] }))}
        />
      </div>
      <Field label="Số lượng" htmlFor="mv-qty" hint={kind === "dieu-chinh" ? "Số âm để giảm tồn khi kiểm kê." : undefined}>
        <input id="mv-qty" className="input font-mono" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
      </Field>
      {kind === "xuat-dung" && (
        <>
          <Field label="Khách hàng" htmlFor="mv-cust">
            <input id="mv-cust" className="input" value={customer} onChange={(e) => setCustomer(e.target.value)} />
          </Field>
          <Field label="Số serial máy" htmlFor="mv-serial">
            <input id="mv-serial" className="input font-mono" value={serial} onChange={(e) => setSerial(e.target.value)} />
          </Field>
          <Field label="Lý do" htmlFor="mv-reason">
            <input id="mv-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </>
      )}
      <Field label="Ghi chú" htmlFor="mv-note" className="sm:col-span-2">
        <input id="mv-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <IssueList issues={issues} />
        {ok && <Notice level="info">{ok}</Notice>}
        <div className="flex gap-2">
          {confirm ? (
            <Button onClick={() => submit(true)}>Vẫn ghi nhận</Button>
          ) : (
            <Button type="submit" icon="check">
              Ghi nhận
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}

function XuatLenh({ items }: { items: SparePartItem[] }) {
  const [tech] = useSetting<string>(SETTING_KEYS.technicianName, "");
  const pending = useLive((db) => db.sparePartMovements.where("kind").equals("xuat-dung").filter((m) => !m.exportedToXuatLenhAt).sortBy("at"));
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [model, setModel] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const selected = (pending ?? []).filter((m) => !unchecked.has(m.id));
  const text = useMemo(
    () => buildXuatLenhText({ movements: selected, items, technicianName: tech || "(chưa cài tên)", reason: reason.trim() || undefined, machine: model.trim() ? { modelCode: model.trim() } : undefined }),
    [selected, items, tech, reason, model],
  );

  if (!pending) return <Loading />;
  if (pending.length === 0) {
    return (
      <EmptyState title="Không có vật tư chờ xuất lệnh">
        {done ? `Đã đánh dấu ${done} dòng là đã xuất lệnh.` : 'Ghi "Xuất dùng" ở tab Ghi nhật ký để tạo văn bản Xuất lệnh.'}
      </EmptyState>
    );
  }

  const byId = new Map(items.map((i) => [i.id, i]));
  return (
    <div className="flex flex-col gap-3">
      {!tech && <Notice level="warning">Chưa cài tên kỹ thuật viên (mục Cài đặt).</Notice>}
      <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {pending.map((m) => {
          const it = byId.get(m.itemId);
          const on = !unchecked.has(m.id);
          return (
            <li key={m.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-brand"
                  checked={on}
                  onChange={() =>
                    setUnchecked((s) => {
                      const n = new Set(s);
                      if (n.has(m.id)) n.delete(m.id);
                      else n.add(m.id);
                      return n;
                    })
                  }
                />
                <span className="flex-1">
                  <span className="font-mono font-semibold">{it?.code}</span> {it?.name} × {m.qty} {it?.unit}
                  <span className="block text-sm text-slate-600">
                    {formatDateVi(m.at)}
                    {m.customerName ? ` · ${m.customerName}` : ""}
                    {m.machineSerial ? ` · S/N ${m.machineSerial}` : ""}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Lý do xuất" htmlFor="xl-reason">
          <input id="xl-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Field label="Model máy" htmlFor="xl-model">
          <input id="xl-model" className="input font-mono" value={model} onChange={(e) => setModel(e.target.value)} />
        </Field>
      </div>
      <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{text}</pre>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={text} label="Sao chép văn bản Xuất lệnh" variant="primary" />
        <BaseLinkAction link={baseLinkByKey("xuat-lenh")} compact />
        <Button
          variant="secondary"
          disabled={selected.length === 0}
          onClick={async () => {
            if (!window.confirm(`Đánh dấu ${selected.length} dòng đã xuất lệnh trên Base.vn?`)) return;
            const n = await markExportedToXuatLenh(getDb(), selected.map((m) => m.id));
            setDone(n);
            setUnchecked(new Set());
          }}
        >
          Đánh dấu đã xuất lệnh
        </Button>
      </div>
    </div>
  );
}

export function SparePartsScreen() {
  const [tab, setTab] = useState<Tab>("ton");
  const [editing, setEditing] = useState<SparePartItem | null>(null);
  const data = useLive(async (db) => ({ items: await db.sparePartItems.orderBy("code").toArray(), movements: await db.sparePartMovements.orderBy("at").reverse().toArray() }));
  const stock = useMemo(() => (data ? computeVehicleStock(data.items, data.movements) : []), [data]);
  const alerts = stock.filter((s) => s.negative || s.belowMin).length;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Vật tư trên xe" subtitle="Nạp lên xe, xuất dùng cho máy khách, trả kho — copy văn bản sang quy trình Xuất lệnh Base.vn." />
      <Segmented<Tab>
        ariaLabel="Mục vật tư"
        value={tab}
        onChange={setTab}
        options={[
          { value: "ton", label: alerts ? `Tồn trên xe (${alerts}⚠)` : "Tồn trên xe" },
          { value: "ghi", label: "Ghi nhật ký" },
          { value: "xuat", label: "Xuất lệnh" },
          { value: "danh-muc", label: "Danh mục vật tư" },
        ]}
      />

      {!data ? (
        <Loading />
      ) : (
        <>
          {tab === "ton" &&
            (stock.length === 0 ? (
              <EmptyState title="Chưa có vật tư" action={<Button icon="plus" onClick={() => setTab("danh-muc")}>Thêm vật tư</Button>}>
                Khai báo vật tư mang theo xe (van LD/LT, phụ tùng…) để theo dõi tồn.
              </EmptyState>
            ) : (
              <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {stock.map((s) => (
                  <li
                    key={s.item.id}
                    className={cx("rounded-xl border bg-white p-3", s.negative ? "border-red-300" : s.belowMin ? "border-amber-300" : "border-slate-200")}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-semibold">{s.item.code}</p>
                        <p className="text-slate-800">{s.item.name}</p>
                      </div>
                      <p className={cx("font-mono text-2xl font-bold", s.negative ? "text-red-700" : s.belowMin ? "text-amber-800" : "text-slate-900")}>
                        {s.onHand} <span className="text-base font-normal">{s.item.unit}</span>
                      </p>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 text-sm">
                      {s.item.series && <Badge tone="brand">Van {s.item.series}</Badge>}
                      {s.negative && <Badge tone="red">Tồn âm — kiểm kê lại</Badge>}
                      {!s.negative && s.belowMin && <Badge tone="amber">Dưới mức {s.item.minOnVehicle}</Badge>}
                      <span className="text-slate-600">
                        Nạp {s.loaded} · Dùng {s.used} · Trả {s.returned}
                        {s.adjusted ? ` · Điều chỉnh ${s.adjusted}` : ""}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ))}

          {tab === "ghi" && (
            <>
              <Card title="Ghi nhật ký">
                <MovementForm items={data.items} />
              </Card>
              {data.movements.length > 0 && (
                <Card title="Lịch sử gần đây">
                  <ul className="flex flex-col divide-y divide-slate-100">
                    {data.movements.slice(0, 30).map((m) => {
                      const it = data.items.find((i) => i.id === m.itemId);
                      return (
                        <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <span>
                            <span className="font-mono">{it?.code}</span> · {MOVEMENT_LABELS[m.kind]} {m.qty} {it?.unit}
                            {m.customerName ? ` · ${m.customerName}` : ""}
                          </span>
                          <span className="text-sm text-slate-600">
                            {formatDateVi(m.at)}
                            {m.exportedToXuatLenhAt ? " · đã xuất lệnh" : ""}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              )}
            </>
          )}

          {tab === "xuat" && (
            <Card title="Văn bản Xuất lệnh Base.vn">
              <XuatLenh items={data.items} />
            </Card>
          )}

          {tab === "danh-muc" && (
            <>
              <Card title={editing ? `Sửa ${editing.code}` : "Thêm vật tư"}>
                <ItemForm key={editing?.id ?? "new"} initial={editing ?? undefined} onDone={() => setEditing(null)} />
              </Card>
              {data.items.length > 0 && (
                <Card title="Danh mục">
                  <ul className="flex flex-col divide-y divide-slate-100">
                    {data.items.map((i) => (
                      <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>
                          <span className="font-mono font-semibold">{i.code}</span> — {i.name} ({i.unit})
                          {i.series && <Badge tone="brand" className="ml-2">Van {i.series}</Badge>}
                        </span>
                        <Button variant="ghost" onClick={() => setEditing(i)}>
                          Sửa
                        </Button>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              <Notice level="info">Mã phụ tùng van LD (BS/BF) và LT (RC) đầy đủ: Đang cập nhật từ Kỹ sư trưởng — nhập mã thực tế khi có.</Notice>
            </>
          )}
        </>
      )}
    </div>
  );
}
