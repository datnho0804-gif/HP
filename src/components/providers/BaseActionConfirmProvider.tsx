"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { BASE_PORTAL_MAP, type BaseWorkflowKey } from "@/data/base-policies";
import {
  formatBaseTechnicalReport,
  openBaseOutsideCheckin,
  openBaseWorkflowWithPrefill,
  type BasePrefillReportData,
  type OpenBaseWorkflowOptions,
  type OpenBaseWorkflowResult,
} from "@/lib/base-integration";
import { sendQuickTelegramOrShare } from "@/lib/telegram-client";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";

export type QuickTelegramResult = Awaited<ReturnType<typeof sendQuickTelegramOrShare>>;

export interface ExternalActionConfirmRequest {
  title: string;
  description: string;
  /** Tối đa 5 dòng xem trước nội dung / tên tệp để kỹ sư kiểm tra nhanh trong 1 giây */
  previewLines?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void | Promise<void>;
}

/** Rút gọn tối đa 5 dòng đầu (mỗi dòng tối đa 110 ký tự) để hiển thị gọn trên Bottom Sheet xác nhận. */
export function buildPreviewLines(rawText: string, maxLines = 5): string[] {
  const cleaned = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (cleaned.length === 0) return [];
  const sliced = cleaned.slice(0, maxLines).map((line) =>
    line.length > 110 ? `${line.slice(0, 107)}…` : line,
  );
  if (cleaned.length > maxLines) {
    sliced.push(`… (+${cleaned.length - maxLines} dòng nữa)`);
  }
  return sliced;
}

type ConfirmHandler = (req: ExternalActionConfirmRequest) => Promise<boolean>;

let activeGlobalConfirmHandler: ConfirmHandler | null = null;

/**
 * Helper gọi từ các module thuần (VD: xuất PDF trong HsttPdfTemplates) để luôn đi qua cùng 1 Bottom Sheet xác nhận.
 */
export async function requestExternalActionConfirm(
  req: ExternalActionConfirmRequest,
): Promise<boolean> {
  if (activeGlobalConfirmHandler) {
    return activeGlobalConfirmHandler(req);
  }
  // Fallback chỉ khi gọi ngoài React tree (VD: unit test)
  if (req.onConfirm) {
    await req.onConfirm();
  }
  return true;
}

export interface BaseActionConfirmContextValue {
  confirmAction: (req: ExternalActionConfirmRequest) => Promise<boolean>;
  confirmBaseWorkflow: (
    workflowKey: BaseWorkflowKey,
    prefillData?: BasePrefillReportData,
    options?: OpenBaseWorkflowOptions,
  ) => Promise<OpenBaseWorkflowResult | null>;
  confirmBaseCheckin: (
    locationNote?: string,
    options?: OpenBaseWorkflowOptions,
  ) => Promise<OpenBaseWorkflowResult | null>;
  confirmTelegramSend: (
    text: string,
    title?: string,
  ) => Promise<QuickTelegramResult | null>;
  confirmFileShare: <T>(params: {
    title: string;
    fileName: string;
    description?: string;
    extraLines?: string[];
    action: () => Promise<T>;
  }) => Promise<T | null>;
}

const BaseActionConfirmContext = createContext<BaseActionConfirmContextValue | null>(null);

interface PendingModalState {
  req: ExternalActionConfirmRequest;
  resolve: (confirmed: boolean) => void;
}

