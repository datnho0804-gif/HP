"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  DISCREPANCY_TAG,
  FAMILY_LABELS,
  HMI_CODE_RANGE,
  MACHINES,
  PENDING,
  VERIFY_TAG,
  inferHmiSystem,
  inferValveSeries,
  isBsBfCode,
  normalizeModelCode,
} from "@/data";
import type { HmiSystem, MachineFamily } from "@/types/contracts";
import { FlagBannerList, HmiSystemBadge, SpecValueDisplay, StatusBadge } from "@/components/ui/DataStatusPrimitives";
import { normalizeVi } from "@/lib/text";

const FAMILY_ORDER: readonly MachineFamily[] = [
  "bang-tai-nhan-trang",
  "nhan-song",
  "mang-truot",
  "x-ray",
  "can-chan-khong",
  "may-nen-khi",
];

type HmiFilter = "all" | HmiSystem | "unknown";
type StatusFilter = "all" | "discrepancy" | "verify-or-pending" | "verified";

export default function MachineCatalogPage() {
  const [selectedFamily, setSelectedFamily] = useState<"all" | MachineFamily>("all");
  const [hmiFilter, setHmiFilter] = useState<HmiFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");

  const familyCounts = useMemo(() => {
    const counts: Record<string, number> = { all: MACHINES.length };
    for (const fam of FAMILY_ORDER) {
      counts[fam] = MACHINES.filter((m) => m.family === fam).length;
    }
    return counts;
  }, []);

  const filteredMachines = useMemo(() => {
    const q = normalizeVi(query);
    return MACHINES.filter((m) => {
      if (selectedFamily !== "all" && m.family !== selectedFamily) return false;

      if (hmiFilter === "windows" && m.hmiSystem !== "windows") return false;
      if (hmiFilter === "linux" && m.hmiSystem !== "linux") return false;
      if (hmiFilter === "unknown" && m.hmiSystem !== null) return false;

      if (statusFilter === "discrepancy" && m.status !== "discrepancy" && !m.flags.some((f) => f.kind === "DISCREPANCY")) {
        return false;
      }
      if (statusFilter === "verified" && m.status !== "verified") return false;
      if (
        statusFilter === "verify-or-pending" &&
        m.status !== "pending" &&
        !m.flags.some((f) => f.kind === "VERIFY" || f.kind === "PENDING")
      ) {
        return false;
      }

      if (q) {
        const haystack = normalizeVi(
          [
            m.code,
            m.familyLabel,
            m.hmiSystem ?? "",
            m.valveSeries ?? "",
            m.note ?? "",
            ...m.flags.map((f) => f.message),
          ].join(" "),
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [selectedFamily, hmiFilter, statusFilter, query]);

  const trimmedQuery = query.trim();
  const normalizedQueryCode = trimmedQuery ? normalizeModelCode(trimmedQuery) : "";
  const isCustomBsBfMatch =
    Boolean(normalizedQueryCode) &&
    isBsBfCode(normalizedQueryCode) &&
    !MACHINES.some((m) => normalizeModelCode(m.code) === normalizedQueryCode);

  function resetFilters() {
    setSelectedFamily("all");
    setHmiFilter("all");
    setStatusFilter("all");
    setQuery("");
  }

  const discrepancyCount = MACHINES.filter((m) => m.status === "discrepancy").length;
  const verifyCount = MACHINES.filter((m) => m.flags.some((f) => f.kind === "VERIFY")).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hp-page-kicker">Thiết bị &amp; Hạ tầng</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">Danh mục máy ngành điều</h1>
          <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
            Hiển thị nguyên văn dữ liệu chuẩn Hợp Phát — không tự suy diễn thông số chưa xác nhận.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="rounded border border-[#fcd34d] bg-[#fffbeb] px-2.5 py-1 font-semibold text-[#92400e] hp-num">
            {DISCREPANCY_TAG}: {discrepancyCount} model
          </span>
          <span className="rounded border border-[#fbbf24] bg-[#fffbeb] px-2.5 py-1 font-semibold text-[#78350f] hp-num">
            {VERIFY_TAG}: {verifyCount} model
          </span>
        </div>
      </div>

      {/* Filters Panel */}
      <section aria-label="Bộ lọc danh mục máy" className="hp-panel p-4 space-y-4">
        {/* Group Filter Chips */}
        <div className="space-y-2">
          <span className="block text-sm font-bold text-[#0f172a]">Nhóm thiết bị:</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              id="filter-family-all"
              onClick={() => setSelectedFamily("all")}
              className={`hp-touch rounded-md border px-3 py-2 text-sm font-semibold transition-colors ${
                selectedFamily === "all"
                  ? "border-[#0072ce] bg-[#0072ce] text-white"
                  : "border-[#cbd5e1] bg-[#f8fafc] text-[#0f172a] hover:bg-[#eaf3fc]"
              }`}
            >
              Tất cả ({familyCounts.all})
            </button>
            {FAMILY_ORDER.map((fam) => {
              const active = selectedFamily === fam;
              return (
                <button
                  key={fam}
                  type="button"
                  id={`filter-family-${fam}`}
                  onClick={() => setSelectedFamily(fam)}
                  className={`hp-touch rounded-md border px-3 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? "border-[#0072ce] bg-[#0072ce] text-white"
                      : "border-[#cbd5e1] bg-[#f8fafc] text-[#0f172a] hover:bg-[#eaf3fc]"
                  }`}
                >
                  {FAMILY_LABELS[fam]} ({familyCounts[fam]})
                </button>
              );
            })}
          </div>
        </div>

        {/* Search + HMI + Status Filters */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label htmlFor="machine-search" className="mb-1 block text-sm font-bold text-[#0f172a]">
              Tìm mã máy (kể cả mã BS/BF):
            </label>
            <input
              id="machine-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="VD: NY3, RC6, KIX640, BF1200..."
              className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
            />
          </div>

          <div>
            <label htmlFor="filter-hmi" className="mb-1 block text-sm font-bold text-[#0f172a]">
              Hệ màn hình HMI:
            </label>
            <select
              id="filter-hmi"
              value={hmiFilter}
              onChange={(e) => setHmiFilter(e.target.value as HmiFilter)}
              className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
            >
              <option value="all">Tất cả hệ HMI</option>
              <option value="windows">HMI Windows (RC / BS / BF)</option>
              <option value="linux">HMI Linux (AMD NY3)</option>
              <option value="unknown">Chưa xác nhận hệ HMI</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-status" className="mb-1 block text-sm font-bold text-[#0f172a]">
              Tình trạng dữ liệu:
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="discrepancy">Có {DISCREPANCY_TAG} (mâu thuẫn nguồn)</option>
              <option value="verify-or-pending">Cần xác nhận / Đang cập nhật</option>
              <option value="verified">Đã xác nhận thông số</option>
            </select>
          </div>
        </div>
      </section>

      {/* Instant BS/BF Code Range Lookup Banner when engineer enters e.g. BS600 or BF1200CJ-2FX */}
      {isCustomBsBfMatch ? (
        <section
          aria-label="Kết quả nhận diện dải mã BS/BF"
          className="rounded-lg border-2 border-[#0072ce] bg-[#eaf3fc] p-4 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="hp-mono text-lg font-bold text-[#0f172a]">{normalizedQueryCode}</span>
              <HmiSystemBadge system={inferHmiSystem(normalizedQueryCode)} />
              {inferValveSeries(normalizedQueryCode) ? (
                <span className="rounded border border-[#94a3b8] bg-white px-2.5 py-1 text-sm font-semibold text-[#0f172a]">
                  Van dòng {inferValveSeries(normalizedQueryCode)}
                </span>
              ) : null}
            </div>
            <Link
              href={`/hieu-chinh?model=${encodeURIComponent(normalizedQueryCode)}`}
              className="hp-touch inline-flex items-center justify-center rounded-md bg-[#0072ce] px-4 py-2 text-sm font-bold text-white hover:bg-[#00559b]"
            >
              Hiệu chỉnh mã {normalizedQueryCode}
            </Link>
          </div>
          <p className="text-sm text-[#334155]">
            Mã vừa nhập khớp quy tắc dải mã HMI BS/BF ({HMI_CODE_RANGE.from} … {HMI_CODE_RANGE.to}). {HMI_CODE_RANGE.note}
          </p>
        </section>
      ) : null}

      {/* HMI BS/BF Code Range Reference Card */}
      {(selectedFamily === "all" || selectedFamily === "mang-truot") &&
      (hmiFilter === "all" || hmiFilter === "windows") ? (
        <section aria-labelledby="bs-bf-range-heading" className="hp-panel border-l-4 border-l-[#0072ce] p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="bs-bf-range-heading" className="text-lg font-bold text-[#0f172a]">
                Dải mã HMI máy BS / BF: <span className="hp-mono">{HMI_CODE_RANGE.from}</span> →{" "}
                <span className="hp-mono">{HMI_CODE_RANGE.to}</span>
              </h2>
              <HmiSystemBadge system={HMI_CODE_RANGE.hmiSystem} />
              <span className="rounded border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-0.5 text-sm font-semibold text-[#0f172a]">
                Van dòng LD
              </span>
              <StatusBadge status={HMI_CODE_RANGE.status} />
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href={`/hieu-chinh?model=${encodeURIComponent(HMI_CODE_RANGE.from)}`}
                className="hp-touch inline-flex items-center justify-center rounded-md border border-[#0072ce] bg-white px-3 py-1.5 text-sm font-bold text-[#0072ce] hover:bg-[#eaf3fc]"
              >
                Wizard {HMI_CODE_RANGE.from}
              </Link>
              <Link
                href={`/hieu-chinh?model=${encodeURIComponent(HMI_CODE_RANGE.to)}`}
                className="hp-touch inline-flex items-center justify-center rounded-md border border-[#0072ce] bg-white px-3 py-1.5 text-sm font-bold text-[#0072ce] hover:bg-[#eaf3fc]"
              >
                Wizard {HMI_CODE_RANGE.to}
              </Link>
            </div>
          </div>
          <p className="text-sm text-[#334155]">{HMI_CODE_RANGE.note}</p>
        </section>
      ) : null}

      {/* Machine List */}
      {filteredMachines.length === 0 ? (
        <div className="hp-panel p-6 text-center space-y-3">
          <p className="text-lg font-bold text-[#0f172a]">Không có model nào khớp bộ lọc hiện tại</p>
          <p className="text-base text-[#475569]">
            Kiểm tra lại từ khoá mã máy hoặc đặt lại bộ lọc để xem toàn bộ {MACHINES.length} model ngành điều.
          </p>
          <button
            type="button"
            id="btn-reset-machine-filters"
            onClick={resetFilters}
            className="hp-touch inline-flex items-center justify-center rounded-md bg-[#0072ce] px-4 py-2.5 text-base font-bold text-white hover:bg-[#00559b]"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-[#475569] hp-num">
            Đang hiển thị {filteredMachines.length} / {MACHINES.length} model máy
          </p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredMachines.map((machine) => (
              <article key={machine.code} className="hp-panel flex flex-col justify-between p-4 space-y-4">
                <div className="space-y-3">
                  {/* Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#e2e8f0] pb-3">
                    <div>
                      <span className="block text-xs font-semibold text-[#475569]">{machine.familyLabel}</span>
                      <h2 className="hp-mono text-xl font-bold text-[#0f172a]">{machine.code}</h2>
                    </div>
                    <StatusBadge status={machine.status} />
                  </div>

                  {/* HMI & Valve Badges */}
                  <div className="flex flex-wrap items-center gap-2">
                    <HmiSystemBadge system={machine.hmiSystem} />
                    {machine.valveSeries ? (
                      <span className="inline-flex items-center rounded border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-1 text-sm font-semibold text-[#0f172a]">
                        Van dòng {machine.valveSeries}
                      </span>
                    ) : null}
                  </div>

                  {/* Specs Table */}
                  {machine.specs.length > 0 ? (
                    <div className="overflow-hidden rounded-md border border-[#e2e8f0]">
                      <table className="w-full border-collapse text-left text-base">
                        <tbody className="divide-y divide-[#e2e8f0]">
                          {machine.specs.map((spec) => (
                            <tr key={spec.key} className="bg-white">
                              <th scope="row" className="w-2/5 bg-[#f8fafc] px-3 py-2 text-sm font-semibold text-[#334155] align-top">
                                {spec.label}
                              </th>
                              <td className="px-3 py-2 align-top">
                                <SpecValueDisplay spec={spec} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="rounded-md border border-dashed border-[#94a3b8] bg-[#f8fafc] px-3 py-2.5 text-sm text-[#334155]">
                      <span className="font-semibold">Thông số kỹ thuật:</span> {PENDING}
                    </div>
                  )}

                  {/* Verbatim Flags ([DISCREPANCY], [CẦN XÁC NHẬN], PENDING) */}
                  <FlagBannerList flags={machine.flags} />

                  {/* Model Note (skip only when identical to the empty-specs PENDING box above) */}
                  {machine.note && !(machine.specs.length === 0 && machine.note === `Thông số kỹ thuật: ${PENDING}`) ? (
                    <p className="text-sm text-[#475569]">{machine.note}</p>
                  ) : null}
                </div>

                {/* Action Footer */}
                <div className="border-t border-[#e2e8f0] pt-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#475569]">
                    {machine.hmiSystem
                      ? `Tự chọn ${machine.hmiSystem === "windows" ? "HMI Windows (2 bước)" : "HMI Linux (4 bước)"}`
                      : "Sẽ hỏi chọn hệ HMI khi mở Wizard"}
                  </span>
                  <Link
                    href={`/hieu-chinh?model=${encodeURIComponent(machine.code)}`}
                    className="hp-touch inline-flex shrink-0 items-center justify-center rounded-md bg-[#0072ce] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#00559b]"
                  >
                    Hiệu chỉnh máy này
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
