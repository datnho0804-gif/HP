"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { SETTING_KEYS, getDb } from "@/lib/db";
import { normalizeReminderSettings, planReminders, planSignature } from "@/lib/reminders";
import { isNativeNotifySupported, onReminderTapped, syncNativeReminders } from "@/lib/native-notifications";

/** Lập lại lịch mỗi giờ để cửa sổ 14 ngày luôn trượt theo thời gian. */
const RESYNC_MS = 60 * 60 * 1000;

/**
 * Chạy ngầm trong AppShell (không render gì). Chỉ hoạt động trong APK có plugin
 * LocalNotifications; trên web/PWA thoát ngay.
 */
export function ReminderScheduler() {
  const router = useRouter();
  const supported = typeof window !== "undefined" && isNativeNotifySupported();
  const lastSignature = useRef<string>("");

  const source = useLiveQuery(async () => {
    if (!supported) return null;
    const db = getDb();
    const [settingRow, advances, maintenance] = await Promise.all([
      db.settings.get(SETTING_KEYS.notifySettings),
      db.baseAdvanceTracking.where("status").equals("open").toArray(),
      db.maintenanceReminders.where("status").equals("active").toArray(),
    ]);
    return { settings: normalizeReminderSettings(settingRow?.value), advances, maintenance };
  }, [supported]);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    const run = async (force: boolean) => {
      const plan = planReminders({ now: new Date(), ...source });
      const sig = planSignature(plan);
      if (!force && sig === lastSignature.current) return;
      try {
        const n = await syncNativeReminders(plan);
        if (!cancelled && n >= 0) lastSignature.current = sig;
      } catch (err) {
        console.warn("[nhắc việc] lập lịch thất bại", err);
      }
    };
    void run(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") void run(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => void run(false), RESYNC_MS);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [source]);

  useEffect(() => {
    if (!supported) return;
    let handle: { remove: () => Promise<void> } | null = null;
    let disposed = false;
    void onReminderTapped((route) => router.push(route)).then((h) => {
      if (disposed) void h?.remove();
      else handle = h;
    });
    return () => {
      disposed = true;
      void handle?.remove();
    };
  }, [supported, router]);

  return null;
}
