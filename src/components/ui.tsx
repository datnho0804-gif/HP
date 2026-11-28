"use client";

import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { DISCREPANCY_TAG, PENDING } from "@/data";
import type { DataFlag, DataStatus, IssueLevel, ValidationIssue } from "@/types/contracts";
import { Icon, type IconName } from "./icons";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-dark active:bg-brand-dark disabled:bg-slate-300 disabled:text-slate-600",
  secondary: "bg-white text-brand border border-brand/40 hover:bg-brand-50 disabled:text-slate-400 disabled:border-slate-200",
  ghost: "bg-transparent text-slate-700 hover:bg-slate-200/70 disabled:text-slate-400",
  danger: "bg-white text-red-700 border border-red-300 hover:bg-red-50 disabled:text-slate-400",
};

export function Button({
  variant = "primary",
  icon,
  block,
  className,
  children,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: IconName; block?: boolean }) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-base font-semibold transition-colors disabled:cursor-not-allowed",
        VARIANTS[variant],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  icon,
  variant = "secondary",
  children,
  external,
  className,
}: {
  href: string;
  icon?: IconName;
  variant?: Variant;
  children: ReactNode;
  external?: boolean;
  className?: string;
}) {
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-base font-semibold transition-colors",
        VARIANTS[variant],
        className,
      )}
    >
      {icon && <Icon name={icon} />}
      {children}
    </a>
  );
}

// ---------------------------------------------------------------------------
// Layout primitives
// ---------------------------------------------------------------------------

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  title,
  actions,
  children,
  className,
  id,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cx("rounded-xl border border-slate-200 bg-white p-4 shadow-sm", className)}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold text-slate-900">{title}</h2>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className="font-medium text-slate-800">
        {label}
        {required && <span className="text-red-700"> *</span>}
      </label>
      {children}
      {hint && !error && <p className="text-sm text-slate-600">{hint}</p>}
      {error && (
        <p className="text-sm font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  id?: string;
}) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3">
      <span className="relative inline-flex h-7 w-12 shrink-0">
        <input id={id} type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand" />
        <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
      <span className="text-base text-slate-800">{label}</span>
    </label>
  );
}

/** Nhóm nút chọn 1 (segmented). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "min-h-11 rounded-lg border px-4 py-2 font-medium",
            value === o.value ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Badges & status
// ---------------------------------------------------------------------------

type Tone = "brand" | "slate" | "green" | "amber" | "red" | "violet";

const TONES: Record<Tone, string> = {
  brand: "bg-brand-50 text-brand-dark border-brand-100",
  slate: "bg-slate-100 text-slate-700 border-slate-200",
  green: "bg-green-50 text-green-800 border-green-200",
  amber: "bg-amber-50 text-amber-900 border-amber-300",
  red: "bg-red-50 text-red-800 border-red-200",
  violet: "bg-violet-50 text-violet-800 border-violet-200",
};

export function Badge({ tone = "slate", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

const STATUS_META: Record<DataStatus, { tone: Tone; label: string }> = {
  verified: { tone: "green", label: "Đã xác nhận" },
  pending: { tone: "amber", label: "Đang cập nhật" },
  discrepancy: { tone: "red", label: DISCREPANCY_TAG },
  reference: { tone: "violet", label: "Tham chiếu hãng" },
};

export function StatusBadge({ status }: { status: DataStatus }) {
  const m = STATUS_META[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export function HmiBadge({ system }: { system: "windows" | "linux" | null }) {
  if (!system) return <Badge tone="amber">HMI: {PENDING}</Badge>;
  return <Badge tone="brand">{system === "windows" ? "HMI Windows" : "HMI Linux"}</Badge>;
}

export function FlagList({ flags }: { flags: DataFlag[] }) {
  if (flags.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1">
      {flags.map((f, i) => (
        <li
          key={i}
          className={cx(
            "rounded-md px-2 py-1 text-sm font-medium",
            f.kind === "DISCREPANCY" ? "bg-red-50 text-red-800" : f.kind === "VERIFY" ? "bg-violet-50 text-violet-800" : "bg-amber-50 text-amber-900",
          )}
        >
          {f.message}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Notices & issues
// ---------------------------------------------------------------------------

const LEVEL_META: Record<IssueLevel, { cls: string; icon: IconName; label: string }> = {
  error: { cls: "border-red-300 bg-red-50 text-red-900", icon: "alert", label: "Lỗi" },
  warning: { cls: "border-amber-300 bg-amber-50 text-amber-950", icon: "alert", label: "Cảnh báo" },
  info: { cls: "border-brand-100 bg-brand-50 text-slate-900", icon: "info", label: "Lưu ý" },
};

export function Notice({ level = "info", title, children }: { level?: IssueLevel; title?: ReactNode; children?: ReactNode }) {
  const m = LEVEL_META[level];
  return (
    <div className={cx("flex gap-2 rounded-lg border p-3", m.cls)} role={level === "error" ? "alert" : "status"}>
      <Icon name={m.icon} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-base">{children}</div>}
      </div>
    </div>
  );
}

export function IssueList({ issues }: { issues: ValidationIssue[] }) {
  if (issues.length === 0) return null;
  const order: IssueLevel[] = ["error", "warning", "info"];
  const sorted = [...issues].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  return (
    <ul className="flex flex-col gap-2">
      {sorted.map((i, k) => (
        <li key={k}>
          <Notice level={i.level}>
            <span className="font-semibold">{LEVEL_META[i.level].label}: </span>
            {i.message}
          </Notice>
        </li>
      ))}
    </ul>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
      <p className="text-lg font-semibold text-slate-800">{title}</p>
      {children && <div className="max-w-md text-slate-600">{children}</div>}
      {action}
    </div>
  );
}

export function Loading({ label = "Đang tải…" }: { label?: string }) {
  return (
    <p className="flex items-center gap-2 py-6 text-slate-600" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand border-t-transparent" />
      {label}
    </p>
  );
}

export function PendingText({ children }: { children?: ReactNode }) {
  return <span className="font-medium text-amber-900">{children ?? PENDING}</span>;
}

// ---------------------------------------------------------------------------
// Copy
// ---------------------------------------------------------------------------

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback bên dưới */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({
  text,
  label = "Sao chép",
  variant = "secondary",
  className,
}: {
  text: string;
  label?: string;
  variant?: Variant;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  return (
    <Button
      variant={variant}
      icon={state === "ok" ? "check" : "copy"}
      className={className}
      onClick={async () => {
        const ok = await copyText(text);
        setState(ok ? "ok" : "fail");
        setTimeout(() => setState("idle"), 1800);
      }}
      aria-live="polite"
    >
      {state === "ok" ? "Đã sao chép" : state === "fail" ? "Không sao chép được" : label}
    </Button>
  );
}

export function downloadText(filename: string, text: string, mime = "application/json"): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
