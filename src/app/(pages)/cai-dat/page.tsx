"use client";

import { useEffect, useState } from "react";
import { BASE_LINKS, COMPANY, PENDING, resolveBaseLinkUrl } from "@/data";
import {
  APP_VERSION,
  DB_NAME,
  DEFAULT_TECHNICIAN_NAME,
  SETTING_KEYS,
  getDb,
  getDeviceId,
  getSetting,
  resolveTechnicianName,
  setSetting,
} from "@/lib/db";
import { AiProviderSettingsPanel } from "@/components/ai/AiProviderSettingsPanel";
import { AppUpdatePanel } from "@/components/settings/AppUpdatePanel";
import { BackupRestorePanel } from "@/components/settings/BackupRestorePanel";
import { AppWatchdogPanel } from "@/components/settings/AppWatchdogPanel";
import { ReminderSettingsPanel } from "@/components/settings/ReminderSettingsPanel";
import { TelegramSettingsPanel } from "@/components/settings/TelegramSettingsPanel";
import { HybridCloudSyncPanel } from "@/components/settings/HybridCloudSyncPanel";
import { HopphatMailPanel } from "@/components/mail/HopphatMailPanel";
import { IconCheck, IconChevronRight, IconCopy } from "@/components/ui/NativeIcons";

const SETTINGS_ANCHORS = [
  { href: "#telegram-settings", title: "Gửi nhanh Telegram", desc: "Bot Token, Chat ID & kiểm tra gửi 1 chạm" },
  { href: "#mail-imap", title: "Hộp thư IMAP Hợp Phát", desc: "dat.nguyen@hopphattech.com.vn · SSL/TLS 993" },
  { href: "#nhac-viec", title: "Thông báo nhắc việc", desc: "Hoàn ứng 30 ngày, chốt HSTT Thứ 5, bảo dưỡng" },
  { href: "#hybrid-cloud", title: "Hybrid Cloud Edge Sync", desc: "Cloudflare Worker URL, Sync Secret & Đồng bộ Vault 2 chiều" },
  { href: "#sao-luu", title: "Sao lưu & Khôi phục", desc: "Xuất tệp JSON / QR ngoại tuyến" },
  { href: "#ai", title: "API AI Cloud", desc: "Gắn API Key Gemini, OpenAI, Claude, DeepSeek" },
  { href: "#device-config", title: "Kỹ sư & Base Workflow", desc: "Tên kỹ sư, tiền tố URL Base & máy chủ API" },
] as const;

