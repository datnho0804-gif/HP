import type { BaseLink, BaseLinkKey, DataFlag } from "@/types/contracts";
import { PENDING, discrepancyFlag, verifyFlag } from "./status";

const WORKFLOW_NOTE = `Slug giữ nguyên văn nguồn. Tiền tố URL Base Workflow: ${PENDING} — cài trong Cài đặt (key "base.workflowUrlPrefix").`;

/** 7 liên kết Base.vn (5 Workflow + HRM + Request). Slug giữ NGUYÊN VĂN, không chỉnh chính tả. */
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
  {
    key: "request",
    label: "Base Request — Đề xuất / Tạm ứng / Hoàn ứng",
    kind: "request",
    slug: "request.base.vn",
    url: "https://request.base.vn",
    status: "verified",
  },
] as const;

/** 5 luồng Base Workflow (đích của nút "Gửi báo cáo sang Base.vn") */
export const BASE_WORKFLOW_LINKS: readonly BaseLink[] = BASE_LINKS.filter((l) => l.kind === "workflow");

/**
 * Tiền tố URL Base Workflow do chủ dự án đưa trong yêu cầu #030 (08/12/2026): `https://workflow.base.vn/` + slug.
 * CHƯA kiểm được vì chủ dự án chưa có tài khoản Base ⇒ KHÔNG tự áp dụng; người dùng bấm "Dùng gợi ý" rồi mở thử 1 luồng.
 */
export const BASE_WORKFLOW_PREFIX_SUGGESTION: { value: string; flag: DataFlag } = {
  value: "https://workflow.base.vn/",
  flag: verifyFlag(
    "Tiền tố URL Base Workflow https://workflow.base.vn/ lấy từ yêu cầu của chủ dự án, chưa mở thử được (chưa có tài khoản Base).",
    "base.workflowUrlPrefix",
  ),
};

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

/**
 * D3 (DATA_REGISTER): phụ cấp công tác phí — yêu cầu #030 ghi một mức, dữ liệu `jobLevels` tính theo 7 cấp.
 * Hiện ở tab Hồ sơ HSTT; code vẫn tính theo 7 cấp đến khi Kỹ sư trưởng chốt.
 */
export const PER_DIEM_DISCREPANCY_FLAG: DataFlag = discrepancyFlag(
  "Phụ cấp công tác phí: yêu cầu ngày 08/12/2026 (Quy chế 003/TCKT) ghi 150.000 VNĐ/ngày trong nước và 15 USD/ngày nước ngoài cho mọi cấp; dữ liệu đang dùng tính theo 7 cấp (150.000–450.000 VNĐ, 15–50 USD). Đối chiếu quy chế bản giấy trước khi nộp.",
  "jobLevels.domesticPerDiemVnd",
  ["150.000 VNĐ/ngày (một mức)", "150.000–450.000 VNĐ/ngày (theo 7 cấp)"],
);

