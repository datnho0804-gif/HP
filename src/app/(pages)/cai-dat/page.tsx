"use client";

import { useEffect, useState } from "react";
import { BASE_WORKFLOW_LINKS, BASE_WORKFLOW_PREFIX_SUGGESTION, COMPANY, VERIFY_TAG, resolveBaseLinkUrl } from "@/data";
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

export default function SettingsPage() {
  const [loaded, setLoaded] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [technicianName, setTechnicianName] = useState(DEFAULT_TECHNICIAN_NAME);
  const [workflowPrefix, setWorkflowPrefix] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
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
      const [id, tech, prefix, apiBase] = await Promise.all([
        getDeviceId(db),
        getSetting<string>(db, SETTING_KEYS.technicianName, DEFAULT_TECHNICIAN_NAME),
        getSetting<string>(db, SETTING_KEYS.baseWorkflowUrlPrefix, ""),
        getSetting<string>(db, SETTING_KEYS.apiBaseUrl, ""),
      ]);
      if (!active) return;
      setDeviceId(id);
      setTechnicianName(resolveTechnicianName(tech));
      setWorkflowPrefix(prefix);
      setApiBaseUrl(apiBase);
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
    ]);
    setSavedNotice("Đã lưu cài đặt thiết bị vào bộ nhớ cục bộ (IndexedDB).");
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

  const sampleLink = BASE_WORKFLOW_LINKS[0];
  const previewUrl = sampleLink ? resolveBaseLinkUrl(sampleLink, workflowPrefix) : null;

  return (
    <div className="space-y-6">
      <div>
        <div className="hp-page-kicker">Hệ thống</div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">Cài đặt thiết bị &amp; API AI</h1>
        <p className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-[var(--hp-muted)]">
          Ứng dụng Single-User (không đăng nhập). Mọi thiết lập &amp; API Key AI lưu trực tiếp trên thiết bị của bạn.
        </p>
      </div>

      {/* Sao lưu & khôi phục dữ liệu trên máy (trước khi gỡ / cài lại app) */}
      <BackupRestorePanel />

      {/* Cập nhật ứng dụng tự động (Android APK + Web PWA) */}
      <AppUpdatePanel />

      {/* Giám sát sức khoẻ & Xuất gói chẩn đoán gửi Antigravity */}
      <AppWatchdogPanel />

      {/* Gắn API AI mọi hãng (Gemini, OpenAI, Claude, OpenRouter, DeepSeek, Groq, xAI, Mistral, Ollama...) */}
      <div id="ai" className="scroll-mt-24">
        <AiProviderSettingsPanel defaultExpanded />
      </div>

      {!loaded ? (
        <div className="hp-panel p-5 text-base font-medium text-[#475569]">Đang đọc cấu hình thiết bị…</div>
      ) : (
        <form onSubmit={handleSave} className="hp-panel p-4 sm:p-6 space-y-5">
          {savedNotice ? (
            <div role="status" className="rounded-md border border-[#86efac] bg-[#f0fdf4] px-3.5 py-2.5 text-base font-semibold text-[#166534]">
              ✓ {savedNotice}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label htmlFor="setting-tech-name" className="block text-base font-bold text-[#0f172a]">
              Họ và tên Kỹ sư Hợp Phát
            </label>
            <p className="text-sm text-[#475569]">
              Tự động điền vào trường &ldquo;Kỹ sư Hợp Phát / Kỹ thuật viên&rdquo; trên Biên bản hiện trường, Hồ sơ HRM/HSTT và Form lưu mẫu.
            </p>
            <input
              id="setting-tech-name"
              type="text"
              value={technicianName}
              onChange={(e) => {
                setTechnicianName(e.target.value);
                setSavedNotice(null);
              }}
              placeholder="Ví dụ: Ks. Nguyễn Thành Đạt"
              className="hp-touch w-full rounded-md border border-[#94a3b8] bg-white px-3.5 py-2.5 text-base text-[#0f172a]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="setting-base-prefix" className="block text-base font-bold text-[#0f172a]">
              Tiền tố URL Base Workflow
            </label>
            <p className="text-sm text-[#475569]">
              Cần tài khoản Base để mở thử. Chưa cài thì các nút 5 luồng Workflow ở <strong>Hồ sơ &amp; Giấy tờ Base.vn</strong> chỉ
              sao chép nội dung và mã <code className="hp-mono">slug</code>. Gợi ý{" "}
              <code className="hp-mono">{BASE_WORKFLOW_PREFIX_SUGGESTION.value}</code> lấy từ yêu cầu của chủ dự án,{" "}
              <span className="hp-mono font-semibold">{VERIFY_TAG}</span> vì chưa mở thử được.
            </p>
            {workflowPrefix.trim() !== BASE_WORKFLOW_PREFIX_SUGGESTION.value ? (
              <button
                type="button"
                id="btn-settings-use-suggested-prefix"
                onClick={() => {
                  setWorkflowPrefix(BASE_WORKFLOW_PREFIX_SUGGESTION.value);
                  setSavedNotice(null);
                }}
                className="hp-touch rounded-md border border-[#94a3b8] bg-white px-3.5 py-2 text-sm font-semibold text-[#0f172a] hover:border-[#0056b3]"
              >
                Dùng gợi ý (bấm Lưu thay đổi sau đó)
              </button>
            ) : null}
            <input
              id="setting-base-prefix"
              type="url"
              value={workflowPrefix}
              onChange={(e) => {
                setWorkflowPrefix(e.target.value);
                setSavedNotice(null);
              }}
              placeholder={BASE_WORKFLOW_PREFIX_SUGGESTION.value}
              className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3.5 py-2.5 text-base text-[#0f172a]"
            />
            <div className="rounded border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-sm text-[#334155]">
              Xem trước lối tắt &ldquo;Mở máy&rdquo;:{" "}
              <code className="hp-mono font-semibold text-[#0f172a] break-all">
                {previewUrl ?? (sampleLink?.slug ?? "momayhp-996")}
              </code>
              {previewUrl ? (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 font-semibold text-[#0056b3] underline"
                >
                  Mở thử ↗
                </a>
              ) : (
                <span className="ml-1.5 text-xs text-[#475569]">(chưa ghép URL)</span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="setting-api-base" className="block text-base font-bold text-[#0f172a]">
              Địa chỉ máy chủ API (tùy chọn cho bản Android APK)
            </label>
            <p className="text-sm text-[#475569]">
              Bỏ trống trên bản Web PWA. Chỉ dùng cho tính năng AI Copilot/Vision và Đồng bộ sao lưu (
              <span className="font-semibold">{online ? "Đang có mạng" : "Cần mạng"}</span>).
            </p>
            <input
              id="setting-api-base"
              type="url"
              value={apiBaseUrl}
              onChange={(e) => {
                setApiBaseUrl(e.target.value);
                setSavedNotice(null);
              }}
              placeholder="Bỏ trống nếu dùng trực tiếp trên Web"
              className="hp-touch hp-mono w-full rounded-md border border-[#94a3b8] bg-white px-3.5 py-2.5 text-base text-[#0f172a]"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              id="btn-save-settings"
              className="hp-touch rounded-md bg-[#0056b3] px-5 py-2.5 text-base font-bold text-white hover:bg-[#004494]"
            >
              Lưu thay đổi
            </button>
          </div>
        </form>
      )}

      <section aria-labelledby="device-meta-heading" className="hp-panel p-4 sm:p-5 space-y-3">
        <h2 id="device-meta-heading" className="text-lg font-bold text-[#0f172a]">
          Thông tin thiết bị &amp; Cơ sở dữ liệu cục bộ
        </h2>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className="rounded border border-[#e2e8f0] bg-[#f8fafc] p-3">
            <dt className="text-[#475569]">Mã thiết bị (device.id)</dt>
            <dd className="mt-1 flex items-center justify-between gap-2">
              <code className="hp-mono truncate font-semibold text-[#0f172a]">{deviceId || "Đang khởi tạo…"}</code>
              {deviceId ? (
                <button
                  type="button"
                  onClick={copyDeviceId}
                  className="hp-touch shrink-0 rounded border border-[#cbd5e1] bg-white px-2.5 py-1 text-xs font-semibold text-[#0f172a] hover:bg-[#eaf3fc]"
                >
                  {copiedDevice ? "✓ Đã chép" : "Sao chép"}
                </button>
              ) : null}
            </dd>
          </div>
          <div className="rounded border border-[#e2e8f0] bg-[#f8fafc] p-3">
            <dt className="text-[#475569]">Phiên bản &amp; Kho IndexedDB</dt>
            <dd className="mt-1 hp-mono font-semibold text-[#0f172a]">
              v{APP_VERSION} · {DB_NAME}
            </dd>
            <dd className="mt-1 text-xs text-[#475569]">{COMPANY.legalName}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