export default function SettingsPage() {
  const [loaded, setLoaded] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [technicianName, setTechnicianName] = useState(DEFAULT_TECHNICIAN_NAME);
  const [workflowPrefix, setWorkflowPrefix] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [preferBaseNativeApp, setPreferBaseNativeApp] = useState(true);
  const [online, setOnline] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [copiedDevice, setCopiedDevice] = useState(false);

  useEffect(() => {
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    let active = true;
    (async () => {
      const db = getDb();
      const [id, tech, prefix, apiBase, preferNative] = await Promise.all([
        getDeviceId(db),
        getSetting<string>(db, SETTING_KEYS.technicianName, DEFAULT_TECHNICIAN_NAME),
        getSetting<string>(db, SETTING_KEYS.baseWorkflowUrlPrefix, ""),
        getSetting<string>(db, SETTING_KEYS.apiBaseUrl, ""),
        getSetting<boolean>(db, SETTING_KEYS.preferBaseNativeApp, true),
      ]);
      if (!active) return;
      setDeviceId(id);
      setTechnicianName(resolveTechnicianName(tech));
      setWorkflowPrefix(prefix);
      setApiBaseUrl(apiBase);
      setPreferBaseNativeApp(preferNative !== false);
      setLoaded(true);
    })();

    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const db = getDb();
    await Promise.all([
      setSetting(db, SETTING_KEYS.technicianName, technicianName.trim()),
      setSetting(db, SETTING_KEYS.baseWorkflowUrlPrefix, workflowPrefix.trim()),
      setSetting(db, SETTING_KEYS.apiBaseUrl, apiBaseUrl.trim()),
      setSetting(db, SETTING_KEYS.preferBaseNativeApp, preferBaseNativeApp),
    ]);
    setSavedNotice("Đã lưu cài đặt thiết bị vào bộ nhớ cục bộ.");
  }

  async function copyDeviceId() {
    if (!deviceId) return;
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopiedDevice(true);
      window.setTimeout(() => setCopiedDevice(false), 2000);
    } catch {
      setCopiedDevice(false);
    }
  }

  const sampleLink = BASE_LINKS[0];
  const previewUrl = sampleLink ? resolveBaseLinkUrl(sampleLink, workflowPrefix) : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-bold leading-tight tracking-tight text-[var(--hp-ink)] sm:text-[26px]">
          Cài đặt thiết bị
        </h1>
        <p className="mt-1 truncate text-xs text-[var(--hp-muted)]">
          Single-User ngoại tuyến — mọi cấu hình &amp; khóa API lưu trực tiếp trên máy này.
        </p>
      </div>

      {/* Grouped Inset Quick Menu */}
      <nav aria-label="Mục lục cài đặt" className="hp-panel overflow-hidden divide-y divide-[var(--hp-border)]">
        {SETTINGS_ANCHORS.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="flex min-h-[50px] items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--hp-subpanel)] active:scale-[0.99]"
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-[var(--hp-ink)]">{item.title}</span>
              <span className="block truncate text-xs text-[var(--hp-muted)]">{item.desc}</span>
            </span>
            <IconChevronRight size={17} className="text-[var(--hp-muted)]" />
          </a>
        ))}
      </nav>

      {/* Gửi nhanh Telegram */}
      <TelegramSettingsPanel />

      {/* Thông báo nhắc việc trên máy */}
      <ReminderSettingsPanel />

      {/* Hộp thư IMAP Hợp Phát (dat.nguyen@hopphattech.com.vn · pro207.emailserver.vn:993) */}
      <div id="mail-imap" className="scroll-mt-24">
        <HopphatMailPanel compact />
      </div>

      {/* Đồng bộ Hybrid Cloud (Cloudflare Worker + KV 0 đồng) */}
      <HybridCloudSyncPanel />

      {/* Sao lưu & khôi phục dữ liệu */}
      <BackupRestorePanel />

      {/* Cập nhật ứng dụng tự động (Android APK + Web PWA) */}
      <AppUpdatePanel />

      {/* Giám sát sức khoẻ & Xuất gói chẩn đoán */}
      <AppWatchdogPanel />

      {/* Gắn API AI đa hãng */}
      <div id="ai" className="scroll-mt-24">
        <AiProviderSettingsPanel defaultExpanded />
      </div>

      {!loaded ? (
        <div className="hp-panel p-5 text-sm font-medium text-[var(--hp-muted)]">Đang đọc cấu hình thiết bị…</div>
      ) : (
        <form id="device-config" onSubmit={handleSave} className="hp-panel scroll-mt-24 overflow-hidden divide-y divide-[var(--hp-border)]">
          <div className="px-4 py-3.5 sm:px-5">
            <h2 className="text-[15.5px] font-bold text-[var(--hp-ink)]">Kỹ sư &amp; Địa chỉ kết nối</h2>
            <p className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">
              Tự điền tên kỹ sư lên biên bản PDF, hồ sơ Base.vn và đường dẫn Workflow.
            </p>
          </div>

          <div className="space-y-4 px-4 py-4 sm:px-5">
            {savedNotice ? (
              <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                <IconCheck size={15} />
                <span>{savedNotice}</span>
              </div>
            ) : null}

            <div className="space-y-1">
              <label htmlFor="setting-tech-name" className="block text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
                Họ và tên Kỹ sư Hợp Phát
              </label>
              <input
                id="setting-tech-name"
                type="text"
                value={technicianName}
                onChange={(e) => {
                  setTechnicianName(e.target.value);
                  setSavedNotice(null);
                }}
                placeholder="Ví dụ: Ks. Nguyễn Thành Đạt"
                className="min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3.5 text-sm text-[var(--hp-ink)]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="setting-base-prefix" className="block text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
                Tiền tố URL Base Workflow ({PENDING})
              </label>
              <input
                id="setting-base-prefix"
                type="url"
                value={workflowPrefix}
                onChange={(e) => {
                  setWorkflowPrefix(e.target.value);
                  setSavedNotice(null);
                }}
                placeholder="Ví dụ: https://workflow.base.vn/open"
                className="hp-mono min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3.5 text-sm text-[var(--hp-ink)]"
              />
              <div className="rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)] px-3 py-2 text-xs text-[var(--hp-muted)]">
                Xem trước &ldquo;Mở máy&rdquo;:{" "}
                <code className="hp-mono break-all font-semibold text-[var(--hp-ink)]">
                  {previewUrl ?? (sampleLink?.slug ?? "momayhp-996")}
                </code>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="setting-api-base" className="block text-xs font-bold uppercase tracking-wide text-[var(--hp-muted)]">
                Địa chỉ máy chủ API (tuỳ chọn APK · {online ? "Đang có mạng" : "Đang offline"})
              </label>
              <input
                id="setting-api-base"
                type="url"
                value={apiBaseUrl}
                onChange={(e) => {
                  setApiBaseUrl(e.target.value);
                  setSavedNotice(null);
                }}
                placeholder="Bỏ trống nếu dùng trực tiếp trên Web"
                className="hp-mono min-h-[46px] w-full rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-panel)] px-3.5 text-sm text-[var(--hp-ink)]"
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--hp-border)] bg-[var(--hp-subpanel)]/70 px-3.5 py-3">
              <div className="min-w-0">
                <label
                  htmlFor="setting-prefer-base-native"
                  className="block text-sm font-bold text-[var(--hp-ink)]"
                >
                  Ưu tiên mở app Base 2.0 (Android)
                </label>
                <p className="mt-0.5 text-xs text-[var(--hp-muted)]">
                  Tự động mở thẳng ứng dụng Base 2.0 (<code className="hp-mono">vn.base.next</code>) sau khi copy nội dung; nếu chưa cài sẽ tự mở trên trình duyệt.
                </p>
              </div>
              <button
                id="setting-prefer-base-native"
                type="button"
                role="switch"
                aria-checked={preferBaseNativeApp}
                onClick={() => {
                  const next = !preferBaseNativeApp;
                  setPreferBaseNativeApp(next);
                  void setSetting(getDb(), SETTING_KEYS.preferBaseNativeApp, next);
                  setSavedNotice(
                    next
                      ? "Đã bật ưu tiên mở ứng dụng Base 2.0 trên Android."
                      : "Đã tắt ưu tiên app Base 2.0 — luôn mở link web trên trình duyệt.",
                  );
                }}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  preferBaseNativeApp ? "bg-[#0056b3]" : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    preferBaseNativeApp ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="bg-[var(--hp-subpanel)]/60 px-4 py-3 sm:px-5">
            <button
              type="submit"
              id="btn-save-settings"
              className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#0056b3] px-5 text-sm font-bold text-white transition-transform hover:bg-[#004494] active:scale-[0.98]"
            >
              Lưu thay đổi
            </button>
          </div>
        </form>
      )}

      {/* Device Info — Grouped Inset List */}
      <section aria-labelledby="device-meta-heading" className="hp-panel overflow-hidden divide-y divide-[var(--hp-border)]">
        <div className="px-4 py-3 sm:px-5">
          <h2 id="device-meta-heading" className="text-[15px] font-bold text-[var(--hp-ink)]">
            Thông tin thiết bị
          </h2>
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="text-xs text-[var(--hp-muted)]">Mã thiết bị (device.id)</div>
            <code className="hp-mono mt-0.5 block truncate text-xs font-semibold text-[var(--hp-ink)]">
              {deviceId || "Đang khởi tạo…"}
            </code>
          </div>
          {deviceId ? (
            <button
              type="button"
              onClick={copyDeviceId}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--hp-border-strong)] bg-[var(--hp-subpanel)] px-3 text-xs font-bold text-[var(--hp-ink)] transition-transform hover:border-[var(--hp-blue)] active:scale-[0.98]"
            >
              {copiedDevice ? <IconCheck size={14} /> : <IconCopy size={14} />}
              <span>{copiedDevice ? "Đã chép" : "Sao chép"}</span>
            </button>
          ) : null}
        </div>
        <div className="px-4 py-3 sm:px-5">
          <div className="text-xs text-[var(--hp-muted)]">Phiên bản &amp; Kho IndexedDB</div>
          <div className="hp-mono mt-0.5 text-xs font-semibold text-[var(--hp-ink)]">
            v{APP_VERSION} · {DB_NAME}
          </div>
          <div className="mt-0.5 truncate text-xs text-[var(--hp-muted)]">{COMPANY.legalName}</div>
        </div>
      </section>
    </div>
  );
}
