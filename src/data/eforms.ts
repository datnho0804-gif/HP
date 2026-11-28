import type { EFormDefinition, EFormFieldDef, EFormType } from "@/types/contracts";
import { PENDING } from "./status";

/**
 * 7 E-FORMS — khung trường ĐỀ XUẤT ánh xạ sang 5 quy trình Base.vn.
 * Mẫu chính thức của công ty: Đang cập nhật từ Kỹ sư trưởng ⇒ status "pending".
 * Field id ổn định — sample-calculator / spare-parts-log điền theo id.
 */

const TEMPLATE_NOTE = `Khung trường đề xuất. Mẫu chính thức: ${PENDING}`;

const HEADER: EFormFieldDef[] = [
  { id: "ngay", label: "Ngày", type: "date", required: true },
  { id: "kyThuatVien", label: "Kỹ thuật viên", type: "text", required: true, source: "settings" },
  { id: "khachHang", label: "Khách hàng", type: "text", required: true, source: "passport" },
  { id: "diaChi", label: "Địa chỉ lắp đặt", type: "text", source: "passport" },
  { id: "modelMay", label: "Model máy", type: "text", required: true, source: "passport" },
  { id: "soSerial", label: "Số serial", type: "text", source: "passport" },
  { id: "heHmi", label: "Hệ HMI", type: "select", options: ["windows", "linux"], source: "passport" },
];

const FOOTER: EFormFieldDef[] = [
  { id: "ghiChu", label: "Ghi chú", type: "textarea" },
  { id: "daiDienKhachHang", label: "Đại diện khách hàng", type: "signature-name" },
];

const AP_SUAT_KHI: EFormFieldDef = {
  id: "apSuatKhi",
  label: "Khí áp",
  type: "number",
  note: `Đơn vị theo đồng hồ trên máy; ngưỡng chuẩn: ${PENDING}`,
};

/** Trường mẫu thử — điền tự động từ sample-calculator */
export const SAMPLE_INPUT_FIELDS: EFormFieldDef[] = [
  { id: "mauDauVaoG", label: "Mẫu đầu vào", type: "number", unit: "g", source: "sample-calculator" },
  { id: "mauDauVaoLoiG", label: "Hạt lỗi trong mẫu đầu vào", type: "number", unit: "g", source: "sample-calculator" },
  { id: "mauThanhPhamG", label: "Mẫu thành phẩm", type: "number", unit: "g", source: "sample-calculator" },
  { id: "mauThanhPhamLoiG", label: "Hạt lỗi trong mẫu thành phẩm", type: "number", unit: "g", source: "sample-calculator" },
  { id: "mauPheG", label: "Mẫu phế", type: "number", unit: "g", source: "sample-calculator" },
  { id: "mauPheHatTotG", label: "Hạt tốt trong mẫu phế", type: "number", unit: "g", source: "sample-calculator" },
  { id: "meDauVaoG", label: "Khối lượng mẻ — đầu vào", type: "number", unit: "g", source: "sample-calculator" },
  { id: "meThanhPhamG", label: "Khối lượng mẻ — thành phẩm", type: "number", unit: "g", source: "sample-calculator" },
  { id: "mePheG", label: "Khối lượng mẻ — phế", type: "number", unit: "g", source: "sample-calculator" },
];

export const SAMPLE_RESULT_FIELDS: EFormFieldDef[] = [
  { id: "loiDauVaoPct", label: "% Lỗi đầu vào", type: "percent", unit: "%", source: "sample-calculator" },
  { id: "sachThanhPhamPct", label: "% Sạch thành phẩm", type: "percent", unit: "%", source: "sample-calculator" },
  { id: "lanHatTotTrongPhePct", label: "% Lẫn hạt tốt trong phế", type: "percent", unit: "%", source: "sample-calculator" },
  { id: "tyLeThuHoiPct", label: "% Tỷ lệ thu hồi", type: "percent", unit: "%", source: "sample-calculator" },
];

const RECIPE_REF: EFormFieldDef = {
  id: "congThucHmi",
  label: "Ô nhớ (Cđ bộ nhớ) / Tên Cấu hình",
  type: "text",
  source: "calibration",
};

