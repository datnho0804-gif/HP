import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import machinesSeed from "@/data/machines.json";
import { assetPath } from "@/lib/asset-path";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");

describe("Machine Catalog Photos & Official Technical Specs", () => {
  it("đủ 23 model chủ lực và mỗi model đều có ảnh thật .webp tồn tại trong public/images/machines/", () => {
    expect(machinesSeed.cashewCatalog.length).toBeGreaterThanOrEqual(23);

    for (const machine of machinesSeed.cashewCatalog) {
      expect(machine.image, `Model ${machine.code} thiếu trường image`).toMatch(/^\/images\/machines\/.+\.webp$/);
      const diskPath = path.join(PUBLIC_DIR, machine.image.replace(/^\//, ""));
      expect(fs.existsSync(diskPath), `Không tìm thấy file ảnh ${diskPath} cho ${machine.code}`).toBe(true);
      expect(fs.statSync(diskPath).size, `Ảnh ${machine.code} bị rỗng`).toBeGreaterThan(2_000);
      expect(machine.displayName.length).toBeGreaterThan(5);
      expect(machine.features.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("logo chính thức Hợp Phát và ảnh PA10-GV (Nhựa tái sinh) đều tồn tại", () => {
    const logoPath = path.join(PUBLIC_DIR, "images/hopphat-logo.png");
    expect(fs.existsSync(logoPath)).toBe(true);
    expect(fs.statSync(logoPath).size).toBeGreaterThan(2_000);

    const plastic = machinesSeed.expandableIndustries.find((i) => i.id === "nhua");
    expect(plastic?.featuredModel?.code).toBe("PA10-GV");
    const pa10Img = path.join(PUBLIC_DIR, (plastic?.featuredModel?.image ?? "").replace(/^\//, ""));
    expect(fs.existsSync(pa10Img)).toBe(true);
  });

  it("giữ nguyên cảnh báo [DISCREPANCY] / [CẦN XÁC NHẬN] và thông số chuẩn đã kiểm chứng từ hopphattech.vn", () => {
    const byCode = new Map(machinesSeed.cashewCatalog.map((m) => [m.code, m]));

    expect(byCode.get("P-LQL5")?.dimensionsMm).toContain("6.357");
    expect(byCode.get("P-LQL5")?.weight).toBe("2.550 kg");
    expect(byCode.get("P-LQL5")?.valves).toContain("640");

    expect(byCode.get("CS-AP3/S")?.capacity).toBe("140–160 túi/h");
    expect(byCode.get("CS-AP3/S")?.dimensionsMm).toContain("2.950");

    expect(byCode.get("KIX640 Pro")?.discrepancy).toContain("[DISCREPANCY]");
    expect(byCode.get("LZB-120-M3")?.discrepancy).toContain("[DISCREPANCY]");
    expect(byCode.get("NY3")?.discrepancy).toContain("[CẦN XÁC NHẬN]");
    expect(byCode.get("X4808-BS")?.discrepancy).toContain("[CẦN XÁC NHẬN]");
  });

  it("assetPath chuẩn hoá đường dẫn đúng cho Web, Capacitor và GitHub Pages", () => {
    const prev = process.env.NEXT_PUBLIC_BASE_PATH;
    try {
      process.env.NEXT_PUBLIC_BASE_PATH = "";
      expect(assetPath("/images/machines/lq4.webp")).toBe("/images/machines/lq4.webp");
      expect(assetPath("images/machines/lq4.webp")).toBe("/images/machines/lq4.webp");

      process.env.NEXT_PUBLIC_BASE_PATH = "/HP";
      expect(assetPath("/images/machines/lq4.webp")).toBe("/HP/images/machines/lq4.webp");
      expect(assetPath("https://hopphattech.vn/a.png")).toBe("https://hopphattech.vn/a.png");
    } finally {
      if (prev === undefined) delete process.env.NEXT_PUBLIC_BASE_PATH;
      else process.env.NEXT_PUBLIC_BASE_PATH = prev;
    }
  });
});
