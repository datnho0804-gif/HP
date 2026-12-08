/**
 * Dữ liệu chuẩn 100% nội bộ Công ty TNHH Thiết bị Công nghệ Hợp Phát cho phân hệ /base-docs:
 * - 7 cổng Base.vn chính thức (5 Base Workflow + Base Request + Base HRM)
 * - Quy định chấm công & Đơn từ Base HRM 2026 (12 loại đơn / 4 nhóm)
 * - Quy định Hồ sơ chứng từ thanh toán HPT-TCKT-QTTT001 (hiệu lực 01/07/2026)
 * - Quy chế tài chính 003/TCKT (hiệu lực 01/07/2026)
 * Tuyệt đối không bịa đặt thông số ngoài quy định chuẩn Hợp Phát.
 */

import type { BaseWorkflowKey } from "@/types/contracts";
import { verifyFlag } from "./status";

export type { BaseWorkflowKey };

export interface BasePortalItem {
  key: BaseWorkflowKey;
  label: string;
  shortLabel: string;
  slug: string;
  url: string;
  category: "workflow" | "request" | "hrm";
  description: string;
}

export const HOPPHAT_COMPANY_HEADER = {
  legalName: "CÔNG TY TNHH THIẾT BỊ CÔNG NGHỆ HỢP PHÁT",
  shortName: "Hợp Phát",
  address: "163 Nguyễn Thị Thập, KĐT Him Lam, P. Tân Hưng, TP. HCM",
  taxCode: "0314484873",
  hotline: "0832 093 093",
  website: "hopphattech.vn",
} as const;

export const BASE_PORTALS: readonly BasePortalItem[] = [
  {
    key: "mo_may",
    label: "Mở máy",
    shortLabel: "Mở máy",
    slug: "momayhp-996",
    url: "https://workflow.base.vn/momayhp-996",
    category: "workflow",
    description: "Tạo thẻ / báo cáo mở máy và kiểm tra trước vận hành",
  },
  {
    key: "giao_may",
    label: "Giao máy – Chạy thử – Nghiệm thu",
    shortLabel: "Giao – Nghiệm thu",
    slug: "giaochaythunghiemthumaymoihp-818",
    url: "https://workflow.base.vn/giaochaythunghiemthumaymoihp-818",
    category: "workflow",
    description: "Cập nhật giao nhận, chạy thử mẫu & biên bản nghiệm thu",
  },
  {
    key: "kiem_tra",
    label: "Kiểm tra máy / Bảo dưỡng",
    shortLabel: "Kiểm tra / Bảo dưỡng",
    slug: "amkiemtramaybaoduongmayhp-886",
    url: "https://workflow.base.vn/amkiemtramaybaoduongmayhp-886",
    category: "workflow",
    description: "Ghi nhận tình trạng kỹ thuật, bảo dưỡng định kỳ tại xưởng",
  },
  {
    key: "khac_phuc_su_co",
    label: "Khắc phục sự cố",
    shortLabel: "Khắc phục sự cố",
    slug: "amkhacphucsucohp-940",
    url: "https://workflow.base.vn/amkhacphucsucohp-940",
    category: "workflow",
    description: "Báo cáo lỗi hiện trường, xử lý sự cố và linh kiện thay thế",
  },
  {
    key: "xuat_lenh",
    label: "Xuất lệnh (Thiết bị / Vật tư)",
    shortLabel: "Xuất lệnh vật tư",
    slug: "xuatlenhcotbdphp-6107",
    url: "https://workflow.base.vn/xuatlenhcotbdphp-6107",
    category: "workflow",
    description: "Đề nghị xuất thiết bị, van, bo mạch & vật tư dự phòng",
  },
  {
    key: "de_xuat",
    label: "Đề xuất / Tạm ứng / Hoàn ứng (Base Request)",
    shortLabel: "Base Request",
    slug: "request.base.vn",
    url: "https://request.base.vn/",
    category: "request",
    description: "Nộp đề xuất công tác phí, ĐNTU, ĐNTTTU & chứng từ thanh toán",
  },
  {
    key: "cham_cong",
    label: "Chấm công & Đơn từ (Base HRM)",
    shortLabel: "Base HRM",
    slug: "hopphat.base.vn/me",
    url: "https://hopphat.base.vn/me",
    category: "hrm",
    description: "Base Checkin GPS ngoài văn phòng và tạo 12 loại đơn HRM",
  },
] as const;

