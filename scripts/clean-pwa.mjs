// Xoá file service worker do @ducanh2912/next-pwa sinh ra trong public/ (build web)
// trước khi static export cho Capacitor — APK không dùng service worker.
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const dir = "public";
const pattern = /^(sw\.js|workbox-.*\.js|swe-worker-.*\.js|fallback-.*\.js)(\.map)?$/;
let removed = 0;
try {
  for (const name of readdirSync(dir)) {
    if (pattern.test(name)) {
      rmSync(join(dir, name));
      removed++;
    }
  }
} catch (err) {
  if (err?.code !== "ENOENT") throw err;
}
console.log(`[clean-pwa] removed ${removed} generated file(s)`);
