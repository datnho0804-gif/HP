"use client";

import { useState } from "react";
import { COMPANY, getBaseLink, getEFormDefinition, resolveBaseLinkUrl } from "@/data";
import type { EFormFieldDef, EFormFieldValue, EFormRecord, EFormStatus } from "@/types/contracts";
import { getDb, nowIso } from "@/lib/db";
import { formatDateVi, formatNumberVi } from "@/lib/text";
import { StatusBadge } from "@/components/ui/DataStatusPrimitives";

function formatFieldForCopy(field: EFormFieldDef, val: EFormFieldValue | undefined): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "Có" : "Không";
  if (typeof val === "number") {
    const numStr = Number.isInteger(val) ? val.toLocaleString("vi-VN") : formatNumberVi(val, 2);
    return field.unit ? `${numStr} ${field.unit}` : numStr;
  }
  if (field.type === "date" && typeof val === "string" && /^\d{4}-\d{2}-\d{2}/.test(val)) {
    return formatDateVi(val);
  }
  return field.unit ? `${val} ${field.unit}` : String(val);
}

export function buildEFormPlainText(record: EFormRecord): string {
  const def = getEFormDefinition(record.type);
  const baseLink = def.baseLinkKey ? getBaseLink(def.baseLinkKey) : null;
  const lines: string[] = [
    `${def.title.toUpperCase()} — ${COMPANY.legalName}`,
    baseLink ? `Quy trình Base.vn: ${baseLink.label} (${baseLink.slug})` : "",
    `Trạng thái phiếu: ${record.status === "hoan-tat" ? "Hoàn tất" : record.status === "da-gui-base" ? "Đã gửi Base.vn" : "Bản nháp"}`,
    "----------------------------------------",
  ].filter(Boolean);

  for (const field of def.fields) {
    lines.push(`${field.label}: ${formatFieldForCopy(field, record.values[field.id])}`);
  }
  return lines.join("\n");
}