export function BaseActionConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingModalState | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingRef = useRef<PendingModalState | null>(null);
  pendingRef.current = pending;

  const confirmAction = useCallback((req: ExternalActionConfirmRequest): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      if (pendingRef.current) {
        pendingRef.current.resolve(false);
      }
      setPending({ req, resolve });
    });
  }, []);

  useEffect(() => {
    activeGlobalConfirmHandler = confirmAction;
    return () => {
      if (activeGlobalConfirmHandler === confirmAction) {
        activeGlobalConfirmHandler = null;
      }
    };
  }, [confirmAction]);

  const handleCancel = useCallback(() => {
    if (busy) return;
    const current = pendingRef.current;
    setPending(null);
    current?.resolve(false);
  }, [busy]);

  const handleConfirm = useCallback(async () => {
    const current = pendingRef.current;
    if (!current || busy) return;
    setBusy(true);
    try {
      if (current.req.onConfirm) {
        await current.req.onConfirm();
      }
      setPending(null);
      current.resolve(true);
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const confirmBaseWorkflow = useCallback(
    async (
      workflowKey: BaseWorkflowKey,
      prefillData?: BasePrefillReportData,
      options?: OpenBaseWorkflowOptions,
    ): Promise<OpenBaseWorkflowResult | null> => {
      const portal = BASE_PORTAL_MAP[workflowKey];
      const previewText = formatBaseTechnicalReport(workflowKey, prefillData);
      const destination = options?.forceWeb ? "Link web Base.vn" : "Base 2.0 / Base.vn";
      let result: OpenBaseWorkflowResult | null = null;
      const accepted = await confirmAction({
        title: `Xác nhận mở ${destination} — ${portal.shortLabel}`,
        description: options?.forceWeb
          ? "Sẽ tự copy nội dung vào Clipboard, lưu lịch sử và mở thẳng URL luồng Base trên trình duyệt."
          : "Sẽ tự copy nội dung vào Clipboard, lưu lịch sử và mở ứng dụng Base 2.0 (hoặc web nếu chưa cài).",
        previewLines: buildPreviewLines(previewText, 5),
        confirmLabel: "Xác nhận thực hiện",
        cancelLabel: "Hủy",
        onConfirm: async () => {
          result = await openBaseWorkflowWithPrefill(workflowKey, prefillData, options);
        },
      });
      return accepted ? result : null;
    },
    [confirmAction],
  );

  const confirmBaseCheckin = useCallback(
    async (
      locationNote = "",
      options?: OpenBaseWorkflowOptions,
    ): Promise<OpenBaseWorkflowResult | null> => {
      const previewText = formatBaseTechnicalReport("cham_cong", { locationNote });
      let result: OpenBaseWorkflowResult | null = null;
      const accepted = await confirmAction({
        title: "Xác nhận Check-in Ngoài Văn Phòng — Base 2.0",
        description:
          "Sẽ tự copy ghi chú chấm công vào Clipboard, ghi nhận thời gian Check-in và mở ứng dụng Base 2.0.",
        previewLines: buildPreviewLines(previewText, 4),
        confirmLabel: "Xác nhận thực hiện",
        cancelLabel: "Hủy",
        onConfirm: async () => {
          result = await openBaseOutsideCheckin(locationNote, options);
        },
      });
      return accepted ? result : null;
    },
    [confirmAction],
  );

  const confirmTelegramSend = useCallback(
    async (text: string, title = "Báo cáo Hợp Phát"): Promise<QuickTelegramResult | null> => {
      let result: QuickTelegramResult | null = null;
      const accepted = await confirmAction({
        title: "Xác nhận gửi báo cáo sang Telegram",
        description: `Kiểm tra nhanh nội dung trước khi gửi "${title}" sang Telegram / bảng chia sẻ.`,
        previewLines: buildPreviewLines(text, 5),
        confirmLabel: "Xác nhận thực hiện",
        cancelLabel: "Hủy",
        onConfirm: async () => {
          result = await sendQuickTelegramOrShare(text, title);
        },
      });
      return accepted ? result : null;
    },
    [confirmAction],
  );

  const confirmFileShare = useCallback(
    async <T,>(params: {
      title: string;
      fileName: string;
      description?: string;
      extraLines?: string[];
      action: () => Promise<T>;
    }): Promise<T | null> => {
      let result: T | null = null;
      const previewLines = [
        `Tệp: ${params.fileName}`,
        ...(params.extraLines ?? []).filter(Boolean),
      ].slice(0, 5);
      const accepted = await confirmAction({
        title: params.title,
        description:
          params.description ??
          "Kiểm tra đúng tên tệp & thông tin khách hàng trước khi xuất và mở bảng chia sẻ.",
        previewLines,
        confirmLabel: "Xác nhận thực hiện",
        cancelLabel: "Hủy",
        onConfirm: async () => {
          result = await params.action();
        },
      });
      return accepted ? result : null;
    },
    [confirmAction],
  );

  return (
    <BaseActionConfirmContext.Provider
      value={{
        confirmAction,
        confirmBaseWorkflow,
        confirmBaseCheckin,
        confirmTelegramSend,
        confirmFileShare,
      }}
    >
      {children}
      <ConfirmSheet
        open={Boolean(pending)}
        title={pending?.req.title ?? ""}
        description={pending?.req.description}
        detailLines={pending?.req.previewLines}
        confirmLabel={pending?.req.confirmLabel ?? "Xác nhận thực hiện"}
        cancelLabel={pending?.req.cancelLabel ?? "Hủy"}
        destructive={false}
        busy={busy}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    </BaseActionConfirmContext.Provider>
  );
}

export function useBaseActionConfirm(): BaseActionConfirmContextValue {
  const ctx = useContext(BaseActionConfirmContext);
  if (!ctx) {
    throw new Error("useBaseActionConfirm must be used inside BaseActionConfirmProvider");
  }
  return ctx;
}
