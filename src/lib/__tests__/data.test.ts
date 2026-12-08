import { describe, expect, it } from "vitest";
import {
  BASE_LINKS,
  BASE_WORKFLOW_LINKS,
  BASE_WORKFLOW_PREFIX_SUGGESTION,
  COMPANY,
  DISCREPANCY_TAG,
  EFORM_DEFINITIONS,
  EFORM_TYPES,
  HMI_CODE_RANGE,
  HMI_PROFILES,
  INVERTER_FAULTS_INOVANCE,
  MACHINES,
  PENDING,
  findInverterFault,
  findMachine,
  getDipSwitchRule,
  getValveRuleForModel,
  inferHmiSystem,
  inferValveSeries,
  resolveBaseLinkUrl,
  extractInverterCodes,
} from "@/data";
import type { HmiControl } from "@/types/contracts";

describe("Công ty & Base.vn", () => {
  it("giữ nguyên thông tin công ty", () => {
    expect(COMPANY.taxCode).toBe("0314484873");
    expect(COMPANY.hotline).toBe("0832 093 093");
    expect(COMPANY.website).toBe("hopphattech.vn");
    expect(COMPANY.address).toBe("163 Nguyễn Thị Thập, Him Lam, P. Tân Hưng, TP.HCM");
  });

  it("có đủ 7 link Base.vn với slug nguyên văn", () => {
    expect(BASE_LINKS.map((l) => l.slug)).toEqual([
      "momayhp-996",
      "giaochaythunghiemthumaymoihp-818",
      "amkiemtramaybaoduongmayhp-886",
      "amkhacphucsucohp-940",
      "xuatlenhcotbdphp-6107",
      "hopphat.base.vn/me",
      "request.base.vn",
    ]);
    expect(BASE_WORKFLOW_LINKS).toHaveLength(5);
  });

  it("tiền tố gợi ý chỉ là gợi ý có cờ [CẦN XÁC NHẬN], không tự ghép vào link", () => {
    expect(BASE_WORKFLOW_PREFIX_SUGGESTION.flag.message.startsWith("[CẦN XÁC NHẬN]")).toBe(true);
    expect(resolveBaseLinkUrl(BASE_WORKFLOW_LINKS[0]!)).toBeNull();
    expect(resolveBaseLinkUrl(BASE_WORKFLOW_LINKS[0]!, BASE_WORKFLOW_PREFIX_SUGGESTION.value)).toBe(
      "https://workflow.base.vn/momayhp-996",
    );
    expect(resolveBaseLinkUrl(BASE_LINKS[6]!)).toBe("https://request.base.vn");
  });

  it("chỉ ghép URL workflow khi người dùng cài tiền tố", () => {
    const moMay = BASE_LINKS[0]!;
    expect(resolveBaseLinkUrl(moMay)).toBeNull();
    expect(resolveBaseLinkUrl(moMay, "https://example.test/w/")).toBe("https://example.test/w/momayhp-996");
    expect(resolveBaseLinkUrl(BASE_LINKS[5]!)).toBe("https://hopphat.base.vn/me");
  });
});

