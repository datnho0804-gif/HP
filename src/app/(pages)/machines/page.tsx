"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import machinesSeed from "@/data/machines.json";
import { normalizeVi } from "@/lib/text";
import { assetPath } from "@/lib/asset-path";
import { Tab2SubNav } from "@/components/machines/Tab2SubNav";
import { MachineDetailModal, type CatalogMachineItem } from "@/components/machines/MachineDetailModal";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

const GROUPS = [
  { id: "all", label: "Tất cả" },
  { id: "bang-tai-nhan-trang", label: "Nhân trắng" },
  { id: "nhan-song", label: "Nhân sống / lụa" },
  { id: "mang-truot", label: "Máng trượt" },
  { id: "x-ray", label: "X-Ray" },
  { id: "can-chan-khong", label: "Cân chân không" },
  { id: "may-nen-khi", label: "Máy nén khí" },
];

const CATALOG_ITEMS = machinesSeed.cashewCatalog as CatalogMachineItem[];

function MachinesCatalogContent() {
  const searchParams = useSearchParams();
  const { isCustomer } = useUiPreferences();
  const [industryTab, setIndustryTab] = useState<string>("hat-dieu");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [selectedMachine, setSelectedMachine] = useState<CatalogMachineItem | null>(null);
  const [showHmiTable, setShowHmiTable] = useState<boolean>(true);

  const deepLinkModel = searchParams.get("model");
  useEffect(() => {
    if (!deepLinkModel) return;
    const found = CATALOG_ITEMS.find(
      (item) => item.code.toLowerCase() === deepLinkModel.trim().toLowerCase(),
    );
    if (found) {
      setIndustryTab("hat-dieu");
      setSelectedMachine(found);
    }
  }, [deepLinkModel]);

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = { all: CATALOG_ITEMS.length };
    for (const m of CATALOG_ITEMS) {
      counts[m.group] = (counts[m.group] ?? 0) + 1;
    }
    return counts;
  }, []);

  const filteredCashew = useMemo(() => {
    const q = normalizeVi(search);
    return CATALOG_ITEMS.filter((item) => {
      if (groupFilter !== "all" && item.group !== groupFilter) return false;
      if (q) {
        const hay = normalizeVi(
          `${item.code} ${item.displayName} ${item.groupLabel} ${item.highlights} ${item.dimensionsMm ?? ""} ${item.capacity} ${item.discrepancy ?? ""}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groupFilter, search]);

  const activeIndustry = machinesSeed.expandableIndustries.find((ind) => ind.id === industryTab);

  return (
    <div className="space-y-5">
      <Tab2SubNav />

      {/* Clean Compact Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hp-page-kicker">Thiết bị &amp; Hạ tầng</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">Danh mục thiết bị Hợp Phát</h1>
          <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
            {CATALOG_ITEMS.length} dòng máy kèm ảnh thực tế &amp; thông số kỹ thuật chuẩn lưu ngoại tuyến.
          </p>
        </div>

        <Link
          href="/calculators"
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0b4ea2] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#083b7c]"
        >
          <span>Tính hạ tầng xưởng</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      {/* Unified Compact Filter & Search Bar */}
      <section aria-label="Bộ lọc thiết bị" className="hp-panel p-3.5 space-y-3">
        {/* Industry Pills Rail */}
        <div className="hp-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setIndustryTab("hat-dieu")}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all sm:text-[13px] ${
              industryTab === "hat-dieu"
                ? "bg-[#0b4ea2] text-white shadow-xs"
                : "bg-[var(--hp-subpanel)] text-[var(--hp-ink-secondary)] hover:text-[var(--hp-ink)]"
            }`}
          >
            Hạt điều ({CATALOG_ITEMS.length})
          </button>
          {machinesSeed.expandableIndustries.map((ind) => (
            <button
              key={ind.id}
              type="button"
              onClick={() => setIndustryTab(ind.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all sm:text-[13px] ${
                industryTab === ind.id
                  ? "bg-[#0b4ea2] text-white shadow-xs"
                  : "bg-[var(--hp-subpanel)] text-[var(--hp-ink-secondary)] hover:text-[var(--hp-ink)]"
              }`}
            >
              {ind.label}
            </button>
          ))}
        </div>

        {industryTab === "hat-dieu" ? (
          <div className="flex flex-col gap-2.5 border-t border-[var(--hp-border)] pt-3 md:flex-row md:items-center md:justify-between">
            {/* Sub-group Chips */}
            <div className="hp-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroupFilter(g.id)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    groupFilter === g.id
                      ? "border-[var(--hp-blue)] bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]"
                      : "border-[var(--hp-border)] bg-[var(--hp-panel)] text-[var(--hp-muted)] hover:text-[var(--hp-ink)]"
                  }`}
                >
                  {g.label}
                  <span className="hp-num ml-1 opacity-70">{groupCounts[g.id] ?? 0}</span>
                </button>
              ))}
            </div>

            {/* Compact Search */}
            <div className="relative w-full md:w-72 shrink-0">
              <label htmlFor="catalog-search" className="sr-only">
                Tìm kiếm mã máy
              </label>
              <svg
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--hp-muted)]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input
                id="catalog-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã máy: P-LQL5, LQ4, NY3, X-Ray..."
                className="h-10 w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] pl-9 pr-3 text-sm text-[var(--hp-ink)] placeholder:text-[var(--hp-muted)]"
              />
            </div>
          </div>
        ) : activeIndustry ? (
          <div className="border-t border-[var(--hp-border)] pt-3">
            {activeIndustry.featuredModel ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12 items-center">
                <div className="md:col-span-4">
                  <div className="hp-photo-stage flex aspect-[4/3] items-center justify-center rounded-xl border border-[var(--hp-border)] p-3">
                    <img
                      src={assetPath(activeIndustry.featuredModel.image)}
                      alt={activeIndustry.featuredModel.displayName}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                </div>
                <div className="md:col-span-8 space-y-3">
                  <div>
                    <span className="rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--hp-blue)]">
                      Ngành {activeIndustry.label}
                    </span>
                    <h2 className="mt-1 hp-mono text-xl font-bold">{activeIndustry.featuredModel.code}</h2>
                    <p className="text-sm text-[var(--hp-muted)]">{activeIndustry.featuredModel.displayName}</p>
                  </div>
                  <p className="text-sm text-[var(--hp-ink-secondary)]">{activeIndustry.note}</p>
                  <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                    <div className="hp-subpanel p-2.5">
                      <dt className="text-[var(--hp-muted)]">Năng suất</dt>
                      <dd className="hp-num mt-0.5 font-semibold">{activeIndustry.featuredModel.capacity}</dd>
                    </div>
                    <div className="hp-subpanel p-2.5">
                      <dt className="text-[var(--hp-muted)]">Độ chính xác</dt>
                      <dd className="hp-num mt-0.5 font-semibold">{activeIndustry.featuredModel.accuracy}</dd>
                    </div>
                    <div className="hp-subpanel p-2.5">
                      <dt className="text-[var(--hp-muted)]">Công suất / Điện áp</dt>
                      <dd className="hp-num mt-0.5 font-semibold">
                        {activeIndustry.featuredModel.power} · {activeIndustry.featuredModel.voltage}
                      </dd>
                    </div>
                    <div className="hp-subpanel p-2.5">
                      <dt className="text-[var(--hp-muted)]">Kích thước</dt>
                      <dd className="hp-num mt-0.5 font-semibold">{activeIndustry.featuredModel.dimensionsMm}</dd>
                    </div>
                    <div className="hp-subpanel p-2.5">
                      <dt className="text-[var(--hp-muted)]">Trọng lượng</dt>
                      <dd className="hp-num mt-0.5 font-semibold">{activeIndustry.featuredModel.weight}</dd>
                    </div>
                    <div className="hp-subpanel p-2.5">
                      <dt className="text-[var(--hp-muted)]">Áp suất khí</dt>
                      <dd className="hp-num mt-0.5 font-semibold">{activeIndustry.featuredModel.airSpec}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            ) : (
              <div className="hp-subpanel p-4 space-y-1.5">
                <h2 className="text-base font-bold">Ngành {activeIndustry.label}</h2>
                <p className="text-sm text-[var(--hp-ink-secondary)]">
                  Model tiêu biểu: <strong className="hp-mono">{activeIndustry.models.join(", ")}</strong>
                </p>
                <p className="text-sm text-[var(--hp-muted)]">{activeIndustry.note}</p>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* Product Showcase Grid with Real Studio Photos */}
      {industryTab === "hat-dieu" ? (
        filteredCashew.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredCashew.map((m) => (
              <article
                key={m.code}
                className="group hp-panel hp-panel-interactive flex flex-col overflow-hidden"
              >
                {/* Clickable Studio Photo Frame */}
                <button
                  type="button"
                  onClick={() => setSelectedMachine(m)}
                  aria-label={`Xem thông số chi tiết máy ${m.code}`}
                  className="hp-photo-stage relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-[var(--hp-border)] p-4 text-left"
                >
                  <img
                    src={assetPath(m.image)}
                    alt={`${m.code} — ${m.displayName}`}
                    loading="lazy"
                    className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                  />

                  {/* Subtle Overlay Pills (Max 2, Restrained) */}
                  <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                    {m.compressorHp ? (
                      <span className="hp-num rounded-md bg-slate-900/80 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                        ≥ {m.compressorHp} HP
                      </span>
                    ) : null}
                    {m.youtubeEmbedUrl ? (
                      <span className="rounded-md bg-[#0b4ea2]/90 px-2 py-0.5 text-[11px] font-semibold text-white">
                        ▶ Video
                      </span>
                    ) : null}
                  </div>

                  {m.discrepancy ? (
                    <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 shadow-xs">
                      Đối chiếu
                    </span>
                  ) : null}
                </button>

                {/* Compact Card Body */}
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="hp-mono text-lg font-bold tracking-tight text-[var(--hp-ink)]">{m.code}</h2>
                    <span className="truncate text-[11px] font-medium text-[var(--hp-muted)]">{m.groupLabel}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-[var(--hp-muted)]">{m.displayName}</p>

                  {/* Clean Scannable 3-Row Spec Table */}
                  <dl className="mt-3 divide-y divide-[var(--hp-border)]/70 rounded-xl bg-[var(--hp-subpanel)] px-3 py-1 text-xs">
                    <div className="flex items-baseline justify-between gap-3 py-1.5">
                      <dt className="shrink-0 text-[var(--hp-muted)]">Năng suất</dt>
                      <dd className="hp-num truncate text-right font-semibold text-[var(--hp-ink)]">{m.capacity}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3 py-1.5">
                      <dt className="shrink-0 text-[var(--hp-muted)]">Súng / Kênh</dt>
                      <dd className="hp-num truncate text-right font-semibold text-[var(--hp-ink)]">{m.valves}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3 py-1.5">
                      <dt className="shrink-0 text-[var(--hp-muted)]">Điện / Khối lượng</dt>
                      <dd className="hp-num truncate text-right font-semibold text-[var(--hp-ink)]">
                        {m.power}
                        {m.weight && !m.weight.includes("Đang cập nhật") ? ` · ${m.weight}` : ""}
                      </dd>
                    </div>
                  </dl>

                  {/* Clean 2-Button Footer */}
                  <div className="mt-3.5 flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedMachine(m)}
                      data-open-spec={m.code}
                      className="flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-1.5 text-xs font-semibold text-[var(--hp-ink)] transition-colors hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)]"
                    >
                      Thông số chi tiết
                    </button>
                    <Link
                      href={`/ai-copilot?model=${encodeURIComponent(m.code)}`}
                      className="flex min-h-[40px] items-center justify-center rounded-xl bg-[#0b4ea2] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#083b7c]"
                    >
                      Hiệu chỉnh
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="hp-panel p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-[var(--hp-ink)]">
              Không tìm thấy model phù hợp với &ldquo;{search}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setGroupFilter("all");
              }}
              className="rounded-lg bg-[var(--hp-blue-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--hp-blue)]"
            >
              Hiển thị tất cả {CATALOG_ITEMS.length} model
            </button>
          </div>
        )
      ) : null}

      {/* Internal HMI Channel Mapping Table (Strictly Hidden for Customer Role!) */}
      {!isCustomer ? (
        <section aria-labelledby="hmi-channel-table-heading" className="hp-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
            <div>
              <h2 id="hmi-channel-table-heading" className="text-base font-bold">
                Bảng đối chiếu Mã HMI nội bộ (BS / BF / RC*64X)
              </h2>
              <p className="text-xs text-[var(--hp-muted)]">
                Tra cứu nhanh cấu hình camera, tổng kênh van điện từ và máy nén tối thiểu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHmiTable((v) => !v)}
              className="rounded-lg border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-1.5 text-xs font-semibold text-[var(--hp-ink-secondary)] hover:text-[var(--hp-ink)]"
            >
              {showHmiTable ? "Thu gọn" : "Mở bảng"}
            </button>
          </div>

          {showHmiTable ? (
            <div className="overflow-x-auto border-t border-[var(--hp-border)]">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[var(--hp-subpanel)] text-[var(--hp-muted)]">
                    <th className="px-4 py-2.5 font-semibold">Mã HMI nội bộ</th>
                    <th className="px-4 py-2.5 font-semibold">Camera</th>
                    <th className="px-4 py-2.5 font-semibold">Tổng kênh / Van</th>
                    <th className="px-4 py-2.5 font-semibold">Tầng băng</th>
                    <th className="px-4 py-2.5 font-semibold">Dòng van</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Nén khí</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hp-border)]">
                  {machinesSeed.internalHmiChannelTable.map((row) => (
                    <tr key={row.hmiCode} className="transition-colors hover:bg-[var(--hp-subpanel)]/60">
                      <td className="px-4 py-2.5 hp-mono font-bold text-[var(--hp-blue)]">{row.hmiCode}</td>
                      <td className="px-4 py-2.5">{row.cameras}</td>
                      <td className="px-4 py-2.5 hp-num font-medium">{row.channels}</td>
                      <td className="px-4 py-2.5">{row.decks}</td>
                      <td className="px-4 py-2.5 font-medium">Van {row.valveSeries}</td>
                      <td className="px-4 py-2.5 hp-num text-right font-bold">{row.compressorHp} HP</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Machine Detailed Technical Sheet Modal */}
      <MachineDetailModal machine={selectedMachine} onClose={() => setSelectedMachine(null)} />
    </div>
  );
}

export default function MachinesCatalogPage() {
  return (
    <Suspense fallback={<div className="hp-panel p-6 text-sm text-[var(--hp-muted)]">Đang tải danh mục thiết bị...</div>}>
      <MachinesCatalogContent />
    </Suspense>
  );
}
