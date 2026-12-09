"use client";

import { useEffect, useState } from "react";
import { SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";
import { exportBackup, importBackup } from "@/lib/offline-backup";
import type { BackupBundle } from "@/types/contracts";
import { IconAlertTriangle, IconCheck, IconEye, IconEyeOff, IconServer } from "@/components/ui/NativeIcons";

const RETRY_DELAYS_MS = [1000, 3000, 9000] as const;
const VAULT_SCHEMA_VERSION = 1;

interface RemoteVaultPayload {
  ok: boolean;
  version?: number;
  schemaVersion?: number;
  updatedAt?: string;
  data?: BackupBundle | null;
  error?: string;
  currentVersion?: number;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  onRetry?: (attempt: number, delayMs: number) => void,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      const resp = await fetch(url, init);
      // Không retry các mã lỗi nghiệp vụ 4xx (VD: 401, 409 Conflict, 413)
      if (resp.status < 500 || attempt === RETRY_DELAYS_MS.length) {
        return resp;
      }
      lastError = new Error(`HTTP ${resp.status}`);
    } catch (err) {
      lastError = err;
      if (attempt === RETRY_DELAYS_MS.length) throw err;
    }
    const delayMs = RETRY_DELAYS_MS[attempt]!;
    onRetry?.(attempt + 1, delayMs);
    await new Promise((resolve) => window.setTimeout(resolve, delayMs));
  }
  throw lastError instanceof Error ? lastError : new Error("Lỗi mạng khi gọi Edge Worker");
}

function normalizeWorkerBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

