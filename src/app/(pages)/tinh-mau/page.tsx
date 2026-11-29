"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { VERIFY_TAG, getEFormDefinition } from "@/data";
import type { EFormRecord, SampleInput } from "@/types/contracts";
import { DEFAULT_TECHNICIAN_NAME, SETTING_KEYS, getDb, newId, nowIso, resolveTechnicianName } from "@/lib/db";
import {
  calculateSample,
  formatPct,
  toBBChayThuFields,
  toFormLuuMauFields,
} from "@/lib/sample-calculator";
import { formatDateVi } from "@/lib/text";
import { ValidationIssueList } from "@/components/ui/DataStatusPrimitives";
import { DynamicEFormEditor } from "@/components/eforms/DynamicEFormEditor";
import { Tab2SubNav } from "@/components/machines/Tab2SubNav";

function parseWeight(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : Number.NaN;
}

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function SampleCalculatorPage() {
  // Mandatory sample weights
  const [acceptSampleG, setAcceptSampleG] = useState("");
  const [acceptDefectG, setAcceptDefectG] = useState("");
  const [rejectSampleG, setRejectSampleG] = useState("");
  const [rejectGoodG, setRejectGoodG] = useState("");

  // Optional feed sample weights
  const [feedSampleG, setFeedSampleG] = useState("");
  const [feedDefectG, setFeedDefectG] = useState("");

  // Optional batch weights (needed for % Tỷ lệ thu hồi)
  const [batchAcceptG, setBatchAcceptG] = useState("");
  const [batchRejectG, setBatchRejectG] = useState("");
  const [batchFeedG, setBatchFeedG] = useState("");

  // Metadata & options
  const [product, setProduct] = useState("");
  const [tolerancePct, setTolerancePct] = useState("2");
  const [selectedRecipeId, setSelectedRecipeId] = useState("");

  // Form lưu mẫu options
  const [loaiMau, setLoaiMau] = useState<"Thành phẩm" | "Đầu vào" | "Phế">("Thành phẩm");
  const [maMau, setMaMau] = useState("");

  // Active pushed E-Form record
  const [activeEformId, setActiveEformId] = useState<string | null>(null);
  const [pushBanner, setPushBanner] = useState<string | null>(null);

  const dbData = useLiveQuery(async () => {
    const db = getDb();
    const [recipes, allEforms, techRow, prefixRow] = await Promise.all([
      db.recipes.orderBy("updatedAt").reverse().toArray(),
      db.eforms.orderBy("updatedAt").reverse().toArray(),
      db.settings.get(SETTING_KEYS.technicianName),
      db.settings.get(SETTING_KEYS.baseWorkflowUrlPrefix),
    ]);
    const sampleEforms = allEforms.filter((e) => e.type === "bb-chay-thu" || e.type === "form-luu-mau");
    return {
      recipes,
      sampleEforms,
      technicianName: resolveTechnicianName(typeof techRow?.value === "string" ? techRow.value : ""),
      workflowPrefix: typeof prefixRow?.value === "string" ? prefixRow.value : "",
    };
  }, []);

  const hasStartedInput =
    acceptSampleG.trim() !== "" ||
    acceptDefectG.trim() !== "" ||
    rejectSampleG.trim() !== "" ||
    rejectGoodG.trim() !== "" ||
    feedSampleG.trim() !== "" ||
    batchAcceptG.trim() !== "";

  const builtInput = useMemo((): SampleInput | null => {
    if (!hasStartedInput) return null;

    const aSample = parseWeight(acceptSampleG) ?? 0;
    const aDefect = parseWeight(acceptDefectG) ?? 0;
    const rSample = parseWeight(rejectSampleG) ?? 0;
    const rGood = parseWeight(rejectGoodG) ?? 0;

    const hasFeed = feedSampleG.trim() !== "" || feedDefectG.trim() !== "";
    const feed = hasFeed
      ? {
          sampleG: parseWeight(feedSampleG) ?? 0,
          defectG: parseWeight(feedDefectG) ?? 0,
        }
      : undefined;

    const hasBatch = batchAcceptG.trim() !== "" || batchRejectG.trim() !== "" || batchFeedG.trim() !== "";
    const batch = hasBatch
      ? {
          acceptG: parseWeight(batchAcceptG) ?? 0,
          rejectG: parseWeight(batchRejectG) ?? 0,
          ...(batchFeedG.trim() !== "" ? { feedG: parseWeight(batchFeedG) ?? 0 } : {}),
        }
      : undefined;

    return {
      accept: { sampleG: aSample, defectG: aDefect },
      reject: { sampleG: rSample, goodG: rGood },
      ...(feed ? { feed } : {}),
      ...(batch ? { batch } : {}),
      ...(product.trim() ? { product: product.trim() } : {}),
    };
  }, [
    hasStartedInput,
    acceptSampleG,
    acceptDefectG,
    rejectSampleG,
    rejectGoodG,
    feedSampleG,
    feedDefectG,
    batchAcceptG,
    batchRejectG,
    batchFeedG,
    product,
  ]);

  const calcOutcome = useMemo(() => {
    if (!builtInput) return null;
    const tol = parseWeight(tolerancePct);
    return calculateSample(builtInput, {
      decimals: 2,
      tolerancePct: tol !== null && tol > 0 ? tol : 2,
    });
  }, [builtInput, tolerancePct]);

  function fillExampleSample() {
    setProduct("Nhân điều trắng W320");
    setAcceptSampleG("500");
    setAcceptDefectG("4,5");
    setRejectSampleG("200");
    setRejectGoodG("18");
    setFeedSampleG("500");
    setFeedDefectG("42");
    setBatchAcceptG("92000");
    setBatchRejectG("8000");
    setBatchFeedG("100000");
    setMaMau(`M-${todayIsoDate().replace(/-/g, "")}-01`);
    setPushBanner(null);
  }

  function clearAllInputs() {
    setProduct("");
    setAcceptSampleG("");
    setAcceptDefectG("");
    setRejectSampleG("");
    setRejectGoodG("");
    setFeedSampleG("");
    setFeedDefectG("");
    setBatchAcceptG("");
    setBatchRejectG("");
    setBatchFeedG("");
    setMaMau("");
    setPushBanner(null);
  }

  function resolveRecipeRefLabel(): { label: string; hmiSystem: string | null } {
    const r = dbData?.recipes.find((item) => item.id === selectedRecipeId);
    if (!r) return { label: "", hmiSystem: null };
    const text = r.hmiSystem === "windows" && r.slot ? `Ô #${r.slot} — ${r.name}` : r.name;
    return { label: text, hmiSystem: r.hmiSystem };
  }

  async function handlePushBBChayThu() {
    if (!builtInput || !calcOutcome || !calcOutcome.ok) return;
    const now = nowIso();
    const recipeMeta = resolveRecipeRefLabel();
    const calcFields = toBBChayThuFields(builtInput, calcOutcome.result);

    const record: EFormRecord = {
      id: newId(),
      type: "bb-chay-thu",
      passportId: null,
      status: "nhap",
      values: {
        ngay: todayIsoDate(),
        kyThuatVien: dbData?.technicianName ?? DEFAULT_TECHNICIAN_NAME,
        ...(recipeMeta.hmiSystem ? { heHmi: recipeMeta.hmiSystem } : {}),
        ...(recipeMeta.label ? { congThucHmi: recipeMeta.label } : {}),
        ...calcFields,
      },
      submittedToBaseAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await getDb().eforms.add(record);
    setActiveEformId(record.id);
    setPushBanner("Đã đẩy kết quả mẫu sang Biên bản Chạy thử (lưu cục bộ) — điền bổ sung thông tin máy bên dưới.");
  }

  async function handlePushFormLuuMau() {
    if (!builtInput || !calcOutcome || !calcOutcome.ok) return;
    const now = nowIso();
    const recipeMeta = resolveRecipeRefLabel();
    const defaultCode = maMau.trim() || `LM-${todayIsoDate().replace(/-/g, "")}`;
    const calcFields = toFormLuuMauFields(builtInput, calcOutcome.result, {
      loaiMau,
      maMau: defaultCode,
    });

    const record: EFormRecord = {
      id: newId(),
      type: "form-luu-mau",
      passportId: null,
      status: "nhap",
      values: {
        ngay: todayIsoDate(),
        kyThuatVien: dbData?.technicianName ?? DEFAULT_TECHNICIAN_NAME,
        ...(recipeMeta.hmiSystem ? { heHmi: recipeMeta.hmiSystem } : {}),
        ...(recipeMeta.label ? { congThucHmi: recipeMeta.label } : {}),
        ...calcFields,
      },
      submittedToBaseAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await getDb().eforms.add(record);
    setActiveEformId(record.id);
    setPushBanner(`Đã đẩy kết quả sang Form lưu mẫu (${loaiMau} · ${defaultCode}).`);
  }

  const activeRecord = dbData?.sampleEforms.find((r) => r.id === activeEformId) ?? null;

  return (
    <div className="space-y-6">
      <Tab2SubNav />
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hp-page-kicker">Thiết bị &amp; Hạ tầng</div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">Tính mẫu chạy thử ngành điều</h1>
          <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
            Cân khối lượng mẫu bằng gam (<code className="hp-mono">g</code>) → tính tự động % chất lượng → đẩy thẳng sang{" "}
            <strong>BB Chạy thử</strong> &amp; <strong>Form lưu mẫu</strong>.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            id="btn-fill-sample-demo"
            onClick={fillExampleSample}
            className="hp-touch rounded-md border border-[#0072ce] bg-[#eaf3fc] px-3.5 py-2 text-sm font-bold text-[#00559b] hover:bg-[#0072ce] hover:text-white"
          >
            Nạp số liệu mẫu thử
          </button>
          {hasStartedInput ? (
            <button
              type="button"
              id="btn-clear-sample"
              onClick={clearAllInputs}
              className="hp-touch rounded-md border border-[#cbd5e1] bg-white px-3.5 py-2 text-sm font-semibold text-[#334155] hover:bg-[#f1f5f9]"
            >
              Xoá trắng
            </button>
          ) : null}
        </div>
      </div>

      {/* Main 2-Column Calculator Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Weight Inputs (g) */}
        <div className="space-y-4 lg:col-span-7">
          {/* Product & Recipe Metadata */}
          <section aria-labelledby="sample-meta-heading" className="hp-panel p-4 space-y-3">
            <h2 id="sample-meta-heading" className="text-base font-bold text-[#0f172a]">
              Thông tin sản phẩm &amp; Công thức liên kết
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="sample-product" className="mb-1 block text-sm font-bold text-[#0f172a]">
                  Sản phẩm chạy thử:
                </label>
                <input
                  id="sample-product"
                  type="text"
                  value={product}
                  onChange={(e) => setProduct(e.target.value)}
                  placeholder="VD: Nhân điều trắng W320"
                  className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                />
              </div>

              <div>
                <label htmlFor="sample-recipe-select" className="mb-1 block text-sm font-bold text-[#0f172a]">
                  Gắn công thức HMI đã lưu (tùy chọn):
                </label>
                <select
                  id="sample-recipe-select"
                  value={selectedRecipeId}
                  onChange={(e) => setSelectedRecipeId(e.target.value)}
                  className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                >
                  <option value="">— Không chọn —</option>
                  {(dbData?.recipes ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      [{r.hmiSystem === "windows" ? `Win Ô #${r.slot ?? "?"}` : "Linux"}] {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* 1. Accept Sample (Required) */}
          <section aria-labelledby="accept-sample-heading" className="hp-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="accept-sample-heading" className="text-base font-bold text-[#0f172a]">
                1. Mẫu thành phẩm — Cửa hạt tốt <span className="text-[#b91c1c]">*</span>
              </h2>
              <span className="hp-num rounded bg-[#f0fdf4] px-2 py-0.5 text-xs font-bold text-[#166534]">
                Bắt buộc · g
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="accept-sample-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Khối lượng mẫu thành phẩm (g):
                </label>
                <input
                  id="accept-sample-g"
                  type="text"
                  inputMode="decimal"
                  value={acceptSampleG}
                  onChange={(e) => setAcceptSampleG(e.target.value)}
                  placeholder="VD: 500"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
              <div>
                <label htmlFor="accept-defect-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Hạt lỗi còn sót trong mẫu (g):
                </label>
                <input
                  id="accept-defect-g"
                  type="text"
                  inputMode="decimal"
                  value={acceptDefectG}
                  onChange={(e) => setAcceptDefectG(e.target.value)}
                  placeholder="VD: 4,5"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
            </div>
          </section>

          {/* 2. Reject Sample (Required) */}
          <section aria-labelledby="reject-sample-heading" className="hp-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="reject-sample-heading" className="text-base font-bold text-[#0f172a]">
                2. Mẫu phế — Cửa bắn <span className="text-[#b91c1c]">*</span>
              </h2>
              <span className="hp-num rounded bg-[#fffbeb] px-2 py-0.5 text-xs font-bold text-[#92400e]">
                Bắt buộc · g
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="reject-sample-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Khối lượng mẫu phế (g):
                </label>
                <input
                  id="reject-sample-g"
                  type="text"
                  inputMode="decimal"
                  value={rejectSampleG}
                  onChange={(e) => setRejectSampleG(e.target.value)}
                  placeholder="VD: 200"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
              <div>
                <label htmlFor="reject-good-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Hạt tốt lẫn vào mẫu phế (g):
                </label>
                <input
                  id="reject-good-g"
                  type="text"
                  inputMode="decimal"
                  value={rejectGoodG}
                  onChange={(e) => setRejectGoodG(e.target.value)}
                  placeholder="VD: 18"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
            </div>
          </section>

          {/* 3. Feed Sample (Optional) */}
          <section aria-labelledby="feed-sample-heading" className="hp-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="feed-sample-heading" className="text-base font-bold text-[#0f172a]">
                3. Mẫu nguyên liệu đầu vào (tùy chọn)
              </h2>
              <span className="text-xs font-medium text-[#475569]">
                Bỏ trống sẽ tự suy % Lỗi đầu vào từ khối lượng mẻ
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="feed-sample-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Khối lượng mẫu đầu vào (g):
                </label>
                <input
                  id="feed-sample-g"
                  type="text"
                  inputMode="decimal"
                  value={feedSampleG}
                  onChange={(e) => setFeedSampleG(e.target.value)}
                  placeholder="VD: 500"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
              <div>
                <label htmlFor="feed-defect-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Hạt lỗi nhặt được (g):
                </label>
                <input
                  id="feed-defect-g"
                  type="text"
                  inputMode="decimal"
                  value={feedDefectG}
                  onChange={(e) => setFeedDefectG(e.target.value)}
                  placeholder="VD: 42"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
            </div>
          </section>

          {/* 4. Full Batch Mass (Optional, needed for % Recovery) */}
          <section aria-labelledby="batch-sample-heading" className="hp-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="batch-sample-heading" className="text-base font-bold text-[#0f172a]">
                4. Khối lượng toàn mẻ chạy thử (cần cho % Tỷ lệ thu hồi)
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="batch-accept-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Mẻ thành phẩm (g):
                </label>
                <input
                  id="batch-accept-g"
                  type="text"
                  inputMode="decimal"
                  value={batchAcceptG}
                  onChange={(e) => setBatchAcceptG(e.target.value)}
                  placeholder="VD: 92000"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
              <div>
                <label htmlFor="batch-reject-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Mẻ phế (g):
                </label>
                <input
                  id="batch-reject-g"
                  type="text"
                  inputMode="decimal"
                  value={batchRejectG}
                  onChange={(e) => setBatchRejectG(e.target.value)}
                  placeholder="VD: 8000"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
              <div>
                <label htmlFor="batch-feed-g" className="mb-1 block text-sm font-semibold text-[#334155]">
                  Mẻ đầu vào (g, tùy chọn):
                </label>
                <input
                  id="batch-feed-g"
                  type="text"
                  inputMode="decimal"
                  value={batchFeedG}
                  onChange={(e) => setBatchFeedG(e.target.value)}
                  placeholder="VD: 100000"
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              </div>
            </div>

            <div className="border-t border-[#e2e8f0] pt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <label htmlFor="sample-tolerance" className="font-semibold text-[#334155]">
                Ngưỡng cảnh báo lệch cân bằng mẻ (điểm %):{" "}
                <span className="font-bold text-xs text-[#92400e]">{VERIFY_TAG}</span>
              </label>
              <input
                id="sample-tolerance"
                type="text"
                inputMode="decimal"
                value={tolerancePct}
                onChange={(e) => setTolerancePct(e.target.value)}
                className="hp-touch hp-mono w-24 rounded-md border border-[#94a3b8] bg-white px-2.5 py-1.5 text-center text-base font-bold text-[#0f172a]"
              />
            </div>
          </section>
        </div>

        {/* Right: Results & Push-to-E-Form Panel */}
        <div className="space-y-4 lg:col-span-5">
          <section aria-labelledby="sample-results-heading" className="hp-panel p-4 sm:p-5 space-y-4">
            <h2 id="sample-results-heading" className="text-lg font-bold text-[#0f172a]">
              Kết quả chỉ tiêu chất lượng (%)
            </h2>

            {!hasStartedInput ? (
              <div className="rounded-md border border-dashed border-[#94a3b8] bg-[#f8fafc] p-4 text-sm leading-relaxed text-[#334155]">
                Nhập khối lượng <strong>Mẫu thành phẩm</strong> và <strong>Mẫu phế</strong> (bằng gam) ở cột bên cạnh, hoặc
                bấm <strong>&ldquo;Nạp số liệu mẫu thử&rdquo;</strong> để xem kết quả tính tức thời.
              </div>
            ) : calcOutcome && !calcOutcome.ok ? (
              <ValidationIssueList issues={calcOutcome.issues} title="Cần điều chỉnh dữ liệu cân mẫu:" />
            ) : calcOutcome && calcOutcome.ok ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* % Sạch thành phẩm */}
                  <div className="rounded-md border-2 border-[#166534] bg-[#f0fdf4] p-3">
                    <span className="block text-xs font-bold text-[#166534]">% Sạch thành phẩm</span>
                    <span id="res-sach-thanh-pham" className="hp-num mt-1 block text-2xl font-bold text-[#0f172a]">
                      {formatPct(calcOutcome.result.sachThanhPhamPct)}
                    </span>
                  </div>

                  {/* % Lẫn hạt tốt trong phế */}
                  <div className="rounded-md border border-[#cbd5e1] bg-[#f8fafc] p-3">
                    <span className="block text-xs font-bold text-[#334155]">% Lẫn hạt tốt trong phế</span>
                    <span id="res-lan-hat-tot" className="hp-num mt-1 block text-2xl font-bold text-[#0f172a]">
                      {formatPct(calcOutcome.result.lanHatTotTrongPhePct)}
                    </span>
                  </div>

                  {/* % Lỗi đầu vào */}
                  <div className="rounded-md border border-[#cbd5e1] bg-[#f8fafc] p-3">
                    <span className="block text-xs font-bold text-[#334155]">% Lỗi đầu vào</span>
                    <span id="res-loi-dau-vao" className="hp-num mt-1 block text-2xl font-bold text-[#0f172a]">
                      {formatPct(calcOutcome.result.loiDauVaoPct)}
                    </span>
                    <span className="mt-1 block text-xs text-[#475569]">
                      {calcOutcome.result.loiDauVaoSource === "mau-dau-vao"
                        ? "Nguồn: Mẫu đầu vào trực tiếp"
                        : calcOutcome.result.loiDauVaoSource === "can-bang-khoi-luong"
                          ? "Nguồn: Suy từ cân bằng mẻ"
                          : "Chưa đủ dữ liệu mẫu vào / mẻ"}
                    </span>
                  </div>

                  {/* % Tỷ lệ thu hồi */}
                  <div className="rounded-md border border-[#8ec2f2] bg-[#eaf3fc] p-3">
                    <span className="block text-xs font-bold text-[#00559b]">% Tỷ lệ thu hồi</span>
                    <span id="res-ty-le-thu-hoi" className="hp-num mt-1 block text-2xl font-bold text-[#0f172a]">
                      {formatPct(calcOutcome.result.tyLeThuHoiPct)}
                    </span>
                    <span className="mt-1 block text-[11px] font-medium text-[#334155]">
                      {VERIFY_TAG} Hạt tốt TP / Tổng hạt tốt
                    </span>
                  </div>
                </div>

                {calcOutcome.result.massBalanceErrorPct !== null ? (
                  <div className="rounded border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-sm text-[#334155] hp-num">
                    Sai lệch cân bằng khối lượng mẻ:{" "}
                    <strong>{formatPct(calcOutcome.result.massBalanceErrorPct)}</strong>
                  </div>
                ) : null}

                <ValidationIssueList issues={calcOutcome.result.warnings} />

                {/* Push to E-Forms Section */}
                <div className="border-t border-[#cbd5e1] pt-4 space-y-3">
                  <h3 className="text-base font-bold text-[#0f172a]">
                    Đẩy kết quả sang E-Form (Lưu ngoại tuyến)
                  </h3>

                  <button
                    type="button"
                    id="btn-push-bb-chay-thu"
                    onClick={handlePushBBChayThu}
                    className="hp-touch flex w-full items-center justify-center gap-2 rounded-md bg-[#0072ce] px-4 py-3 text-base font-bold text-white hover:bg-[#00559b]"
                  >
                    <span>Đẩy sang Biên bản Chạy thử</span>
                  </button>

                  <div className="rounded-md border border-[#cbd5e1] bg-[#f8fafc] p-3 space-y-2.5">
                    <span className="block text-sm font-bold text-[#0f172a]">
                      Hoặc đẩy sang Form lưu mẫu đối chứng:
                    </span>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label htmlFor="luu-mau-loai" className="block text-xs font-semibold text-[#475569]">
                          Loại mẫu lưu:
                        </label>
                        <select
                          id="luu-mau-loai"
                          value={loaiMau}
                          onChange={(e) => setLoaiMau(e.target.value as "Thành phẩm" | "Đầu vào" | "Phế")}
                          className="hp-touch w-full rounded border border-[#94a3b8] bg-white px-2.5 py-1.5 text-sm font-semibold text-[#0f172a]"
                        >
                          <option value="Thành phẩm">Thành phẩm</option>
                          <option value="Đầu vào">Đầu vào</option>
                          <option value="Phế">Phế</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="luu-mau-code" className="block text-xs font-semibold text-[#475569]">
                          Mã mẫu:
                        </label>
                        <input
                          id="luu-mau-code"
                          type="text"
                          value={maMau}
                          onChange={(e) => setMaMau(e.target.value)}
                          placeholder={`LM-${todayIsoDate().replace(/-/g, "")}`}
                          className="hp-touch hp-mono w-full rounded border border-[#94a3b8] bg-white px-2.5 py-1.5 text-sm text-[#0f172a]"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      id="btn-push-form-luu-mau"
                      onClick={handlePushFormLuuMau}
                      className="hp-touch flex w-full items-center justify-center rounded-md border-2 border-[#0072ce] bg-white px-4 py-2 text-sm font-bold text-[#0072ce] hover:bg-[#eaf3fc]"
                    >
                      Đẩy sang Form lưu mẫu ({loaiMau})
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          {/* Saved Sample E-Forms List */}
          <section aria-labelledby="saved-sample-eforms-heading" className="hp-panel p-4 space-y-3">
            <h2 id="saved-sample-eforms-heading" className="text-base font-bold text-[#0f172a]">
              Phiếu BB Chạy thử &amp; Lưu mẫu trên thiết bị
            </h2>
            {dbData === undefined ? (
              <p className="text-sm text-[#475569]">Đang tải danh sách phiếu…</p>
            ) : dbData.sampleEforms.length === 0 ? (
              <p className="text-sm text-[#475569]">
                Chưa có phiếu nào được đẩy từ màn hình tính mẫu.
              </p>
            ) : (
              <ul className="space-y-2">
                {dbData.sampleEforms.slice(0, 6).map((ef) => {
                  const def = getEFormDefinition(ef.type);
                  const isOpen = ef.id === activeEformId;
                  return (
                    <li key={ef.id}>
                      <button
                        type="button"
                        onClick={() => setActiveEformId(isOpen ? null : ef.id)}
                        className={`hp-touch flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                          isOpen
                            ? "border-[#0072ce] bg-[#eaf3fc] text-[#0f172a]"
                            : "border-[#cbd5e1] bg-[#f8fafc] text-[#0f172a] hover:bg-white"
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="block truncate font-bold">
                            {def.shortTitle}
                            {ef.values.sanPham ? ` · ${String(ef.values.sanPham)}` : ""}
                          </span>
                          <span className="block text-xs text-[#475569] hp-num">
                            Cập nhật: {formatDateVi(ef.updatedAt)} ·{" "}
                            {ef.status === "hoan-tat" ? "Hoàn tất" : "Bản nháp"}
                          </span>
                        </div>
                        <span className="shrink-0 text-xs font-bold text-[#0072ce]">
                          {isOpen ? "Đang mở" : "Xem / Sửa"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Push Notification & Dynamic E-Form Drawer */}
      {pushBanner ? (
        <div role="status" className="rounded-md border border-[#86efac] bg-[#f0fdf4] px-4 py-3 text-base font-semibold text-[#166534]">
          ✓ {pushBanner}
        </div>
      ) : null}

      {activeRecord ? (
        <DynamicEFormEditor
          key={activeRecord.id}
          record={activeRecord}
          workflowPrefix={dbData?.workflowPrefix ?? ""}
          onClose={() => setActiveEformId(null)}
        />
      ) : null}
    </div>
  );
}
