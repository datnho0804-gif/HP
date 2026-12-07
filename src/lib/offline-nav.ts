/**
 * Điều hướng khi mất mạng (bản web PWA / GitHub Pages trên máy tính).
 * Router của Next tải dữ liệu trang (RSC `.txt`) qua mạng; mất mạng thì lần bấm link có lúc đứng yên.
 * Khi offline ⇒ chuyển sang tải lại cả trang: service worker trả HTML đã lưu sẵn của trang đích.
 * APK (Capacitor) đọc tệp tại chỗ nên không cần.
 */

export interface LinkClickInfo {
  /** `href` tuyệt đối của thẻ `<a>` (HTMLAnchorElement.href) */
  href: string | null;
  target: string | null;
  download: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}

/** URL cần tải lại cả trang, hoặc `null` nếu để trình duyệt / router xử lý như thường. Hàm thuần. */
export function offlineHardNavigationUrl(
  click: LinkClickInfo,
  current: { origin: string; href: string },
  basePath = "",
): string | null {
  if (click.defaultPrevented || click.button !== 0) return null;
  if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return null;
  if (click.download || (click.target && click.target !== "_self")) return null;
  if (!click.href) return null;
  let url: URL;
  let here: URL;
  try {
    url = new URL(click.href, current.href);
    here = new URL(current.href);
  } catch {
    return null;
  }
  if (url.origin !== current.origin || !/^https?:$/.test(url.protocol)) return null;
  const base = basePath.replace(/\/+$/, "");
  if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) return null;
  // Chỉ đổi #neo trên cùng trang ⇒ để trình duyệt cuộn như thường.
  if (url.pathname === here.pathname && url.search === here.search && url.hash) return null;
  return url.href;
}
