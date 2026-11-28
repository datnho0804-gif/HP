"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { ApiClientOptions } from "@/lib/api/client";
import { SETTING_KEYS, getDb, getSetting, setSetting, type TechOpsDB } from "@/lib/db";

/** Trạng thái mạng (navigator.onLine). SSR mặc định coi là online. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

function hasIdb(): boolean {
  return typeof indexedDB !== "undefined";
}

/** useLiveQuery an toàn khi prerender (không có IndexedDB ⇒ undefined = đang tải). */
export function useLive<T>(query: (db: TechOpsDB) => Promise<T> | T, deps: unknown[] = []): T | undefined {
  return useLiveQuery(() => (hasIdb() ? query(getDb()) : undefined), deps);
}

/** Setting key-value trong Dexie, tự cập nhật khi đổi. */
export function useSetting<T>(key: string, fallback: T): [T, (value: T) => Promise<void>, boolean] {
  const row = useLiveQuery(() => (hasIdb() ? getDb().settings.get(key) : undefined), [key], null);
  const loaded = row !== null;
  const value = row && row !== null ? (row.value as T) : fallback;
  const set = useCallback(async (v: T) => setSetting(getDb(), key, v), [key]);
  return [value, set, loaded];
}

/** Đọc setting 1 lần (cho hàm bất đồng bộ ngoài render). */
export async function readSetting<T>(key: string, fallback: T): Promise<T> {
  return getSetting(getDb(), key, fallback);
}

/** true sau khi mount ở client — dùng để tránh lệch SSR/CSR với API chỉ có ở trình duyệt. */
export function useMounted(): boolean {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

/** baseUrl / token cho các hàm trong @/lib/api/client (đọc từ Cài đặt). */
export function useApiOptions(): ApiClientOptions {
  const [baseUrl] = useSetting<string>(SETTING_KEYS.apiBaseUrl, "");
  const [token] = useSetting<string>(SETTING_KEYS.apiToken, "");
  return { baseUrl: baseUrl || null, token: token || null };
}
