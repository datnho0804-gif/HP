"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import type { UserRole } from "@/types/contracts";
import { offlineHardNavigationUrl } from "@/lib/offline-nav";

/**
 * Single-User: vai trò khoá cố định là kỹ sư (`field_engineer`, đủ mọi tính năng) và giao diện khoá chế độ sáng.
 * Không còn bộ chọn vai trò / nút Sáng-Tối trên Header. Giá trị cũ trong `settings` (ui.previewRole, ui.darkMode)
 * được bỏ qua, không xoá để không đụng dữ liệu đang lưu trên máy.
 */
interface UiPreferencesState {
  role: UserRole;
  /** Luôn false — giữ lại để các trang cũ không phải đổi điều kiện hiển thị */
  isCustomer: boolean;
  online: boolean;
}

const ENGINEER_ROLE: UserRole = "field_engineer";

const UiPreferencesContext = createContext<UiPreferencesState>({
  role: ENGINEER_ROLE,
  isCustomer: false,
  online: true,
});

function syncNativeStatusBar() {
  if (!Capacitor.isNativePlatform()) return;
  const isDark = document.documentElement.dataset.theme === "dark";
  void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
  void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
}

export function UiPreferencesProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState<boolean>(true);

  useEffect(() => {
    document.documentElement.dataset.theme = "light";
    syncNativeStatusBar();
    const observer = new MutationObserver(() => syncNativeStatusBar());
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    // Bản web (PWA trên máy tính): mất mạng thì bấm link nội bộ ⇒ tải lại cả trang từ service worker.
    const onLinkClick = (ev: MouseEvent) => {
      if (navigator.onLine || process.env.NEXT_PUBLIC_BUILD_TARGET === "capacitor") return;
      const anchor = ev.target instanceof Element ? ev.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const url = offlineHardNavigationUrl(
        {
          href: anchor.href,
          target: anchor.getAttribute("target"),
          download: anchor.hasAttribute("download"),
          button: ev.button,
          metaKey: ev.metaKey,
          ctrlKey: ev.ctrlKey,
          shiftKey: ev.shiftKey,
          altKey: ev.altKey,
          defaultPrevented: ev.defaultPrevented,
        },
        window.location,
        process.env.NEXT_PUBLIC_BASE_PATH ?? "",
      );
      if (!url) return;
      ev.preventDefault();
      ev.stopPropagation();
      window.location.assign(url);
    };
    window.addEventListener("click", onLinkClick, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("click", onLinkClick, true);
    };
  }, []);

  return (
    <UiPreferencesContext.Provider value={{ role: ENGINEER_ROLE, isCustomer: false, online }}>
      {children}
    </UiPreferencesContext.Provider>
  );
}

export function useUiPreferences(): UiPreferencesState {
  return useContext(UiPreferencesContext);
}
