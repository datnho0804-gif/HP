import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { APP_VERSION, SETTING_KEYS, getDb, getSetting, setSetting } from "./db";
import { assetPath } from "./asset-path";

export const APP_VERSION_CODE = 17;
export const DEFAULT_GITHUB_RELEASE_API = "https://api.github.com/repos/datnho0804-gif/HP/releases/latest";
export const DEFAULT_DRIVE_RELEASE_FOLDER =
  "https://drive.google.com/drive/folders/1DhQ_uegD8jYavIcW8QSfYq2ZBwr0srGL";
export const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 giờ

export interface AppUpdateManifest {
  version: string;
  versionCode?: number;
  publishedAt?: string;
  releaseNotes: string;
  apkUrl?: string;
  apkFileName?: string;
  releaseUrl?: string;
  mandatory?: boolean;
  sourceUrl?: string;
}

export interface DownloadProgress {
  percent: number; // -1 if total size unknown, 0..100 otherwise
  bytesDownloaded: number;
  totalBytes: number;
}

export interface UpdateCheckResult {
  status: "up_to_date" | "update_available" | "offline" | "error";
  platform: "android" | "web";
  currentVersion: string;
  currentVersionCode: number;
  latest?: AppUpdateManifest;
  swUpdateReady?: boolean;
  checkedAt: string;
  message: string;
  sourceChecked?: string;
}

export interface ApplyUpdateResult {
  ok: boolean;
  status: "installer_launched" | "permission_required" | "reloading_pwa" | "opened_release_url" | "error";
  message: string;
}

interface NativeAppUpdaterPlugin {
  getAppVersion(): Promise<{ versionName: string; versionCode: number; packageName: string }>;
  fetchManifest(options: { url: string; authorization?: string }): Promise<{ status: number; body: string }>;
  downloadAndInstallApk(options: {
    url: string;
    fileName?: string;
    authorization?: string;
  }): Promise<{ status: "installer_launched" | "permission_required"; message?: string; filePath?: string }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (data: DownloadProgress) => void,
  ): Promise<PluginListenerHandle>;
}

const NativeAppUpdater = registerPlugin<NativeAppUpdaterPlugin>("AppUpdater");

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}

/**
 * Compares two SemVer strings (`2.2.0` vs `v2.3.1`).
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const parse = (raw: string): number[] =>
    raw
      .trim()
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((part) => {
        const n = Number.parseInt(part.replace(/[^0-9]/g, ""), 10);
        return Number.isFinite(n) ? n : 0;
      });

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

/**
 * Normalizes either our custom `version.json` schema or GitHub Releases API JSON
 * into a single typed `AppUpdateManifest`.
 */
export function parseUpdateManifest(raw: unknown, sourceUrl?: string): AppUpdateManifest | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  // Format A: GitHub Releases API (`tag_name`, `body`, `assets[]`)
  if (typeof obj.tag_name === "string" && obj.tag_name.trim()) {
    const version = obj.tag_name.trim().replace(/^v/i, "");
    const assets = Array.isArray(obj.assets) ? (obj.assets as Array<Record<string, unknown>>) : [];
    const apkAsset = assets.find(
      (asset) =>
        typeof asset.name === "string" &&
        asset.name.toLowerCase().endsWith(".apk") &&
        typeof asset.browser_download_url === "string",
    );

    return {
      version,
      publishedAt: typeof obj.published_at === "string" ? obj.published_at : undefined,
      releaseNotes:
        typeof obj.body === "string" && obj.body.trim()
          ? obj.body.trim()
          : typeof obj.name === "string" && obj.name.trim()
            ? obj.name.trim()
            : `Bản phát hành mới v${version}`,
      apkUrl: typeof apkAsset?.browser_download_url === "string" ? apkAsset.browser_download_url : undefined,
      apkFileName: typeof apkAsset?.name === "string" ? apkAsset.name : `Hopphat-TechOps-Pro-v${version}.apk`,
      releaseUrl: typeof obj.html_url === "string" ? obj.html_url : DEFAULT_DRIVE_RELEASE_FOLDER,
      mandatory: false,
      sourceUrl,
    };
  }

  // Format B: Custom `version.json` / `/api/app-version`
  if (typeof obj.version === "string" && obj.version.trim()) {
    const version = obj.version.trim().replace(/^v/i, "");
    const versionCode =
      typeof obj.versionCode === "number" && Number.isFinite(obj.versionCode) ? obj.versionCode : undefined;
    const apkUrl = typeof obj.apkUrl === "string" && obj.apkUrl.trim() ? obj.apkUrl.trim() : undefined;
    const apkFileName =
      typeof obj.apkFileName === "string" && obj.apkFileName.trim()
        ? obj.apkFileName.trim()
        : `Hopphat-TechOps-Pro-v${version}.apk`;
    const releaseUrl =
      typeof obj.releaseUrl === "string" && obj.releaseUrl.trim()
        ? obj.releaseUrl.trim()
        : DEFAULT_DRIVE_RELEASE_FOLDER;

    return {
      version,
      versionCode,
      publishedAt: typeof obj.publishedAt === "string" ? obj.publishedAt : undefined,
      releaseNotes:
        typeof obj.releaseNotes === "string" && obj.releaseNotes.trim()
          ? obj.releaseNotes.trim()
          : `Bản cập nhật mới v${version}`,
      apkUrl,
      apkFileName,
      releaseUrl,
      mandatory: Boolean(obj.mandatory),
      sourceUrl,
    };
  }

  return null;
}

