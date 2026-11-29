"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { MACHINES } from "@/data";
import machinesSeed from "@/data/machines.json";
import { HANDBOOK_DEFECT_PRESETS, HANDBOOK_GOOD_PRESETS, HANDBOOK_TWO_STEP_SOURCE } from "@/data/handbook-two-step";
import { getDb, newId } from "@/lib/db";
import {
  createHandbookBookmark,
  generateCalibrationStep2,
  guideToPlainText,
  proposeCalibrationStep1,
} from "@/lib/handbook-calibration";
import type {
  HandbookBookmark,
  HandbookConfirmedAnswers,
  HandbookDefectLevel,
  HandbookPriority,
  HandbookStep1Input,
  HandbookStep1Proposal,
  HandbookStep2Guide,
} from "@/types/contracts";

// ---------------------------------------------------------------------------
// Dữ liệu chọn nhanh
// ---------------------------------------------------------------------------

const SORTER_FAMILIES = new Set(["bang-tai-nhan-trang", "nhan-song", "mang-truot"]);
const CHANNEL_CODES = (machinesSeed as { internalHmiChannelTable: { hmiCode: string }[] }).internalHmiChannelTable.map(
  (r) => r.hmiCode,
);
const MODEL_OPTIONS = Array.from(
  new Set([...MACHINES.filter((m) => SORTER_FAMILIES.has(m.family)).map((m) => m.code), ...CHANNEL_CODES]),
);

const DEFECT_LEVELS: { id: HandbookDefectLevel; label: string }[] = [
  { id: "thap", label: "Thấp" },
  { id: "trung_binh", label: "Trung bình" },
  { id: "cao", label: "Cao" },
];

const PRIORITIES: { id: HandbookPriority; label: string }[] = [
  { id: "sach_toi_da", label: "Sạch tối đa" },
  { id: "giu_nang_suat", label: "Giữ năng suất" },
];

type Stage = "input" | "proposal" | "guide";

