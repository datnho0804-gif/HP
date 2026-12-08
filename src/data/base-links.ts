import type { BaseLink, BaseLinkKey } from "@/types/contracts";
import { PENDING } from "./status";

const WORKFLOW_NOTE = `Slug giữ nguyên văn nguồn. Tiền tố URL Base Workflow: ${PENDING} — cài trong Cài đặt (key "base.workflowUrlPrefix").`;

/** 6 liên kết Base.vn. Slug giữ NGUYÊN VĂN, không chỉnh chính tả. */
export const BASE_LINKS: readonly BaseLink[] = [
  { key: "mo-may", label: "Mở máy", kind: "workflow", slug: "momayhp-996", url: null, status: "verified", note: WORKFLOW_NOTE },
  {
    key: "giao-chay-thu-nghiem-thu",
    label: "Giao – Chạy thử – Nghiệm thu máy mới",
    kind: "workflow",
    slug: "giaochaythunghiemthumaymoihp-818",
    url: null,
    status: "verified",
    note: WORKFLOW_NOTE,
  },
  {
    key: "kiem-tra-bao-duong",
    label: "Kiểm tra / Bảo dưỡng máy",
    kind: "workflow",
    slug: "amkiemtramaybaoduongmayhp-886",
    url: null,
    status: "verified",
    note: WORKFLOW_NOTE,
  },
  {
    key: "khac-phuc-su-co",
    label: "Khắc phục sự cố",
    kind: "workflow",
    slug: "amkhacphucsucohp-940",
    url: null,
    status: "verified",
    note: WORKFLOW_NOTE,
  },
  {
    key: "xuat-lenh",
    label: "Xuất lệnh",
    kind: "workflow",
    slug: "xuatlenhcotbdphp-6107",
    url: null,
    status: "verified",
    note: WORKFLOW_NOTE,
  },
  {
    key: "hrm",
    label: "Base HRM",
    kind: "hrm",
    slug: "hopphat.base.vn/me",
    url: "https://hopphat.base.vn/me",
    status: "verified",
  },
] as const;

export function getBaseLink(key: BaseLinkKey): BaseLink {
  const link = BASE_LINKS.find((l) => l.key === key);
  if (!link) throw new Error(`Không có Base link: ${key}`);
  return link;
}

/**
 * URL mở được của một link Base.vn.
 * - Link đã có `url` (HRM) → trả về ngay.
 * - Link workflow → ghép `workflowPrefix` (người dùng cài) + slug; chưa cài prefix → null (UI hiển thị slug để copy).
 */
export function resolveBaseLinkUrl(link: BaseLink, workflowPrefix?: string | null): string | null {
  if (link.url) return link.url;
  const prefix = workflowPrefix?.trim();
  if (!prefix) return null;
  return prefix.endsWith("/") ? `${prefix}${link.slug}` : `${prefix}/${link.slug}`;
}
