/** Tiện ích chuỗi tiếng Việt dùng chung cho các engine. */

/** Bỏ dấu tiếng Việt, đ→d, viết thường, gộp khoảng trắng. "Xuất Luôn" → "xuat luon". */
export function normalizeVi(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Làm tròn half-away-from-zero, tránh lỗi số thực (1.005 → 1.01). */
export function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * factor + Number.EPSILON * factor)) / factor;
}

/** Định dạng số kiểu vi-VN: 12.5 → "12,50". */
export function formatNumberVi(value: number, decimals = 2): string {
  return value.toLocaleString("vi-VN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** "2026-11-28T10:00:00.000Z" → "28/11/2026" (theo giờ máy). */
export function formatDateVi(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}