export function shouldAutoCheck(
  lastCheckedIso: string | null | undefined,
  intervalMs: number = AUTO_CHECK_INTERVAL_MS,
  nowMs: number = Date.now(),
): boolean {
  if (!lastCheckedIso) return true;
  const ts = Date.parse(lastCheckedIso);
  if (!Number.isFinite(ts)) return true;
  return nowMs - ts >= intervalMs;
}

export async function getInstalledAppVersion(): Promise<{ version: string; versionCode: number }> {
  if (isNativeAndroid()) {
    try {
      const info = await NativeAppUpdater.getAppVersion();
      return {
        version: (info.versionName || APP_VERSION).replace(/^v/i, ""),
        versionCode: Number(info.versionCode) || APP_VERSION_CODE,
      };
    } catch {
      // Fallback to bundled APP_VERSION if plugin unavailable
    }
  }
  return { version: APP_VERSION, versionCode: APP_VERSION_CODE };
}

function normalizeUrlBase(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function appendCacheBust(url: string): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_t=${Date.now()}`;
}

async function fetchManifestJson(url: string): Promise<{ ok: boolean; status: number; data?: unknown }> {
  const target = url.includes("api.github.com") ? url : appendCacheBust(url);

  if (isNativeAndroid()) {
    try {
      const res = await NativeAppUpdater.fetchManifest({ url: target });
      if (res.status >= 200 && res.status < 300) {
        return { ok: true, status: res.status, data: JSON.parse(res.body) };
      }
      return { ok: false, status: res.status };
    } catch {
      // Fallback to WebView fetch
    }
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(target, {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function checkServiceWorkerUpdate(): Promise<boolean> {
  if (typeof window === "undefined" || isNativeAndroid()) return false;
  if (!("serviceWorker" in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    await reg.update().catch(() => {});
    return Boolean(reg.waiting);
  } catch {
    return false;
  }
}

export interface CheckUpdateOptions {
  customManifestUrl?: string;
  apiBaseUrl?: string;
  recordTimestamp?: boolean;
}

/**
 * Checks for app updates across configured update URL, API server `/version.json`,
 * same-origin PWA `/version.json` + Service Worker, and GitHub Releases fallback.
 */
export async function checkForAppUpdate(options: CheckUpdateOptions = {}): Promise<UpdateCheckResult> {
  const checkedAt = new Date().toISOString();
  const platform: "android" | "web" = isNativeAndroid() ? "android" : "web";
  const installed = await getInstalledAppVersion();

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      status: "offline",
      platform,
      currentVersion: installed.version,
      currentVersionCode: installed.versionCode,
      checkedAt,
      message: "Thiết bị đang ngoại tuyến (Offline) — sẽ tự động kiểm tra cập nhật khi có mạng trở lại.",
    };
  }

  let customUrl = options.customManifestUrl?.trim() ?? "";
  let apiBase = options.apiBaseUrl?.trim() ?? "";
  if (typeof window !== "undefined") {
    try {
      const db = getDb();
      if (!customUrl) {
        customUrl = await getSetting<string>(db, SETTING_KEYS.updateManifestUrl, "");
      }
      if (!apiBase) {
        apiBase = await getSetting<string>(db, SETTING_KEYS.apiBaseUrl, "");
      }
      if (options.recordTimestamp !== false) {
        await setSetting(db, SETTING_KEYS.lastUpdateCheckAt, checkedAt);
      }
    } catch {
      // Ignore IndexedDB errors in SSR/tests
    }
  }

  const candidateUrls: string[] = [];
  if (customUrl) candidateUrls.push(customUrl);
  if (apiBase) {
    const base = normalizeUrlBase(apiBase);
    candidateUrls.push(`${base}/api/app-version`);
    candidateUrls.push(`${base}/version.json`);
  }
  if (platform === "web" && typeof window !== "undefined") {
    candidateUrls.push(assetPath("/version.json"));
  }
  candidateUrls.push(DEFAULT_GITHUB_RELEASE_API);

  const swUpdateReady = await checkServiceWorkerUpdate();

  let latestManifest: AppUpdateManifest | null = null;
  let lastStatus = 0;

  for (const url of candidateUrls) {
    const res = await fetchManifestJson(url);
    lastStatus = res.status;
    if (res.ok && res.data) {
      const parsed = parseUpdateManifest(res.data, url);
      if (parsed) {
        latestManifest = parsed;
        break;
      }
    }
  }

  if (latestManifest) {
    const semverDiff = compareVersions(latestManifest.version, installed.version);
    const codeNewer =
      latestManifest.versionCode !== undefined && latestManifest.versionCode > installed.versionCode;
    const isNewer = semverDiff > 0 || (semverDiff === 0 && codeNewer) || swUpdateReady;

    if (isNewer) {
      return {
        status: "update_available",
        platform,
        currentVersion: installed.version,
        currentVersionCode: installed.versionCode,
        latest: latestManifest,
        swUpdateReady,
        checkedAt,
        sourceChecked: latestManifest.sourceUrl,
        message: `Đã có phiên bản mới v${latestManifest.version} (hiện tại v${installed.version}).`,
      };
    }

    return {
      status: "up_to_date",
      platform,
      currentVersion: installed.version,
      currentVersionCode: installed.versionCode,
      latest: latestManifest,
      swUpdateReady: false,
      checkedAt,
      sourceChecked: latestManifest.sourceUrl,
      message: `Bạn đang sử dụng phiên bản mới nhất (v${installed.version}).`,
    };
  }

  if (swUpdateReady) {
    return {
      status: "update_available",
      platform,
      currentVersion: installed.version,
      currentVersionCode: installed.versionCode,
      latest: {
        version: installed.version,
        releaseNotes: "Đã tải sẵn bản cập nhật giao diện & dữ liệu mới cho Web PWA. Nhấn Cập nhật để áp dụng ngay.",
        releaseUrl: DEFAULT_DRIVE_RELEASE_FOLDER,
      },
      swUpdateReady: true,
      checkedAt,
      message: "Đã có bản cập nhật mới sẵn sàng kích hoạt.",
    };
  }

  return {
    status: "error",
    platform,
    currentVersion: installed.version,
    currentVersionCode: installed.versionCode,
    checkedAt,
    message:
      platform === "android" && !customUrl && !apiBase && lastStatus === 404
        ? "Chưa cấu hình máy chủ cập nhật (repo GitHub đang để riêng tư). Hãy nhập địa chỉ Web Online / Manifest URL trong Cài đặt hoặc tải APK mới từ thư mục Google Drive HP."
        : "Không thể kết nối máy chủ kiểm tra phiên bản lúc này. Vui lòng thử lại khi mạng ổn định.",
  };
}

/**
 * Installs an available update:
 * - Android APK with direct `apkUrl`: downloads with live progress and launches Android PackageInstaller.
 * - Android APK without direct `apkUrl`: opens release/Drive folder in system browser.
 * - Web PWA: activates waiting Service Worker, clears stale caches, and reloads cleanly.
 */
export async function applyAppUpdate(
  manifest: AppUpdateManifest | undefined,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<ApplyUpdateResult> {
  if (isNativeAndroid()) {
    const apkUrl = manifest?.apkUrl?.trim();
    if (apkUrl) {
      let handle: PluginListenerHandle | null = null;
      try {
        if (onProgress) {
          handle = await NativeAppUpdater.addListener("downloadProgress", onProgress);
        }
        const res = await NativeAppUpdater.downloadAndInstallApk({
          url: apkUrl,
          fileName: manifest?.apkFileName || `Hopphat-TechOps-Pro-v${manifest?.version || "latest"}.apk`,
        });

        if (res.status === "permission_required") {
          return {
            ok: false,
            status: "permission_required",
            message:
              res.message ||
              "Vui lòng cấp quyền 'Cài đặt ứng dụng không rõ nguồn gốc' cho Hopphat TechOps Pro rồi nhấn Cập nhật lại.",
          };
        }

        return {
          ok: true,
          status: "installer_launched",
          message: "Đã tải xong bản cập nhật và mở trình cài đặt Android.",
        };
      } catch (err) {
        return {
          ok: false,
          status: "error",
          message: err instanceof Error ? err.message : "Không thể tải gói cài đặt APK.",
        };
      } finally {
        if (handle) {
          await handle.remove().catch(() => {});
        }
      }
    }

    const fallbackUrl = manifest?.releaseUrl || DEFAULT_DRIVE_RELEASE_FOLDER;
    if (typeof window !== "undefined") {
      window.open(fallbackUrl, "_blank", "noopener,noreferrer");
    }
    return {
      ok: true,
      status: "opened_release_url",
      message: "Đang mở trang tải bản cài đặt APK mới nhất.",
    };
  }

  // Web PWA update activation
  if (typeof window !== "undefined") {
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        }
        await reg?.update().catch(() => {});
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
    } catch {
      // Proceed with clean reload regardless
    }
    window.setTimeout(() => {
      window.location.reload();
    }, 250);

    return {
      ok: true,
      status: "reloading_pwa",
      message: "Đang tải lại ứng dụng với phiên bản mới nhất...",
    };
  }

  return {
    ok: false,
    status: "error",
    message: "Không hỗ trợ cập nhật trong môi trường hiện tại.",
  };
}
