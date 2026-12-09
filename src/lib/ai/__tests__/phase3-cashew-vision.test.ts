import { describe, expect, it } from "vitest";
import {
  AFI_PASS_MAX,
  analyzeCashewTrayPixels,
  diagnoseHmiAndInverterText,
} from "@/lib/ai/phase3-cashew-vision";

function buildSyntheticTray(counts: {
  blueBg?: number;
  whiteBg?: number;
  whiteKernel?: number;
  yellowKernel?: number;
  brownKernel?: number;
  darkKernel?: number;
  unknownPixels?: number;
  transparentPixels?: number;
}): { rgba: Uint8ClampedArray; width: number; height: number } {
  const blueBg = counts.blueBg ?? 0;
  const whiteBg = counts.whiteBg ?? 0;
  const whiteKernel = counts.whiteKernel ?? 0;
  const yellowKernel = counts.yellowKernel ?? 0;
  const brownKernel = counts.brownKernel ?? 0;
  const darkKernel = counts.darkKernel ?? 0;
  const unknownPixels = counts.unknownPixels ?? 0;
  const transparentPixels = counts.transparentPixels ?? 0;

  const total =
    blueBg +
    whiteBg +
    whiteKernel +
    yellowKernel +
    brownKernel +
    darkKernel +
    unknownPixels +
    transparentPixels;
  const rgba = new Uint8ClampedArray(total * 4);
  let idx = 0;

  const push = (r: number, g: number, b: number, n: number, a = 255) => {
    for (let i = 0; i < n; i++) {
      rgba[idx++] = r;
      rgba[idx++] = g;
      rgba[idx++] = b;
      rgba[idx++] = a;
    }
  };

  push(20, 90, 210, blueBg); // Nền xanh lam
  push(250, 250, 250, whiteBg); // Nền trắng tinh
  push(240, 232, 210, whiteKernel); // Nhân trắng kem W
  push(235, 195, 70, yellowKernel); // Hạt vàng/sém
  push(150, 80, 40, brownKernel); // Hạt nâu / nám / vỏ lụa
  push(40, 32, 28, darkKernel); // Hạt đen/sâu
  push(50, 220, 70, unknownPixels); // Pixel lạ (xanh lá rực)
  push(40, 32, 28, transparentPixels, 60); // Pixel trong suốt (alpha < 128)

  return { rgba, width: total, height: 1 };
}