export const BASE_PORTAL_MAP: Record<BaseWorkflowKey, BasePortalItem> = BASE_PORTALS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<BaseWorkflowKey, BasePortalItem>,
);

export const BASE_WORKFLOW_PORTALS = BASE_PORTALS.filter((p) => p.category === "workflow");

/**
 * Gốc `https://workflow.base.vn/` của 5 luồng Workflow lấy từ yêu cầu #030, CHƯA mở thử được
 * (chủ dự án chưa có tài khoản Base — 08/12/2026). Slug giữ nguyên văn và đã xác nhận.
 */
export const BASE_WORKFLOW_URL_FLAG = verifyFlag(
  "Đường dẫn https://workflow.base.vn/<slug> của 5 luồng Base Workflow chưa mở thử được (chưa có tài khoản Base). Khi có tài khoản: mở thử 1 luồng; nếu sai, nhập tiền tố đúng ở Cài đặt thiết bị → Tiền tố URL Base Workflow.",
  "base.workflowUrlPrefix",
);

/**
 * URL mở một cổng Base. Luồng Workflow + người dùng đã cài tiền tố (Cài đặt, key "base.workflowUrlPrefix")
 * ⇒ tiền tố + slug; còn lại dùng `url` mặc định của cổng.
 */
export function resolveBasePortalUrl(
  portal: Pick<BasePortalItem, "url" | "slug" | "category">,
  workflowPrefix?: string | null,
): string {
  const prefix = workflowPrefix?.trim();
  if (portal.category !== "workflow" || !prefix) return portal.url;
  return prefix.endsWith("/") ? `${prefix}${portal.slug}` : `${prefix}/${portal.slug}`;
}

export interface BaseHrmLeaveType {
  id: string;
  label: string;
  group: "nghi_phep" | "thoi_gian_dia_diem" | "bo_sung_cham_cong" | "lam_them_gio";
  groupLabel: string;
  isOt?: boolean;
  rule: string;
}

