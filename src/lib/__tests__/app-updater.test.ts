import { describe, expect, it } from "vitest";
import {
  AUTO_CHECK_INTERVAL_MS,
  compareVersions,
  parseUpdateManifest,
  shouldAutoCheck,
} from "@/lib/app-updater";

describe("In-App Auto-Updater Engine", () => {
  it("so sánh chuẩn phiên bản SemVer kể cả tiền tố v và hai chữ số", () => {
    expect(compareVersions("2.2.0", "2.1.4")).toBe(1);
    expect(compareVersions("v2.10.0", "v2.2.9")).toBe(1);
    expect(compareVersions("2.2.0", "v2.2.0")).toBe(0);
    expect(compareVersions("2.1.4", "2.2.0")).toBe(-1);
    expect(compareVersions("3.0.0", "2.99.99")).toBe(1);
  });

  it("phân tích đúng định dạng version.json nội bộ và /api/app-version", () => {
    const parsed = parseUpdateManifest(
      {
        version: "v2.3.0",
        versionCode: 10,
        publishedAt: "2026-12-01T08:00:00Z",
        releaseNotes: "Cập nhật thêm model mới",
        apkUrl: "https://example.com/Hopphat-TechOps-Pro-v2.3.0.apk",
        apkFileName: "Hopphat-TechOps-Pro-v2.3.0.apk",
        mandatory: true,
      },
      "https://example.com/version.json",
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.version).toBe("2.3.0");
    expect(parsed?.versionCode).toBe(10);
    expect(parsed?.apkUrl).toBe("https://example.com/Hopphat-TechOps-Pro-v2.3.0.apk");
    expect(parsed?.mandatory).toBe(true);
    expect(parsed?.sourceUrl).toBe("https://example.com/version.json");
  });

  it("phân tích đúng định dạng GitHub Releases API và tự tách link file .apk", () => {
    const parsed = parseUpdateManifest({
      tag_name: "v2.4.0",
      name: "Hopphat TechOps Pro v2.4.0",
      body: "Bổ sung tối ưu hiệu năng Android",
      published_at: "2026-12-10T10:00:00Z",
      html_url: "https://github.com/datnho0804-gif/HP/releases/tag/v2.4.0",
      assets: [
        {
          name: "README.txt",
          browser_download_url: "https://github.com/datnho0804-gif/HP/releases/download/v2.4.0/README.txt",
        },
        {
          name: "Hopphat-TechOps-Pro-v2.4.0.apk",
          browser_download_url:
            "https://github.com/datnho0804-gif/HP/releases/download/v2.4.0/Hopphat-TechOps-Pro-v2.4.0.apk",
        },
      ],
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.version).toBe("2.4.0");
    expect(parsed?.apkFileName).toBe("Hopphat-TechOps-Pro-v2.4.0.apk");
    expect(parsed?.apkUrl).toContain("Hopphat-TechOps-Pro-v2.4.0.apk");
    expect(parsed?.releaseNotes).toContain("Android");
  });

  it("trả null với dữ liệu manifest không hợp lệ và áp dụng chu kỳ tự kiểm tra 6 giờ", () => {
    expect(parseUpdateManifest(null)).toBeNull();
    expect(parseUpdateManifest({ foo: "bar" })).toBeNull();

    const now = Date.parse("2026-11-28T12:00:00Z");
    expect(shouldAutoCheck(null, AUTO_CHECK_INTERVAL_MS, now)).toBe(true);
    expect(shouldAutoCheck("2026-11-28T10:00:00Z", AUTO_CHECK_INTERVAL_MS, now)).toBe(false);
    expect(shouldAutoCheck("2026-11-28T05:00:00Z", AUTO_CHECK_INTERVAL_MS, now)).toBe(true);
  });
});
