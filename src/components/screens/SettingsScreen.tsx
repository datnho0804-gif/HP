"use client";

import { useEffect, useState } from "react";
import { CONTRACTS_VERSION } from "@/types/contracts";
import { APP_VERSION, SETTING_KEYS, getDb, getDeviceId } from "@/lib/db";
import { useSetting } from "../hooks";
import { Button, Card, Field, Notice, PageHeader } from "../ui";

function SettingInput({
  id,
  label,
  hint,
  settingKey,
  placeholder,
  type = "text",
}: {
  id: string;
  label: string;
  hint?: string;
  settingKey: string;
  placeholder?: string;
  type?: "text" | "password" | "url";
}) {
  const [value, setValue, loaded] = useSetting<string>(settingKey, "");
  const [draft, setDraft] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (loaded) setDraft(value);
  }, [loaded, value]);

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        await setValue(draft.trim());
        setSaved(true);
        setTimeout(() => setSaved(false), 1500);
      }}
    >
      <Field label={label} htmlFor={id} hint={hint}>
        <div className="flex gap-2">
          <input
            id={id}
            className="input"
            type={type}
            placeholder={placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoComplete="off"
          />
          <Button type="submit" variant={saved ? "secondary" : "primary"} icon={saved ? "check" : undefined}>
            {saved ? "Đã lưu" : "Lưu"}
          </Button>
        </div>
      </Field>
    </form>
  );
}

export function SettingsScreen() {
  const [deviceId, setDeviceId] = useState<string | null>(null);
  useEffect(() => {
    void getDeviceId(getDb()).then(setDeviceId);
  }, []);
  const isApk = process.env.NEXT_PUBLIC_BUILD_TARGET === "capacitor";

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Cài đặt" subtitle="Ứng dụng cá nhân — không đăng nhập. Cài đặt lưu trên máy này." />

      <Card title="Người dùng">
        <SettingInput id="tech-name" label="Tên kỹ thuật viên" hint="Tự điền vào E-Form và văn bản Xuất lệnh." settingKey={SETTING_KEYS.technicianName} placeholder="Họ tên" />
      </Card>

      <Card title="Base.vn">
        <SettingInput
          id="base-prefix"
          label="Tiền tố URL Base Workflow"
          hint="Ghép với slug để mở thẳng quy trình (vd. tiền tố + momayhp-996). Bỏ trống ⇒ app hiện slug để sao chép."
          settingKey={SETTING_KEYS.baseWorkflowUrlPrefix}
          placeholder="https://…"
          type="url"
        />
      </Card>

      <Card title="Máy chủ API (AI & đồng bộ)">
        {isApk ? (
          <Notice level="info">Bản APK cần địa chỉ máy chủ web đã deploy để dùng Trợ lý AI và đồng bộ Supabase.</Notice>
        ) : (
          <Notice level="info">Bản web dùng chính máy chủ này — để trống nếu không dùng máy chủ khác.</Notice>
        )}
        <div className="mt-3 flex flex-col gap-3">
          <SettingInput id="api-base" label="Địa chỉ máy chủ API" settingKey={SETTING_KEYS.apiBaseUrl} placeholder="https://techops.example.vn" type="url" />
          <SettingInput
            id="api-token"
            label="Token API (tùy chọn)"
            hint="Chỉ cần khi máy chủ bật TECHOPS_API_TOKEN. Không bao giờ được xuất trong file sao lưu."
            settingKey={SETTING_KEYS.apiToken}
            type="password"
          />
        </div>
      </Card>

      <Card title="Thông tin ứng dụng">
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-slate-600">Phiên bản app</dt>
            <dd className="font-mono">{APP_VERSION}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-600">Phiên bản hợp đồng dữ liệu</dt>
            <dd className="font-mono">{CONTRACTS_VERSION}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-600">Bản build</dt>
            <dd>{isApk ? "Android APK (Capacitor)" : "Web / PWA"}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-600">ID thiết bị (gắn vào bản sao lưu)</dt>
            <dd className="break-all font-mono text-sm">{deviceId ?? "…"}</dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