describe("phase3-cashew-vision", () => {
  // === 3 TEST HIỆN CÓ (GIỮ NGUYÊN) ===
  it("tách nền xanh lam và tính chính xác tỷ lệ đạt chuẩn AFI (<= 5% lỗi)", () => {
    const { rgba, width, height } = buildSyntheticTray({
      blueBg: 500,
      whiteKernel: 96,
      yellowKernel: 2,
      darkKernel: 2,
    });

    const metrics = analyzeCashewTrayPixels(rgba, width, height, "blue");
    expect(metrics.status).toBe("ok");
    expect(metrics.totalKernelPixels).toBe(100);
    expect(metrics.whiteOkPercent).toBe(96);
    expect(metrics.totalDefectPercent).toBe(4);
    expect(metrics.unknownPercent).toBe(0);
    expect(metrics.afiAssessment).toBe("dat_xuat_khau");
  });

  it("cảnh báo lỗi cao khi mẫu điều có trên 8% hạt vàng/đen", () => {
    const { rgba, width, height } = buildSyntheticTray({
      blueBg: 200,
      whiteKernel: 85,
      yellowKernel: 10,
      darkKernel: 5,
    });

    const metrics = analyzeCashewTrayPixels(rgba, width, height, "blue");
    expect(metrics.status).toBe("ok");
    expect(metrics.totalDefectPercent).toBe(15);
    expect(metrics.afiAssessment).toBe("loi_cao");
  });

  it("chẩn đoán đúng lỗi biến tần Inovance Err04 và lệch biên Pixel", () => {
    const result = diagnoseHmiAndInverterText(
      "Biến tần báo Err04, Sóng đỏ: 210, Điểm đầu: 18, Điểm cuối: 990, 1250 Giờ hđ"
    );

    expect(result.inovanceFault?.code).toBe("Err04");
    expect(result.redWave).toBe(210);
    expect(result.operatingHours).toBe(1250);
    expect(result.warnings.length).toBeGreaterThanOrEqual(3);
  });

  // === BỔ SUNG TEST CASE BẢO VỆ P0, P1, P2 & IDEA.2 ===
  it("1. phân loại đúng hạt nâu (150, 80, 40) vào blemishLinen", () => {
    const { rgba, width, height } = buildSyntheticTray({
      blueBg: 400,
      whiteKernel: 90,
      brownKernel: 10,
    });

    const metrics = analyzeCashewTrayPixels(rgba, width, height, "blue");
    expect(metrics.blemishLinenPercent).toBe(10);
    expect(metrics.whiteOkPercent).toBe(90);
    expect(metrics.totalDefectPercent).toBe(10);
  });

  it("2. kiểm tra chính xác biên AFI: 95/5 -> đạt; 94.9/5.1 -> tinh chỉnh; 91.9/8.1 -> lỗi cao", () => {
    expect(AFI_PASS_MAX).toBe(5);

    const passEdge = buildSyntheticTray({
      blueBg: 2000,
      whiteKernel: 950,
      yellowKernel: 50,
    });
    const mPass = analyzeCashewTrayPixels(
      passEdge.rgba,
      passEdge.width,
      passEdge.height,
      "blue"
    );
    expect(mPass.totalDefectPercent).toBe(5);
    expect(mPass.afiAssessment).toBe("dat_xuat_khau");
    expect(mPass.summaryLine).toContain("Dưới hoặc bằng 5%");

    const adjustEdge = buildSyntheticTray({
      blueBg: 2000,
      whiteKernel: 949,
      yellowKernel: 51,
    });
    const mAdjust = analyzeCashewTrayPixels(
      adjustEdge.rgba,
      adjustEdge.width,
      adjustEdge.height,
      "blue"
    );
    expect(mAdjust.totalDefectPercent).toBe(5.1);
    expect(mAdjust.afiAssessment).toBe("can_tinh_chinh");
    expect(mAdjust.summaryLine).toContain("Trong khoảng 5–8%");

    const highEdge = buildSyntheticTray({
      blueBg: 2000,
      whiteKernel: 919,
      yellowKernel: 81,
    });
    const mHigh = analyzeCashewTrayPixels(
      highEdge.rgba,
      highEdge.width,
      highEdge.height,
      "blue"
    );
    expect(mHigh.totalDefectPercent).toBe(8.1);
    expect(mHigh.afiAssessment).toBe("loi_cao");
    expect(mHigh.summaryLine).toContain("Trên 8%");
  });

  it('3. background "white": giữ lại hạt trắng ngà (240,232,210) và bỏ nền trắng tinh (250,250,250)', () => {
    const { rgba, width, height } = buildSyntheticTray({
      whiteBg: 400,
      whiteKernel: 100,
    });

    const metrics = analyzeCashewTrayPixels(rgba, width, height, "white");
    expect(metrics.status).toBe("ok");
    expect(metrics.totalKernelPixels).toBe(100);
    expect(metrics.whiteOkPercent).toBe(100);
    expect(metrics.totalDefectPercent).toBe(0);
  });

  it("4. P0.2: khay trống (coverage = 0) -> status empty_tray, không đánh giá loi_cao", () => {
    const { rgba, width, height } = buildSyntheticTray({
      blueBg: 500,
    });

    const metrics = analyzeCashewTrayPixels(rgba, width, height, "blue");
    expect(metrics.status).toBe("empty_tray");
    expect(metrics.coveragePercent).toBe(0);
    expect(metrics.totalDefectPercent).toBe(0);
    expect(metrics.afiAssessment).toBe("dat_xuat_khau");
    expect(metrics.summaryLine).toBe(
      "Khay trống hoặc chưa đặt hạt — không đánh giá AFI"
    );
  });

  it("5. P0.2: khay quá đầy (coverage > 95%) -> status too_full và có cảnh báo chồng hạt", () => {
    const { rgba, width, height } = buildSyntheticTray({
      blueBg: 2,
      whiteKernel: 96,
      yellowKernel: 2,
    });

    const metrics = analyzeCashewTrayPixels(rgba, width, height, "blue");
    expect(metrics.status).toBe("too_full");
    expect(metrics.coveragePercent).toBeGreaterThan(95);
    expect(metrics.summaryLine).toContain(
      "Khay có thể bị chồng hạt — kết quả phân loại có thể sai"
    );
  });

  it("6. bỏ qua pixel có alpha < 128 và P0.1 đưa pixel lạ vào unknownPercent", () => {
    const { rgba, width, height } = buildSyntheticTray({
      blueBg: 400,
      whiteKernel: 78,
      yellowKernel: 2,
      unknownPixels: 20,
      transparentPixels: 50,
    });

    const metrics = analyzeCashewTrayPixels(rgba, width, height, "blue");
    expect(metrics.totalKernelPixels).toBe(100);
    expect(metrics.darkDefectPercent).toBe(0);
    expect(metrics.blemishLinenPercent).toBe(0);
    expect(metrics.unknownPercent).toBe(20);
    expect(metrics.totalDefectPercent).toBe(2);
    expect(metrics.summaryLine).toContain("Không xác định: 20%");
    expect(metrics.summaryLine).toContain("Cảnh báo:");
    expect(metrics.hsvHistogram.hBuckets).toHaveLength(16);
    expect(
      metrics.hsvHistogram.hBuckets.reduce((acc, n) => acc + n, 0)
    ).toBe(100);
  });

  it("P2.2: ném lỗi tiếng Việt khi rgba.length nhỏ hơn width * height * 4", () => {
    const shortBuffer = new Uint8ClampedArray(12);
    expect(() => analyzeCashewTrayPixels(shortBuffer, 10, 10, "blue")).toThrow(
      /RGBA buffer không khớp: cần 400 bytes, nhận 12/
    );
  });

  it("7 & 8. redWave = 128 và biên chuẩn 30/994 (tổng 1024) không sinh warning; hỗ trợ không dấu & NFD", () => {
    const okResult = diagnoseHmiAndInverterText(
      "Song do: 128, Diem dau: 30, Diem cuoi: 994, 850 gio hd"
    );
    expect(okResult.redWave).toBe(128);
    expect(okResult.pixelStart).toBe(30);
    expect(okResult.pixelEnd).toBe(994);
    expect(okResult.operatingHours).toBe(850);
    expect(okResult.warnings).toHaveLength(0);

    const highWave = diagnoseHmiAndInverterText("Sóng đỏ: 210".normalize("NFD"));
    expect(highWave.redWave).toBe(210);
    expect(highWave.warnings.length).toBeGreaterThanOrEqual(1);
  });

  it("9. P1.7 & P1.8: chuẩn hóa ERR002/err 2 và cảnh báo khi gặp mã chưa có trong CSDL (Err99, ERR2A)", () => {
    expect(diagnoseHmiAndInverterText("Báo ERR002").inovanceFault?.code).toBe(
      "Err02"
    );
    expect(diagnoseHmiAndInverterText("Báo err 2").inovanceFault?.code).toBe(
      "Err02"
    );

    const err99 = diagnoseHmiAndInverterText("Biến tần báo Err99");
    expect(err99.inovanceFault).toBeUndefined();
    expect(err99.warnings).toContain(
      "Mã lỗi Inovance Err99 chưa có trong CSDL — kiểm tra tài liệu hoặc liên hệ kỹ sư"
    );

    const err2A = diagnoseHmiAndInverterText("Biến tần báo ERR2A");
    expect(err2A.inovanceFault).toBeUndefined();
    expect(err2A.warnings).toContain(
      "Mã lỗi Inovance Err02A chưa có trong CSDL — kiểm tra tài liệu hoặc liên hệ kỹ sư"
    );
  });
});
