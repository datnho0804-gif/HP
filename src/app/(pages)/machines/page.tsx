"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import machinesSeed from "@/data/machines.json";
import { PENDING } from "@/data";
import { normalizeVi } from "@/lib/text";
import { Tab2SubNav } from "@/components/machines/Tab2SubNav";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

const GROUPS = [
  { id: "all", label: "Tất cả" },
  { id: "bang-tai-nhan-trang", label: "Băng tải nhân trắng" },
  { id: "nhan-song", label: "Nhân sống / lụa" },
  { id: "mang-truot", label: "Máng trượt (RC / NY3)" },
  { id: "x-ray", label: "X-Ray (< 0,5 µSv/h)" },
  { id: "can-chan-khong", label: "Cân chân không" },
  { id: "may-nen-khi", label: "Máy nén khí" },
];

export default function MachinesCatalogPage() {
  const { online, isCustomer } = useUiPreferences();
  const [industryTab, setIndustryTab] = useState<string>("hat-dieu");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [openVideoCode, setOpenVideoCode] = useState<string | null>(null);

  const filteredCashew = useMemo(() => {
    const q = normalizeVi(search);
    return machinesSeed.cashewCatalog.filter((item) => {
      if (groupFilter !== "all" && item.group !== groupFilter) return false;
      if (q) {
        const hay = normalizeVi(`${item.code} ${item.groupLabel} ${item.highlights} ${item.discrepancy ?? ""}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groupFilter, search]);

  const activeIndustry = machinesSeed.expandableIndustries.find((ind) => ind.id === industryTab);

  return (
    <div className="space-y-6">
      <Tab2SubNav />

      <div className="border-b border-[var(--hp-border)] pb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Danh mục thiết bị &amp; Bảng kênh HMI</h1>
          <p className="mt-1 text-base text-[var(--hp-muted)]">
            100% dữ liệu ngoại tuyến — không tự bịa thông số; điểm chưa chốt ghi nguyên văn &ldquo;{PENDING}&rdquo;.
          </p>
        </div>
        <Link
          href="/calculators"
          className="hp-touch inline-flex shrink-0 items-center justify-center rounded-md bg-[#0b4ea2] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#083a7a]"
        >
          Tính hạ tầng dây chuyền →
        </Link>
      </div>

      {/* Expandable Industry Selector */}
      <section aria-label="Ngành hàng ứng dụng" className="hp-panel p-3.5 space-y-3">
        <span className="block text-xs font-bold text-[var(--hp-muted)]">Ngành nguyên liệu phân loại:</span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIndustryTab("hat-dieu")}
            className={`hp-touch rounded-md border px-3.5 py-2 text-sm font-bold ${
              industryTab === "hat-dieu"
                ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
            }`}
          >
            Hạt điều (Chủ lực)
          </button>
          {machinesSeed.expandableIndustries.map((ind) => (
            <button
              key={ind.id}
              type="button"
              onClick={() => setIndustryTab(ind.id)}
              className={`hp-touch rounded-md border px-3.5 py-2 text-sm font-bold ${
                industryTab === ind.id
                  ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                  : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
              }`}
            >
              {ind.label}
            </button>
          ))}
        </div>

        {industryTab !== "hat-dieu" && activeIndustry ? (
          <div className="hp-subpanel p-4 space-y-2">
            <h2 className="text-lg font-bold">Ngành {activeIndustry.label}</h2>
            <p className="text-sm text-[var(--hp-ink-secondary)]">
              Model tiêu biểu: <strong className="hp-mono">{activeIndustry.models.join(", ")}</strong>
            </p>
            <p className="text-sm text-[var(--hp-muted)]">{activeIndustry.note}</p>
          </div>
        ) : null}
      </section>

      {/* Cashew Catalog Filters & Cards */}
      {industryTab === "hat-dieu" ? (
        <>
          <section aria-label="Bộ lọc máy ngành điều" className="hp-panel p-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroupFilter(g.id)}
                  className={`hp-touch rounded-md border px-3 py-1.5 text-xs font-bold ${
                    groupFilter === g.id
                      ? "border-[#0b4ea2] bg-[#0b4ea2] text-white"
                      : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="catalog-search" className="sr-only">
                Tìm kiếm mã máy
              </label>
              <input
                id="catalog-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã máy: LQ4, LMS4, NY3, RC10, KIX640 Pro, LZB-120-M3..."
                className="hp-touch w-full rounded-md border border-[var(--hp-border-strong)] px-3.5 py-2 text-base"
              />
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredCashew.map((m) => {
              const showVideo = openVideoCode === m.code;
              return (
                <article key={m.code} className="hp-panel flex flex-col justify-between p-4 space-y-3">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--hp-border)] pb-2.5">
                      <div>
                        <span className="block text-xs font-semibold text-[var(--hp-muted)]">{m.groupLabel}</span>
                        <h2 className="hp-mono text-xl font-bold">{m.code}</h2>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {m.discrepancy ? (
                          <span className="rounded border border-[#f59e0b] bg-[#f59e0b]/15 px-2 py-0.5 text-xs font-bold text-[#b45309] dark:text-[#fcd34d]">
                            ▲ Cần đối chiếu
                          </span>
                        ) : null}
                        {m.compressorHp ? (
                          <span className="hp-num rounded bg-[#0b4ea2]/15 px-2 py-0.5 text-xs font-bold text-[#0b4ea2] dark:text-[#60a5fa]">
                            Nén khí ≥ {m.compressorHp} HP
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-2 text-sm">
                      <div className="hp-subpanel p-2">
                        <dt className="text-xs text-[var(--hp-muted)]">Cấu hình máng/tầng</dt>
                        <dd className="font-semibold">{m.chutesOrDecks}</dd>
                      </div>
                      <div className="hp-subpanel p-2">
                        <dt className="text-xs text-[var(--hp-muted)]">Số van / Súng hơi</dt>
                        <dd className="hp-num font-semibold">{m.valves}</dd>
                      </div>
                      <div className="hp-subpanel p-2">
                        <dt className="text-xs text-[var(--hp-muted)]">Năng suất</dt>
                        <dd className="hp-num font-semibold">{m.capacity}</dd>
                      </div>
                      <div className="hp-subpanel p-2">
                        <dt className="text-xs text-[var(--hp-muted)]">Công suất điện</dt>
                        <dd className="hp-num font-semibold">{m.power}</dd>
                      </div>
                    </dl>

                    <p className="text-sm text-[var(--hp-ink-secondary)]">{m.highlights}</p>

                    {m.discrepancy ? (
                      <div className="rounded-md border border-[#f59e0b] bg-[#f59e0b]/15 px-3 py-2 text-xs font-semibold text-[#92400e] dark:text-[#fcd34d]">
                        {m.discrepancy}
                      </div>
                    ) : null}

                    {showVideo && m.youtubeEmbedUrl ? (
                      online ? (
                        <div className="aspect-video overflow-hidden rounded-md border border-[var(--hp-border)] bg-black">
                          <iframe
                            src={m.youtubeEmbedUrl}
                            title={`Video vận hành ${m.code}`}
                            className="h-full w-full"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      ) : (
                        <div className="hp-subpanel p-3 text-xs font-semibold text-[#f59e0b]">
                          ◆ Video trình diễn YouTube cần kết nối mạng ({m.youtubeEmbedUrl}).
                        </div>
                      )
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hp-border)] pt-3">
                    {m.youtubeEmbedUrl ? (
                      <button
                        type="button"
                        onClick={() => setOpenVideoCode(showVideo ? null : m.code)}
                        className="hp-touch rounded-md border border-[var(--hp-border-strong)] px-3 py-1.5 text-xs font-bold"
                      >
                        {showVideo ? "Ẩn video demo" : "▶ Xem video thực tế"}
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--hp-muted)]">Hệ HMI: {m.hmi}</span>
                    )}

                    <Link
                      href={`/ai-copilot?model=${encodeURIComponent(m.code)}`}
                      className="hp-touch inline-flex items-center justify-center rounded-md bg-[#0b4ea2] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#083a7a]"
                    >
                      Hiệu chỉnh {m.code} →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : null}

      {/* Internal HMI Channel Mapping Table (BS / BF / RC) */}
      {!isCustomer ? (
        <section aria-labelledby="hmi-channel-table-heading" className="hp-panel p-4 sm:p-5 space-y-3">
          <div>
            <h2 id="hmi-channel-table-heading" className="text-lg font-bold">
              Bảng đối chiếu Mã HMI nội bộ (BS / BF / RC*64X)
            </h2>
            <p className="text-sm text-[var(--hp-muted)]">
              Tra cứu nhanh số camera, tổng kênh súng hơi, dòng van điện từ và máy nén tối thiểu.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--hp-border)] bg-[var(--hp-subpanel)]">
                  <th className="px-3 py-2.5 font-bold">Mã HMI nội bộ</th>
                  <th className="px-3 py-2.5 font-bold">Cấu hình Camera</th>
                  <th className="px-3 py-2.5 font-bold">Tổng kênh / Van</th>
                  <th className="px-3 py-2.5 font-bold">Tầng băng</th>
                  <th className="px-3 py-2.5 font-bold">Dòng van</th>
                  <th className="px-3 py-2.5 font-bold text-right">Nén khí tối thiểu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hp-border)]">
                {machinesSeed.internalHmiChannelTable.map((row) => (
                  <tr key={row.hmiCode}>
                    <td className="px-3 py-2.5 hp-mono font-bold text-[#0b4ea2] dark:text-[#60a5fa]">{row.hmiCode}</td>
                    <td className="px-3 py-2.5">{row.cameras}</td>
                    <td className="px-3 py-2.5 hp-num font-semibold">{row.channels}</td>
                    <td className="px-3 py-2.5">{row.decks}</td>
                    <td className="px-3 py-2.5 font-semibold">Van {row.valveSeries}</td>
                    <td className="px-3 py-2.5 hp-num font-bold text-right">{row.compressorHp} HP</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
