"use client";

import { useMemo, useState } from "react";
import { FAMILY_LABELS, HMI_CODE_RANGE, MACHINES, PENDING, normalizeModelCode } from "@/data";
import type { MachineFamily, MachineModel, SpecEntry } from "@/types/contracts";
import { Icon } from "../icons";
import { Badge, Card, EmptyState, FlagList, HmiBadge, PageHeader, PendingText, StatusBadge, cx } from "../ui";

type Filter = MachineFamily | "all";

function SpecValue({ spec }: { spec: SpecEntry }) {
  if (spec.status === "discrepancy") {
    return (
      <span className="font-semibold text-red-800">
        [DISCREPANCY] {(spec.alternatives ?? []).join(" vs ")} {spec.unit ?? ""}
      </span>
    );
  }
  if (spec.value === null) return <PendingText />;
  return (
    <span className="font-semibold">
      {String(spec.value)} {spec.unit ?? ""}
    </span>
  );
}

function MachineCard({ m }: { m: MachineModel }) {
  return (
    <details className="group rounded-xl border border-slate-200 bg-white shadow-sm open:border-brand/50">
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold text-slate-900">{m.code}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge>{m.familyLabel}</Badge>
            <HmiBadge system={m.hmiSystem} />
            {m.valveSeries && <Badge tone="slate">Van {m.valveSeries}</Badge>}
            <StatusBadge status={m.status} />
          </div>
        </div>
        <Icon name="chevronRight" className="shrink-0 text-slate-500 transition-transform group-open:rotate-90" />
      </summary>
      <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3">
        {m.specs.length > 0 ? (
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {m.specs.map((s) => (
              <div key={s.key} className="rounded-lg bg-slate-50 p-2">
                <dt className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  {s.label} <StatusBadge status={s.status} />
                </dt>
                <dd className="mt-0.5">
                  <SpecValue spec={s} />
                </dd>
                {s.note && <p className="mt-1 text-sm text-slate-700">{s.note}</p>}
              </div>
            ))}
          </dl>
        ) : (
          <p>
            Thông số kỹ thuật: <PendingText />
          </p>
        )}
        <FlagList flags={m.flags} />
        {m.note && m.specs.length > 0 && <p className="text-slate-700">{m.note}</p>}
        {m.valveSeries === null && <p className="text-sm text-slate-600">Dòng van/phụ tùng: {PENDING}</p>}
      </div>
    </details>
  );
}

export function MachinesScreen() {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");

  const list = useMemo(() => {
    const key = normalizeModelCode(q);
    return MACHINES.filter((m) => (filter === "all" || m.family === filter) && (!key || normalizeModelCode(m.code).includes(key)));
  }, [filter, q]);

  const families = Object.entries(FAMILY_LABELS) as [MachineFamily, string][];
  const counts = useMemo(() => {
    const c: Partial<Record<Filter, number>> = { all: MACHINES.length };
    for (const m of MACHINES) c[m.family] = (c[m.family] ?? 0) + 1;
    return c;
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Danh mục máy ngành điều" subtitle="Thông số chỉ theo dữ liệu Kỹ sư trưởng — mục chưa có ghi nguyên văn trạng thái." />

      <div className="flex flex-col gap-3">
        <label className="relative block">
          <span className="sr-only">Tìm theo mã máy</span>
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="input pl-10" placeholder="Tìm mã máy (vd. RC6, NY3, LZB)" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="-mx-4 overflow-x-auto px-4" role="tablist" aria-label="Nhóm máy">
          <div className="flex w-max gap-2">
            {(["all", ...families.map(([k]) => k)] as Filter[]).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cx(
                  "min-h-11 whitespace-nowrap rounded-full border px-4 font-medium",
                  filter === f ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-800",
                )}
              >
                {f === "all" ? "Tất cả" : FAMILY_LABELS[f]} ({counts[f] ?? 0})
              </button>
            ))}
          </div>
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState title="Không có máy phù hợp">Thử bỏ bộ lọc nhóm hoặc gõ mã khác.</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {list.map((m) => (
            <MachineCard key={m.code} m={m} />
          ))}
        </div>
      )}

      <Card title="Mã HMI máy BS/BF (Windows đời cũ)">
        <p>
          Dải mã: <span className="font-mono font-semibold">{HMI_CODE_RANGE.from}</span> …{" "}
          <span className="font-mono font-semibold">{HMI_CODE_RANGE.to}</span> <StatusBadge status={HMI_CODE_RANGE.status} />
        </p>
        <p className="mt-1 text-slate-700">{HMI_CODE_RANGE.note}</p>
        <p className="mt-1 text-sm text-slate-600">Máy BS/BF dùng van dòng LD; máy RC dùng van dòng LT.</p>
      </Card>
    </div>
  );
}
