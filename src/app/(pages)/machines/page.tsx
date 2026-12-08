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

const INDUSTRY_TABS = [
  { id: "all", label: "Tất cả" },
  { id: "hat-dieu", label: "Ngành Điều" },
  { id: "ca-phe", label: "Cà phê" },
  { id: "lua-gao", label: "Lúa gạo" },
  { id: "nhua", label: "Nhựa tái sinh" },
  { id: "khoang-san", label: "Khoáng sản" },
  { id: "cac-loai-hat", label: "Các loại hạt" },
  { id: "x-ray", label: "Máy X-Ray" },
  { id: "can-dong-goi", label: "Cân đóng gói" },
  { id: "khi-nen", label: "Khí nén ACOMP" },
] as const;

const CASHEW_GROUPS = [
  { id: "all", label: "Tất cả" },
  { id: "bang-tai-nhan-trang", label: "Nhân trắng" },
  { id: "nhan-song", label: "Nhân sống / lụa" },
  { id: "mang-truot", label: "Máng trượt" },
  { id: "x-ray", label: "X-Ray" },
  { id: "can-chan-khong", label: "Cân chân không" },
  { id: "may-nen-khi", label: "Máy nén khí" },
];

const CATALOG_ITEMS = machinesSeed.cashewCatalog as CatalogMachineItem[];

function matchesIndustry(item: CatalogMachineItem, industryId: string): boolean {
  if (industryId === "all") return true;
  if (Array.isArray(item.industries) && item.industries.length > 0) {
    return item.industries.includes(industryId);
  }
  return industryId === "hat-dieu";
}