export const BASE_HRM_POLICY_2026 = {
  effectiveYear: 2026,
  workDaySummary:
    "Ngày công chuẩn: 2 ca = 8 giờ (08:00–12:00, 13:00–17:00). Đi công tác vẫn phải check-in chậm nhất 08:00, check-out sớm nhất 17:00 và check-in/out tại từng địa điểm công tác.",
  checkinModes: [
    {
      id: "ngoai_vp",
      code: "NGOAI_VP",
      label: "Làm việc ngoài văn phòng",
      notePrefix: "Làm việc ngoài văn phòng",
      description: "Kỹ sư đi nhà máy / công tác hiện trường — ghi rõ nội dung & địa điểm.",
    },
    {
      id: "hl_vp",
      code: "HL",
      label: "HL – Chấm công tại văn phòng bằng điện thoại",
      notePrefix: "HL – Chấm công tại văn phòng bằng điện thoại (VP Him Lam)",
      description: "Văn phòng Him Lam (163 Nguyễn Thị Thập, TP. HCM).",
    },
    {
      id: "bp_vp",
      code: "BP",
      label: "BP – Chấm công tại văn phòng bằng điện thoại",
      notePrefix: "BP – Chấm công tại văn phòng bằng điện thoại (VP Đồng Nai)",
      description: "Văn phòng / Kho Đồng Nai (Biên Hòa / Bình Phước).",
    },
  ],
  leaveTypes: [
    // Nhóm 1: Nghỉ phép & chế độ (6 loại)
    {
      id: "nghi_phep_nam",
      label: "Nghỉ phép năm",
      group: "nghi_phep",
      groupLabel: "Nghỉ phép & chế độ",
      rule: "Báo trước theo bậc số ngày nghỉ (<3 ngày: >=1 ngày LV; 3–5 ngày: >=3 ngày LV; >5 ngày: >=7 ngày LV).",
    },
    {
      id: "nghi_khong_luong",
      label: "Nghỉ không lương",
      group: "nghi_phep",
      groupLabel: "Nghỉ phép & chế độ",
      rule: "Áp dụng khi hết phép năm hoặc việc riêng không hưởng lương; tuân thủ thời hạn báo trước.",
    },
    {
      id: "nghi_bu",
      label: "Nghỉ bù",
      group: "nghi_phep",
      groupLabel: "Nghỉ phép & chế độ",
      rule: "Sử dụng từ quỹ giờ làm thêm OT chọn hình thức nghỉ bù đã được phê duyệt.",
    },
    {
      id: "nghi_viec_rieng_huong_luong",
      label: "Nghỉ việc riêng hưởng lương",
      group: "nghi_phep",
      groupLabel: "Nghỉ phép & chế độ",
      rule: "Kết hôn: 3 ngày; Con kết hôn: 1 ngày; Thân nhân mất: 3 ngày.",
    },
    {
      id: "nghi_om_bhxh",
      label: "Nghỉ ốm BHXH",
      group: "nghi_phep",
      groupLabel: "Nghỉ phép & chế độ",
      rule: "Cần giấy chứng nhận nghỉ việc hưởng BHXH / giấy ra viện hợp lệ.",
    },
    {
      id: "nghi_thai_san",
      label: "Nghỉ thai sản",
      group: "nghi_phep",
      groupLabel: "Nghỉ phép & chế độ",
      rule: "Áp dụng theo chế độ BHXH hiện hành.",
    },
    // Nhóm 2: Thời gian & địa điểm (4 loại)
    {
      id: "don_vang_mat",
      label: "Đơn vắng mặt",
      group: "thoi_gian_dia_diem",
      groupLabel: "Thời gian & địa điểm",
      rule: "Ngoài VP không giới hạn; việc cá nhân tối đa 2 giờ/lần, 2 lần/tháng; đi trễ/về sớm >30 phút không đơn = tính 0,5 công.",
    },
    {
      id: "don_cong_tac",
      label: "Đơn công tác",
      group: "thoi_gian_dia_diem",
      groupLabel: "Thời gian & địa điểm",
      rule: "Bắt buộc duyệt trước khi đi; check-in <=08:00, check-out >=17:00 và check-in/out tại từng điểm đến.",
    },
    {
      id: "don_tham_gia_su_kien",
      label: "Đơn tham gia sự kiện",
      group: "thoi_gian_dia_diem",
      groupLabel: "Thời gian & địa điểm",
      rule: "Triển lãm, hội thảo, đào tạo hoặc sự kiện đại diện Công ty.",
    },
    {
      id: "nuoi_con_nho",
      label: "Đi trễ / về sớm nuôi con nhỏ",
      group: "thoi_gian_dia_diem",
      groupLabel: "Thời gian & địa điểm",
      rule: "Áp dụng cho nhân sự có con dưới 12 tháng tuổi, tối đa 60 phút/ngày.",
    },
    // Nhóm 3: Bổ sung chấm công (1 loại)
    {
      id: "bo_sung_cham_cong",
      label: "Đơn check-in / check-out",
      group: "bo_sung_cham_cong",
      groupLabel: "Bổ sung chấm công",
      rule: "Quên chấm công tối đa 3 lần/tháng (tính tổng cả lượt vào và lượt ra).",
    },
    // Nhóm 4: Làm thêm giờ (1 loại)
    {
      id: "de_xuat_ot",
      label: "Đơn đề xuất làm thêm OT",
      group: "lam_them_gio",
      groupLabel: "Làm thêm giờ",
      isOt: true,
      rule: "Chọn hưởng lương hoặc nghỉ bù; ca ngày 07:00–22:00 hoặc qua đêm 22:00–07:00.",
    },
  ] as readonly BaseHrmLeaveType[],
  advanceNoticeRules: [
    { range: "Nghỉ < 3 ngày", notice: "Báo trước >= 1 ngày làm việc" },
    { range: "Nghỉ 3 – 5 ngày", notice: "Báo trước >= 3 ngày làm việc" },
    { range: "Nghỉ > 5 ngày", notice: "Báo trước >= 7 ngày làm việc" },
    { range: "Trường hợp khẩn cấp", notice: "Bổ sung đơn trong 1 ngày làm việc sau khi đi làm lại" },
  ],
  titleFormats: {
    // D4 — chủ dự án chốt 08/12/2026 theo PDF "4. HPT_Quy dinh cham cong va huong dan su dung Base HRM": 1 định dạng duy nhất
    ot: "Họ và tên - Phòng - dd/mm/yyyy",
    standard: "Họ và tên - [Tên loại đơn] - dd/mm/yyyy",
  },
} as const;

