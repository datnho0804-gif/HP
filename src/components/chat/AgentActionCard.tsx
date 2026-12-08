"use client";

import Link from "next/link";
import type { AgentActionCardState } from "@/lib/chat-history-db";
import type { AgentToolName } from "@/lib/ai/agent-kernel";
import { IconCheckCircle, IconChevronRight, IconZap } from "@/components/ui/NativeIcons";

const TOOL_BADGE: Record<AgentToolName, { label: string; tone: string }> = {
  create_base_draft: { label: "Base 2.0", tone: "bg-blue-500/12 text-blue-700 dark:text-blue-300" },
  create_eform_draft: { label: "Biên bản PDF", tone: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300" },
  save_machine_recipe: { label: "40-Slot Recipe", tone: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" },
  schedule_maintenance_reminder: { label: "Lịch bảo dưỡng", tone: "bg-amber-500/12 text-amber-800 dark:text-amber-300" },
  log_learned_case: { label: "Sổ tay tự học", tone: "bg-violet-500/12 text-violet-700 dark:text-violet-300" },
  send_telegram_summary: { label: "Telegram", tone: "bg-sky-500/12 text-sky-700 dark:text-sky-300" },
};

const ROUTE_LABEL: Record<string, string> = {
  "/base-docs": "Mở Hồ sơ Base",
  "/reports": "Mở Biên bản PDF",
  "/passports": "Mở Hồ sơ & 40-Slot",
  "/cai-dat#nhac-viec": "Xem Lịch nhắc",
  "/ai-copilot?tab=research": "Mở Sổ tay tự học",
};

interface Props {
  actions: readonly AgentActionCardState[];
  busyCallId?: string | null;
  onExecute: (callId: string) => void;
}

export function AgentActionCardList({ actions, busyCallId, onExecute }: Props) {
  if (!actions.length) return null;

  return (
    <div className="space-y-2.5 pt-1" role="region" aria-label="Thẻ hành động AI Kỹ sư">
      {actions.map((item) => {
        const badge = TOOL_BADGE[item.call.name];
        const isBusy = busyCallId === item.call.id;
        const isDone = item.status === "executed";

        return (
          <div
            key={item.call.id}
            className="rounded-2xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] p-3.5 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.tone}`}>
                <IconZap size={13} />
                {badge.label}
              </span>
              <span className="text-[11px] font-medium text-[var(--hp-muted)]">
                {isDone ? "Đã xác nhận & thực thi" : "Cần duyệt 2 chạm (ConfirmSheet)"}
              </span>
            </div>

            <div className="mt-2 text-[14px] font-bold leading-snug text-[var(--hp-ink)]">
              {item.call.title}
            </div>

            {item.call.previewLines.length > 0 ? (
              <ul className="mt-2 space-y-1 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-panel)] px-3 py-2 text-[12.5px] leading-relaxed text-[var(--hp-ink-secondary)]">
                {item.call.previewLines.map((line, i) => (
                  <li key={i} className="hp-num break-words">
                    {line}
                  </li>
                ))}
              </ul>
            ) : null}

            {isDone ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                <span className="flex items-center gap-1.5">
                  <IconCheckCircle size={15} />
                  <span>{item.resultMessage || "Đã thực thi thành công."}</span>
                </span>
                {item.route ? (
                  <Link
                    href={item.route}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--hp-panel)] px-2.5 text-xs font-bold text-[var(--hp-blue)] hover:underline"
                  >
                    {ROUTE_LABEL[item.route] ?? "Mở chi tiết"}
                    <IconChevronRight size={14} />
                  </Link>
                ) : null}
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onExecute(item.call.id)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--hp-blue)] px-4 text-[13px] font-bold text-white transition active:scale-[0.98] hover:opacity-95 disabled:opacity-60"
                >
                  {isBusy ? "Đang mở xác nhận…" : item.call.actionLabel}
                </button>
                {item.status === "cancelled" ? (
                  <span className="text-xs text-[var(--hp-muted)]">
                    {item.resultMessage || "Đã hủy — bấm lại để duyệt."}
                  </span>
                ) : null}
                {item.status === "error" ? (
                  <span role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
                    {item.resultMessage || "Thực thi thất bại."}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
