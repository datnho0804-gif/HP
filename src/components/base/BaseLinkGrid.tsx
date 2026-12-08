"use client";

import { useState } from "react";
import { BASE_LINKS, resolveBaseLinkUrl } from "@/data";
import { copyText, openBaseUrl } from "./base-actions";

const KIND_LABEL = { workflow: "Workflow", hrm: "HRM", request: "Request" } as const;

/** Lưới 7 cổng Base.vn: mở ngay nếu có URL, luôn sao chép được mã luồng / URL. */
export function BaseLinkGrid({ workflowPrefix }: { workflowPrefix: string }) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
      {BASE_LINKS.map((link) => {
        const url = resolveBaseLinkUrl(link, workflowPrefix);
        return (
          <div
            key={link.key}
            className="flex min-h-[64px] items-center justify-between gap-2.5 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2.5"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[13.5px] font-bold text-[var(--hp-ink)]">{link.label}</span>
                <span className="shrink-0 rounded bg-[var(--hp-panel)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--hp-muted)]">
                  {KIND_LABEL[link.kind]}
                </span>
              </div>
              <code className="hp-mono mt-0.5 block truncate text-[11.5px] text-[var(--hp-blue)]">{url ?? link.slug}</code>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {url ? (
                <button
                  type="button"
                  onClick={() => void openBaseUrl(url)}
                  className="inline-flex min-h-[48px] items-center rounded-lg bg-[#0056b3] px-3.5 text-[13px] font-semibold text-white hover:bg-[#004494]"
                >
                  Mở ↗
                </button>
              ) : null}
              <button
                type="button"
                onClick={async () => {
                  if (await copyText(url ?? link.slug)) {
                    setCopiedKey(link.key);
                    window.setTimeout(() => setCopiedKey((p) => (p === link.key ? null : p)), 2000);
                  }
                }}
                className="inline-flex min-h-[48px] items-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-[13px] font-semibold text-[var(--hp-ink)] hover:border-[#0056b3]"
              >
                {copiedKey === link.key ? "Đã chép" : "Sao chép"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
