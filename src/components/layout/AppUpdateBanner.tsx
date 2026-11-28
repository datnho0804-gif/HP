"use client";

import { useEffect, useState } from "react";
import {
  applyAppUpdate,
  checkForAppUpdate,
  shouldAutoCheck,
  type DownloadProgress,
  type UpdateCheckResult,
} from "@/lib/app-updater";
import { SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";
import { useUiPreferences } from "@/components/providers/UiPreferencesContext";

export function AppUpdateBanner() {
  const { online } = useUiPreferences();
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!online) return;
    let active = true;

    (async () => {
      try {
        const db = getDb();
        const [autoEnabled, lastChecked, dismissedVersion] = await Promise.all([
          getSetting<boolean>(db, SETTING_KEYS.autoCheckUpdates, true),
          getSetting<string | null>(db, SETTING_KEYS.lastUpdateCheckAt, null),
          getSetting<string | null>(db, SETTING_KEYS.dismissedUpdateVersion, null),
        ]);

        if (!active || !autoEnabled) return;
        if (!shouldAutoCheck(lastChecked)) return;

        const res = await checkForAppUpdate({ recordTimestamp: true });
        if (!active) return;

        if (res.status === "update_available") {
          const targetVer = res.latest?.version ?? "";
          if (targetVer && dismissedVersion === targetVer && !res.latest?.mandatory) {
            return;
          }
          setUpdateInfo(res);
          setDismissed(false);
        }
      } catch {
        // Silent background check — never disturb user on offline/network errors
      }
    })();

    return () => {
      active = false;
    };
  }, [online]);

  if (!updateInfo || updateInfo.status !== "update_available" || dismissed) {
    return null;
  }

  const latestVersion = updateInfo.latest?.version ?? "";

  async function handleDismiss() {
    setDismissed(true);
    if (latestVersion) {
      await setSetting(getDb(), SETTING_KEYS.dismissedUpdateVersion, latestVersion).catch(() => {});
    }
  }

  async function handleInstall() {
    setInstalling(true);
    setNotice(null);
    setProgress(null);
    const res = await applyAppUpdate(updateInfo?.latest, (p) => setProgress(p));
    setNotice(res.message);
    if (!res.ok || res.status !== "reloading_pwa") {
      setInstalling(false);
    }
  }

  const pct = progress && progress.percent >= 0 ? progress.percent : null;

  return (
    <div
      id="app-update-banner"
      role="status"
      aria-live="polite"
      className="border-b border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3.5 py-2.5 sm:px-6"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--hp-blue)] sm:text-sm">
            <span>Đã có bản cập nhật mới v{latestVersion}</span>
            <span className="hp-mono rounded bg-[var(--hp-panel)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--hp-muted)]">
              hiện tại v{updateInfo.currentVersion}
            </span>
          </div>
          {updateInfo.latest?.releaseNotes ? (
            <p className="line-clamp-1 text-xs text-[var(--hp-ink-secondary)]">
              {updateInfo.latest.releaseNotes}
            </p>
          ) : null}
          {notice ? (
            <p className="text-xs font-semibold text-[var(--hp-ink)]">{notice}</p>
          ) : null}
          {installing && pct !== null ? (
            <div className="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[var(--hp-border)]">
              <div
                className="h-full rounded-full bg-[var(--hp-blue)] transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            id="btn-banner-install-update"
            disabled={installing}
            onClick={handleInstall}
            className="inline-flex min-h-[36px] items-center justify-center rounded-lg bg-[#0b4ea2] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#083b7c] disabled:opacity-60"
          >
            {installing
              ? pct !== null
                ? `Đang tải ${pct}%...`
                : "Đang cập nhật..."
              : "Cập nhật ngay"}
          </button>
          {!updateInfo.latest?.mandatory ? (
            <button
              type="button"
              onClick={handleDismiss}
              disabled={installing}
              className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 py-1.5 text-xs font-semibold text-[var(--hp-ink-secondary)] hover:text-[var(--hp-ink)]"
            >
              Để sau
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
