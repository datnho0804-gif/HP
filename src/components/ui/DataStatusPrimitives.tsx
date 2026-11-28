import { DISCREPANCY_TAG, PENDING } from "@/data";
import type { DataFlag, DataStatus, HmiSystem, SpecEntry, ValidationIssue } from "@/types/contracts";

function formatSpecNumeric(value: string | number): string {
  if (typeof value === "number") {
    if (Number.isInteger(value)) {
      return value.toLocaleString("vi-VN");
    }
    return value.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  }
  return value;
}

export function StatusBadge({ status }: { status: DataStatus }) {
  switch (status) {
    case "verified":
      return (
        <span className="inline-flex items-center gap-1.5 rounded border border-[#86efac] bg-[#f0fdf4] px-2.5 py-0.5 text-sm font-semibold text-[#166534]">
          <span aria-hidden="true">✓</span>
          <span>Đã xác nhận</span>
        </span>
      );
    case "discrepancy":
      return (
        <span className="inline-flex items-center gap-1.5 rounded border border-[#fcd34d] bg-[#fffbeb] px-2.5 py-0.5 text-sm font-bold text-[#92400e]">
          <span aria-hidden="true">▲</span>
          <span className="hp-mono">{DISCREPANCY_TAG}</span>
        </span>
      );
    case "reference":
      return (
        <span className="inline-flex items-center gap-1.5 rounded border border-[#8ec2f2] bg-[#eaf3fc] px-2.5 py-0.5 text-sm font-medium text-[#00559b]">
          <span aria-hidden="true">ℹ</span>
          <span>Tham chiếu hãng</span>
        </span>
      );
    case "pending":
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded border border-dashed border-[#94a3b8] bg-[#f1f5f9] px-2.5 py-0.5 text-sm font-medium text-[#334155]">
          <span aria-hidden="true">◌</span>
          <span>Chờ xác nhận</span>
        </span>
      );
  }
}

export function HmiSystemBadge({
  system,
  size = "md",
}: {
  system: HmiSystem | null;
  size?: "sm" | "md" | "lg";
}) {
  const pad = size === "lg" ? "px-3 py-1.5 text-base" : size === "sm" ? "px-2 py-0.5 text-sm" : "px-2.5 py-1 text-sm";

  if (system === "windows") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded border border-[#8ec2f2] bg-[#eaf3fc] font-semibold text-[#00559b] ${pad}`}
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <rect x="1.5" y="1.5" width="5.8" height="5.8" rx="0.8" />
          <rect x="8.7" y="1.5" width="5.8" height="5.8" rx="0.8" />
          <rect x="1.5" y="8.7" width="5.8" height="5.8" rx="0.8" />
          <rect x="8.7" y="8.7" width="5.8" height="5.8" rx="0.8" />
        </svg>
        <span>HMI Windows</span>
      </span>
    );
  }

  if (system === "linux") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded border border-[#6ee7b7] bg-[#ecfdf5] font-semibold text-[#065f46] ${pad}`}
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="1.5" y="2" width="13" height="12" rx="1.8" />
          <path d="M4.5 6L7 8l-2.5 2M8.5 10h3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>HMI Linux</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border border-dashed border-[#94a3b8] bg-[#f1f5f9] font-medium text-[#334155] ${pad}`}
    >
      <span aria-hidden="true">◌</span>
      <span>Hệ HMI: {PENDING}</span>
    </span>
  );
}

export function SpecValueDisplay({ spec }: { spec: SpecEntry }) {
  if (spec.status === "discrepancy") {
    const altText = spec.alternatives && spec.alternatives.length > 0 ? spec.alternatives.join(" vs ") : PENDING;
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#92400e]">
          <span className="hp-mono rounded border border-[#fcd34d] bg-[#fffbeb] px-1.5 py-0.5 text-sm font-bold">
            {DISCREPANCY_TAG}
          </span>
          <span className="hp-num">
            {altText}
            {spec.unit ? `\u00A0${spec.unit}` : ""}
          </span>
        </div>
        {spec.note ? <p className="text-sm text-[#475569]">{spec.note}</p> : null}
      </div>
    );
  }

  if (spec.value === null) {
    return (
      <div className="space-y-1">
        <span className="inline-block rounded border border-dashed border-[#94a3b8] bg-[#f1f5f9] px-2 py-0.5 text-sm font-medium text-[#334155]">
          {PENDING}
        </span>
        {spec.note && spec.note !== PENDING ? <p className="text-sm text-[#475569]">{spec.note}</p> : null}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="hp-num font-semibold text-[#0f172a]">
          {formatSpecNumeric(spec.value)}
          {spec.unit ? `\u00A0${spec.unit}` : ""}
        </span>
        {spec.status === "pending" ? <StatusBadge status="pending" /> : null}
      </div>
      {spec.note ? <p className="text-sm text-[#475569]">{spec.note}</p> : null}
    </div>
  );
}

export function FlagBannerList({ flags }: { flags: readonly DataFlag[] }) {
  if (flags.length === 0) return null;

  return (
    <ul className="space-y-2" aria-label="Cờ dữ liệu kỹ thuật">
      {flags.map((flag, idx) => {
        const isDiscrepancy = flag.kind === "DISCREPANCY";
        const isVerify = flag.kind === "VERIFY";
        const boxClass = isDiscrepancy
          ? "border-[#fcd34d] bg-[#fffbeb] text-[#92400e]"
          : isVerify
            ? "border-[#fbbf24] bg-[#fffbeb] text-[#78350f]"
            : "border-dashed border-[#94a3b8] bg-[#f8fafc] text-[#334155]";
        const icon = isDiscrepancy ? "▲" : isVerify ? "◆" : "◌";

        return (
          <li key={`${flag.kind}-${flag.field ?? idx}`} className={`rounded-md border px-3 py-2 text-sm leading-relaxed ${boxClass}`}>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 font-bold" aria-hidden="true">
                {icon}
              </span>
              <span className="font-medium break-words">{flag.message}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ValidationIssueList({
  issues,
  title,
}: {
  issues: readonly ValidationIssue[];
  title?: string;
}) {
  if (issues.length === 0) return null;

  return (
    <div className="space-y-2" role="region" aria-label={title ?? "Thông báo kiểm tra thông số"}>
      {title ? <p className="text-sm font-semibold text-[#334155]">{title}</p> : null}
      <ul className="space-y-2">
        {issues.map((issue, idx) => {
          const style =
            issue.level === "error"
              ? "border-[#fca5a5] bg-[#fef2f2] text-[#991b1b]"
              : issue.level === "warning"
                ? "border-[#fcd34d] bg-[#fffbeb] text-[#92400e]"
                : "border-[#8ec2f2] bg-[#eaf3fc] text-[#00559b]";
          const badge = issue.level === "error" ? "[!] Lỗi chặn" : issue.level === "warning" ? "[▲] Cảnh báo" : "[ℹ] Ghi chú";

          return (
            <li
              key={`${issue.level}-${issue.controlId ?? issue.field ?? idx}-${issue.message}`}
              className={`rounded-md border px-3 py-2.5 text-base leading-snug ${style}`}
            >
              <span className="mr-2 font-bold">{badge}:</span>
              <span>{issue.message}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
