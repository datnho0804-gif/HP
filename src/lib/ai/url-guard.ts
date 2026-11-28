/**
 * Chặn SSRF khi MÁY CHỦ chuyển tiếp request AI theo baseUrl do người dùng gửi lên.
 * Mặc định chỉ cho gọi tới đúng host mặc định của hãng đã chọn, qua HTTPS, không IP nội bộ.
 *   AI_ALLOW_CUSTOM_BASE_URL=1  — cho phép host tuỳ chỉnh (vẫn chặn IP nội bộ)
 *   AI_ALLOW_PRIVATE_PROVIDER=1 — cho phép localhost/IP nội bộ (vd. Ollama chạy cùng máy chủ)
 * Bản APK gọi thẳng từ thiết bị không đi qua kiểm tra này.
 */

const PRIVATE_V4 = [/^10\./, /^127\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];

export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return PRIVATE_V4.some((r) => r.test(h));
  if (h.includes(":")) {
    // IPv6: loopback, link-local, unique-local, IPv4-mapped
    return h === "::1" || h === "::" || h.startsWith("fe80") || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("::ffff:");
  }
  return false;
}

function sameProviderFamily(host: string, defaultHost: string): boolean {
  if (host === defaultHost) return true;
  // Google: Gemini / Vertex dùng nhiều subdomain *.googleapis.com theo vùng
  return defaultHost.endsWith("googleapis.com") && host.endsWith(".googleapis.com");
}

/** Trả về thông báo lỗi nếu không được phép gọi, null nếu an toàn. */
export function checkServerProviderUrl(baseUrl: string, defaultBaseUrl: string, env: Record<string, string | undefined> = process.env): string | null {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return "Địa chỉ API AI không hợp lệ.";
  }
  const allowPrivate = env.AI_ALLOW_PRIVATE_PROVIDER === "1";
  const allowCustom = env.AI_ALLOW_CUSTOM_BASE_URL === "1";

  if (url.username || url.password) return "Địa chỉ API AI không được chứa thông tin đăng nhập.";
  if (isPrivateHost(url.hostname) && !allowPrivate) {
    return "Máy chủ không chuyển tiếp tới địa chỉ nội bộ (localhost/IP riêng). Dùng bản APK gọi trực tiếp, hoặc đặt AI_ALLOW_PRIVATE_PROVIDER=1.";
  }
  if (url.protocol !== "https:" && !(allowPrivate && url.protocol === "http:")) {
    return "Máy chủ chỉ chuyển tiếp tới API AI qua HTTPS.";
  }
  let defaultHost = "";
  try {
    defaultHost = defaultBaseUrl ? new URL(defaultBaseUrl).hostname : "";
  } catch {
    defaultHost = "";
  }
  if (!allowCustom && !(defaultHost && sameProviderFamily(url.hostname, defaultHost))) {
    return `Máy chủ chỉ chuyển tiếp tới địa chỉ mặc định của hãng${defaultHost ? ` (${defaultHost})` : ""}. Đặt AI_ALLOW_CUSTOM_BASE_URL=1 nếu cần địa chỉ riêng.`;
  }
  return null;
}