// ---------------------------------------------------------------------------
// Nhập liệu giọng nói (Web Speech API, vi-VN) — ẩn nút nếu thiết bị không hỗ trợ
// ---------------------------------------------------------------------------

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return ((w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => SpeechRecognitionLike) | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Biểu tượng nhỏ
// ---------------------------------------------------------------------------

function Icon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const ICONS = {
  spark: "M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2L12 3z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  check: "M20 6L9 17l-5-5",
  save: "M5 3h11l3 3v15H5zM8 3v6h8V3M8 21v-7h8v7",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  share: "M4 12v8h16v-8M12 3v13M7 8l5-5 5 5",
  back: "M15 18l-6-6 6-6",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  warn: "M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
};

// ---------------------------------------------------------------------------
// Thanh bước
// ---------------------------------------------------------------------------

function StepRail({ stage, bypass }: { stage: Stage; bypass: boolean }) {
  const steps = [
    { id: "input", label: "Nhập yêu cầu" },
    { id: "proposal", label: bypass ? "Đề xuất" : "Đề xuất & xác nhận" },
    { id: "guide", label: "Hướng dẫn HMI" },
  ] as const;
  const index = steps.findIndex((s) => s.id === stage);
  return (
    <ol className="flex items-center gap-2" aria-label="Tiến trình hiệu chỉnh">
      {steps.map((s, i) => {
        const done = i < index;
        const current = i === index;
        return (
          <li key={s.id} className={`flex min-w-0 items-center gap-2 ${current ? "flex-1" : "sm:flex-1"}`}>
            <span
              aria-current={current ? "step" : undefined}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                current
                  ? "bg-white text-[#0b4ea2] shadow"
                  : done
                    ? "bg-emerald-400 text-white"
                    : "bg-white/15 text-white ring-1 ring-white/30"
              }`}
            >
              {done ? <Icon d={ICONS.check} /> : i + 1}
            </span>
            <span className={`truncate text-[13px] font-semibold ${current ? "text-white" : "hp-hero-muted hidden sm:inline"}`}>{s.label}</span>
            {i < steps.length - 1 ? <span aria-hidden="true" className="hidden h-px flex-1 bg-white/30 sm:block" /> : null}
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Component chính
// ---------------------------------------------------------------------------

export function HandbookTwoStepWizard() {
  const [modelCode, setModelCode] = useState("BS1200DY-2FX");
  const [goodProduct, setGoodProduct] = useState("W320");
  const [defects, setDefects] = useState<string[]>(["Lụa kim", "Sâu"]);
  const [defectExtra, setDefectExtra] = useState("");
  const [bypass, setBypass] = useState(false);

  const [stage, setStage] = useState<Stage>("input");
  const [proposal, setProposal] = useState<HandbookStep1Proposal | null>(null);
  const [answers, setAnswers] = useState<HandbookConfirmedAnswers>({ inputDefectLevel: "trung_binh", priority: "sach_toi_da", extraNotes: "" });
  const [guide, setGuide] = useState<HandbookStep2Guide | null>(null);
  const [guideInput, setGuideInput] = useState<HandbookStep1Input | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);

  useEffect(() => setVoiceSupported(Boolean(getSpeechCtor())), []);

  const defectText = useMemo(
    () => [...defects, ...defectExtra.split(/[,;]/).map((s) => s.trim())].filter(Boolean).join(", "),
    [defects, defectExtra],
  );
  const input: HandbookStep1Input = { modelCode, goodProduct, defectToReject: defectText };

  const bookmarks = useLiveQuery(
    async () => (await getDb().handbookBookmarks.orderBy("updatedAt").reverse().limit(8).toArray()) as HandbookBookmark[],
    [],
  );

  const totalSteps = guide?.sections.reduce((n, s) => n + s.steps.length, 0) ?? 0;
  const doneSteps = Object.values(checked).filter(Boolean).length;

  function toggleDefect(d: string) {
    setDefects((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  }

  function analyze() {
    const p = proposeCalibrationStep1(input);
    setProposal(p);
    setNotice(null);
    if (bypass) {
      setGuide(generateCalibrationStep2(input, p));
      setGuideInput(input);
      setChecked({});
      setStage("guide");
    } else {
      setStage("proposal");
    }
  }

  function confirm() {
    if (!proposal) return;
    setGuide(generateCalibrationStep2(input, proposal, answers));
    setGuideInput(input);
    setChecked({});
    setStage("guide");
  }

  function voiceFill() {
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "vi-VN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript ?? "";
      if (text) setDefectExtra((prev) => [prev, text].filter(Boolean).join(", "));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  async function saveGuide() {
    if (!guide || !guideInput) return;
    const bm = createHandbookBookmark(guideInput, guide, { id: newId(), notes: answers.extraNotes });
    await getDb().handbookBookmarks.put(bm);
    setNotice("Đã lưu hướng dẫn vào máy — mở lại được khi không có mạng.");
  }

  async function copyGuide() {
    if (!guide) return;
    try {
      await navigator.clipboard.writeText(guideToPlainText(guide));
      setNotice("Đã sao chép hướng dẫn.");
    } catch {
      setNotice("Thiết bị không cho phép sao chép tự động.");
    }
  }

  async function shareGuide() {
    if (!guide) return;
    const text = guideToPlainText(guide);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: guide.title, text });
      } catch {
        /* người dùng huỷ chia sẻ */
      }
    } else {
      await copyGuide();
    }
  }

  function openBookmark(bm: HandbookBookmark) {
    setModelCode(bm.modelCode);
    setGoodProduct(bm.goodProduct);
    setGuide(bm.guide);
    setGuideInput({ modelCode: bm.modelCode, goodProduct: bm.goodProduct, defectToReject: bm.defectToReject });
    setChecked({});
    setNotice(null);
    setStage("guide");
  }

  return (
    <div className="space-y-4">
      {/* Hero */}
      <section className="hp-hero px-5 py-5 sm:px-6">
        <div className="flex flex-col gap-4">
          <div>
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-white/80">Cẩm nang Hợp Phát</div>
            <h2 className="mt-1 text-xl font-bold sm:text-2xl">Hiệu chỉnh 2 bước</h2>
            <p className="hp-hero-muted mt-1 text-sm">
              Đề xuất nước bắn, bảng nền và chế độ bắn → xác nhận nhanh → hướng dẫn cài đặt HMI giữ nguyên tên nút trên máy. Chạy hoàn toàn offline.
            </p>
          </div>
          <StepRail stage={stage} bypass={bypass} />
        </div>
      </section>

      {/* STAGE: INPUT */}
      {stage === "input" ? (
        <section className="hp-panel p-4 sm:p-6 space-y-5" aria-labelledby="hb-input-title">
          <h3 id="hb-input-title" className="sr-only">
            Nhập yêu cầu hiệu chỉnh
          </h3>

          <div>
            <label htmlFor="hb-model" className="text-sm font-semibold">
              Mã máy
            </label>
            <input
              id="hb-model"
              list="hb-model-options"
              value={modelCode}
              onChange={(e) => setModelCode(e.target.value)}
              placeholder="VD: BS1200DY-2FX, RC7, LQ4"
              className="hp-input hp-mono mt-1.5 uppercase"
              autoComplete="off"
            />
            <datalist id="hb-model-options">
              {MODEL_OPTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <div className="text-sm font-semibold">Thành phẩm cần giữ</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {HANDBOOK_GOOD_PRESETS.map((g) => (
                <button key={g} type="button" className="hp-chip" aria-pressed={goodProduct === g} onClick={() => setGoodProduct(g)}>
                  {g}
                </button>
              ))}
            </div>
            <input
              aria-label="Thành phẩm khác"
              value={goodProduct}
              onChange={(e) => setGoodProduct(e.target.value)}
              className="hp-input mt-2"
              placeholder="Hoặc nhập thành phẩm khác"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold">Lỗi / phế cần loại</div>
              {voiceSupported ? (
                <button type="button" onClick={voiceFill} disabled={listening} className="hp-btn-ghost min-h-[40px] px-3 text-xs">
                  <Icon d={ICONS.mic} />
                  {listening ? "Đang nghe…" : "Nói lỗi"}
                </button>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {HANDBOOK_DEFECT_PRESETS.map((d) => (
                <button key={d} type="button" className="hp-chip" aria-pressed={defects.includes(d)} onClick={() => toggleDefect(d)}>
                  {defects.includes(d) ? <Icon d={ICONS.check} className="h-3.5 w-3.5" /> : null}
                  {d}
                </button>
              ))}
            </div>
            <input
              aria-label="Lỗi khác"
              value={defectExtra}
              onChange={(e) => setDefectExtra(e.target.value)}
              className="hp-input mt-2"
              placeholder="Lỗi khác, cách nhau bằng dấu phẩy (VD: W450, LP)"
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3.5 py-2.5">
            <input type="checkbox" checked={bypass} onChange={(e) => setBypass(e.target.checked)} className="h-5 w-5 accent-[#0072ce]" />
            <span className="text-sm">
              <strong>Xuất luôn</strong> — bỏ qua bước xác nhận khi cần thao tác gấp
            </span>
          </label>

          <button type="button" onClick={analyze} disabled={!modelCode.trim() || !defectText} className="hp-btn-primary w-full text-[15px]">
            <Icon d={ICONS.spark} />
            {bypass ? "Phân tích & xuất hướng dẫn" : "Phân tích Bước 1"}
          </button>
        </section>
      ) : null}

      {/* STAGE: PROPOSAL */}
      {stage === "proposal" && proposal ? (
        <div className="space-y-4">
          <section className="hp-panel p-4 sm:p-6 space-y-4" aria-labelledby="hb-proposal-title">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="hp-kicker">Bước 1 · Đề xuất</div>
                <h3 id="hb-proposal-title" className="mt-1 text-lg font-bold">
                  {proposal.machine.code}
                </h3>
                <p className="mt-0.5 text-sm text-[var(--hp-muted)]">{proposal.summary}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {proposal.machine.hmiSystem ? (
                  <span className="rounded-full bg-[var(--hp-blue-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--hp-blue)]">
                    HMI {proposal.machine.hmiSystem === "windows" ? "Windows" : "Linux"}
                  </span>
                ) : null}
                {proposal.machine.channelNote ? (
                  <span className="rounded-full bg-[var(--hp-subpanel)] px-2.5 py-1 text-xs font-semibold text-[var(--hp-ink-secondary)] ring-1 ring-[var(--hp-border)]">
                    {proposal.machine.channelNote}
                  </span>
                ) : null}
              </div>
            </div>

            {proposal.warnings.length ? (
              <ul className="space-y-1.5">
                {proposal.warnings.map((w) => (
                  <li key={w} className="flex gap-2 rounded-xl border border-amber-400/60 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                    <Icon d={ICONS.warn} className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="hp-subpanel p-3.5">
                <div className="hp-kicker">Nước bắn đề xuất</div>
                <div className="mt-1 text-base font-bold">{proposal.recommendedPass}</div>
                {proposal.passDetail ? (
                  <dl className="mt-2 space-y-1 text-[13px] text-[var(--hp-ink-secondary)]">
                    <div>
                      <dt className="inline font-semibold">Phế: </dt>
                      <dd className="inline">{proposal.passDetail.rejects}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold">Thành phẩm: </dt>
                      <dd className="inline">{proposal.passDetail.accepts}</dd>
                    </div>
                  </dl>
                ) : null}
                {proposal.throughputHint ? <p className="mt-2 text-[13px] text-[var(--hp-muted)]">{proposal.throughputHint}</p> : null}
              </div>

              <div className="hp-subpanel p-3.5">
                <div className="hp-kicker">Bảng nền (Cđ nền)</div>
                <div className="mt-1 flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`hp-keep-white h-7 w-7 rounded-lg ring-1 ring-[var(--hp-border-strong)] ${proposal.backgroundPlate === "Xanh lam" ? "bg-[#1d6fd6]" : "bg-white"}`}
                  />
                  <span className="text-base font-bold">
                    {proposal.backgroundPlate} <span className="text-[var(--hp-muted)]">· mã {proposal.backgroundCode}</span>
                  </span>
                </div>
                <p className="mt-2 text-[13px] text-[var(--hp-ink-secondary)]">{proposal.backgroundReason}</p>
              </div>
            </div>

            <div>
              <div className="hp-kicker">Chế độ bắn</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {proposal.sortingModes.map((m) => (
                  <span key={m} className="rounded-full bg-[var(--hp-blue-soft)] px-3 py-1.5 text-[13px] font-semibold text-[var(--hp-blue)]">
                    {m}
                  </span>
                ))}
              </div>
              <p className="mt-2.5 text-[13px] text-[var(--hp-muted)]">{proposal.priorityNote}</p>
            </div>
          </section>

          <section className="hp-panel p-4 sm:p-6 space-y-4" aria-labelledby="hb-confirm-title">
            <div>
              <div className="hp-kicker">Xác nhận nhanh</div>
              <h3 id="hb-confirm-title" className="mt-1 text-lg font-bold">
                Trả lời 3 câu trước khi xuất hướng dẫn
              </h3>
            </div>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-[var(--hp-ink-secondary)]">
              {proposal.confirmationQuestions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ol>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="text-sm font-semibold">Tỉ lệ lỗi đầu vào</div>
                <div className="hp-segment mt-2" role="radiogroup" aria-label="Tỉ lệ lỗi đầu vào">
                  {DEFECT_LEVELS.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      role="radio"
                      aria-checked={answers.inputDefectLevel === l.id}
                      aria-selected={answers.inputDefectLevel === l.id}
                      onClick={() => setAnswers((a) => ({ ...a, inputDefectLevel: l.id }))}
                      className="hp-segment-item"
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-sm font-semibold">Ưu tiên của nhà máy</div>
                <div className="hp-segment mt-2" role="radiogroup" aria-label="Ưu tiên của nhà máy">
                  {PRIORITIES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={answers.priority === p.id}
                      aria-selected={answers.priority === p.id}
                      onClick={() => setAnswers((a) => ({ ...a, priority: p.id }))}
                      className="hp-segment-item"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="hb-notes" className="text-sm font-semibold">
                Ghi chú hiện trường (không bắt buộc)
              </label>
              <textarea
                id="hb-notes"
                rows={2}
                value={answers.extraNotes}
                onChange={(e) => setAnswers((a) => ({ ...a, extraNotes: e.target.value }))}
                placeholder="VD: nguyên liệu đã qua Bắn Trắng 1, lô hàng ẩm…"
                className="hp-input mt-1.5 py-2.5"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" onClick={() => setStage("input")} className="hp-btn-ghost">
                <Icon d={ICONS.back} />
                Sửa yêu cầu
              </button>
              <button type="button" onClick={confirm} className="hp-btn-primary flex-1">
                <Icon d={ICONS.check} />
                Xác nhận & xuất hướng dẫn HMI
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {/* STAGE: GUIDE */}
      {stage === "guide" && guide ? (
        <section className="hp-panel p-4 sm:p-6 space-y-5" aria-labelledby="hb-guide-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="hp-kicker">Bước 2 · Hướng dẫn cài đặt HMI</div>
              <h3 id="hb-guide-title" className="mt-1 text-lg font-bold">
                {guide.title}
              </h3>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span
                  className={`rounded-full px-2.5 py-1 ${
                    guide.bypassedConfirmation
                      ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                      : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {guide.bypassedConfirmation ? "Xuất luôn (chưa xác nhận)" : "Đã xác nhận"}
                </span>
                <span className="hp-num text-[var(--hp-muted)]">
                  Đã làm {doneSteps}/{totalSteps} bước
                </span>
              </div>
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--hp-subpanel)]" aria-hidden="true">
            <div
              className="h-full rounded-full transition-all [background-image:var(--hp-gradient-brand)]"
              style={{ width: `${totalSteps ? Math.round((doneSteps / totalSteps) * 100) : 0}%` }}
            />
          </div>

          <ol className="space-y-3">
            {guide.sections.map((section, si) => (
              <li key={section.id} className="hp-subpanel p-3.5 sm:p-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white [background-image:var(--hp-gradient-brand)]">
                    {si + 1}
                  </span>
                  <h4 className="text-[15px] font-bold">{section.title}</h4>
                </div>
                <ul className="mt-2.5 space-y-1.5">
                  {section.steps.map((step, i) => {
                    const key = `${section.id}-${i}`;
                    return (
                      <li key={key}>
                        <label className="flex min-h-[44px] cursor-pointer gap-3 rounded-lg px-1.5 py-1.5 hover:bg-[var(--hp-panel)]">
                          <input
                            type="checkbox"
                            checked={Boolean(checked[key])}
                            onChange={(e) => setChecked((c) => ({ ...c, [key]: e.target.checked }))}
                            className="mt-0.5 h-5 w-5 shrink-0 accent-[#059669]"
                          />
                          <span className={`text-[14.5px] leading-relaxed ${checked[key] ? "text-[var(--hp-muted)] line-through" : ""}`}>{step}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>

          <p className="rounded-xl border border-amber-400/60 bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-900 dark:text-amber-200">{guide.disclaimer}</p>

          {notice ? (
            <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
              {notice}
            </div>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-4">
            <button type="button" onClick={() => setStage("input")} className="hp-btn-ghost">
              <Icon d={ICONS.back} />
              Làm lại
            </button>
            <button type="button" onClick={copyGuide} className="hp-btn-ghost">
              <Icon d={ICONS.copy} />
              Sao chép
            </button>
            <button type="button" onClick={shareGuide} className="hp-btn-ghost">
              <Icon d={ICONS.share} />
              Chia sẻ
            </button>
            <button type="button" onClick={saveGuide} className="hp-btn-primary">
              <Icon d={ICONS.save} />
              Lưu offline
            </button>
          </div>

          <p className="text-xs text-[var(--hp-muted)]">Nguồn: {HANDBOOK_TWO_STEP_SOURCE}.</p>
        </section>
      ) : null}

      {/* Saved guides */}
      {bookmarks && bookmarks.length > 0 ? (
        <section className="hp-panel p-4 sm:p-5" aria-labelledby="hb-saved-title">
          <h3 id="hb-saved-title" className="text-base font-bold">
            Hướng dẫn đã lưu
          </h3>
          <ul className="mt-3 divide-y divide-[var(--hp-border)]">
            {bookmarks.map((bm) => (
              <li key={bm.id} className="flex items-center gap-2 py-2">
                <button type="button" onClick={() => openBookmark(bm)} className="min-h-[44px] min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-semibold">{bm.title}</span>
                  <span className="hp-num block text-xs text-[var(--hp-muted)]">{new Date(bm.updatedAt).toLocaleString("vi-VN")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => getDb().handbookBookmarks.delete(bm.id)}
                  aria-label={`Xoá hướng dẫn ${bm.title}`}
                  className="hp-touch inline-flex items-center justify-center rounded-lg text-[var(--hp-muted)] hover:bg-red-500/10 hover:text-red-600"
                >
                  <Icon d={ICONS.trash} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