export const EFORM_DEFINITIONS: Record<EFormType, EFormDefinition> = {
  "phieu-mo-may": {
    type: "phieu-mo-may",
    title: "Phiếu Mở máy",
    shortTitle: "Mở máy",
    baseLinkKey: "mo-may",
    description: "Ghi nhận mở máy tại hiện trường.",
    status: "pending",
    note: TEMPLATE_NOTE,
    fields: [
      ...HEADER,
      AP_SUAT_KHI,
      { id: "dienApNguon", label: "Điện áp nguồn", type: "number", unit: "V" },
      { id: "tinhTrangMay", label: "Tình trạng máy khi tiếp nhận", type: "textarea" },
      { id: "noiDungThucHien", label: "Nội dung thực hiện", type: "textarea", required: true },
      ...FOOTER,
    ],
  },
  "bb-chay-thu": {
    type: "bb-chay-thu",
    title: "Biên bản Chạy thử",
    shortTitle: "BB Chạy thử",
    baseLinkKey: "giao-chay-thu-nghiem-thu",
    description: "Kết quả chạy thử mẫu — % tính tự động từ khối lượng mẫu (g).",
    status: "pending",
    note: TEMPLATE_NOTE,
    fields: [
      ...HEADER,
      { id: "sanPham", label: "Sản phẩm chạy thử", type: "text", required: true },
      { id: "nangSuatChayThu", label: "Năng suất chạy thử", type: "number", unit: "kg/h" },
      RECIPE_REF,
      ...SAMPLE_INPUT_FIELDS,
      ...SAMPLE_RESULT_FIELDS,
      { id: "ketLuan", label: "Kết luận", type: "select", options: ["Đạt", "Không đạt", "Đạt có điều kiện"] },
      ...FOOTER,
    ],
  },
  "bb-giao-nghiem-thu": {
    type: "bb-giao-nghiem-thu",
    title: "Biên bản Giao – Nghiệm thu máy mới",
    shortTitle: "BB Nghiệm thu",
    baseLinkKey: "giao-chay-thu-nghiem-thu",
    description: "Bàn giao máy mới và nghiệm thu sau chạy thử.",
    status: "pending",
    note: TEMPLATE_NOTE,
    fields: [
      ...HEADER,
      { id: "danhMucBanGiao", label: "Danh mục bàn giao", type: "textarea", required: true },
      { id: "daHuongDanVanHanh", label: "Đã hướng dẫn vận hành", type: "checkbox" },
      { id: "bbChayThuRef", label: "Biên bản chạy thử liên quan", type: "text" },
      { id: "ketQuaNghiemThu", label: "Kết quả nghiệm thu", type: "select", options: ["Đạt", "Không đạt", "Đạt có điều kiện"] },
      { id: "baoHanhDen", label: "Bảo hành đến", type: "date", source: "passport" },
      ...FOOTER,
    ],
  },
  "form-luu-mau": {
    type: "form-luu-mau",
    title: "Form lưu mẫu",
    shortTitle: "Lưu mẫu",
    baseLinkKey: "giao-chay-thu-nghiem-thu",
    description: "Lưu mẫu đối chứng sau chạy thử.",
    status: "pending",
    note: TEMPLATE_NOTE,
    fields: [
      ...HEADER,
      { id: "maMau", label: "Mã mẫu", type: "text", required: true },
      { id: "loaiMau", label: "Loại mẫu", type: "select", options: ["Đầu vào", "Thành phẩm", "Phế"], required: true },
      { id: "sanPham", label: "Sản phẩm", type: "text" },
      { id: "khoiLuongMauG", label: "Khối lượng mẫu lưu", type: "number", unit: "g", source: "sample-calculator" },
      RECIPE_REF,
      ...SAMPLE_RESULT_FIELDS,
      { id: "viTriLuu", label: "Vị trí lưu mẫu", type: "text" },
      { id: "nguoiGiuMau", label: "Người giữ mẫu", type: "text" },
      ...FOOTER,
    ],
  },
  "phieu-kiem-tra-bao-duong": {
    type: "phieu-kiem-tra-bao-duong",
    title: "Phiếu Kiểm tra / Bảo dưỡng máy",
    shortTitle: "Bảo dưỡng",
    baseLinkKey: "kiem-tra-bao-duong",
    description: "Kiểm tra định kỳ / bảo dưỡng.",
    status: "pending",
    note: TEMPLATE_NOTE,
    fields: [
      ...HEADER,
      AP_SUAT_KHI,
      { id: "hangMucKiemTra", label: "Hạng mục kiểm tra", type: "textarea", required: true },
      { id: "tinhTrangVan", label: "Tình trạng van / súng hơi", type: "textarea" },
      { id: "daVeSinhCamera", label: "Đã vệ sinh camera / kính", type: "checkbox" },
      { id: "vatTuThayThe", label: "Vật tư thay thế", type: "textarea", source: "spare-parts" },
      { id: "deXuat", label: "Đề xuất", type: "textarea" },
      ...FOOTER,
    ],
  },
  "phieu-khac-phuc-su-co": {
    type: "phieu-khac-phuc-su-co",
    title: "Phiếu Khắc phục sự cố",
    shortTitle: "Sự cố",
    baseLinkKey: "khac-phuc-su-co",
    description: "Ghi nhận hiện tượng, nguyên nhân, biện pháp khắc phục.",
    status: "pending",
    note: TEMPLATE_NOTE,
    fields: [
      ...HEADER,
      { id: "hienTuong", label: "Hiện tượng", type: "textarea", required: true },
      { id: "maLoi", label: "Mã lỗi (vd. Err04)", type: "text" },
      { id: "nguyenNhan", label: "Nguyên nhân", type: "textarea" },
      { id: "bienPhap", label: "Biện pháp khắc phục", type: "textarea", required: true },
      { id: "vatTuThayThe", label: "Vật tư thay thế", type: "textarea", source: "spare-parts" },
      { id: "ketQua", label: "Kết quả", type: "select", options: ["Đã khắc phục", "Khắc phục tạm thời", "Chưa khắc phục"] },
      ...FOOTER,
    ],
  },
  "phieu-xuat-lenh-vat-tu": {
    type: "phieu-xuat-lenh-vat-tu",
    title: "Phiếu Xuất lệnh vật tư",
    shortTitle: "Xuất lệnh",
    baseLinkKey: "xuat-lenh",
    description: "Văn bản vật tư đã dùng từ xe — copy sang quy trình Xuất lệnh Base.vn.",
    status: "pending",
    note: TEMPLATE_NOTE,
    fields: [
      ...HEADER,
      { id: "lyDo", label: "Lý do xuất", type: "textarea", required: true },
      { id: "danhSachVatTu", label: "Danh sách vật tư", type: "textarea", required: true, source: "spare-parts" },
      { id: "phieuLienQuan", label: "Phiếu liên quan (sự cố / bảo dưỡng)", type: "text" },
      ...FOOTER,
    ],
  },
};

export const EFORM_TYPES = Object.keys(EFORM_DEFINITIONS) as EFormType[];

export function getEFormDefinition(type: EFormType): EFormDefinition {
  return EFORM_DEFINITIONS[type];
}
