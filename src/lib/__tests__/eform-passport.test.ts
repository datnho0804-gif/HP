import { describe, expect, it } from "vitest";
import { EFORM_DEFINITIONS } from "@/data";
import {
  buildEFormText,
  createEFormRecord,
  eformSummary,
  formatFieldValue,
  prefillEFormValues,
  todayIsoDate,
  validateEForm,
} from "@/lib/eform-engine";
import { fitWithin } from "@/lib/image";
import { addPassportEvent, createPassport, passportSummary, validatePassport } from "@/lib/passport";
import { splitPastedFrames } from "@/lib/qr-scan";

describe("passport", () => {
  it("tự suy nhóm & hệ HMI, sự kiện mới nhất lên đầu", () => {
    const p = createPassport({ modelCode: " NY3 ", serial: "SN-1", customerName: "KH A" });
    expect(p).toMatchObject({ modelCode: "NY3", family: "mang-truot", hmiSystem: "linux", events: [] });
    const p2 = addPassportEvent(addPassportEvent(p, { kind: "lap-dat", summary: "Lắp", at: "2026-11-01T00:00:00.000Z" }), {
      kind: "su-co",
      summary: "Err04",
      at: "2026-11-20T00:00:00.000Z",
    });
    expect(p2.events.map((e) => e.kind)).toEqual(["su-co", "lap-dat"]);
    expect(passportSummary(p2)).toContain("Sự cố: Err04");
    expect(createPassport({ modelCode: "BS300DY-FX", serial: "", customerName: "B" }).hmiSystem).toBe("windows");
  });

  it("kiểm trường bắt buộc", () => {
    const issues = validatePassport({ modelCode: "", customerName: "" });
    expect(issues.filter((i) => i.level === "error").map((i) => i.field)).toEqual(["modelCode", "customerName"]);
    expect(validatePassport({ modelCode: "ZZZ", customerName: "A", serial: "1" })[0]?.level).toBe("info");
  });
});

describe("eform-engine", () => {
  const passport = createPassport({ modelCode: "RC6", serial: "SN-9", customerName: "Nhà máy B", customerAddress: "Bình Phước" });

  it("điền sẵn từ passport, chỉ field có trong form", () => {
    const v = prefillEFormValues(EFORM_DEFINITIONS["bb-chay-thu"], { passport, technicianName: "KTV A", date: "2026-11-28" });
    expect(v).toEqual({ ngay: "2026-11-28", kyThuatVien: "KTV A", khachHang: "Nhà máy B", diaChi: "Bình Phước", modelMay: "RC6", soSerial: "SN-9", heHmi: "windows" });
    expect(todayIsoDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("kiểm bắt buộc / kiểu / lựa chọn", () => {
    const def = EFORM_DEFINITIONS["phieu-khac-phuc-su-co"];
    const issues = validateEForm(def, { ngay: "2026-11-28", ketQua: "Lạ" });
    const errs = issues.filter((i) => i.level === "error").map((i) => i.field);
    expect(errs).toEqual(expect.arrayContaining(["kyThuatVien", "khachHang", "modelMay", "hienTuong", "bienPhap", "ketQua"]));
    expect(validateEForm(EFORM_DEFINITIONS["bb-chay-thu"], { tyLeThuHoiPct: 120 }).some((i) => i.level === "warning")).toBe(true);
  });

  it("xuất văn bản Base.vn, bỏ field trống", () => {
    const r = createEFormRecord("bb-chay-thu", {
      values: { ...prefillEFormValues(EFORM_DEFINITIONS["bb-chay-thu"], { passport, technicianName: "KTV A", date: "2026-11-28" }), sanPham: "Điều W320", tyLeThuHoiPct: 97.8, ketLuan: "Đạt" },
    });
    const text = buildEFormText(r);
    expect(text).toContain("BIÊN BẢN CHẠY THỬ — Công ty TNHH Thiết bị Công nghệ Hợp Phát");
    expect(text).toContain("giaochaythunghiemthumaymoihp-818");
    expect(text).toContain("Ngày: 28/11/2026");
    expect(text).toContain("Hệ HMI: HMI Windows");
    expect(text).toMatch(/% Tỷ lệ thu hồi: 97,80\s%/);
    expect(text).not.toContain("Năng suất chạy thử");
    expect(eformSummary(r)).toBe("Nhà máy B · RC6");
  });

  it("định dạng checkbox & rỗng", () => {
    const f = EFORM_DEFINITIONS["bb-giao-nghiem-thu"].fields.find((x) => x.id === "daHuongDanVanHanh")!;
    expect(formatFieldValue(f, true)).toBe("Có");
    expect(formatFieldValue(f, null)).toBe("Không");
    expect(formatFieldValue({ id: "x", label: "X", type: "text" }, "")).toBe("—");
  });
});

describe("tiện ích client", () => {
  it("fitWithin giữ tỉ lệ, không phóng to", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it("tách khung QR dán tay", () => {
    expect(splitPastedFrames("HPQR1|A|1/2|x\n rác \nHPQR1|A|2/2|y")).toEqual(["HPQR1|A|1/2|x", "HPQR1|A|2/2|y"]);
  });

  it("chuẩn hoá tên kỹ sư mặc định thành Ks. Nguyễn Thành Đạt", async () => {
    const { DEFAULT_TECHNICIAN_NAME, resolveTechnicianName } = await import("@/lib/db");
    expect(DEFAULT_TECHNICIAN_NAME).toBe("Ks. Nguyễn Thành Đạt");
    expect(resolveTechnicianName("")).toBe("Ks. Nguyễn Thành Đạt");
    expect(resolveTechnicianName("KS. Trần Minh Hợp Phát")).toBe("Ks. Nguyễn Thành Đạt");
    expect(resolveTechnicianName("Kỹ sư Hợp Phát")).toBe("Ks. Nguyễn Thành Đạt");
    expect(resolveTechnicianName("Ks. Lê Hoàng Minh")).toBe("Ks. Lê Hoàng Minh");
  });
});
