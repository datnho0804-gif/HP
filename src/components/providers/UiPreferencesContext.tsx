"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { UserRole } from "@/types/contracts";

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

export function UiPreferencesProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState<boolean>(true);

  useEffect(() => {
    document.documentElement.dataset.theme = "light";
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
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
