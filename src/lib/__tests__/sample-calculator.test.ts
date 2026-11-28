import { describe, expect, it } from "vitest";
import { calculateSample, formatPct, toBBChayThuFields, toFormLuuMauFields } from "@/lib/sample-calculator";
import type { SampleInput } from "@/types/contracts";

const base: SampleInput = {
  feed: { sampleG: 1000, defectG: 100 },
  accept: { sampleG: 500, defectG: 5 },
  reject: { sampleG: 200, goodG: 40 },
  batch: { feedG: 10000, acceptG: 9000, rejectG: 1000 },
  product: "Hạt điều W320",
};

describe("calculateSample", () => {
  it("tính đủ 4 chỉ số", () => {
    const out = calculateSample(base);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const r = out.result;
    expect(r.loiDauVaoPct).toBe(10);
    expect(r.loiDauVaoSource).toBe("mau-dau-vao");
    expect(r.sachThanhPhamPct).toBe(99);
    expect(r.lanHatTotTrongPhePct).toBe(20);
    // tốt ở TP = 9000·0,99 = 8910; tốt ở phế = 1000·0,2 = 200 ⇒ 8910/9110
    expect(r.tyLeThuHoiPct).toBe(97.8);
    expect(r.massBalanceErrorPct).toBe(0);
    // lỗi suy từ cân bằng = (9000·0,01 + 1000·0,8)/10000 = 8,9 % ⇒ lệch 1,1 điểm < 2 ⇒ không cảnh báo
    expect(r.warnings).toEqual([]);
  });

  it("thiếu mẫu đầu vào → suy % lỗi từ cân bằng mẻ", () => {
    const out = calculateSample({ ...base, feed: undefined });
    expect(out.ok && out.result.loiDauVaoPct).toBe(8.9);
    expect(out.ok && out.result.loiDauVaoSource).toBe("can-bang-khoi-luong");
  });

  it("thiếu khối lượng mẻ → không tính thu hồi, có ghi chú", () => {
    const out = calculateSample({ ...base, batch: undefined });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.result.tyLeThuHoiPct).toBeNull();
    expect(out.result.warnings.some((w) => w.field === "tyLeThuHoiPct")).toBe(true);
  });

  it("cảnh báo lệch cân bằng khối lượng & lệch % lỗi", () => {
    const out = calculateSample({ ...base, feed: { sampleG: 1000, defectG: 200 }, batch: { feedG: 10500, acceptG: 9000, rejectG: 1000 } });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.result.massBalanceErrorPct).toBe(4.76);
    expect(out.result.warnings.map((w) => w.field).sort()).toEqual(["batch", "loiDauVaoPct"]);
  });

  it("chặn dữ liệu vô lý", () => {
    const out = calculateSample({ accept: { sampleG: 0, defectG: 1 }, reject: { sampleG: 100, goodG: 150 } });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.issues.map((i) => i.field).sort()).toEqual(["accept.sampleG", "reject.goodG"]);
  });

  it("đẩy sang BB Chạy thử & Form lưu mẫu", () => {
    const out = calculateSample(base);
    if (!out.ok) throw new Error("expected ok");
    const bb = toBBChayThuFields(base, out.result);
    expect(bb).toMatchObject({ sanPham: "Hạt điều W320", mauThanhPhamG: 500, mePheG: 1000, tyLeThuHoiPct: 97.8 });
    const lm = toFormLuuMauFields(base, out.result, { loaiMau: "Phế", maMau: "M-01" });
    expect(lm).toMatchObject({ maMau: "M-01", loaiMau: "Phế", khoiLuongMauG: 200, lanHatTotTrongPhePct: 20 });
  });

  it("định dạng vi-VN", () => {
    expect(formatPct(97.8)).toMatch(/^97,80\s%$/);
    expect(formatPct(null)).toBe("—");
  });
});
