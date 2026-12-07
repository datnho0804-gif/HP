import { describe, expect, it } from "vitest";
import { offlineHardNavigationUrl, type LinkClickInfo } from "@/lib/offline-nav";

const here = { origin: "https://datnho0804-gif.github.io", href: "https://datnho0804-gif.github.io/HP/machines/" };
const click = (over: Partial<LinkClickInfo> = {}): LinkClickInfo => ({
  href: "https://datnho0804-gif.github.io/HP/reports/",
  target: null,
  download: false,
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  ...over,
});

describe("Mất mạng: bấm link nội bộ ⇒ tải lại cả trang từ service worker", () => {
  it("link nội bộ trong /HP ⇒ trả URL đích (giữ ?tab=)", () => {
    expect(offlineHardNavigationUrl(click(), here, "/HP")).toBe("https://datnho0804-gif.github.io/HP/reports/");
    expect(offlineHardNavigationUrl(click({ href: "https://datnho0804-gif.github.io/HP/field-lab/?tab=handbook" }), here, "/HP")).toBe(
      "https://datnho0804-gif.github.io/HP/field-lab/?tab=handbook",
    );
  });

  it("bỏ qua: link ngoài, ngoài basePath, tab mới, tải xuống, phím bổ trợ, chuột giữa, đã bị chặn", () => {
    expect(offlineHardNavigationUrl(click({ href: "https://hopphattech.vn/" }), here, "/HP")).toBeNull();
    expect(offlineHardNavigationUrl(click({ href: "https://datnho0804-gif.github.io/other/" }), here, "/HP")).toBeNull();
    expect(offlineHardNavigationUrl(click({ target: "_blank" }), here, "/HP")).toBeNull();
    expect(offlineHardNavigationUrl(click({ download: true }), here, "/HP")).toBeNull();
    expect(offlineHardNavigationUrl(click({ ctrlKey: true }), here, "/HP")).toBeNull();
    expect(offlineHardNavigationUrl(click({ button: 1 }), here, "/HP")).toBeNull();
    expect(offlineHardNavigationUrl(click({ defaultPrevented: true }), here, "/HP")).toBeNull();
    expect(offlineHardNavigationUrl(click({ href: "mailto:a@b.c" }), here, "/HP")).toBeNull();
  });

  it("chỉ đổi #neo trên cùng trang ⇒ để trình duyệt cuộn", () => {
    expect(offlineHardNavigationUrl(click({ href: "https://datnho0804-gif.github.io/HP/machines/#lq4" }), here, "/HP")).toBeNull();
  });

  it("không có basePath (bản web gốc) ⇒ mọi link cùng origin", () => {
    const root = { origin: "https://app.example", href: "https://app.example/" };
    expect(offlineHardNavigationUrl(click({ href: "https://app.example/cai-dat/" }), root, "")).toBe("https://app.example/cai-dat/");
  });
});