export function HybridCloudSyncPanel() {
  const [workerUrl, setWorkerUrl] = useState("");
  const [syncSecret, setSyncSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [vaultVersion, setVaultVersion] = useState<number>(0);
  const [lastSyncAt, setLastSyncAt] = useState<string>("");
  const [busy, setBusy] = useState<"save" | "health" | "sync" | "pull" | null>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "warn" | "info"; text: string } | null>(null);
  const [conflictInfo, setConflictInfo] = useState<{ localVersion: number; remoteVersion: number } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const db = getDb();
      const [url, secret, ver, last] = await Promise.all([
        getSetting<string>(db, SETTING_KEYS.edgeWorkerUrl, ""),
        getSetting<string>(db, SETTING_KEYS.edgeSyncSecret, ""),
        getSetting<number>(db, SETTING_KEYS.edgeVaultVersion, 0),
        getSetting<string>(db, SETTING_KEYS.edgeLastSyncAt, ""),
      ]);
      if (!active) return;
      setWorkerUrl(url);
      setSyncSecret(secret);
      setVaultVersion(typeof ver === "number" && Number.isFinite(ver) ? ver : 0);
      setLastSyncAt(last);
    })();
    return () => {
      active = false;
    };
  }, []);

  async function saveConfig() {
    setBusy("save");
    try {
      const db = getDb();
      const cleanUrl = normalizeWorkerBaseUrl(workerUrl);
      await Promise.all([
        setSetting(db, SETTING_KEYS.edgeWorkerUrl, cleanUrl),
        setSetting(db, SETTING_KEYS.edgeSyncSecret, syncSecret.trim()),
      ]);
      setWorkerUrl(cleanUrl);
      setStatus({
        tone: "ok",
        text: "Đã lưu cấu hình Hybrid Cloud Edge Worker cục bộ (Sync Secret KHÔNG đưa vào tệp sao lưu).",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleHealthCheck() {
    const cleanUrl = normalizeWorkerBaseUrl(workerUrl);
    if (!cleanUrl) {
      setStatus({ tone: "warn", text: "Vui lòng nhập Hybrid Cloud Edge Worker URL trước khi kiểm tra." });
      return;
    }
    setBusy("health");
    setConflictInfo(null);
    try {
      const resp = await fetchWithRetry(
        `${cleanUrl}/api/health`,
        { method: "GET" },
        (attempt, delayMs) =>
          setStatus({
            tone: "info",
            text: `Đang thử lại kết nối lần ${attempt}/3 sau ${delayMs / 1000}s…`,
          }),
      );
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        service?: string;
        kv?: string;
        error?: string;
      };
      if (resp.ok && data.ok) {
        setStatus({
          tone: "ok",
          text: `Kết nối thành công (${data.service ?? "hopphat-techops-edge"} · KV: ${data.kv ?? "ok"}).`,
        });
      } else {
        setStatus({
          tone: "warn",
          text: `Edge Worker báo lỗi HTTP ${resp.status}: ${data.error ?? "KV chưa sẵn sàng"}.`,
        });
      }
    } catch (err) {
      setStatus({
        tone: "warn",
        text: `Không kết nối được Edge Worker: ${err instanceof Error ? err.message : "Lỗi mạng"}.`,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleTwoWaySync(forceRemotePull = false) {
    const cleanUrl = normalizeWorkerBaseUrl(workerUrl);
    const cleanSecret = syncSecret.trim();
    if (!cleanUrl || !cleanSecret) {
      setStatus({
        tone: "warn",
        text: "Cần nhập đủ Hybrid Cloud Edge Worker URL và Sync Secret trước khi đồng bộ Vault.",
      });
      return;
    }

    setBusy(forceRemotePull ? "pull" : "sync");
    setConflictInfo(null);
    try {
      const db = getDb();
      await Promise.all([
        setSetting(db, SETTING_KEYS.edgeWorkerUrl, cleanUrl),
        setSetting(db, SETTING_KEYS.edgeSyncSecret, cleanSecret),
      ]);

      // Bước 1: Tải bản Vault mới nhất trên Edge KV để gộp 2 chiều (merge)
      const getResp = await fetchWithRetry(
        `${cleanUrl}/api/sync/vault`,
        {
          method: "GET",
          headers: { "x-sync-secret": cleanSecret },
        },
        (attempt, delayMs) =>
          setStatus({
            tone: "info",
            text: `Đang tải Vault từ Edge — thử lại lần ${attempt}/3 sau ${delayMs / 1000}s…`,
          }),
      );

      if (getResp.status === 401 || getResp.status === 403) {
        setStatus({ tone: "warn", text: "Sync Secret không đúng (HTTP 401/403). Kiểm tra lại khóa đồng bộ." });
        return;
      }

      let remoteVersion = vaultVersion;
      if (getResp.ok) {
        const remote = (await getResp.json().catch(() => ({}))) as RemoteVaultPayload;
        if (typeof remote.version === "number") remoteVersion = remote.version;
        if (remote.data && typeof remote.data === "object") {
          await importBackup(db, remote.data, "merge");
        }
        if (forceRemotePull) {
          const syncedAt = new Date().toISOString();
          await Promise.all([
            setSetting(db, SETTING_KEYS.edgeVaultVersion, remoteVersion),
            setSetting(db, SETTING_KEYS.edgeLastSyncAt, syncedAt),
          ]);
          setVaultVersion(remoteVersion);
          setLastSyncAt(syncedAt);
          setStatus({
            tone: "ok",
            text: `Đã kéo & gộp Vault phiên bản v${remoteVersion} từ Edge Cloud về thiết bị.`,
          });
          return;
        }
      } else if (getResp.status !== 404) {
        setStatus({ tone: "warn", text: `Không đọc được Vault trên Edge (HTTP ${getResp.status}).` });
        return;
      }

      // Bước 2: Đẩy bản Vault đã gộp lên Edge KV với optimistic lock `version` + `schemaVersion`
      const bundle = await exportBackup(db);
      const expectedVersion = vaultVersion > 0 ? vaultVersion : remoteVersion;
      const putResp = await fetchWithRetry(
        `${cleanUrl}/api/sync/vault`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "x-sync-secret": cleanSecret,
          },
          body: JSON.stringify({
            version: expectedVersion,
            schemaVersion: VAULT_SCHEMA_VERSION,
            data: bundle,
          }),
        },
        (attempt, delayMs) =>
          setStatus({
            tone: "info",
            text: `Đang đẩy Vault lên Edge — thử lại lần ${attempt}/3 sau ${delayMs / 1000}s…`,
          }),
      );

      const putData = (await putResp.json().catch(() => ({}))) as RemoteVaultPayload;
      if (putResp.status === 409) {
        const currentVer = typeof putData.currentVersion === "number" ? putData.currentVersion : remoteVersion;
        setConflictInfo({ localVersion: expectedVersion, remoteVersion: currentVer });
        setStatus({
          tone: "warn",
          text: `Xung đột phiên bản Vault (409 Conflict): máy đang giữ v${expectedVersion}, trong khi Edge Cloud đang ở v${currentVer}. Hãy bấm "Kéo bản mới từ Cloud" để gộp an toàn trước khi đẩy lại.`,
        });
        return;
      }

      if (!putResp.ok || !putData.ok) {
        setStatus({
          tone: "warn",
          text: `Đồng bộ Vault thất bại (HTTP ${putResp.status}): ${putData.error ?? "Lỗi không xác định"}.`,
        });
        return;
      }

      const nextVer = typeof putData.version === "number" ? putData.version : expectedVersion + 1;
      const syncedAt = new Date().toISOString();
      await Promise.all([
        setSetting(db, SETTING_KEYS.edgeVaultVersion, nextVer),
        setSetting(db, SETTING_KEYS.edgeLastSyncAt, syncedAt),
      ]);
      setVaultVersion(nextVer);
      setLastSyncAt(syncedAt);
      setStatus({
        tone: "ok",
        text: `Đồng bộ Vault 2 chiều thành công (v${nextVer} · schema v${VAULT_SCHEMA_VERSION}).`,
      });
    } catch (err) {
      setStatus({
        tone: "warn",
        text: `Đồng bộ thất bại sau 3 lần thử lại (1s/3s/9s): ${err instanceof Error ? err.message : "Lỗi mạng"}.`,
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      id="hybrid-cloud"
      aria-labelledby="hybrid-cloud-heading"
      className="hp-panel scroll-mt-24 overflow-hidden divide-y divide-[var(--hp-border)]"
    >
      <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]">
          <IconServer size={18} />
        </span>
        <div className="min-w-0">
          <h2 id="hybrid-cloud-heading" className="text-[15.5px] font-bold text-[var(--hp-ink)]">
            Hybrid Cloud Edge Sync (Cloudflare Worker)
          </h2>
          <p className="mt-0.5 text-xs text-[var(--hp-muted)]">
            Đồng bộ Vault 2 chiều không cần đăng nhập — optimistic lock chống ghi đè (409 Conflict) &amp; tự thử lại 1s/3s/9s.
          </p>
        </div>
      </div>

      <div className="space-y-3.5 px-4 py-4 sm:px-5">
        {status ? (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              status.tone === "ok"
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                : status.tone === "warn"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                  : "border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] text-[var(--hp-blue)]"
            }`}
          >
            {status.tone === "ok" ? <IconCheck size={15} className="mt-0.5 shrink-0" /> : <IconAlertTriangle size={15} className="mt-0.5 shrink-0" />}
            <span>{status.text}</span>
          </div>
        ) : null}

        <div className="space-y-1">
          <label htmlFor="edge-worker-url" className="block text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
            Edge Worker URL
          </label>
          <input
            id="edge-worker-url"
            type="url"
            value={workerUrl}
            onChange={(e) => setWorkerUrl(e.target.value)}
            placeholder="https://hopphat-techops-edge.<subdomain>.workers.dev"
            className="hp-input min-h-[44px] w-full text-sm"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="edge-sync-secret" className="block text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
            Sync Secret (chỉ lưu cục bộ trên máy này)
          </label>
          <div className="flex gap-2">
            <input
              id="edge-sync-secret"
              type={showSecret ? "text" : "password"}
              value={syncSecret}
              onChange={(e) => setSyncSecret(e.target.value)}
              placeholder="Nhập SYNC_SECRET của Worker…"
              className="hp-input min-h-[44px] flex-1 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowSecret((v) => !v)}
              aria-label={showSecret ? "Ẩn Sync Secret" : "Hiện Sync Secret"}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] text-[var(--hp-muted)]"
            >
              {showSecret ? <IconEyeOff size={17} /> : <IconEye size={17} />}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--hp-muted)]">
          <span>
            Phiên bản Vault cục bộ: <strong className="hp-mono text-[var(--hp-ink)]">v{vaultVersion}</strong> (schema v{VAULT_SCHEMA_VERSION})
          </span>
          {lastSyncAt ? (
            <span className="hp-mono">
              Đồng bộ gần nhất: {new Date(lastSyncAt).toLocaleString("vi-VN")}
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void saveConfig()}
            className="min-h-[44px] rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3 text-xs font-bold text-[var(--hp-ink)] hover:bg-[var(--hp-subpanel)] disabled:opacity-60"
          >
            {busy === "save" ? "Đang lưu…" : "Lưu cấu hình"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleHealthCheck()}
            className="min-h-[44px] rounded-xl border border-[var(--hp-blue-border)] bg-[var(--hp-blue-soft)] px-3 text-xs font-bold text-[var(--hp-blue)] disabled:opacity-60"
          >
            {busy === "health" ? "Đang kiểm tra…" : "Kiểm tra kết nối (/api/health)"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleTwoWaySync(false)}
            className="min-h-[44px] rounded-xl bg-[var(--hp-blue)] px-3 text-xs font-bold text-white disabled:opacity-60"
          >
            {busy === "sync" ? "Đang đồng bộ…" : "Đồng bộ Vault 2 chiều"}
          </button>
        </div>

        {conflictInfo ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-950 dark:text-amber-200">
            <div className="font-bold">
              Cần giải quyết xung đột Vault (Local v{conflictInfo.localVersion} vs Cloud v{conflictInfo.remoteVersion})
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleTwoWaySync(true)}
              className="mt-2 min-h-[40px] rounded-lg bg-amber-600 px-3 text-xs font-bold text-white"
            >
              {busy === "pull" ? "Đang kéo bản mới…" : "Kéo & gộp bản mới từ Cloud"}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