describe("Danh mục máy", () => {
  it("mã máy không trùng", () => {
    const codes = MACHINES.map((m) => m.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("đủ RC1–RC12 và các nhóm máy", () => {
    for (let i = 1; i <= 12; i++) expect(findMachine(`RC${i}`)?.family).toBe("mang-truot");
    for (const c of ["P-LQL5", "P-LQS4", "LQ4", "LMS4"]) expect(findMachine(c)?.family).toBe("bang-tai-nhan-trang");
    for (const c of ["LM1", "LM2", "LM4"]) expect(findMachine(c)?.family).toBe("nhan-song");
    for (const c of ["FX4805-BS", "X4808-BS", "FX4850-BS", "KIX640 Pro"]) expect(findMachine(c)?.family).toBe("x-ray");
    for (const c of ["LZB-120-M3", "LZB-150-M3/S", "CS-AP3/S"]) expect(findMachine(c)?.family).toBe("can-chan-khong");
    expect(findMachine("ACOMP")?.family).toBe("may-nen-khi");
  });

  it("NY3: 3 máng, 192 van, 2,2 kW, 20 HP (cần xác nhận)", () => {
    const ny3 = findMachine("ny3")!;
    const spec = (k: string) => ny3.specs.find((s) => s.key === k)?.value;
    expect(ny3.hmiSystem).toBe("linux");
    expect(spec("so-mang")).toBe(3);
    expect(spec("so-van")).toBe(192);
    expect(spec("cong-suat")).toBe(2.2);
    expect(spec("hp-20")).toBe(20);
    expect(ny3.flags.some((f) => f.kind === "VERIFY")).toBe(true);
  });

  it("gắn cờ [DISCREPANCY] đúng 2 mục mâu thuẫn và không tự chọn giá trị", () => {
    const kix = findMachine("KIX640 Pro")!;
    const lzb = findMachine("LZB-120-M3")!;
    expect(kix.flags[0]?.message).toBe(`${DISCREPANCY_TAG} 128 vs 64 súng`);
    expect(lzb.flags[0]?.message).toBe(`${DISCREPANCY_TAG} 70–120 vs 80–120 túi/h`);
    for (const m of [kix, lzb]) {
      expect(m.status).toBe("discrepancy");
      expect(m.specs[0]?.value).toBeNull();
    }
    const flagged = MACHINES.filter((m) => m.flags.some((f) => f.kind === "DISCREPANCY")).map((m) => m.code);
    expect(flagged.sort()).toEqual(["KIX640 Pro", "LZB-120-M3"]);
  });

  it("máy chưa có thông số ghi đúng chuỗi PENDING", () => {
    for (const m of MACHINES) {
      if (m.specs.length === 0) expect(m.note).toContain(PENDING);
      for (const s of m.specs) {
        if (s.status === "pending") expect(s.note).toContain(PENDING);
        if (s.status === "discrepancy") expect(s.alternatives?.length).toBeGreaterThan(1);
      }
      for (const f of m.flags) {
        if (f.kind === "DISCREPANCY") expect(f.message.startsWith(DISCREPANCY_TAG)).toBe(true);
        if (f.kind === "PENDING") expect(f.message).toContain(PENDING);
      }
    }
  });

  it("suy hệ HMI & dòng van", () => {
    expect(inferHmiSystem("RC6")).toBe("windows");
    expect(inferHmiSystem(HMI_CODE_RANGE.from)).toBe("windows");
    expect(inferHmiSystem(HMI_CODE_RANGE.to)).toBe("windows");
    expect(inferHmiSystem("NY3")).toBe("linux");
    expect(inferHmiSystem("LM2")).toBeNull();
    expect(inferValveSeries("BS300DY-FX")).toBe("LD");
    expect(inferValveSeries("BF1200CJ-2FX")).toBe("LD");
    expect(inferValveSeries("RC12")).toBe("LT");
    expect(inferValveSeries("NY3")).toBeNull();
    expect(getValveRuleForModel("RC3")?.series).toBe("LT");
  });
});

describe("HMI profiles", () => {
  const labels = (list: HmiControl[]): string[] => list.flatMap((c) => [c.label, ...labels(c.children ?? [])]);

  it("Windows giữ đúng tên nút", () => {
    const l = labels(HMI_PROFILES.windows.controls);
    for (const name of ["Cài đặt thông số", "Chế độ bắn", "Kích cỡ", "C.kim", "Độ trễ mới", "Mở mới", "Giữ mới", "Phân tích thông minh", "Cđ bộ nhớ", "Sóng nền", "Canh biên", "Htrợ từ xa"]) {
      expect(l).toContain(name);
    }
    expect(HMI_PROFILES.windows.memory).toEqual({ kind: "slots", label: "Cđ bộ nhớ", count: 40 });
  });

  it("Linux giữ đúng tên menu", () => {
    const l = labels(HMI_PROFILES.linux.controls);
    for (const name of ["Vận hành/Tắt", "Độ nhạy", "Chính trước/sau", "Kích thước", "Điểm", "Cắt cạnh", "Tốc độ", "Thổi bụi", "Chu kỳ thổi", "Thời gian cách", "1 lần", "Lau Eject On", "Thổi thủ công", "Súng hơi", "Kiểm tra van khí đơn", "Kiểm tra nhanh", "Thời gian trễ", "TG thổi", "Nặng", "Lây nhiễm", "Màu / Chọn hình", "Cấu hình", "i", "Trạng thái", "TT phiên bản", "Cài cảnh báo", "ĐK từ xa"]) {
      expect(l).toContain(name);
    }
    expect(HMI_PROFILES.linux.remote).toMatchObject({ defaultIp: "192.168.1.100", defaultPassword: "0000" });
    expect(HMI_PROFILES.linux.memory).toMatchObject({ kind: "named-list", addLabel: "Add Model" });
  });

  it("control pending không có range/default bịa", () => {
    const all = (list: HmiControl[]): HmiControl[] => list.flatMap((c) => [c, ...all(c.children ?? [])]);
    for (const p of Object.values(HMI_PROFILES)) {
      for (const c of all(p.controls)) {
        if (c.status === "pending") {
          expect(c.range).toBeUndefined();
          expect(c.default).toBeUndefined();
          expect(c.note).toContain(PENDING);
        }
      }
    }
  });
});

describe("Chẩn đoán", () => {
  it("đủ Err02–Err14", () => {
    expect(INVERTER_FAULTS_INOVANCE.map((f) => f.code)).toEqual(
      Array.from({ length: 13 }, (_, i) => `Err${String(i + 2).padStart(2, "0")}`),
    );
    expect(findInverterFault("err 4")?.code).toBe("Err04");
    expect(findInverterFault("ERR14")?.name).toBe("Quá nhiệt mô-đun");
    expect(findInverterFault("Err15")).toBeNull();
    expect(extractInverterCodes("Biến tần báo Err5 rồi ERR-12")).toEqual(["Err05", "Err12"]);
  });

  it("DIP #8 = ON cho camera mặt sau TDB64-02A", () => {
    expect(getDipSwitchRule("tdb64-02a", "camera-mat-sau")).toMatchObject({ switchNo: 8, position: "ON" });
    expect(getDipSwitchRule("TDB64-02A", "camera-mat-truoc")).toBeNull();
  });
});

describe("E-Forms", () => {
  it("đủ 7 loại, field id không trùng trong từng form", () => {
    expect(EFORM_TYPES).toHaveLength(7);
    for (const t of EFORM_TYPES) {
      const ids = EFORM_DEFINITIONS[t].fields.map((f) => f.id);
      expect(new Set(ids).size, t).toBe(ids.length);
    }
  });
});