export type HsttPrefixCode = "ĐNTT" | "ĐNTU-OH" | "ĐNTTTU-OH" | "ĐNTU-CTP" | "ĐNTTTU-CTP";

export const HSTT_POLICY_2026 = {
  code: "HPT-TCKT-QTTT001",
  effectiveDate: "01/07/2026",
  exampleCode: "ĐNTTTU-CTP/HPT/260116/260519",
  codeTemplates: [
    { prefix: "ĐNTT" as HsttPrefixCode, appendix: "PL01", label: "Đề nghị thanh toán", pattern: "ĐNTT/HPT/[MaNV]/[yymmdd]" },
    { prefix: "ĐNTU-OH" as HsttPrefixCode, appendix: "PL02", label: "Tạm ứng chi phí VP, vận hành", pattern: "ĐNTU-OH/HPT/[MaNV]/[yymmdd]" },
    { prefix: "ĐNTTTU-OH" as HsttPrefixCode, appendix: "PL03", label: "Thanh toán tạm ứng VP, vận hành", pattern: "ĐNTTTU-OH/HPT/[MaNV]/[yymmdd]" },
    { prefix: "ĐNTU-CTP" as HsttPrefixCode, appendix: "PL04", label: "Tạm ứng công tác phí", pattern: "ĐNTU-CTP/HPT/[MaNV]/[yymmdd]" },
    { prefix: "ĐNTTTU-CTP" as HsttPrefixCode, appendix: "PL05", label: "Thanh toán tạm ứng công tác phí", pattern: "ĐNTTTU-CTP/HPT/[MaNV]/[yymmdd]" },
  ],
  appendices: [
    { code: "PL01", name: "ĐNTT — Giấy đề nghị thanh toán" },
    { code: "PL02", name: "ĐNTU-OH — Giấy đề nghị tạm ứng chi phí VP, vận hành" },
    { code: "PL03", name: "ĐNTTTU-OH — Giấy đề nghị thanh toán tạm ứng VP, vận hành" },
    { code: "PL04", name: "ĐNTU-CTP — Giấy đề nghị tạm ứng công tác phí" },
    { code: "PL05", name: "ĐNTTTU-CTP — Giấy đề nghị thanh toán tạm ứng công tác phí" },
    { code: "PL06", name: "Quyết định cử đi công tác" },
    { code: "PL07", name: "Giấy đi đường (đóng dấu xác nhận tại nơi công tác)" },
  ],
  mandatoryRules: [
    {
      id: "weekly_cutoff",
      title: "Lịch chốt tuần: 12h00 Thứ 5 → Chi tiền Thứ 3 tuần kế tiếp",
      detail: "Nộp hồ sơ trước 12h00 Thứ 5 hàng tuần để Phòng TCKT duyệt và giải ngân vào Thứ 3 tuần kế tiếp.",
    },
    {
      id: "submit_15d",
      title: "Hạn nộp HSTT: Trong vòng 15 ngày làm việc",
      detail: "Tính từ ngày phát sinh hóa đơn hoặc kết thúc chuyến công tác (đi quá 15 ngày phải thanh toán theo giai đoạn).",
    },
    {
      id: "advance_30d",
      title: "Hạn hoàn ứng: Tối đa 30 ngày từ ngày nhận tạm ứng",
      detail: "Quá hạn 30 ngày không quyết toán sẽ bị trừ vào kỳ lương gần nhất và không được tạm ứng đợt mới.",
    },
    {
      id: "bank_transfer_5m",
      title: "Ngưỡng >= 5.000.000 VNĐ bắt buộc chuyển khoản",
      detail: "Khoản chi (gồm VAT) >= 5.000.000 VNĐ/lần hoặc tổng hóa đơn cùng NCC trong ngày >= 5 triệu không dùng tiền mặt.",
    },
  ],
  travelChecklist: [
    "PL04 ĐNTU-CTP (khi tạm ứng) hoặc PL05 ĐNTTTU-CTP (khi quyết toán hoàn ứng) đủ chữ ký Người đề nghị & Trưởng bộ phận",
    "PL06 Quyết định cử đi công tác / Đề xuất công tác đã phê duyệt trên Base",
    "PL07 Giấy đi đường có đóng dấu xác nhận của nhà máy khách hàng nơi đến công tác hoặc cơ sở lưu trú",
    "Hóa đơn GTGT gốc ghi đúng tên Công ty TNHH Thiết bị Công nghệ Hợp Phát, MST 0314484873",
    "Bảng kê chi phí sắp xếp đúng thứ tự (lưu ý ngưỡng >= 5.000.000 VNĐ bắt buộc có chứng từ chuyển khoản)",
  ],
} as const;

