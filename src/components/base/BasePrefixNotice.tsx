"use client";

import Link from "next/link";
import { useState } from "react";
import { BASE_WORKFLOW_LINKS, BASE_WORKFLOW_PREFIX_SUGGESTION, VERIFY_TAG, resolveBaseLinkUrl } from "@/data";
import { applySuggestedWorkflowPrefix } from "./useBaseContext";

/**
 * Trạng thái tiền tố URL Base Workflow.
 * Chưa cài ⇒ nút 5 luồng chỉ sao chép; có nút "Dùng gợi ý" (chưa kiểm — cần tài khoản Base để mở thử).
 */
export function BasePrefixNotice({ workflowPrefix }: { workflowPrefix: string }) {
  const [busy, setBusy] = useState(false);
  const sample = BASE_WORKFLOW_LINKS[0];
  const sampleUrl = sample ? resolveBaseLinkUrl(sample, workflowPrefix) : null;

  if (workflowPrefix && sampleUrl) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-[13px] text-emerald-900">
        <span className="min-w-0">
          Tiền tố Base Workflow: <code className="hp-mono break-all font-semibold">{workflowPrefix}</code>
        </span>
        <span className="flex shrink-0 gap-2">
          <a
            href={sampleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-emerald-600/40 bg-white px-3 text-[12.5px] font-semibold text-emerald-900"
          >
            Mở thử &ldquo;{sample?.label}&rdquo; ↗
          </a>
          <Link
            href="/cai-dat"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-emerald-600/40 bg-white px-3 text-[12.5px] font-semibold text-emerald-900"
          >
            Đổi
          </Link>
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-amber-400/60 bg-amber-50 px-3.5 py-3 text-[13px] text-amber-950">
      <p>
        <strong>Chưa cài tiền tố URL Base Workflow.</strong> Các nút 5 luồng Workflow sẽ <strong>chỉ sao chép</strong> nội dung
        và mã luồng để bạn dán vào Base. Base HRM và Base Request vẫn mở được ngay.
      </p>
      <p className="text-[12.5px]">
        Khi có tài khoản Base: bấm <strong>Dùng gợi ý</strong> rồi bấm <strong>Mở thử</strong>. Gợi ý{" "}
        <code className="hp-mono font-semibold">{BASE_WORKFLOW_PREFIX_SUGGESTION.value}</code> lấy từ yêu cầu của chủ dự án và{" "}
        <span className="hp-mono font-semibold">{VERIFY_TAG}</span> vì chưa mở thử được.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          id="btn-base-use-suggested-prefix"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await applySuggestedWorkflowPrefix();
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex min-h-[48px] items-center rounded-xl bg-[#0056b3] px-4 text-[13px] font-semibold text-white hover:bg-[#004494] disabled:opacity-60"
        >
          Dùng gợi ý
        </button>
        <Link
          href="/cai-dat"
          className="inline-flex min-h-[48px] items-center rounded-xl border border-[var(--hp-border-strong)] bg-white px-4 text-[13px] font-semibold text-[var(--hp-ink)]"
        >
          Nhập tiền tố khác ở Cài đặt
        </Link>
      </div>
    </div>
  );
}
