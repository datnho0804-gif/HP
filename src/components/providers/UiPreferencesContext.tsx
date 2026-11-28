"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { UserRole } from "@/types/contracts";
import { SETTING_KEYS, getDb, getSetting, setSetting } from "@/lib/db";

interface UiPreferencesState {
  role: UserRole;
  isCustomer: boolean;
  darkMode: boolean;
  online: boolean;
  setRole: (role: UserRole) => void;
  toggleDarkMode: () => void;
}

const UiPreferencesContext = createContext<UiPreferencesState>({
  role: "field_engineer",
  isCustomer: false,
  darkMode: false,
  online: true,
  setRole: () => undefined,
  toggleDarkMode: () => undefined,
});

export const ROLE_LABELS: Record<UserRole, string> = {
  field_engineer: "Kỹ sư dịch vụ",
  admin: "Admin",
  customer: "Khách hàng",
};

export function UiPreferencesProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<UserRole>("field_engineer");
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [online, setOnline] = useState<boolean>(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    let active = true;
    (async () => {
      try {
        const db = getDb();
        const [savedRole, savedDark] = await Promise.all([
          getSetting<UserRole>(db, SETTING_KEYS.previewRole, "field_engineer"),
          getSetting<boolean>(db, SETTING_KEYS.darkMode, false),
        ]);
        if (!active) return;
        if (savedRole === "field_engineer" || savedRole === "admin" || savedRole === "customer") {
          setRoleState(savedRole);
        }
        const isDark = Boolean(savedDark);
        setDarkMode(isDark);
        document.documentElement.dataset.theme = isDark ? "dark" : "light";
      } catch {
        // Ignore if IndexedDB unavailable
      }
    })();

    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  function setRole(nextRole: UserRole) {
    setRoleState(nextRole);
    void setSetting(getDb(), SETTING_KEYS.previewRole, nextRole).catch(() => undefined);
  }

  function toggleDarkMode() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.dataset.theme = next ? "dark" : "light";
      void setSetting(getDb(), SETTING_KEYS.darkMode, next).catch(() => undefined);
      return next;
    });
  }

  return (
    <UiPreferencesContext.Provider
      value={{
        role,
        isCustomer: role === "customer",
        darkMode,
        online,
        setRole,
        toggleDarkMode,
      }}
    >
      {children}
    </UiPreferencesContext.Provider>
  );
}

export function useUiPreferences(): UiPreferencesState {
  return useContext(UiPreferencesContext);
}
