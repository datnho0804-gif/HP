"use client";

import { useCallback, useState } from "react";
import type { BaseCopySource, BaseLinkKey, BaseReportPrefill } from "@/types/contracts";
import { BaseHubSheet } from "./BaseHubSheet";

interface Props {
  id: string;
  source: BaseCopySource;
  /** Đọc dữ liệu trang đúng lúc bấm (không theo dõi liên tục) */
  getPrefill: () => BaseReportPrefill;
  defaultLinkKey?: BaseLinkKey;
  allowedLinkKeys?: readonly BaseLinkKey[];
  contextLabel?: string;
  label?: string;
  className?: string;
}

/** Nút "Gửi báo cáo sang Base.vn" đặt trên trang công việc — mở bảng soạn đã điền sẵn từ trang. */
export function BaseReportActionButton({
  id,
  source,
  getPrefill,
  defaultLinkKey,
  allowedLinkKeys,
  contextLabel,
  label = "Gửi báo cáo sang Base.vn",
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<{ key: number; prefill: BaseReportPrefill; linkKey?: BaseLinkKey }>({
    key: 0,
    prefill: {},
  });
  const close = useCallback(() => setOpen(false), []);

  function handleOpen() {
    setSnapshot((prev) => ({ key: prev.key + 1, prefill: getPrefill(), linkKey: defaultLinkKey }));
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        id={id}
        onClick={handleOpen}
        aria-haspopup="dialog"
        className={
          className ??
          "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-[#0056b3] bg-white px-4 text-[14px] font-bold text-[#0056b3] hover:bg-[#ebf3fc]"
        }
      >
        <span aria-hidden>↗</span>
        {label}
      </button>
      <BaseHubSheet
        open={open}
        onClose={close}
        source={source}
        prefill={snapshot.prefill}
        instanceKey={snapshot.key}
        defaultLinkKey={snapshot.linkKey}
        allowedLinkKeys={allowedLinkKeys}
        contextLabel={contextLabel}
      />
    </>
  );
}