export function DynamicEFormEditor({
  record,
  workflowPrefix,
  onClose,
}: {
  record: EFormRecord;
  workflowPrefix: string;
  onClose?: () => void;
}) {
  const def = getEFormDefinition(record.type);
  const [values, setValues] = useState<Record<string, EFormFieldValue>>(() => ({ ...record.values }));
  const [status, setStatus] = useState<EFormStatus>(record.status);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const baseLink = def.baseLinkKey ? getBaseLink(def.baseLinkKey) : null;
  const baseUrl = baseLink ? resolveBaseLinkUrl(baseLink, workflowPrefix) : null;

  function updateField(fieldId: string, nextVal: EFormFieldValue) {
    setValues((prev) => ({ ...prev, [fieldId]: nextVal }));
    setNotice(null);
  }

  async function persistStatus(nextStatus: EFormStatus) {
    const missingRequired = def.fields.filter((f) => {
      if (!f.required) return false;
      const v = values[f.id];
      return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
    });

    if (nextStatus === "hoan-tat" && missingRequired.length > 0) {
      setNotice(
        `Cần điền đủ trường bắt buộc trước khi Hoàn tất: ${missingRequired.map((f) => f.label).join(", ")}.`,
      );
      return;
    }

    const updated: EFormRecord = {
      ...record,
      status: nextStatus,
      values,
      submittedToBaseAt: nextStatus === "da-gui-base" ? nowIso() : record.submittedToBaseAt,
      updatedAt: nowIso(),
    };
    await getDb().eforms.put(updated);
    setStatus(nextStatus);
    setNotice(
      nextStatus === "hoan-tat"
        ? `Đã đánh dấu Hoàn tất "${def.shortTitle}".`
        : `Đã lưu nháp "${def.shortTitle}" vào thiết bị.`,
    );
  }

  async function handleCopyText() {
    const snapshot: EFormRecord = { ...record, status, values };
    try {
      await navigator.clipboard.writeText(buildEFormPlainText(snapshot));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section aria-labelledby={`eform-editor-${record.id}`} className="hp-panel border-2 border-[#0056b3] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#cbd5e1] pb-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id={`eform-editor-${record.id}`} className="text-xl font-bold text-[#0f172a]">
              {def.title}
            </h3>
            <StatusBadge status={def.status} />
            <span className="rounded bg-[#eaf3fc] px-2.5 py-0.5 text-xs font-bold text-[#004494]">
              {status === "hoan-tat" ? "Hoàn tất" : status === "da-gui-base" ? "Đã gửi Base" : "Bản nháp"}
            </span>
          </div>
          <p className="text-sm text-[#475569]">{def.description}</p>
          {def.note ? <p className="text-xs font-medium text-[#334155]">{def.note}</p> : null}
        </div>

        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="hp-touch rounded-md border border-[#cbd5e1] bg-white px-3 py-1.5 text-sm font-semibold text-[#334155] hover:bg-[#f1f5f9]"
          >
            Thu gọn phiếu
          </button>
        ) : null}
      </div>

      {notice ? (
        <div
          role="status"
          className={`rounded-md border px-3.5 py-2.5 text-sm font-semibold ${
            notice.startsWith("Cần điền")
              ? "border-[#fcd34d] bg-[#fffbeb] text-[#92400e]"
              : "border-[#86efac] bg-[#f0fdf4] text-[#166534]"
          }`}
        >
          {notice}
        </div>
      ) : null}

      {/* Dynamic Field Grid rendered strictly from EFORM_DEFINITIONS */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {def.fields.map((field) => {
          const val = values[field.id];
          const inputId = `eform-${record.id}-${field.id}`;
          const isWide = field.type === "textarea";
          const isAutoCalc = field.source === "sample-calculator";

          return (
            <div
              key={field.id}
              className={`${isWide ? "sm:col-span-2" : ""} rounded-md border p-3 space-y-1.5 ${
                isAutoCalc ? "border-[#8ec2f2] bg-[#f5faff]" : "border-[#e2e8f0] bg-[#f8fafc]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={inputId} className="text-sm font-bold text-[#0f172a]">
                  {field.label}
                  {field.required ? <span className="ml-1 text-[#b91c1c]">*</span> : null}
                </label>
                <div className="flex items-center gap-1.5">
                  {isAutoCalc ? (
                    <span className="rounded bg-[#eaf3fc] px-1.5 py-0.5 text-[11px] font-bold text-[#004494]">
                      Từ tính mẫu
                    </span>
                  ) : null}
                  {field.unit ? (
                    <span className="hp-mono text-xs font-bold text-[#475569]">{field.unit}</span>
                  ) : null}
                </div>
              </div>

              {field.type === "textarea" ? (
                <textarea
                  id={inputId}
                  rows={3}
                  value={typeof val === "string" ? val : ""}
                  onChange={(e) => updateField(field.id, e.target.value)}
                  className="w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                />
              ) : field.type === "select" ? (
                <select
                  id={inputId}
                  value={typeof val === "string" ? val : ""}
                  onChange={(e) => updateField(field.id, e.target.value || null)}
                  className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                >
                  <option value="">— Chọn —</option>
                  {(field.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : field.type === "checkbox" ? (
                <label className="hp-touch flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded border border-[#cbd5e1] bg-white px-3 py-2 text-base font-medium text-[#0f172a]">
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => updateField(field.id, e.target.checked)}
                    className="h-[22px] w-[22px] shrink-0 accent-[#0056b3]"
                  />
                  <span>{val ? "Đã thực hiện" : "Chưa đánh dấu"}</span>
                </label>
              ) : field.type === "number" || field.type === "percent" ? (
                <input
                  id={inputId}
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={typeof val === "number" ? String(val) : ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (raw === "") {
                      updateField(field.id, null);
                      return;
                    }
                    const n = Number(raw);
                    if (!Number.isNaN(n)) updateField(field.id, n);
                  }}
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base font-semibold text-[#0f172a]"
                />
              ) : field.type === "date" ? (
                <input
                  id={inputId}
                  type="date"
                  value={typeof val === "string" ? val : ""}
                  onChange={(e) => updateField(field.id, e.target.value)}
                  className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                />
              ) : (
                <input
                  id={inputId}
                  type="text"
                  value={typeof val === "string" ? val : ""}
                  onChange={(e) => updateField(field.id, e.target.value)}
                  placeholder={field.type === "signature-name" ? "Họ tên người xác nhận" : ""}
                  className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3 py-2 text-base text-[#0f172a]"
                />
              )}

              {field.note ? <p className="text-xs text-[#475569]">{field.note}</p> : null}
            </div>
          );
        })}
      </div>

      {/* Save, Copy & Open Base.vn Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#cbd5e1] pt-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            id="btn-eform-save-draft"
            onClick={() => persistStatus("nhap")}
            className="hp-touch rounded-md border border-[#0056b3] bg-white px-4 py-2 text-sm font-bold text-[#0056b3] hover:bg-[#eaf3fc]"
          >
            Lưu nháp
          </button>
          <button
            type="button"
            id="btn-eform-complete"
            onClick={() => persistStatus("hoan-tat")}
            className="hp-touch rounded-md bg-[#166534] px-4 py-2 text-sm font-bold text-white hover:bg-[#14532d]"
          >
            Hoàn tất phiếu
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            id="btn-eform-copy-text"
            onClick={handleCopyText}
            className="hp-touch rounded-md bg-[#0056b3] px-4 py-2 text-sm font-bold text-white hover:bg-[#004494]"
          >
            {copied ? "✓ Đã sao chép văn bản" : "Sao chép nội dung phiếu"}
          </button>

          {baseLink ? (
            baseUrl ? (
              <a
                href={baseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hp-touch inline-flex items-center gap-1.5 rounded-md border border-[#94a3b8] bg-[#f8fafc] px-3.5 py-2 text-sm font-bold text-[#0f172a] hover:bg-[#eaf3fc]"
              >
                <span>Mở {baseLink.label}</span>
                <span aria-hidden="true">↗</span>
              </a>
            ) : (
              <span className="hp-mono inline-flex items-center rounded border border-[#cbd5e1] bg-[#f8fafc] px-3 py-2 text-xs font-semibold text-[#334155]">
                Slug Base: {baseLink.slug}
              </span>
            )
          ) : null}
        </div>
      </div>
    </section>
  );
}