export type FinanceRankId = "nhan_vien" | "truong_nhom" | "pho_phong" | "truong_phong";

export const FINANCE_POLICY_003 = {
  code: "003/TCKT",
  effectiveDate: "01/07/2026",
  // D3 — chủ dự án chốt 08/12/2026 theo PDF "2. HPT_Quy che tai chinh", Điều 5 Chương I: định mức THEO CẤP (`ranks`)
  // V12 — Điều 9 mục 2: đi cùng chuyên gia 150.000 VNĐ/ngày, ăn uống tối đa 450.000 VNĐ/ngày (gồm VAT)
  perDiemWithExpertVnd: 150_000,
  mealCapWithExpertVnd: 450_000,
  perDiemNote: "Chỉ áp dụng cho chuyến công tác có qua đêm; không áp dụng trong 15 ngày thử việc đầu.",
  lodgingCapNoInvoiceVnd: 300_000,
  bankTransferThresholdVnd: 5_000_000,
  ranks: [
    { id: "nhan_vien" as FinanceRankId, label: "Nhân viên / Kỹ sư", perDiemDomesticVnd: 150_000, perDiemInternationalUsd: 15, lodgingWithInvoiceVnd: 460_000, phoneAllowanceVnd: 200_000 },
    { id: "truong_nhom" as FinanceRankId, label: "Trưởng nhóm", perDiemDomesticVnd: 200_000, perDiemInternationalUsd: 25, lodgingWithInvoiceVnd: 520_000, phoneAllowanceVnd: 300_000 },
    { id: "pho_phong" as FinanceRankId, label: "Phó phòng", perDiemDomesticVnd: 250_000, perDiemInternationalUsd: 30, lodgingWithInvoiceVnd: 580_000, phoneAllowanceVnd: 300_000 },
    { id: "truong_phong" as FinanceRankId, label: "Trưởng phòng", perDiemDomesticVnd: 300_000, perDiemInternationalUsd: 35, lodgingWithInvoiceVnd: 630_000, phoneAllowanceVnd: 600_000 },
  ],
  approvalTiers: [
    { maxExclusiveVnd: 10_000_000, label: "Trưởng phòng / Phó ban", rangeLabel: "< 10.000.000 VNĐ" },
    { maxExclusiveVnd: 20_000_000, label: "Trưởng ban / GĐ Khối", rangeLabel: "10.000.000 – < 20.000.000 VNĐ" },
    { maxExclusiveVnd: Number.POSITIVE_INFINITY, label: "Ban Tổng Giám đốc", rangeLabel: ">= 20.000.000 VNĐ" },
  ],
} as const;

export function getFinanceRank(rankId: FinanceRankId) {
  return FINANCE_POLICY_003.ranks.find((r) => r.id === rankId) ?? FINANCE_POLICY_003.ranks[0];
}
