import type { DataFlag, SpecEntry } from "@/types/contracts";

/** Chuỗi bắt buộc cho mọi thông số chưa có nguồn. KHÔNG tự bịa thông số. */
export const PENDING = "Đang cập nhật từ Kỹ sư trưởng" as const;

/** Tiền tố bắt buộc cho mọi sai lệch giữa các nguồn. */
export const DISCREPANCY_TAG = "[DISCREPANCY]" as const;

/** Tiền tố cho điểm cần Kỹ sư trưởng xác nhận (không phải mâu thuẫn nguồn). */
export const VERIFY_TAG = "[CẦN XÁC NHẬN]" as const;

export function discrepancyFlag(detail: string, field?: string, values?: string[]): DataFlag {
  return { kind: "DISCREPANCY", message: `${DISCREPANCY_TAG} ${detail}`, field, values };
}

export function verifyFlag(detail: string, field?: string): DataFlag {
  return { kind: "VERIFY", message: `${VERIFY_TAG} ${detail}`, field };
}

export function pendingFlag(detail: string, field?: string): DataFlag {
  return { kind: "PENDING", message: `${detail}: ${PENDING}`, field };
}

export function pendingSpec(key: string, label: string, unit?: string): SpecEntry {
  return { key, label, value: null, unit, status: "pending", note: PENDING };
}
