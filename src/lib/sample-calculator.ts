/**
 * SAMPLE CALCULATOR — tính % chất lượng từ khối lượng mẫu (g) để đẩy sang "BB Chạy thử" và "Form lưu mẫu".
 *
 * Công thức (đơn vị g, kết quả %):
 *   aDef  = accept.defectG / accept.sampleG      (tỷ lệ lỗi còn sót trong thành phẩm)
 *   rGood = reject.goodG   / reject.sampleG      (tỷ lệ hạt tốt lẫn trong phế)
 *
 *   % Lỗi đầu vào            = feed.defectG / feed.sampleG × 100
 *                              (thiếu mẫu đầu vào → suy từ cân bằng khối lượng mẻ:
 *                               (acceptG·aDef + rejectG·(1 − rGood)) / (acceptG + rejectG) × 100)
 *   % Sạch thành phẩm        = (1 − aDef) × 100
 *   % Lẫn hạt tốt trong phế  = rGood × 100
 *   % Tỷ lệ thu hồi          = hạt tốt ở thành phẩm / tổng hạt tốt
 *                            = acceptG·(1 − aDef) / (acceptG·(1 − aDef) + rejectG·rGood) × 100
 *                              (cần khối lượng toàn mẻ batch.acceptG & batch.rejectG)
 *
 * [CẦN XÁC NHẬN] Định nghĩa "% Tỷ lệ thu hồi" theo quy chuẩn Hợp Phát — xem docs/DATA_REGISTER.md.
 */
import type {
  EFormFieldValue,
  SampleCalcOutcome,
  SampleInput,
  SampleResult,
  ValidationIssue,
} from "@/types/contracts";
import { formatNumberVi, round } from "./text";

export interface SampleCalcOptions {
  /** Số chữ số thập phân (mặc định 2) */
  decimals?: number;
  /**
   * Ngưỡng cảnh báo (điểm %) cho: sai lệch cân bằng khối lượng mẻ và chênh lệch
   * % lỗi đầu vào (mẫu) ↔ % lỗi suy từ cân bằng. Mặc định 2 — tham số app, chỉnh theo quy định công ty.
   */
  tolerancePct?: number;
}

