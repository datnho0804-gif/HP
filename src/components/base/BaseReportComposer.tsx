"use client";

import { useId, useMemo, useState } from "react";
import { BASE_WORKFLOW_LINKS, MACHINES, resolveBaseLinkUrl } from "@/data";
import { buildBaseReportText, hasReportContent } from "@/lib/base-integration";
import type { BaseCopySource, BaseLinkKey, BaseReportPrefill } from "@/types/contracts";
import { copyAndOpenBase } from "./base-actions";

interface Props {
  workflowPrefix: string;
  technicianName: string;
  source: BaseCopySource;
  initial?: BaseReportPrefill;
  defaultLinkKey?: BaseLinkKey;
  /** Giới hạn luồng đích (mặc định: cả 5 luồng Workflow) */
  allowedLinkKeys?: readonly BaseLinkKey[];
  onDone?: () => void;
}

const FIELDS: { key: keyof BaseReportPrefill; label: string; placeholder?: string; multiline?: boolean; inputMode?: "decimal" }[] = [
  { key: "customerName", label: "Khách hàng" },
  { key: "projectCode", label: "Mã dự án" },
  { key: "machineModel", label: "Dòng máy", placeholder: "VD: RC7, P-LQL5" },
  { key: "serial", label: "Serial" },
  { key: "airPressureMpa", label: "Áp suất khí (MPa)", placeholder: "VD: 0,6", inputMode: "decimal" },
  { key: "voltageV", label: "Điện áp (V)", placeholder: "VD: 380", inputMode: "decimal" },
  { key: "currentStatus", label: "Hiện trạng / Lỗi", multiline: true },
  { key: "workDone", label: "Hạng mục đã làm", multiline: true },
  { key: "partsUsed", label: "Linh kiện sử dụng", multiline: true },
  { key: "extraNote", label: "Ghi chú", multiline: true },
];

/** Soạn nhanh báo cáo kỹ thuật chuẩn Hợp Phát → xem trước → 1 chạm Sao chép & Mở Base. Chạy offline (trừ bước mở Base). */
export function BaseReportComposer({
  workflowPrefix,
  technicianName,
  source,
  initial,
  defaultLinkKey,
  allowedLinkKeys,
  onDone,
}: Props) {
  const uid = useId();
  const links = useMemo(
    () => (allowedLinkKeys ? BASE_WORKFLOW_LINKS.filter((l) => allowedLinkKeys.includes(l.key)) : BASE_WORKFLOW_LINKS),
    [allowedLinkKeys],
  );
  const [linkKey, setLinkKey] = useState<BaseLinkKey>(
    defaultLinkKey && links.some((l) => l.key === defaultLinkKey) ? defaultLinkKey : (links[0]?.key ?? "khac-phuc-su-co"),
  );
  const [form, setForm] = useState<BaseReportPrefill>(initial ?? {});
  const [notice, setNotice] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const link = links.find((l) => l.key === linkKey) ?? links[0]!;
  const url = resolveBaseLinkUrl(link, workflowPrefix);
  const text = buildBaseReportText(link, form, { technicianName });
  const ready = hasReportContent(form);

  async function handleSend() {
    setBusy(true);
    try {
      const title = [form.customerName, form.machineModel, form.serial].map((v) => v?.trim()).filter(Boolean).join(" · ");
      const res = await copyAndOpenBase({ link, url, text, source, title: title || link.label });
      if (!res.copied) {
        setNotice({ tone: "warn", text: "Trình duyệt chặn sao chép — bấm giữ vào ô Xem trước để chọn và sao chép tay." });
      } else if (res.openedUrl) {
        setNotice({ tone: "ok", text: "Đã sao chép nội dung báo cáo — chỉ cần Dán vào Base!" });
      } else {
        setNotice({
          tone: "ok",
          text: `Đã sao chép nội dung. Chưa cài tiền tố URL nên chưa mở được Base — mã luồng: ${link.slug}.`,
        });
      }
      onDone?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-[13px] font-bold">Gửi vào luồng Base Workflow</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {links.map((l) => {
            const active = l.key === linkKey;
            return (
              <button
                key={l.key}
                type="button"
                aria-pressed={active}
                onClick={() => setLinkKey(l.key)}
                className={`min-h-[52px] rounded-xl border-2 px-3.5 py-2 text-left text-[13.5px] font-semibold transition-colors ${
                  active
                    ? "border-[#0056b3] bg-[#0056b3] text-white"
                    : "border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-ink)] hover:border-[#0056b3]"
                }`}
              >
                {l.label}
                <span className={`hp-mono block text-[11px] font-normal ${active ? "text-white/80" : "text-[var(--hp-muted)]"}`}>
                  {l.slug}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <datalist id={`${uid}-models`}>
        {MACHINES.map((m) => (
          <option key={m.code} value={m.code} />
        ))}
      </datalist>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {FIELDS.map((f) => {
          const id = `${uid}-${f.key}`;
          const common = {
            id,
            value: form[f.key] ?? "",
            placeholder: f.placeholder,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
              setForm((prev) => ({ ...prev, [f.key]: e.target.value }));
              setNotice(null);
            },
            className:
              "w-full rounded-xl border border-[var(--hp-border-strong)] bg-white px-3 py-2.5 text-[15px] text-[var(--hp-ink)]",
          };
          return (
            <div key={f.key} className={f.multiline ? "sm:col-span-2" : undefined}>
              <label htmlFor={id} className="mb-1 block text-[12.5px] font-semibold text-[var(--hp-ink-secondary)]">
                {f.label}
              </label>
              {f.multiline ? (
                <textarea rows={2} {...common} />
              ) : (
                <input
                  type="text"
                  inputMode={f.inputMode}
                  list={f.key === "machineModel" ? `${uid}-models` : undefined}
                  {...common}
                  className={`${common.className} min-h-[48px]`}
                />
              )}
            </div>
          );
        })}
      </div>

      <div>
        <div className="mb-1 text-[12.5px] font-semibold text-[var(--hp-ink-secondary)]">Xem trước nội dung dán vào Base</div>
        <pre
          aria-label="Xem trước nội dung dán vào Base"
          className="hp-mono max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] p-3 text-[12.5px] leading-relaxed text-[var(--hp-ink)]"
        >
          {text}
        </pre>
      </div>

      <div className="space-y-2">
        <button
          type="button"
          onClick={handleSend}
          disabled={!ready || busy}
          className="inline-flex min-h-[52px] w-full items-center justify-center rounded-xl bg-[#0056b3] px-4 text-[15px] font-bold text-white hover:bg-[#004494] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {url ? "Sao chép & Mở Base ↗" : "Sao chép nội dung báo cáo"}
        </button>
        {!ready ? <p className="text-[12.5px] text-[var(--hp-muted)]">Nhập ít nhất 1 trường để tạo báo cáo.</p> : null}
        {notice ? (
          <div
            role="status"
            className={`rounded-xl border px-3 py-2 text-[13px] font-semibold ${
              notice.tone === "ok"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-900"
                : "border-amber-400/60 bg-amber-50 text-amber-950"
            }`}
          >
            {notice.text}
          </div>
        ) : null}
      </div>
    </div>
  );
}
