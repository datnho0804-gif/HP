"use client";

import { useEffect, useState } from "react";
import {
  APP_VERSION_CODE,
  DEFAULT_DRIVE_RELEASE_FOLDER,
  applyAppUpdate,
  checkForAppUpdate,
  getInstalledAppVersion,
  isNativeAndroid,
  type DownloadProgress,
  type UpdateCheckResult,
} from "@/lib/app-updater";
import { APP_VERSION, SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";

export function AppUpdatePanel() {
  const [platform, setPlatform] = useState<"android" | "web">("web");
  const [installedVersion, setInstalledVersion] = useState(APP_VERSION);
  const [installedCode, setInstalledCode] = useState(APP_VERSION_CODE);
  const [autoCheck, setAutoCheck] = useState(true);
  const [manifestUrl, setManifestUrl] = useState("");
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setPlatform(isNativeAndroid() ? "android" : "web");

    (async () => {
      const db = getDb();
      const [ver, autoFlag, customUrl, lastCheck] = await Promise.all([
        getInstalledAppVersion(),
        getSetting<boolean>(db, SETTING_KEYS.autoCheckUpdates, true),
        getSetting<string>(db, SETTING_KEYS.updateManifestUrl, ""),
        getSetting<string | null>(db, SETTING_KEYS.lastUpdateCheckAt, null),
      ]);
      if (!active) return;
      setInstalledVersion(ver.version);
      setInstalledCode(ver.versionCode);
      setAutoCheck(autoFlag);
      setManifestUrl(customUrl);
      setLastCheckedAt(lastCheck);
    })();

    return () => {
      active = false;
    };
  }, []);

  async function toggleAutoCheck(next: boolean) {
    setAutoCheck(next);
    await setSetting(getDb(), SETTING_KEYS.autoCheckUpdates, next);
  }

  async function saveManifestUrl(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = manifestUrl.trim();
    await setSetting(getDb(), SETTING_KEYS.updateManifestUrl, cleaned);
    setActionMsg(
      cleaned
        ? "Đã lưu địa chỉ máy chủ cập nhật. Bạn có thể nhấn Kiểm tra cập nhật ngay."
        : "Đã xoá địa chỉ tuỳ chỉnh — quay về nguồn cập nhật mặc định.",
    );
  }

  async function handleCheckNow() {
    setChecking(true);
    setActionMsg(null);
    try {
      const res = await checkForAppUpdate({
        customManifestUrl: manifestUrl.trim() || undefined,
        recordTimestamp: true,
      });
      setResult(res);
      setLastCheckedAt(res.checkedAt);
    } finally {
      setChecking(false);
    }
  }

  async function handleInstallNow() {
    if (!result?.latest) return;
    setInstalling(true);
    setProgress(null);
    setActionMsg(null);
    const out = await applyAppUpdate(result.latest, (p) => setProgress(p));
    setActionMsg(out.message);
    if (!out.ok || out.status !== "reloading_pwa") {
      setInstalling(false);
    }
  }

  const formattedLastCheck = lastCheckedAt
    ? new Date(lastCheckedAt).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "Chưa kiểm tra";

  const pct = progress && progress.percent >= 0 ? progress.percent : null;

  return (
    <section
      id="app-auto-update-section"
      aria-labelledby="app-update-heading"
      className="hp-panel p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="app-update-heading" className="text-lg font-bold">
              Cập nhật ứng dụng tự động
            </h2>
            <span className="hp-mono rounded-md bg-[var(--hp-blue-soft)] px-2 py-0.5 text-xs font-bold text-[var(--hp-blue)]">
              v{installedVersion} (Build #{installedCode})
            </span>
            <span className="rounded-md bg-[var(--hp-subpanel)] px-2 py-0.5 text-xs font-semibold text-[var(--hp-muted)]">
              {platform === "android" ? "Android APK" : "Web PWA"}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--hp-muted)]">
            Tự động phát hiện phiên bản mới khi có mạng; hỗ trợ tải &amp; cài đặt trực tiếp trên Android APK hoặc làm mới tức thì trên Web PWA.
          </p>
        </div>

        <button
          type="button"
          id="btn-check-app-update"
          disabled={checking || installing}
          onClick={handleCheckNow}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0056b3] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#004494] disabled:opacity-60 sm:text-sm"
        >
          <svg
            className={`h-4 w-4 ${checking ? "animate-spin" : ""}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" strokeLinecap="round" />
            <path d="M21 3v6h-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{checking ? "Đang kiểm tra..." : "Kiểm tra cập nhật ngay"}</span>
        </button>
      </div>

      {/* Auto-check toggle & last check timestamp */}
      <div className="hp-subpanel flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-[var(--hp-ink)]">
          <input
            id="toggle-auto-update"
            type="checkbox"
            checked={autoCheck}
            onChange={(e) => toggleAutoCheck(e.target.checked)}
            className="h-[22px] w-[22px] shrink-0 rounded accent-[#0056b3]"
          />
          <span>Tự động kiểm tra bản mới mỗi khi mở ứng dụng (chu kỳ 6 giờ)</span>
        </label>
        <span className="hp-num text-xs text-[var(--hp-muted)]">Lần cuối: {formattedLastCheck}</span>
      </div>

      {/* Check Result Panel */}
      {result ? (
        <div
          id="app-update-status-box"
          role="status"
          className={`rounded-xl border p-3.5 space-y-2.5 text-sm ${
            result.status === "update_available"
              ? "border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)]"
              : result.status === "up_to_date"
                ? "border-emerald-500/40 bg-emerald-500/10"
                : "border-amber-500/40 bg-amber-500/10"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[var(--hp-ink)]">{result.message}</span>
            {result.status === "update_available" ? (
              <button
                type="button"
                id="btn-install-app-update"
                disabled={installing}
                onClick={handleInstallNow}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0056b3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004494] disabled:opacity-60"
              >
                {installing
                  ? pct !== null
                    ? `Đang tải ${pct}%...`
                    : "Đang cập nhật..."
                  : platform === "android"
                    ? "Tải & Cài đặt ngay"
                    : "Áp dụng bản mới ngay"}
              </button>
            ) : null}
          </div>

          {result.latest?.releaseNotes ? (
            <p className="text-xs leading-relaxed text-[var(--hp-ink-secondary)]">
              <strong>Nội dung bản v{result.latest.version}:</strong> {result.latest.releaseNotes}
            </p>
          ) : null}

          {installing && pct !== null ? (
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--hp-border)]">
                <div
                  className="h-full rounded-full bg-[var(--hp-blue)] transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="hp-num text-[11px] text-[var(--hp-muted)]">
                Đã tải {Math.round((progress?.bytesDownloaded ?? 0) / 1024)} KB
                {progress && progress.totalBytes > 0
                  ? ` / ${Math.round(progress.totalBytes / 1024)} KB (${pct}%)`
                  : ""}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {actionMsg ? (
        <div role="status" className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3.5 py-2.5 text-xs font-semibold text-[var(--hp-ink)]">
          {actionMsg}
        </div>
      ) : null}

      {/* Advanced Custom Update Source & Drive APK Fallback */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex min-h-[44px] items-center font-semibold text-[var(--hp-blue)] hover:underline"
        >
          {showAdvanced ? "Ẩn cài đặt máy chủ cập nhật" : "Cấu hình URL máy chủ cập nhật (tuỳ chọn)"}
        </button>
        <a
          href={DEFAULT_DRIVE_RELEASE_FOLDER}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center font-semibold text-[var(--hp-muted)] hover:text-[var(--hp-blue)] hover:underline"
        >
          Mở thư mục APK Google Drive HP ↗
        </a>
      </div>

      {showAdvanced ? (
        <form onSubmit={saveManifestUrl} className="hp-subpanel p-3.5 space-y-2.5">
          <label htmlFor="setting-update-manifest-url" className="block text-xs font-bold text-[var(--hp-ink)]">
            Địa chỉ JSON cập nhật (version.json hoặc GitHub Releases API)
          </label>
          <p className="text-xs text-[var(--hp-muted)]">
            Nếu đã chạy bản Web Online trên Vercel, chỉ cần nhập URL dạng{" "}
            <code className="hp-mono">https://ten-app.vercel.app/api/app-version</code> — mọi máy Android cài APK sẽ tự nhận thông báo cập nhật ngay khi có bản mới.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="setting-update-manifest-url"
              type="url"
              value={manifestUrl}
              onChange={(e) => setManifestUrl(e.target.value)}
              placeholder="https://hp-techops.vercel.app/api/app-version"
              className="hp-mono min-h-[44px] flex-1 rounded-xl border border-[var(--hp-border-strong)] px-3 text-xs"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#0056b3] px-4 text-xs font-semibold text-white hover:bg-[#004494]"
            >
              Lưu nguồn cập nhật
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