function MachinesCatalogContent() {
  const searchParams = useSearchParams();
  const { isCustomer } = useUiPreferences();
  const [industryTab, setIndustryTab] = useState<string>("all");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const initialSearchQuery = searchParams.get("q") ?? searchParams.get("search") ?? "";
  const [search, setSearch] = useState<string>(initialSearchQuery);
  const [selectedMachine, setSelectedMachine] = useState<CatalogMachineItem | null>(null);
  const [showHmiTable, setShowHmiTable] = useState<boolean>(true);

  useEffect(() => {
    if (initialSearchQuery) setSearch(initialSearchQuery);
  }, [initialSearchQuery]);

  const deepLinkModel = searchParams.get("model");
  useEffect(() => {
    if (!deepLinkModel) return;
    const needle = deepLinkModel.trim().toLowerCase();
    const found = CATALOG_ITEMS.find(
      (item) =>
        item.code.toLowerCase() === needle ||
        (item.aliases ?? []).some((alias) => alias.toLowerCase() === needle),
    );
    if (found) {
      setIndustryTab("all");
      setSelectedMachine(found);
    }
  }, [deepLinkModel]);

  const industryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: CATALOG_ITEMS.length };
    for (const tab of INDUSTRY_TABS) {
      if (tab.id === "all") continue;
      counts[tab.id] = CATALOG_ITEMS.filter((m) => matchesIndustry(m, tab.id)).length;
    }
    return counts;
  }, []);

  const cashewItems = useMemo(() => CATALOG_ITEMS.filter((m) => matchesIndustry(m, "hat-dieu")), []);

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = { all: cashewItems.length };
    for (const m of cashewItems) {
      counts[m.group] = (counts[m.group] ?? 0) + 1;
    }
    return counts;
  }, [cashewItems]);

  const filteredItems = useMemo(() => {
    const q = normalizeVi(search);
    return CATALOG_ITEMS.filter((item) => {
      if (!matchesIndustry(item, industryTab)) return false;
      if (industryTab === "hat-dieu" && groupFilter !== "all" && item.group !== groupFilter) return false;
      if (q) {
        const hay = normalizeVi(
          `${item.code} ${(item.aliases ?? []).join(" ")} ${item.displayName} ${item.groupLabel} ${item.highlights} ${item.dimensionsMm ?? ""} ${item.capacity} ${item.discrepancy ?? ""}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [industryTab, groupFilter, search]);

  return (
    <div className="space-y-4">
      <Tab2SubNav />

      {/* Crisp Header matching MachineCatalogView */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-medium text-[var(--hp-muted)]">
            Danh mục thiết bị chính hãng Hợp Phát
          </p>
          <h1 className="mt-0.5 text-[22px] font-bold tracking-tight text-[var(--hp-ink)]">
            Thiết bị &amp; Thông số
          </h1>
        </div>
        <span className="hp-num text-[12px] font-semibold text-[var(--hp-muted)]">
          {filteredItems.length} model
        </span>
      </div>

      {/* Unified Compact Filter & Search Bar */}
      <section aria-label="Bộ lọc thiết bị" className="hp-panel p-3.5 space-y-3">
        {/* Industry Pills Rail */}
        <div className="hp-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {INDUSTRY_TABS.map((ind) => {
            const active = industryTab === ind.id;
            return (
              <button
                key={ind.id}
                type="button"
                id={`btn-industry-${ind.id}`}
                onClick={() => {
                  setIndustryTab(ind.id);
                  setGroupFilter("all");
                }}
                className={`min-h-[42px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition-transform active:scale-[0.98] sm:text-[13px] ${
                  active
                    ? "bg-[#0056b3] text-white"
                    : "bg-[var(--hp-subpanel)] text-[var(--hp-ink-secondary)] hover:text-[var(--hp-ink)]"
                }`}
              >
                <span>{ind.label}</span>
                <span className={`hp-num ml-1.5 ${active ? "text-blue-100" : "opacity-65"}`}>
                  {industryCounts[ind.id] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5 border-t border-[var(--hp-border)] pt-3 md:flex-row md:items-center md:justify-between">
          {industryTab === "hat-dieu" ? (
            <div className="hp-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {CASHEW_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroupFilter(g.id)}
                  className={`min-h-[40px] shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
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
          ) : (
            <div className="text-xs font-semibold text-[var(--hp-muted)]">
              Đang hiển thị <span className="hp-num font-bold text-[var(--hp-ink)]">{filteredItems.length}</span> thiết bị chính hãng Hợp Phát
            </div>
          )}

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
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              id="catalog-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm mã máy: P-LQL5, 12 hộc, GI4, KD4..."
              className="min-h-[44px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] pl-9 pr-3 text-sm text-[var(--hp-ink)] placeholder:text-[var(--hp-muted)]"
            />
          </div>
        </div>
      </section>

      {/* Product Showcase Grid with Real High-Res Studio Photos */}
      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((m) => {
            const videoCount = m.videoEmbedUrls?.length ?? (m.youtubeEmbedUrl ? 1 : 0);
            return (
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

                  {/* Subtle Overlay Pills */}
                  <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                    {m.compressorHp ? (
                      <span className="hp-num rounded-md bg-slate-900/80 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                        ≥ {m.compressorHp} HP
                      </span>
                    ) : null}
                    {videoCount > 0 ? (
                      <span className="rounded-md bg-[#0056b3]/90 px-2 py-0.5 text-[11px] font-semibold text-white">
                        Video ({videoCount})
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
                      className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 py-1.5 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
                    >
                      Thông số &amp; Video
                    </button>
                    <Link
                      href={`/ai-copilot?model=${encodeURIComponent(m.code)}`}
                      className="flex min-h-[44px] items-center justify-center rounded-xl bg-[#0056b3] px-3.5 py-1.5 text-xs font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
                    >
                      Hiệu chỉnh
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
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
              setIndustryTab("all");
              setGroupFilter("all");
            }}
            className="rounded-xl bg-[var(--hp-blue-soft)] px-4 py-2 text-xs font-bold text-[var(--hp-blue)]"
          >
            Hiển thị tất cả {CATALOG_ITEMS.length} model
          </button>
        </div>
      )}

      {/* Internal HMI Channel Mapping Table (Strictly Hidden for Customer Role!) */}
      {!isCustomer ? (
        <section aria-labelledby="hmi-channel-table-heading" className="hp-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
            <div>
              <h2 id="hmi-channel-table-heading" className="text-base font-bold text-[var(--hp-ink)]">
                Bảng đối chiếu Mã HMI nội bộ (BS / BF / RC*64X)
              </h2>
              <p className="text-xs text-[var(--hp-muted)]">
                Tra cứu cấu hình camera, tổng kênh van điện từ và máy nén tối thiểu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHmiTable((v) => !v)}
              className="inline-flex min-h-[42px] items-center rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3.5 text-xs font-bold text-[var(--hp-ink)] transition-transform active:scale-[0.98]"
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
