"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { EFORM_DEFINITIONS } from "@/data";
import { SETTING_KEYS, getDb } from "@/lib/db";
import { EFORM_STATUS_LABELS, createEFormRecord, prefillEFormValues } from "@/lib/eform-engine";
import { calculateSample, formatPct, toBBChayThuFields, toFormLuuMauFields } from "@/lib/sample-calculator";
import { formatDateVi } from "@/lib/text";
import type { EFormType, SampleInput, ValidationIssue } from "@/types/contracts";
import { readSetting, useLive } from "../hooks";
import { PassportSelect } from "../PassportSelect";
import { Badge, Button, Card, Field, IssueList, Notice, PageHeader, Segmented, Toggle, cx } from "../ui";

type LoaiMau = "Đầu vào" | "Thành phẩm" | "Phế";

const EMPTY = {
  feedSample: "",
  feedDefect: "",
  acceptSample: "",
  acceptDefect: "",
  rejectSample: "",
  rejectGood: "",
  batchFeed: "",
  batchAccept: "",
  batchReject: "",
};
type Form = typeof EMPTY;

function num(s: string): number {
  const t = s.trim().replace(",", ".");
  return t === "" ? Number.NaN : Number(t);
}

function GramInput({
  id,
  label,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  return (
    <Field label={label} htmlFor={id} error={error}>
      <div className="flex items-center gap-2">
        <input
          id={id}
          className="input font-mono text-lg"
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
        />
        <span className="text-slate-700">g</span>
      </div>
    </Field>
  );
}

function ResultTile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "warn" }) {
  return (
    <div className={cx("rounded-xl border p-3", tone === "warn" ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white")}>
      <p className="text-sm text-slate-600">{label}</p>
      <p className="font-mono text-2xl font-bold text-slate-900">{value}</p>
      {sub && <p className="text-sm text-slate-600">{sub}</p>}
    </div>
  );
}

export function SampleScreen() {
  const [f, setF] = useState<Form>(EMPTY);
  const [useFeed, setUseFeed] = useState(true);
  const [useBatch, setUseBatch] = useState(false);
  const [product, setProduct] = useState("");
  const [passportId, setPassportId] = useState("");
  const [loaiMau, setLoaiMau] = useState<LoaiMau>("Thành phẩm");
  const [maMau, setMaMau] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const set = (k: keyof Form) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const ready = f.acceptSample.trim() !== "" && f.rejectSample.trim() !== "";
  const input: SampleInput = useMemo(
    () => ({
      ...(useFeed && (f.feedSample || f.feedDefect) ? { feed: { sampleG: num(f.feedSample), defectG: num(f.feedDefect || "0") } } : {}),
      accept: { sampleG: num(f.acceptSample), defectG: num(f.acceptDefect || "0") },
      reject: { sampleG: num(f.rejectSample), goodG: num(f.rejectGood || "0") },
      ...(useBatch
        ? { batch: { ...(f.batchFeed ? { feedG: num(f.batchFeed) } : {}), acceptG: num(f.batchAccept), rejectG: num(f.batchReject) } }
        : {}),
      ...(product.trim() ? { product: product.trim() } : {}),
    }),
    [f, useFeed, useBatch, product],
  );
  const outcome = ready ? calculateSample(input) : null;
  const errorFor = (field: string): string | undefined =>
    outcome && !outcome.ok ? outcome.issues.find((i: ValidationIssue) => i.field === field || i.field === field.split(".")[0])?.message : undefined;

  const drafts = useLive((db) =>
    db.eforms
      .orderBy("updatedAt")
      .reverse()
      .filter((e) => e.type === "bb-chay-thu" || e.type === "form-luu-mau")
      .limit(5)
      .toArray(),
  );

  async function createForm(type: EFormType) {
    if (!outcome?.ok) return;
    const db = getDb();
    const passport = passportId ? ((await db.passports.get(passportId)) ?? null) : null;
    const technicianName = await readSetting<string>(SETTING_KEYS.technicianName, "");
    const base = prefillEFormValues(EFORM_DEFINITIONS[type], { passport, technicianName });
    const extra =
      type === "bb-chay-thu"
        ? toBBChayThuFields(input, outcome.result)
        : toFormLuuMauFields(input, outcome.result, { loaiMau, maMau: maMau.trim() || undefined });
    const record = createEFormRecord(type, { passportId: passportId || null, values: { ...base, ...extra } });
    await db.eforms.add(record);
    setCreated(EFORM_DEFINITIONS[type].title);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Tính mẫu chạy thử" subtitle="Nhập khối lượng mẫu (g) — kết quả đẩy sang BB Chạy thử và Form lưu mẫu." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-4">
          <Card title="Mẫu thử">
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Sản phẩm" htmlFor="s-product">
                  <input id="s-product" className="input" placeholder="vd. Hạt điều W320" value={product} onChange={(e) => setProduct(e.target.value)} />
                </Field>
                <PassportSelect id="s-passport" value={passportId} onChange={(id) => setPassportId(id)} />
              </div>

              <fieldset className="rounded-lg border border-slate-200 p-3">
                <legend className="px-1 font-semibold">Mẫu đầu vào</legend>
                <Toggle id="s-use-feed" checked={useFeed} onChange={setUseFeed} label="Có lấy mẫu đầu vào" />
                {useFeed && (
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <GramInput id="s-feed" label="Khối lượng mẫu" value={f.feedSample} onChange={set("feedSample")} error={errorFor("feed.sampleG")} />
                    <GramInput id="s-feed-def" label="Hạt lỗi nhặt được" value={f.feedDefect} onChange={set("feedDefect")} error={errorFor("feed.defectG")} />
                  </div>
                )}
              </fieldset>

              <fieldset className="rounded-lg border border-slate-200 p-3">
                <legend className="px-1 font-semibold">Mẫu thành phẩm (cửa hạt tốt)</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <GramInput id="s-acc" label="Khối lượng mẫu" value={f.acceptSample} onChange={set("acceptSample")} error={errorFor("accept.sampleG")} />
                  <GramInput id="s-acc-def" label="Hạt lỗi còn sót" value={f.acceptDefect} onChange={set("acceptDefect")} error={errorFor("accept.defectG")} />
                </div>
              </fieldset>

              <fieldset className="rounded-lg border border-slate-200 p-3">
                <legend className="px-1 font-semibold">Mẫu phế (cửa bắn)</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <GramInput id="s-rej" label="Khối lượng mẫu" value={f.rejectSample} onChange={set("rejectSample")} error={errorFor("reject.sampleG")} />
                  <GramInput id="s-rej-good" label="Hạt tốt lẫn vào" value={f.rejectGood} onChange={set("rejectGood")} error={errorFor("reject.goodG")} />
                </div>
              </fieldset>

              <fieldset className="rounded-lg border border-slate-200 p-3">
                <legend className="px-1 font-semibold">Khối lượng toàn mẻ</legend>
                <Toggle id="s-use-batch" checked={useBatch} onChange={setUseBatch} label="Có cân toàn mẻ (để tính % thu hồi)" />
                {useBatch && (
                  <div className="mt-2 grid gap-3 sm:grid-cols-3">
                    <GramInput id="s-b-feed" label="Đầu vào (tùy chọn)" value={f.batchFeed} onChange={set("batchFeed")} error={errorFor("batch.feedG")} />
                    <GramInput id="s-b-acc" label="Thành phẩm" value={f.batchAccept} onChange={set("batchAccept")} error={errorFor("batch.acceptG")} />
                    <GramInput id="s-b-rej" label="Phế" value={f.batchReject} onChange={set("batchReject")} error={errorFor("batch.rejectG")} />
                  </div>
                )}
              </fieldset>
              <Button variant="ghost" className="self-start" onClick={() => setF(EMPTY)}>
                Xoá số liệu
              </Button>
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <Card title="Kết quả">
            {!ready && <p className="text-slate-600">Nhập tối thiểu khối lượng mẫu thành phẩm và mẫu phế.</p>}
            {outcome && !outcome.ok && <IssueList issues={outcome.issues} />}
            {outcome?.ok && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
                  <ResultTile
                    label="% Lỗi đầu vào"
                    value={formatPct(outcome.result.loiDauVaoPct)}
                    sub={outcome.result.loiDauVaoSource === "mau-dau-vao" ? "theo mẫu đầu vào" : outcome.result.loiDauVaoSource === "can-bang-khoi-luong" ? "suy từ cân bằng mẻ" : "chưa đủ dữ liệu"}
                  />
                  <ResultTile label="% Sạch thành phẩm" value={formatPct(outcome.result.sachThanhPhamPct)} />
                  <ResultTile label="% Lẫn hạt tốt trong phế" value={formatPct(outcome.result.lanHatTotTrongPhePct)} />
                  <ResultTile label="% Tỷ lệ thu hồi" value={formatPct(outcome.result.tyLeThuHoiPct)} sub={outcome.result.tyLeThuHoiPct === null ? "cần khối lượng toàn mẻ" : undefined} />
                </div>
                {outcome.result.massBalanceErrorPct !== null && (
                  <p className="text-sm text-slate-700">Sai lệch cân bằng khối lượng mẻ: {formatPct(outcome.result.massBalanceErrorPct)}</p>
                )}
                <IssueList issues={outcome.result.warnings} />
                <p className="text-sm text-violet-800">[CẦN XÁC NHẬN] Định nghĩa % Tỷ lệ thu hồi = hạt tốt ở thành phẩm / tổng hạt tốt (thành phẩm + phế).</p>
              </div>
            )}
          </Card>

          <Card title="Đẩy sang E-Form">
            <div className="flex flex-col gap-3">
              <Button block icon="doc" disabled={!outcome?.ok} onClick={() => createForm("bb-chay-thu")}>
                Tạo BB Chạy thử
              </Button>
              <div className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3">
                <p className="font-medium">Form lưu mẫu</p>
                <Segmented<LoaiMau>
                  ariaLabel="Loại mẫu lưu"
                  value={loaiMau}
                  onChange={setLoaiMau}
                  options={[
                    { value: "Đầu vào", label: "Đầu vào" },
                    { value: "Thành phẩm", label: "Thành phẩm" },
                    { value: "Phế", label: "Phế" },
                  ]}
                />
                <Field label="Mã mẫu" htmlFor="s-ma-mau">
                  <input id="s-ma-mau" className="input" value={maMau} onChange={(e) => setMaMau(e.target.value)} />
                </Field>
                <Button variant="secondary" icon="doc" disabled={!outcome?.ok} onClick={() => createForm("form-luu-mau")}>
                  Tạo Form lưu mẫu
                </Button>
              </div>
              {created && (
                <Notice level="info" title={`Đã tạo nháp ${created}`}>
                  Mở{" "}
                  <Link href="/e-form" className="font-semibold text-brand underline">
                    E-Form
                  </Link>{" "}
                  để bổ sung và hoàn tất.
                </Notice>
              )}
            </div>
          </Card>

          {drafts && drafts.length > 0 && (
            <Card title="Nháp gần đây">
              <ul className="flex flex-col gap-2">
                {drafts.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {EFORM_DEFINITIONS[d.type].shortTitle} · {formatDateVi(d.updatedAt)}
                    </span>
                    <Badge tone={d.status === "nhap" ? "amber" : "green"}>{EFORM_STATUS_LABELS[d.status]}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
