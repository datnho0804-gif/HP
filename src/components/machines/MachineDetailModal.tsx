"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { findMachine, inferHmiSystem, inferValveSeries } from "@/data";
import { assetPath } from "@/lib/asset-path";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";
import { FlagBannerList, HmiSystemBadge, StatusBadge } from "@/components/ui/DataStatusPrimitives";

export interface CatalogMachineItem {
  code: string;
  aliases?: string[];
  displayName: string;
  group: string;
  groupLabel: string;
  image: string;
  imageNote: string | null;
  hmi: string;
  chutesOrDecks: string;
  valves: string;
  capacity: string;
  power: string;
  voltage: string | null;
  compressorHp: number | null;
  airSpec: string | null;
  weight: string;
  dimensionsMm: string | null;
  accuracy: string | null;
  highlights: string;
  features: string[];
  productUrl: string | null;
  sourceNote: string | null;
  youtubeEmbedUrl: string | null;
  discrepancy: string | null;
}

interface MachineDetailModalProps {
  machine: CatalogMachineItem | null;
  onClose: () => void;
}

export function MachineDetailModal({ machine, onClose }: MachineDetailModalProps) {
  const { online } = useUiPreferences();
  const [showVideo, setShowVideo] = useState(false);

  useEffect(() => {
    setShowVideo(false);
  }, [machine?.code]);

  useEffect(() => {
    if (!machine) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [machine, onClose]);

  if (!machine || typeof document === "undefined") return null;

  const officialModel =
    findMachine(machine.code) ??
    machine.aliases?.map((alias) => findMachine(alias)).find((m): m is NonNullable<typeof m> => Boolean(m)) ??
    null;
  const hmiSystem =
    officialModel?.hmiSystem ??
    inferHmiSystem(machine.code) ??
    machine.aliases?.map((alias) => inferHmiSystem(alias)).find(Boolean) ??
    null;
  const valveSeries =
    officialModel?.valveSeries ??
    inferValveSeries(machine.code) ??
    machine.aliases?.map((alias) => inferValveSeries(alias)).find(Boolean) ??
    null;
  const officialFlags = officialModel?.flags ?? [];

  const specRows: Array<{ label: string; value: string | null }> = [
    { label: "Năng suất", value: machine.capacity },
    { label: "Cấu hình / Máng", value: machine.chutesOrDecks },
    { label: "Số súng hơi / Van", value: machine.valves },
    { label: "Dòng van (phụ tùng)", value: valveSeries ? `Van dòng ${valveSeries}` : null },
    { label: "Độ chính xác / Chất lượng", value: machine.accuracy },
    { label: "Kích thước (D × R × C)", value: machine.dimensionsMm },
    { label: "Trọng lượng", value: machine.weight },
    { label: "Công suất điện", value: machine.power },
    { label: "Nguồn điện", value: machine.voltage },
    { label: "Khí nén / Máy nén", value: machine.airSpec ?? (machine.compressorHp ? `≥ ${machine.compressorHp} HP` : null) },
    { label: "Hệ điều khiển HMI", value: machine.hmi },
  ].filter((row) => Boolean(row.value));

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="machine-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-[var(--hp-border)] bg-[var(--hp-panel)] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--hp-border)] px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hp-blue)]">
                {machine.groupLabel}
              </span>
              <HmiSystemBadge system={hmiSystem} />
              {valveSeries ? (
                <span className="rounded-md border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hp-ink)]">
                  Van dòng {valveSeries}
                </span>
              ) : null}
              {officialModel ? <StatusBadge status={officialModel.status} /> : null}
              {machine.compressorHp ? (
                <span className="hp-num rounded-md bg-[var(--hp-subpanel)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hp-ink-secondary)]">
                  Nén khí ≥ {machine.compressorHp} HP
                </span>
              ) : null}
            </div>
            <h2 id="machine-modal-title" className="mt-1 flex flex-wrap items-baseline gap-2">
              <span className="hp-mono text-xl font-bold text-[var(--hp-ink)] sm:text-2xl">{machine.code}</span>
              {machine.aliases && machine.aliases.length > 0 ? (
                <span className="hp-mono text-xs text-[var(--hp-muted)]">({machine.aliases.join(" / ")})</span>
              ) : null}
            </h2>
            <p className="text-sm text-[var(--hp-muted)]">{machine.displayName}</p>
          </div>

          <button
            type="button"
            id="btn-close-machine-modal"
            onClick={onClose}
            aria-label="Đóng cửa sổ thông số"
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)] transition-colors hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)]"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-5">
          {/* Hero Photo + Summary Split */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
            <div className="md:col-span-5 space-y-2">
              <div className="hp-photo-stage relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-[var(--hp-border)] p-3">
                <img
                  src={assetPath(machine.image)}
                  alt={`${machine.code} — ${machine.displayName}`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              {machine.imageNote ? (
                <p className="text-[11px] text-[var(--hp-muted)]">{machine.imageNote}</p>
              ) : null}
            </div>

            <div className="md:col-span-7 flex flex-col justify-between space-y-4">
              <div className="space-y-2.5">
                <p className="text-sm leading-relaxed text-[var(--hp-ink-secondary)]">{machine.highlights}</p>

                {machine.features.length > 0 ? (
                  <ul className="space-y-1.5">
                    {machine.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2 text-sm text-[var(--hp-ink)]">
                        <svg
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hp-blue)]"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          aria-hidden="true"
                        >
                          <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              {officialFlags.length > 0 ? <FlagBannerList flags={officialFlags} /> : null}

              {machine.discrepancy && !officialFlags.some((f) => f.kind === "DISCREPANCY") ? (
                <div className="rounded-xl border border-amber-400/60 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
                  {machine.discrepancy}
                </div>
              ) : null}
            </div>
          </div>

          {/* Complete Technical Datasheet */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-[var(--hp-ink)]">Bảng thông số kỹ thuật chi tiết</h3>
            <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--hp-border)] bg-[var(--hp-border)] sm:grid-cols-2">
              {specRows.map((row) => (
                <div key={row.label} className="bg-[var(--hp-panel)] px-3.5 py-2.5">
                  <dt className="text-[11px] font-medium text-[var(--hp-muted)]">{row.label}</dt>
                  <dd className="hp-num mt-0.5 text-sm font-semibold text-[var(--hp-ink)]">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Optional YouTube Demo Player */}
          {machine.youtubeEmbedUrl ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--hp-ink)]">Video vận hành thực tế</h3>
                <button
                  type="button"
                  onClick={() => setShowVideo((v) => !v)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 py-1.5 text-xs font-semibold text-[var(--hp-ink)] hover:border-[var(--hp-blue)]"
                >
                  {showVideo ? "Thu gọn video" : "Phát video demo"}
                </button>
              </div>
              {showVideo ? (
                online ? (
                  <div className="aspect-video overflow-hidden rounded-xl border border-[var(--hp-border)] bg-black">
                    <iframe
                      src={machine.youtubeEmbedUrl}
                      title={`Video vận hành ${machine.code}`}
                      className="h-full w-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
                    Video trình diễn YouTube cần kết nối mạng ({machine.youtubeEmbedUrl}).
                  </div>
                )
              ) : null}
            </div>
          ) : null}

          {machine.sourceNote ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--hp-muted)]">
              <span>Nguồn thông số: {machine.sourceNote}</span>
              {machine.productUrl ? (
                <a
                  href={machine.productUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center font-semibold text-[var(--hp-blue)] hover:underline"
                >
                  Xem trang sản phẩm gốc ↗
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Sticky Modal Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--hp-border)] bg-[var(--hp-subpanel)]/70 px-4 py-3 sm:px-6">
          <Link
            href="/calculators"
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3.5 py-2 text-xs font-semibold text-[var(--hp-ink)] transition-colors hover:border-[var(--hp-blue)] hover:text-[var(--hp-blue)] sm:text-sm"
          >
            Tính hạ tầng xưởng
          </Link>
          <Link
            href={`/field-lab?tab=ai-calibration&model=${encodeURIComponent(machine.code)}`}
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--hp-blue)] transition-colors hover:brightness-95 sm:text-sm"
          >
            Hiệu chỉnh lặp (AI)
          </Link>
          <Link
            id="btn-open-wizard-modal"
            href={`/hieu-chinh?model=${encodeURIComponent(machine.code)}`}
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0056b3] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#004494] sm:text-sm"
          >
            <span>Mở Wizard hiệu chỉnh</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}
