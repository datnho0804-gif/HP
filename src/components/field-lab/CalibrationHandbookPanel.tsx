"use client";

import { useMemo, useState } from "react";
import {
  AFI_BROKEN_SIEVE_SIZES,
  AI_SVM_6_STEPS,
  CKIM_SIM_SAMPLES,
  COLOR_MODES_14,
  CORE_OPERATING_BENCHMARKS,
  DAILY_4_STEPS,
  DEEP_LEARNING_LABELS,
  DELAY_TUNING_4_STEPS,
  FIELD_6_TROUBLES,
  FLOW_1_LAYER_8_PASSES,
  FLOW_2_LAYER_8_PASSES,
  OPTICS_5_STEPS,
  PASS_THROUGHPUT_BENCHMARKS,
  PRESTART_7_CHECKLIST,
  SIZE_MODES,
} from "@/data/calibration-handbook";
import { normalizeVi } from "@/lib/text";

type HandbookTab = "ckim-delay" | "modes-ai" | "passes" | "checklist-faults";

export function CalibrationHandbookPanel() {
  const [tab, setTab] = useState<HandbookTab>("ckim-delay");

  // Interactive C.kim / Size / Dust simulator
  const [sizeVal, setSizeVal] = useState(16);
  const [ckimVal, setCkimVal] = useState(40);
  const [dustVal, setDustVal] = useState(15);

  // Color modes search
  const [modeSearch, setModeSearch] = useState("");

  // 1-layer vs 2-layer workflow switcher
  const [flowMode, setFlowMode] = useState<1 | 2>(1);

  // Pre-start 7-item checklist state
  const [checkedItems, setCheckedItems] = useState<number[]>([]);

  // 6 field faults accordion
  const [openFaultId, setOpenFaultId] = useState<string>("t1");

  const filteredModes = useMemo(() => {
    const q = normalizeVi(modeSearch);
    if (!q) return COLOR_MODES_14;
    return COLOR_MODES_14.filter((m) => normalizeVi(`${m.fn} ${m.hmi} ${m.desc}`).includes(q));
  }, [modeSearch]);

  const activePasses = flowMode === 1 ? FLOW_1_LAYER_8_PASSES : FLOW_2_LAYER_8_PASSES;
  const checkPct = Math.round((checkedItems.length / PRESTART_7_CHECKLIST.length) * 100);

  function toggleChecklist(idx: number) {
    setCheckedItems((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx],
    );
  }

  return (
    <div id="hopphat-calibration-handbook" className="space-y-4">
      {/* 4 Core Operating Benchmarks Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {CORE_OPERATING_BENCHMARKS.map((b) => (
          <div key={b.label} className="hp-panel p-3 space-y-0.5">
            <div className="text-[11px] font-semibold text-[var(--hp-muted)]">{b.label}</div>
            <div className="hp-mono text-sm font-bold text-[var(--hp-blue)] sm:text-base">{b.value}</div>
            <div className="text-[11px] text-[var(--hp-ink-secondary)]">{b.note}</div>
          </div>
        ))}
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] p-1 shadow-xs">
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
          {(
            [
              { id: "ckim-delay", label: "C.kim & Dò Độ trễ" },
              { id: "modes-ai", label: "14 Chế độ Màu & AI/DL" },
              { id: "passes", label: "Nước bắn & Sàng AFI" },
              { id: "checklist-faults", label: "Checklist & 6 Bắt bệnh" },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`btn-handbook-${item.id}`}
                onClick={() => setTab(item.id)}
                className={`min-h-[44px] rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:text-[13px] ${
                  active
                    ? "bg-[#0056b3] text-white shadow-xs"
                    : "text-[var(--hp-ink-secondary)] hover:bg-[var(--hp-subpanel)] hover:text-[var(--hp-ink)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: C.KIM INTERACTIVE SIMULATOR + 4-STEP DELAY TUNING + 4-STEP DAILY OPERATION */}
      {tab === "ckim-delay" ? (
        <div className="space-y-4">
          {/* Interactive C.kim / Size / Dust Simulator */}
          <section className="hp-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hp-border)] pb-3">
              <div>
                <h2 className="text-base font-bold sm:text-lg">
                  Mô phỏng trực quan: Kích cỡ, C.kim &amp; Giới hạn độ sáng dưới
                </h2>
                <p className="text-xs text-[var(--hp-muted)]">
                  Kéo thanh trượt để xem máy quyết định <strong>BẮN</strong> hay <strong>GIỮ</strong> từng loại vết lỗi và hạt bụi.
                </p>
              </div>
              <button
                type="button"
                id="btn-reset-ckim-sim"
                onClick={() => {
                  setSizeVal(16);
                  setCkimVal(40);
                  setDustVal(15);
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 py-1.5 text-xs font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
              >
                Đặt chuẩn hạt điều
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-center">
              <div className="lg:col-span-5 space-y-3.5">
                <div>
                  <div className="mb-1 flex justify-between text-xs font-bold">
                    <label htmlFor="handbook-slider-size">Kích cỡ (Hạt điều chuẩn = 16 · Tiêu = 4)</label>
                    <span className="hp-mono text-[var(--hp-blue)]">{sizeVal}</span>
                  </div>
                  <input
                    id="handbook-slider-size"
                    type="range"
                    min={4}
                    max={32}
                    value={sizeVal}
                    onChange={(e) => setSizeVal(Number(e.target.value))}
                    className="min-h-[44px] w-full accent-[#0b4ea2] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs font-bold">
                    <label htmlFor="handbook-slider-ckim">C.kim (Nhỏ → bắt lỗi nhỏ · Lớn → chỉ bắt lỗi lớn)</label>
                    <span id="handbook-val-ckim" className="hp-mono text-[var(--hp-blue)]">
                      {ckimVal}
                    </span>
                  </div>
                  <input
                    id="handbook-slider-ckim"
                    type="range"
                    min={5}
                    max={120}
                    value={ckimVal}
                    onChange={(e) => setCkimVal(Number(e.target.value))}
                    className="min-h-[44px] w-full accent-[#0b4ea2] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs font-bold">
                    <label htmlFor="handbook-slider-dust">Giới hạn độ sáng dưới (Bỏ qua bụi: chuẩn 10–20)</label>
                    <span className="hp-mono text-[var(--hp-blue)]">{dustVal}</span>
                  </div>
                  <input
                    id="handbook-slider-dust"
                    type="range"
                    min={0}
                    max={40}
                    value={dustVal}
                    onChange={(e) => setDustVal(Number(e.target.value))}
                    className="min-h-[44px] w-full accent-[#0b4ea2] cursor-pointer"
                  />
                </div>

                <div className="rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] p-3 text-xs text-[var(--hp-ink)]">
                  <strong>Riêng chế độ Phân Size (Chi tiết):</strong> Sử dụng <strong>Ghạn Đnhạy</strong> (thường ~10 để lọc bụi) và{" "}
                  <strong>Lần Đnhạy</strong> (hạt điều đặt <strong>4</strong> hoặc <strong>6</strong>).
                </div>
              </div>

              <div id="handbook-ckim-preview" className="lg:col-span-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {CKIM_SIM_SAMPLES.map((s) => {
                  const ignoredDust = s.brightness <= dustVal;
                  const willShoot = !ignoredDust && s.defectSize >= ckimVal;
                  return (
                    <div
                      key={s.id}
                      className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition-colors ${
                        willShoot
                          ? "border-red-400/60 bg-red-500/8"
                          : "border-[var(--hp-border)] bg-[var(--hp-subpanel)]"
                      }`}
                    >
                      <svg className="h-12 w-12" viewBox="0 0 60 60" aria-hidden="true">
                        {s.id === "dust" ? (
                          <circle cx="30" cy="30" r="3" fill={s.color} />
                        ) : (
                          <>
                            <path
                              d="M18,24 C18,12 42,10 44,24 C46,38 35,48 25,46 C18,45 20,35 26,33 C20,31 18,28 18,24 Z"
                              fill="#fef3c7"
                              stroke="#d97706"
                              strokeWidth="1.5"
                            />
                            <circle cx="34" cy="24" r={s.dotR} fill={s.color} />
                          </>
                        )}
                      </svg>
                      <div className="text-xs font-bold text-[var(--hp-ink)]">{s.name}</div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          ignoredDust
                            ? "bg-slate-500/20 text-[var(--hp-ink-secondary)]"
                            : willShoot
                              ? "bg-red-500/15 text-red-700 dark:text-red-300"
                              : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {ignoredDust ? "BỎ QUA (BỤI)" : willShoot ? "BẮN RA PHẾ" : "GIỮ THÀNH PHẨM"}
                      </span>
                      <div className="text-[11px] text-[var(--hp-muted)]">{s.desc}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 4-Step Delay Tuning & 4-Step Daily Operation */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="hp-panel p-4 sm:p-5 space-y-3">
              <h3 className="text-base font-bold">Cách xác định Độ trễ — Mở mới — Giữ mới (Mục 3.4.3)</h3>
              <p className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                Mỗi cỡ hạt điều có vận tốc rơi khác nhau nên phải dò thực tế. Mặc định đặt <strong>Chế độ bắn = 1 van hơi</strong> (không tick ô <em>Cđộ súng</em>).
              </p>
              <div className="space-y-2">
                {DELAY_TUNING_4_STEPS.map((s) => (
                  <div key={s.code} className="hp-subpanel flex items-start gap-3 p-3 text-xs">
                    <span className="rounded-md bg-[#0b4ea2] px-2 py-0.5 font-bold text-white shrink-0">{s.code}</span>
                    <div>
                      <div className="font-bold text-[var(--hp-ink)]">{s.title}</div>
                      <p className="mt-0.5 leading-relaxed text-[var(--hp-ink-secondary)]">{s.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="hp-panel p-4 sm:p-5 space-y-3">
              <h3 className="text-base font-bold">Quy trình 4 bước vận hành hằng ngày tại xưởng</h3>
              <ol className="space-y-2">
                {DAILY_4_STEPS.map((s) => (
                  <li key={s.step} className="hp-subpanel flex items-start gap-3 p-3 text-xs">
                    <span className="hp-num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0b4ea2] font-bold text-white">
                      {s.step}
                    </span>
                    <div>
                      <div className="font-bold text-[var(--hp-ink)]">{s.title}</div>
                      <p className="mt-0.5 leading-relaxed text-[var(--hp-ink-secondary)]">{s.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      ) : null}

      {/* TAB 2: 14 COLOR MODES + HSV + SIZE MODES + AI SVM + DEEP LEARNING + CĐ NỀN */}
      {tab === "modes-ai" ? (
        <div className="space-y-4">
          {/* Searchable 14 Color Modes Table */}
          <section className="hp-panel p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold">Bảng tra cứu 14 Chức năng Chế độ Bắn Màu (HMI VN / EN)</h2>
                <p className="text-xs text-[var(--hp-muted)]">
                  Đường dẫn: <strong>Cài đặt thông số → Đồng ý → Chế độ bắn</strong> (nhấp sáng nền = Bật).
                </p>
              </div>
              <input
                id="handbook-mode-search"
                type="search"
                value={modeSearch}
                onChange={(e) => setModeSearch(e.target.value)}
                placeholder="Tìm nhanh (VD: vàng, trắng, đen, HSV, blue-l)..."
                className="h-10 w-full rounded-xl border border-[var(--hp-border-strong)] px-3 text-xs sm:w-72"
              />
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--hp-border)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[var(--hp-subpanel)] text-[var(--hp-muted)]">
                    <th className="px-3 py-2.5 font-bold">Chức năng</th>
                    <th className="px-3 py-2.5 font-bold">Tên trên HMI (VN / EN)</th>
                    <th className="px-3 py-2.5 font-bold">Nguyên lý &amp; Ứng dụng thực tế</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hp-border)]">
                  {filteredModes.map((m) => (
                    <tr key={m.fn} className="hover:bg-[var(--hp-subpanel)]/60">
                      <td className="px-3 py-2 font-bold whitespace-nowrap text-[var(--hp-ink)]">{m.fn}</td>
                      <td className="px-3 py-2 hp-mono font-semibold whitespace-nowrap text-[var(--hp-blue)]">{m.hmi}</td>
                      <td className="px-3 py-2 text-[var(--hp-ink-secondary)]">{m.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* HSV Rule Callout */}
            <div className="flex flex-col gap-3 rounded-xl border border-amber-400/50 bg-amber-500/10 p-3.5 text-xs sm:flex-row sm:items-center">
              <div
                className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border-4 border-white shadow-xs"
                style={{
                  background:
                    "conic-gradient(#ef4444 0deg 60deg, #eab308 60deg 120deg, #22c55e 120deg 180deg, #06b6d4 180deg 240deg, #3b82f6 240deg 300deg, #a855f7 300deg 360deg)",
                }}
                aria-hidden="true"
              >
                <div
                  className="absolute inset-0"
                  style={{
                    background: "conic-gradient(transparent 0deg 20deg, #ffffff 20deg 85deg, transparent 85deg 360deg)",
                  }}
                />
              </div>
              <div className="text-amber-950 dark:text-amber-200">
                <div className="font-bold">Quy tắc vàng khi chỉnh Vùng màu HSV (Màu sắc):</div>
                <p className="mt-1 leading-relaxed">
                  <strong>Màu đậm</strong> (giới hạn dưới) luôn lớn hơn <strong>Màu thấp</strong> (giới hạn trên), tạo thành cánh quạt. Khi bấm <strong>Đồng ý</strong>,{" "}
                  <strong>vùng màu bị mất (trống trắng) chính là vùng màu camera nhận diện để BẮN RA</strong>.
                </p>
              </div>
            </div>
          </section>

          {/* Size Modes Grid */}
          <section className="hp-panel p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold">Chế độ Phân Size (Cài đặt thông số → Đồng ý → Chế độ)</h3>
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                BẮT BUỘC dùng Bảng nền Xanh lam (A) khi chạy phân cỡ!
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              {SIZE_MODES.map((s) => (
                <div
                  key={s.name}
                  className={`rounded-xl border p-3 ${
                    s.active
                      ? "border-emerald-500/35 bg-emerald-500/8"
                      : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] opacity-75 sm:col-span-2"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span>{s.name}</span>
                    <code className="hp-mono text-[11px] text-[var(--hp-blue)]">{s.code}</code>
                  </div>
                  <p className="mt-1 text-[var(--hp-ink-secondary)]">{s.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* AI SVM 6 Steps + Deep Learning P-LQS4 / P-LQL5 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="hp-panel p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold">Huấn luyện AI (SVM / AI-Calc)</h3>
                <span className="hp-mono rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--hp-blue)]">
                  BS / BF / RC / HHC
                </span>
              </div>
              <ol className="space-y-2 text-xs">
                {AI_SVM_6_STEPS.map((s) => (
                  <li key={s.code} className="hp-subpanel p-3">
                    <span className="font-bold text-[var(--hp-blue)]">{s.code}. {s.title}: </span>
                    <span className="text-[var(--hp-ink-secondary)]">{s.detail}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="hp-panel p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold">Deep Learning 2 Tầng (P-LQS4 / P-LQL5)</h3>
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  6 Nhãn lỗi AI
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {DEEP_LEARNING_LABELS.map((dl) => (
                  <div key={dl.code} className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-2.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="hp-mono text-xs font-extrabold text-[var(--hp-blue)]">{dl.code}</span>
                      <span className="hp-mono text-[10px] font-semibold text-[var(--hp-muted)]">{dl.defaultSens}</span>
                    </div>
                    <div className="hp-mono text-[10px] text-[var(--hp-muted)]">{dl.rawTag}</div>
                    <div className="mt-1 text-[11px] text-[var(--hp-ink-secondary)]">{dl.desc}</div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/8 p-3 text-xs space-y-1">
                <div className="font-bold text-emerald-800 dark:text-emerald-300">Chiến lược phân tầng chuẩn trên P-LQS4 / P-LQL5:</div>
                <p>• <strong>Tầng trên → Phế phẩm 1:</strong> Ưu tiên bật <strong>LUA + LUA KIM</strong> để tách riêng hàng còn lụa đem bóc lụa lại.</p>
                <p>• <strong>Tầng dưới → Phế phẩm 2 &amp; Thành phẩm:</strong> Bắn nốt <strong>DEN, SÂU, NÁM, TEO, DẦU</strong> → thu nhân trắng sạch &gt; 97%.</p>
                <p>• <strong>Giám sát mặt máy:</strong> Dãy cửa sổ LED <strong>64 đèn/ô = 64 súng hơi</strong> để cân bằng cam trước–sau và từng máng.</p>
              </div>
            </section>
          </div>

          {/* Cđ nền (Tỷ lệ màu), 5 bước Sóng nền & Chỉnh cảm ứng */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
            <div className="hp-panel p-4 space-y-2">
              <h4 className="text-sm font-bold">5 Bước Canh Sóng nền (Mục 3.3.2.2)</h4>
              <ol className="list-decimal pl-4 space-y-1 text-[var(--hp-ink-secondary)]">
                {OPTICS_5_STEPS.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </div>
            <div className="hp-panel p-4 space-y-2">
              <h4 className="text-sm font-bold">Cài đặt Bảng nền (Cđ nền) &amp; Dò Tỷ lệ màu</h4>
              <ul className="space-y-1.5 text-[var(--hp-ink-secondary)]">
                <li>• <strong>Xoay nền:</strong> <strong>A = Xanh lam</strong> · <strong>B = Trắng</strong> (bắt buộc khớp bảng nền vật lý).</li>
                <li>• <strong>Mặc định tham chiếu:</strong> Tỷ lệ màu = <code className="hp-mono font-bold">100</code>, Ngưỡng màu = <code className="hp-mono font-bold">20</code>.</li>
                <li>• <strong>Dò Tỷ lệ màu chuẩn nhất:</strong> Mở tất cả đèn <code className="hp-mono">1023</code> → bật độ nhạy <em>Blue high</em> <code className="hp-mono">2046</code>, <em>Size &amp; Spot</em> = <code className="hp-mono">1</code> → tăng Tỷ lệ màu từ 1 đến khi xuất hiện 1 đèn đỏ → <strong>giảm lại 3 đơn vị</strong>.</li>
              </ul>
            </div>
            <div className="hp-panel p-4 space-y-2">
              <h4 className="text-sm font-bold">Lưu 40 Bộ nhớ &amp; Chỉnh lệch Cảm ứng</h4>
              <ul className="space-y-1.5 text-[var(--hp-ink-secondary)]">
                <li>• <strong>Lưu bộ nhớ an toàn:</strong> Luôn sao chép bộ nhớ cũ sang ô trống mới trước khi tinh chỉnh rồi mới bấm <strong>Lưu lại</strong>.</li>
                <li>• <strong>Hiệu chuẩn lệch cảm ứng:</strong> Vào <strong>Cài đặt nâng cao</strong> → bấm giữ mục <strong>Cảm ứng trong 3 giây</strong> → chạm chính xác vào từng ô vuông đỏ (<em>Touch the red square</em>).</li>
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 3: PASS WORKFLOW (1-LAYER vs 2-LAYER) + AFI BROKEN SIEVES */}
      {tab === "passes" ? (
        <div className="space-y-4">
          <section className="hp-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold sm:text-lg">Quy trình Nước bắn Điều Nhân Trắng chuẩn Hợp Phát</h2>
                <p className="text-xs text-[var(--hp-muted)]">
                  Chuyển đổi giữa máy 1 tầng (8 nước chuẩn) và máy 2 tầng (6 nước chính + 2 nước tồn).
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-1 self-start">
                <button
                  type="button"
                  id="btn-handbook-flow-1"
                  onClick={() => setFlowMode(1)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                    flowMode === 1 ? "bg-[#0b4ea2] text-white" : "text-[var(--hp-ink-secondary)]"
                  }`}
                >
                  Máy 1 Tầng (8 nước)
                </button>
                <button
                  type="button"
                  id="btn-handbook-flow-2"
                  onClick={() => setFlowMode(2)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                    flowMode === 2 ? "bg-[#0b4ea2] text-white" : "text-[var(--hp-ink-secondary)]"
                  }`}
                >
                  Máy 2 Tầng (6+2 nước)
                </button>
              </div>
            </div>

            {/* Throughput Benchmarks */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
              {PASS_THROUGHPUT_BENCHMARKS.map((t) => (
                <div key={t.name} className="hp-subpanel p-3">
                  <div className="text-[var(--hp-muted)]">{t.name}</div>
                  <div className="hp-num mt-0.5 font-bold text-[var(--hp-ink)]">{t.rate}</div>
                  <div className="text-[11px] text-[var(--hp-blue)]">{t.note}</div>
                </div>
              ))}
            </div>

            {/* 8 Passes Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {activePasses.map((item) => (
                <div key={`${flowMode}-${item.num}`} className="hp-subpanel flex flex-col justify-between gap-2 p-3.5 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="hp-mono rounded-md bg-[#0b4ea2] px-2 py-0.5 font-bold text-white">{item.num}</span>
                      <span className="rounded-full bg-[var(--hp-blue-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--hp-blue)]">
                        {item.tag}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[var(--hp-ink)]">{item.title}</h3>
                    <p className="text-red-700 dark:text-red-300">
                      <strong>Phế (PP):</strong> {item.pp}
                    </p>
                  </div>
                  <div className="border-t border-[var(--hp-border)] pt-2 text-emerald-700 dark:text-emerald-300">
                    <strong>Thành phẩm (TP):</strong> {item.tp}
                  </div>
                </div>
              ))}
            </div>

            {/* AFI Sieves & Moisture */}
            <div className="hp-subpanel p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--hp-ink)]">
                  Chuẩn lỗ sàng phân cỡ Điều bể (AFI)
                </h3>
                <span className="text-xs text-[var(--hp-muted)]">
                  Độ ẩm chuẩn xuất khẩu AFI: <strong className="hp-num text-[var(--hp-ink)]">3–5%</strong> (Sau bóc lụa: 3,9–5,1%)
                </span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {AFI_BROKEN_SIEVE_SIZES.map((s) => (
                  <span
                    key={s.code}
                    className="rounded-lg border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 py-1.5 font-semibold"
                  >
                    <strong className="hp-mono text-[var(--hp-blue)]">{s.code}</strong> ({s.label}):{" "}
                    <span className="hp-num font-bold">{s.mm}</span>
                  </span>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 4: PRE-START 7-ITEM CHECKLIST + 6 FIELD FAULT ACCORDION */}
      {tab === "checklist-faults" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
          {/* 7-Item Pre-Start Checklist */}
          <section className="hp-panel p-4 sm:p-5 space-y-3.5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Checklist Trước Khi Vận Hành</h2>
                <p className="text-xs text-[var(--hp-muted)]">Tick kiểm tra trước ca để bảo vệ súng hơi &amp; bo mạch</p>
              </div>
              <button
                type="button"
                onClick={() => setCheckedItems([])}
                className="text-xs font-semibold text-[var(--hp-blue)] hover:underline"
              >
                Làm mới
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-bold">
                <span>Tiến độ kiểm tra</span>
                <span id="handbook-check-progress" className="hp-num text-emerald-700 dark:text-emerald-400">
                  {checkedItems.length} / {PRESTART_7_CHECKLIST.length} hạng mục ({checkPct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--hp-border)]">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${checkPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-2">
              {PRESTART_7_CHECKLIST.map((item, idx) => {
                const done = checkedItems.includes(idx);
                return (
                  <button
                    key={item.title}
                    type="button"
                    data-prestart-idx={idx}
                    onClick={() => toggleChecklist(idx)}
                    className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition-colors ${
                      done
                        ? "border-emerald-500/45 bg-emerald-500/10"
                        : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] hover:border-[var(--hp-blue-border)]"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${
                        done
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-[var(--hp-border-strong)] bg-[var(--hp-panel)]"
                      }`}
                    >
                      {done ? "✓" : ""}
                    </span>
                    <div>
                      <div className={`font-bold ${done ? "line-through opacity-75" : "text-[var(--hp-ink)]"}`}>
                        {item.title}
                      </div>
                      <div className="mt-0.5 text-[var(--hp-ink-secondary)]">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 6 Field Faults Accordion */}
          <section className="hp-panel p-4 sm:p-5 space-y-3 lg:col-span-7">
            <div>
              <h2 className="text-base font-bold">Bắt bệnh &amp; Xử lý 6 Sự cố Thường gặp (Phần 5)</h2>
              <p className="text-xs text-[var(--hp-muted)]">Bấm vào từng sự cố để xem nguyên nhân gốc &amp; cách khắc phục tại xưởng</p>
            </div>

            <div className="space-y-2.5">
              {FIELD_6_TROUBLES.map((t) => {
                const open = openFaultId === t.id;
                return (
                  <div key={t.id} className="overflow-hidden rounded-xl border border-[var(--hp-border)]">
                    <button
                      type="button"
                      onClick={() => setOpenFaultId(open ? "" : t.id)}
                      className="flex w-full items-center justify-between gap-2 bg-[var(--hp-subpanel)] px-3.5 py-3 text-left text-xs font-bold sm:text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{t.title}</span>
                        <span className="rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--hp-blue)]">
                          {t.badge}
                        </span>
                      </div>
                      <span className="text-xs text-[var(--hp-muted)]">{open ? "▲" : "▼"}</span>
                    </button>
                    {open ? (
                      <div className="grid grid-cols-1 gap-3 border-t border-[var(--hp-border)] bg-[var(--hp-panel)] p-3.5 text-xs sm:grid-cols-2">
                        <div>
                          <div className="mb-1 font-bold text-red-700 dark:text-red-300">Nguyên nhân thường gặp:</div>
                          <ul className="list-disc pl-4 space-y-1 text-[var(--hp-ink-secondary)]">
                            {t.causes.map((c, i) => (
                              <li key={i}>{c}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <div className="mb-1 font-bold text-emerald-700 dark:text-emerald-300">Cách kiểm tra &amp; Khắc phục:</div>
                          <ul className="list-disc pl-4 space-y-1 text-[var(--hp-ink-secondary)]">
                            {t.fixes.map((f, i) => (
                              <li key={i}>{f}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
