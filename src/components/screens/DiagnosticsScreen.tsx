"use client";

import { useMemo, useState } from "react";
import {
  DIP_SWITCH_RULES,
  INVERTER_FAULTS_INOVANCE,
  PENDING,
  VALVE_PART_RULES,
  getValveRuleForModel,
  normalizeInverterCode,
} from "@/data";
import { Icon } from "../icons";
import { Badge, Card, Field, Notice, PageHeader, Segmented, StatusBadge, cx } from "../ui";

type Tab = "inovance" | "dip" | "van";

export function DiagnosticsScreen() {
  const [tab, setTab] = useState<Tab>("inovance");
  const [code, setCode] = useState("");
  const [model, setModel] = useState("");

  const normalized = code.trim() ? normalizeInverterCode(code) : null;
  const faults = useMemo(
    () => (normalized ? INVERTER_FAULTS_INOVANCE.filter((f) => f.code === normalized) : INVERTER_FAULTS_INOVANCE),
    [normalized],
  );
  const valveRule = model.trim() ? getValveRuleForModel(model) : null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Chẩn đoán phần cứng" subtitle="Mã lỗi biến tần Inovance, DIP Switch camera, phụ tùng van." />
      <Segmented<Tab>
        ariaLabel="Nhóm chẩn đoán"
        value={tab}
        onChange={setTab}
        options={[
          { value: "inovance", label: "Biến tần Err02–Err14" },
          { value: "dip", label: "DIP Switch" },
          { value: "van", label: "Van LD / LT" },
        ]}
      />

      {tab === "inovance" && (
        <>
          <Field label="Tra mã lỗi" htmlFor="err-code" hint='Gõ "Err04", "err 4" hoặc "4"'>
            <input
              id="err-code"
              className="input font-mono"
              inputMode="text"
              placeholder="Err04"
              value={code}
              onChange={(e) => setCode(/^\d{1,2}$/.test(e.target.value.trim()) ? `Err${e.target.value.trim()}` : e.target.value)}
            />
          </Field>
          <Notice level="info">
            Nội dung theo manual biến tần Inovance dòng MD (tham chiếu hãng). Đối chiếu đúng model biến tần lắp trên máy trước khi xử lý. Quy trình nội bộ: {PENDING}.
          </Notice>
          {code.trim() && !normalized && <Notice level="warning">Không nhận ra mã &quot;{code}&quot;.</Notice>}
          {normalized && faults.length === 0 && <Notice level="warning">Chưa có {normalized} trong bảng (chỉ có Err02–Err14).</Notice>}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {faults.map((f) => (
              <Card
                key={f.code}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-brand-dark">{f.code}</span> {f.name}
                  </span>
                }
                className={cx(normalized === f.code && "border-brand")}
              >
                <div className="mb-2">
                  <StatusBadge status={f.status} />
                </div>
                {f.causes.length > 0 && (
                  <>
                    <p className="font-semibold">Nguyên nhân thường gặp</p>
                    <ul className="mb-2 list-disc pl-5">
                      {f.causes.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </>
                )}
                <p className="font-semibold">Kiểm tra</p>
                <ul className="list-disc pl-5">
                  {f.checks.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
                {f.status === "pending" && f.note && <p className="mt-2 text-amber-900">{f.note}</p>}
              </Card>
            ))}
          </div>
        </>
      )}

      {tab === "dip" && (
        <div className="grid grid-cols-1 gap-3">
          {DIP_SWITCH_RULES.map((r) => (
            <Card key={`${r.board}-${r.switchNo}`} title={`Bo ${r.board}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid h-16 w-16 place-items-center rounded-xl bg-brand text-2xl font-bold text-white">#{r.switchNo}</span>
                <div>
                  <p className="text-xl font-bold">
                    DIP Switch #{r.switchNo} = <span className="text-green-800">{r.position}</span>
                  </p>
                  <p>{r.meaning}</p>
                  <StatusBadge status={r.status} />
                </div>
              </div>
              {r.note && <p className="mt-3 text-amber-900">{r.note}</p>}
            </Card>
          ))}
        </div>
      )}

      {tab === "van" && (
        <div className="flex flex-col gap-3">
          <Field label="Mã máy" htmlFor="van-model" hint="Máy BS/BF → van LD; máy RC → van LT">
            <input id="van-model" className="input font-mono" placeholder="vd. RC6 hoặc BS300DY-FX" value={model} onChange={(e) => setModel(e.target.value)} />
          </Field>
          {model.trim() &&
            (valveRule ? (
              <Notice level="info" title={`Dùng ${valveRule.label}`}>
                {valveRule.note}
              </Notice>
            ) : (
              <Notice level="warning" title="Chưa xác định dòng van">
                Mã máy này chưa có quy tắc van: {PENDING}.
              </Notice>
            ))}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {VALVE_PART_RULES.map((v) => (
              <Card key={v.series} title={v.label}>
                <div className="flex flex-wrap gap-1.5">
                  {v.appliesToPrefixes.map((p) => (
                    <Badge key={p} tone="brand">
                      Máy {p}
                    </Badge>
                  ))}
                </div>
                <p className="mt-2 flex items-start gap-2 text-amber-900">
                  <Icon name="info" className="mt-0.5 shrink-0" />
                  {v.partNumbers.length ? v.partNumbers.join(", ") : v.note}
                </p>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
