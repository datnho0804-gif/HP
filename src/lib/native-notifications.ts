/**
 * Cầu nối thông báo cục bộ Android (plugin `@capacitor/local-notifications`).
 *
 * Chỉ hoạt động trong APK đã `cap sync` plugin. Trên web/PWA mọi hàm trả về
 * trạng thái "unsupported" và không làm gì — app vẫn chạy bình thường.
 * Lập lịch hoàn toàn trên máy (AlarmManager), không cần mạng hay máy chủ.
 */
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { PlannedNotification } from "@/types/contracts";

export const REMINDER_CHANNEL_ID = "hp-reminders";
export const REMINDER_EXTRA_APP = "hp-reminder";

export type NotifyPermission = "granted" | "denied" | "prompt" | "unsupported";

export function isNativeNotifySupported(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("LocalNotifications");
  } catch {
    return false;
  }
}

function mapPermission(state: string | undefined): NotifyPermission {
  if (state === "granted") return "granted";
  if (state === "denied") return "denied";
  return "prompt";
}

export async function checkNotifyPermission(): Promise<NotifyPermission> {
  if (!isNativeNotifySupported()) return "unsupported";
  try {
    return mapPermission((await LocalNotifications.checkPermissions()).display);
  } catch {
    return "unsupported";
  }
}

/** Android 13+ hiện hộp thoại POST_NOTIFICATIONS; bản cũ hơn trả về granted. */
export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (!isNativeNotifySupported()) return "unsupported";
  try {
    const p = mapPermission((await LocalNotifications.requestPermissions()).display);
    if (p === "granted") await ensureChannel();
    return p;
  } catch {
    return "unsupported";
  }
}

/** Android 12+: báo thức chính xác. Không có quyền ⇒ hệ điều hành có thể trễ vài phút. */
export async function checkExactAlarm(): Promise<"granted" | "denied" | "unknown"> {
  if (!isNativeNotifySupported()) return "unknown";
  try {
    const r = await LocalNotifications.checkExactNotificationSetting();
    return r.exact_alarm === "granted" ? "granted" : "denied";
  } catch {
    return "unknown";
  }
}

export async function openExactAlarmSetting(): Promise<void> {
  if (!isNativeNotifySupported()) return;
  try {
    await LocalNotifications.changeExactNotificationSetting();
  } catch {
    /* máy không hỗ trợ — bỏ qua */
  }
}

let channelReady = false;
async function ensureChannel(): Promise<void> {
  if (channelReady || Capacitor.getPlatform() !== "android") return;
  await LocalNotifications.createChannel({
    id: REMINDER_CHANNEL_ID,
    name: "Nhắc việc",
    description: "Hoàn ứng 30 ngày, chốt HSTT Thứ 5, check-in/out, lịch bảo dưỡng",
    importance: 4,
    visibility: 1,
    vibration: true,
  });
  channelReady = true;
}

/**
 * Thay toàn bộ thông báo đang chờ của app bằng `plan`.
 * App chỉ dùng plugin này cho nhắc việc ⇒ huỷ mọi thông báo chờ rồi lập lại.
 * Trả về số thông báo đã lập; -1 nếu không hỗ trợ / chưa cấp quyền.
 */
export async function syncNativeReminders(plan: readonly PlannedNotification[]): Promise<number> {
  if ((await checkNotifyPermission()) !== "granted") return -1;
  await ensureChannel();
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  }
  if (plan.length === 0) return 0;
  await LocalNotifications.schedule({
    notifications: plan.map((p) => ({
      id: p.id,
      title: p.title,
      body: p.body,
      largeBody: p.body,
      channelId: REMINDER_CHANNEL_ID,
      schedule: { at: new Date(p.at), allowWhileIdle: true },
      extra: { app: REMINDER_EXTRA_APP, route: p.route, kind: p.kind },
    })),
  });
  return plan.length;
}

/** Gửi thử sau 5 giây để kiểm tra quyền & kênh. */
export async function sendTestNotification(): Promise<boolean> {
  if ((await checkNotifyPermission()) !== "granted") return false;
  await ensureChannel();
  await LocalNotifications.schedule({
    notifications: [
      {
        id: 1,
        title: "Hopphat TechOps — thông báo thử",
        body: "Nhắc việc đã hoạt động trên máy này.",
        channelId: REMINDER_CHANNEL_ID,
        schedule: { at: new Date(Date.now() + 5_000), allowWhileIdle: true },
        extra: { app: REMINDER_EXTRA_APP, route: "/cai-dat#nhac-viec", kind: "test" },
      },
    ],
  });
  return true;
}

/** Bấm vào thông báo ⇒ mở đúng trang trong app. */
export async function onReminderTapped(navigate: (route: string) => void): Promise<PluginListenerHandle | null> {
  if (!isNativeNotifySupported()) return null;
  try {
    return await LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
      const extra = action.notification.extra as { app?: string; route?: string } | undefined;
      if (extra?.app === REMINDER_EXTRA_APP && typeof extra.route === "string" && extra.route.startsWith("/")) {
        navigate(extra.route);
      }
    });
  } catch {
    return null;
  }
}