function isPositive(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

function isNonNegative(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}

export function validateSampleInput(input: SampleInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const err = (field: string, message: string) => issues.push({ level: "error", field, message });

  if (input.feed) {
    if (!isPositive(input.feed.sampleG)) err("feed.sampleG", "Khối lượng mẫu đầu vào phải > 0 g.");
    if (!isNonNegative(input.feed.defectG)) err("feed.defectG", "Khối lượng hạt lỗi đầu vào phải ≥ 0 g.");
    else if (isPositive(input.feed.sampleG) && input.feed.defectG > input.feed.sampleG)
      err("feed.defectG", "Hạt lỗi đầu vào không được lớn hơn khối lượng mẫu.");
  }

  if (!isPositive(input.accept?.sampleG)) err("accept.sampleG", "Khối lượng mẫu thành phẩm phải > 0 g.");
  if (!isNonNegative(input.accept?.defectG)) err("accept.defectG", "Khối lượng hạt lỗi trong thành phẩm phải ≥ 0 g.");
  else if (isPositive(input.accept.sampleG) && input.accept.defectG > input.accept.sampleG)
    err("accept.defectG", "Hạt lỗi trong thành phẩm không được lớn hơn khối lượng mẫu.");

  if (!isPositive(input.reject?.sampleG)) err("reject.sampleG", "Khối lượng mẫu phế phải > 0 g.");
  if (!isNonNegative(input.reject?.goodG)) err("reject.goodG", "Khối lượng hạt tốt trong phế phải ≥ 0 g.");
  else if (isPositive(input.reject.sampleG) && input.reject.goodG > input.reject.sampleG)
    err("reject.goodG", "Hạt tốt trong phế không được lớn hơn khối lượng mẫu.");

  if (input.batch) {
    if (!isNonNegative(input.batch.acceptG)) err("batch.acceptG", "Khối lượng mẻ thành phẩm phải ≥ 0 g.");
    if (!isNonNegative(input.batch.rejectG)) err("batch.rejectG", "Khối lượng mẻ phế phải ≥ 0 g.");
    if (isNonNegative(input.batch.acceptG) && isNonNegative(input.batch.rejectG) && input.batch.acceptG + input.batch.rejectG <= 0)
      err("batch", "Tổng khối lượng mẻ (thành phẩm + phế) phải > 0 g.");
    if (input.batch.feedG !== undefined && !isPositive(input.batch.feedG))
      err("batch.feedG", "Khối lượng mẻ đầu vào phải > 0 g.");
  }
  return issues;
}

export function calculateSample(input: SampleInput, opts: SampleCalcOptions = {}): SampleCalcOutcome {
  const issues = validateSampleInput(input);
  if (issues.length > 0) return { ok: false, issues };

  const decimals = opts.decimals ?? 2;
  const tol = opts.tolerancePct ?? 2;
  const warnings: ValidationIssue[] = [];

  const aDef = input.accept.defectG / input.accept.sampleG;
  const rGood = input.reject.goodG / input.reject.sampleG;

  const feedPct = input.feed ? (input.feed.defectG / input.feed.sampleG) * 100 : null;

  let derivedPct: number | null = null;
  let recoveryPct: number | null = null;
  let massBalancePct: number | null = null;

  if (input.batch) {
    const { acceptG, rejectG, feedG } = input.batch;
    const total = acceptG + rejectG;
    derivedPct = ((acceptG * aDef + rejectG * (1 - rGood)) / total) * 100;

    const goodAccept = acceptG * (1 - aDef);
    const goodReject = rejectG * rGood;
    const goodTotal = goodAccept + goodReject;
    recoveryPct = goodTotal > 0 ? (goodAccept / goodTotal) * 100 : null;
    if (goodTotal <= 0) {
      warnings.push({ level: "warning", field: "tyLeThuHoiPct", message: "Không có hạt tốt trong mẻ — không tính được % thu hồi." });
    }

    if (feedG !== undefined) {
      massBalancePct = ((feedG - total) / feedG) * 100;
      if (Math.abs(massBalancePct) > tol) {
        warnings.push({
          level: "warning",
          field: "batch",
          message: `Cân bằng khối lượng lệch ${formatNumberVi(round(massBalancePct, decimals), decimals)} % (> ${tol} %): đầu vào ${feedG} g ≠ thành phẩm + phế ${total} g.`,
        });
      }
    }
  } else {
    warnings.push({
      level: "info",
      field: "tyLeThuHoiPct",
      message: "Chưa nhập khối lượng toàn mẻ (thành phẩm, phế) — chưa tính % Tỷ lệ thu hồi.",
    });
  }

  if (feedPct !== null && derivedPct !== null && Math.abs(feedPct - derivedPct) > tol) {
    warnings.push({
      level: "warning",
      field: "loiDauVaoPct",
      message: `% Lỗi đầu vào theo mẫu (${formatNumberVi(round(feedPct, decimals), decimals)} %) lệch so với suy từ cân bằng mẻ (${formatNumberVi(round(derivedPct, decimals), decimals)} %) quá ${tol} điểm — kiểm tra lại cách lấy mẫu.`,
    });
  }

  const loiDauVao = feedPct ?? derivedPct;
  const result: SampleResult = {
    loiDauVaoPct: loiDauVao === null ? null : round(loiDauVao, decimals),
    loiDauVaoSource: feedPct !== null ? "mau-dau-vao" : derivedPct !== null ? "can-bang-khoi-luong" : null,
    sachThanhPhamPct: round((1 - aDef) * 100, decimals),
    lanHatTotTrongPhePct: round(rGood * 100, decimals),
    tyLeThuHoiPct: recoveryPct === null ? null : round(recoveryPct, decimals),
    massBalanceErrorPct: massBalancePct === null ? null : round(massBalancePct, decimals),
    warnings,
  };
  if (loiDauVao === null) {
    warnings.push({
      level: "info",
      field: "loiDauVaoPct",
      message: "Chưa có mẫu đầu vào hoặc khối lượng mẻ — chưa tính % Lỗi đầu vào.",
    });
  }
  return { ok: true, result };
}

/** "12,34 %" hoặc "—" */
export function formatPct(value: number | null, decimals = 2): string {
  return value === null ? "—" : `${formatNumberVi(value, decimals)} %`;
}

function resultFields(result: SampleResult): Record<string, EFormFieldValue> {
  return {
    loiDauVaoPct: result.loiDauVaoPct,
    sachThanhPhamPct: result.sachThanhPhamPct,
    lanHatTotTrongPhePct: result.lanHatTotTrongPhePct,
    tyLeThuHoiPct: result.tyLeThuHoiPct,
  };
}

/** Giá trị field cho E-Form "bb-chay-thu" (id theo src/data/eforms.ts). */
export function toBBChayThuFields(input: SampleInput, result: SampleResult): Record<string, EFormFieldValue> {
  return {
    ...(input.product ? { sanPham: input.product } : {}),
    mauDauVaoG: input.feed?.sampleG ?? null,
    mauDauVaoLoiG: input.feed?.defectG ?? null,
    mauThanhPhamG: input.accept.sampleG,
    mauThanhPhamLoiG: input.accept.defectG,
    mauPheG: input.reject.sampleG,
    mauPheHatTotG: input.reject.goodG,
    meDauVaoG: input.batch?.feedG ?? null,
    meThanhPhamG: input.batch?.acceptG ?? null,
    mePheG: input.batch?.rejectG ?? null,
    ...resultFields(result),
  };
}

/** Giá trị field cho E-Form "form-luu-mau". `loaiMau` chọn mẫu được lưu để điền khối lượng. */
export function toFormLuuMauFields(
  input: SampleInput,
  result: SampleResult,
  meta: { loaiMau: "Đầu vào" | "Thành phẩm" | "Phế"; maMau?: string },
): Record<string, EFormFieldValue> {
  const khoiLuong =
    meta.loaiMau === "Đầu vào" ? (input.feed?.sampleG ?? null) : meta.loaiMau === "Thành phẩm" ? input.accept.sampleG : input.reject.sampleG;
  return {
    ...(meta.maMau ? { maMau: meta.maMau } : {}),
    ...(input.product ? { sanPham: input.product } : {}),
    loaiMau: meta.loaiMau,
    khoiLuongMauG: khoiLuong,
    ...resultFields(result),
  };
}
