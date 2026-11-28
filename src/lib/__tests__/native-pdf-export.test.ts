import { afterEach, describe, expect, it, vi } from "vitest";

const { isNativeMock, checkPermMock, requestPermMock, writeFileMock, shareMock } = vi.hoisted(() => ({
  isNativeMock: vi.fn<() => boolean>(),
  checkPermMock: vi.fn(),
  requestPermMock: vi.fn(),
  writeFileMock: vi.fn(),
  shareMock: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: isNativeMock,
  },
}));

vi.mock("@capacitor/filesystem", () => ({
  Directory: {
    Documents: "DOCUMENTS",
  },
  Filesystem: {
    checkPermissions: checkPermMock,
    requestPermissions: requestPermMock,
    writeFile: writeFileMock,
  },
}));

vi.mock("@capacitor/share", () => ({
  Share: {
    share: shareMock,
  },
}));

import {
  blobToPureBase64,
  buildHopphatPdfRelativePath,
  exportPdfFile,
  sanitizeMachineCodeForFile,
} from "../native-pdf-export";

describe("Capacitor Android Native PDF Export (Filesystem + Share)", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("tạo đúng đường dẫn HopPhatTechOps/<ma_may>_<ngay_gio>.pdf và chuẩn hoá ký tự đặc biệt", () => {
    const fixedDate = new Date(2026, 10, 28, 21, 5, 9);
    const out = buildHopphatPdfRelativePath("KIX640 Pro", fixedDate);
    expect(out.fileName).toBe("KIX640-Pro_20261128_210509.pdf");
    expect(out.relativePath).toBe("HopPhatTechOps/KIX640-Pro_20261128_210509.pdf");
    expect(out.displayPath).toBe("Documents/HopPhatTechOps/KIX640-Pro_20261128_210509.pdf");
    expect(sanitizeMachineCodeForFile("  ")).toBe("MAY");
    expect(sanitizeMachineCodeForFile("Điều LQ4 / 2026")).toBe("Dieu-LQ4-2026");
  });

  it("chuyển PDF Blob sang chuỗi base64 thuần không kèm tiền tố data:", async () => {
    const pdfBytes = new Blob(["%PDF-1.4\n%HopPhat"], { type: "application/pdf" });
    const b64 = await blobToPureBase64(pdfBytes);
    expect(b64).not.toContain("data:");
    expect(atob(b64)).toBe("%PDF-1.4\n%HopPhat");
  });

  it("trên Android APK (native): ghi base64 vào Directory.Documents, gọi onSaved Toast trước rồi tự mở Share Sheet", async () => {
    isNativeMock.mockReturnValue(true);
    checkPermMock.mockResolvedValue({ publicStorage: "granted" });
    writeFileMock.mockResolvedValue({
      uri: "file:///storage/emulated/0/Documents/HopPhatTechOps/LQ4_20261128_210509.pdf",
    });

    const callOrder: string[] = [];
    shareMock.mockImplementation(async () => {
      callOrder.push("share");
      return { activityType: "com.zing.zalo" };
    });

    const onSaved = vi.fn(() => {
      callOrder.push("toast");
    });

    const blob = new Blob(["%PDF-1.4\nTEST"], { type: "application/pdf" });
    const fixedDate = new Date(2026, 10, 28, 21, 5, 9);
    const res = await exportPdfFile(blob, {
      modelCode: "LQ4",
      title: "Biên bản Nghiệm thu",
      subtitle: "Xưởng Điều Bình Phước",
      now: fixedDate,
      onSaved,
    });

    // Kiểm tra writeFile gọi đúng Directory.Documents & đường dẫn HopPhatTechOps/<ma_may>_<ngay_gio>.pdf
    expect(writeFileMock).toHaveBeenCalledTimes(1);
    const writeArgs = writeFileMock.mock.calls[0]?.[0];
    expect(writeArgs.directory).toBe("DOCUMENTS");
    expect(writeArgs.path).toBe("HopPhatTechOps/LQ4_20261128_210509.pdf");
    expect(writeArgs.recursive).toBe(true);
    expect(atob(writeArgs.data)).toBe("%PDF-1.4\nTEST");
    expect(writeArgs.encoding).toBeUndefined();

    // Kiểm tra thứ tự: hiện Toast đường dẫn trước → mở Share Sheet Android
    expect(callOrder).toEqual(["toast", "share"]);
    expect(onSaved).toHaveBeenCalledTimes(1);

    // Kiểm tra Share Sheet nhận đúng files: [uri] để gửi Zalo / trình đọc PDF
    expect(shareMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "LQ4_20261128_210509.pdf",
        files: ["file:///storage/emulated/0/Documents/HopPhatTechOps/LQ4_20261128_210509.pdf"],
      }),
    );

    expect(res.mode).toBe("native");
    expect(res.shared).toBe(true);
    expect(res.displayPath).toBe("Documents/HopPhatTechOps/LQ4_20261128_210509.pdf");
  });

  it("không báo lỗi khi người dùng bấm đóng hộp thoại Share Android sau khi đã lưu PDF thành công", async () => {
    isNativeMock.mockReturnValue(true);
    checkPermMock.mockResolvedValue({ publicStorage: "granted" });
    writeFileMock.mockResolvedValue({
      uri: "file:///storage/emulated/0/Documents/HopPhatTechOps/NY3_20261128_210509.pdf",
    });
    shareMock.mockRejectedValue(new Error("Share canceled"));

    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    const res = await exportPdfFile(blob, {
      modelCode: "NY3",
      title: "Biên bản Giao máy",
      now: new Date(2026, 10, 28, 21, 5, 9),
    });

    expect(res.mode).toBe("native");
    expect(res.uri).toContain("NY3_20261128_210509.pdf");
    expect(res.shared).toBe(false);
    expect(res.shareWarning).toBeUndefined();
  });
});
