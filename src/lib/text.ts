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

const POISONED_OFFLINE_PATTERNS = [
  "che do offline —",
  "che do offline -",
  "ban apk chua co may chu api",
  "may chu chua dat deepseek_api_key",
  "khong ket noi duoc may chu ai",
  "khong ket noi duoc deepseek",
  "thiet bi dang ngoai tuyen",
  "gan api key deepseek o tab vision",
] as const;

/** Nhận diện văn bản lỗi/thông báo Chế độ Offline bị lưu nhầm vào Sổ tay tự học hoặc Kho tri thức. */
export function isPoisonedOfflineText(text: string | null | undefined): boolean {
  if (!text) return false;
  const norm = normalizeVi(text);
  return POISONED_OFFLINE_PATTERNS.some((p) => norm.includes(p));
}
