/**
 * Resolves static public asset paths consistently across:
 * - Local/Vercel web (`NEXT_PUBLIC_BASE_PATH = ""`)
 * - Capacitor Android APK (`NEXT_PUBLIC_BASE_PATH = ""`)
 * - GitHub Pages static export (`NEXT_PUBLIC_BASE_PATH = "/HP"`)
 */
export function assetPath(path: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  if (!path) return base;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}`;
}
