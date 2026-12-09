/**
 * OFFLINE BACKUP — xuất/nhập JSON & QR ngoại tuyến cho:
 *   Passport (passports), Recipe (40 ô nhớ Windows & danh sách tên Linux/"Add Model"), 7 E-Forms (eforms),
 *   cùng vật tư, phiên hiệu chỉnh và cài đặt.
 *
 * - JSON: `exportBackup(db)` → `serializeBundle()` → file .json; `parseBackupJson()` + `importBackup()`.
 * - QR:   `encodeBundleToQrFrames()` (nén zlib + base64url + chia khung) → `renderQrDataUrls()`;
 *         máy nhận dùng `QrFrameAssembler` ghép từng khung quét được → bundle.
 * - Toàn vẹn: `checksum` = SHA-256 của canonical JSON phần `data` (kiểm khi nhập).
 */
import { strFromU8, strToU8, unzlibSync, zlibSync } from "fflate";
import QRCode from "qrcode";
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  type BackupBundle,
  type BackupCollection,
  type BackupData,
  type ImportReport,
  type ImportStrategy,
  type QrAssemblyProgress,
  type QrFrame,
} from "@/types/contracts";
import { APP_VERSION, SETTING_KEYS, getDeviceId, type TechOpsDB } from "./db";

export const ALL_COLLECTIONS: readonly BackupCollection[] = [
  "passports",
  "recipes",
  "eforms",
  "sparePartItems",
  "sparePartMovements",
  "calibrationSessions",
  "settings",
  "fieldReports",
  "guidedPhotos",
  "hrmHsttRecords",
  "handbookBookmarks",
  "aiInteractions",
  "baseCopyHistory",
  "baseAdvanceTracking",
  "morningBriefings",
  "maintenanceReminders",
] as const;

export const SUPPORTED_BACKUP_SCHEMA_VERSIONS: readonly (1 | typeof BACKUP_SCHEMA_VERSION)[] = [
  1,
  BACKUP_SCHEMA_VERSION,
] as const;

export const BACKUP_COLLECTION_LABELS: Record<BackupCollection, string> = {
  fieldReports: "Biên bản hiện trường",
  guidedPhotos: "Ảnh hiện trường",
  hrmHsttRecords: "Biểu mẫu HRM/HSTT",
  handbookBookmarks: "Đánh dấu Cẩm nang",
  aiInteractions: "Phản hồi AI",
  baseAdvanceTracking: "Tạm ứng 30 ngày",
  baseCopyHistory: "Lịch sử copy Base.vn",
  morningBriefings: "Bản tin sáng 07:00",
  maintenanceReminders: "Lịch bảo dưỡng (nhắc việc)",
  passports: "Hồ sơ máy",
  recipes: "Công thức",
  eforms: "Biểu mẫu E-Form",
  sparePartItems: "Vật tư",
  sparePartMovements: "Xuất/nhập vật tư",
  calibrationSessions: "Phiên hiệu chỉnh",
  settings: "Cài đặt",
};

/** Ngưỡng kích thước đẩy lên Supabase (/api/sync-backup); vượt ngưỡng này sẽ lược guidedPhotos để tránh 413. */
export const SUPABASE_SYNC_MAX_BYTES = 4 * 1024 * 1024;
export const SYNC_PHOTOS_OMITTED_NOTICE = "Ảnh chỉ có trong tệp JSON";

/**
 * Cài đặt riêng tư của người dùng trên máy này: KHÔNG bao giờ rời máy qua bản sao lưu
 * (file JSON, QR, Supabase), KHÔNG nhận từ bản sao lưu của máy khác, và KHÔNG bị xoá khi
 * khôi phục kiểu "replace".
 */
export const PRIVATE_SETTING_KEYS: ReadonlySet<string> = new Set([
  SETTING_KEYS.apiToken,
  SETTING_KEYS.telegramBotToken,
  SETTING_KEYS.employeeBankAccountName,
  SETTING_KEYS.employeeBankAccountNumber,
  SETTING_KEYS.employeeBankName,
  SETTING_KEYS.mailImapPassword,
  SETTING_KEYS.edgeSyncSecret,
]);

function isLocalOnlySetting(key: unknown): boolean {
  return key === SETTING_KEYS.deviceId || (typeof key === "string" && PRIVATE_SETTING_KEYS.has(key));
}

/** Phạm vi chia sẻ nhanh qua QR giữa 2 máy: Passport + Recipe + E-Forms. */
export const FIELD_SHARE_COLLECTIONS: readonly BackupCollection[] = ["passports", "recipes", "eforms"] as const;

// ============================================================================
// Canonical JSON & checksum
// ============================================================================

/** JSON với key sắp xếp ổn định — để checksum không phụ thuộc thứ tự key. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = sortKeys(v);
    }
    return out;
  }
  return value;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", strToU8(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function computeChecksum(data: BackupData): Promise<string> {
  return sha256Hex(canonicalJson(data));
}

// ============================================================================
// Bundle (thuần — không phụ thuộc Dexie)
// ============================================================================

export async function createBackupBundle(
  data: BackupData,
  meta: { deviceId: string; exportedAt?: string; appVersion?: string },
): Promise<BackupBundle> {
  const collections = ALL_COLLECTIONS.filter((c) => data[c] !== undefined);
  const counts: BackupBundle["counts"] = {};
  for (const c of collections) counts[c] = data[c]?.length ?? 0;
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: meta.appVersion ?? APP_VERSION,
    exportedAt: meta.exportedAt ?? new Date().toISOString(),
    deviceId: meta.deviceId,
    collections,
    counts,
    data,
    checksum: await computeChecksum(data),
  };
}

export function serializeBundle(bundle: BackupBundle, pretty = true): string {
  return JSON.stringify(bundle, null, pretty ? 2 : undefined);
}

/**
 * Chuẩn bị gói sao lưu trước khi đồng bộ lên Supabase (/api/sync-backup).
 * Nếu dung lượng JSON lớn hơn `maxBytes` (mặc định 4 MB) và có `guidedPhotos`,
 * lược `guidedPhotos`, tính lại `collections` / `counts` / `checksum` và trả thông báo
 * "Ảnh chỉ có trong tệp JSON".
 */
export async function prepareBundleForCloudSync(
  bundle: BackupBundle,
  maxBytes: number = SUPABASE_SYNC_MAX_BYTES,
): Promise<{
  bundle: BackupBundle;
  omittedPhotos: boolean;
  notice?: string;
  sizeBytes: number;
}> {
  const raw = serializeBundle(bundle, false);
  const rawBytes = strToU8(raw).byteLength;
  const hasPhotos = Array.isArray(bundle.data?.guidedPhotos) && bundle.data.guidedPhotos.length > 0;
  if (rawBytes <= maxBytes || !hasPhotos) {
    return { bundle, omittedPhotos: false, sizeBytes: rawBytes };
  }

  const nextData: BackupData = { ...bundle.data };
  delete nextData.guidedPhotos;
  const nextCollections = ALL_COLLECTIONS.filter((c) => nextData[c] !== undefined);
  const nextCounts: BackupBundle["counts"] = {};
  for (const c of nextCollections) nextCounts[c] = nextData[c]?.length ?? 0;

  const slim: BackupBundle = {
    ...bundle,
    collections: nextCollections,
    counts: nextCounts,
    data: nextData,
    checksum: await computeChecksum(nextData),
  };
  const slimBytes = strToU8(serializeBundle(slim, false)).byteLength;
  return {
    bundle: slim,
    omittedPhotos: true,
    notice: SYNC_PHOTOS_OMITTED_NOTICE,
    sizeBytes: slimBytes,
  };
}

/** Tên file gợi ý: hopphat-techops-backup-20261128-1030.json */
export function backupFileName(bundle: Pick<BackupBundle, "exportedAt">): string {
  const d = new Date(bundle.exportedAt);
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = Number.isNaN(d.getTime())
    ? "unknown"
    : `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  return `${BACKUP_FORMAT}-${stamp}.json`;
}

export type BundleValidation = { ok: true; bundle: BackupBundle } | { ok: false; errors: string[] };

/** Kiểm cấu trúc + checksum. Dùng chung cho client (nhập file/QR) và server (/api/sync-backup). Chấp nhận schemaVersion 1 & 2. */
export async function validateBackupBundle(input: unknown): Promise<BundleValidation> {
  const errors: string[] = [];
  if (!input || typeof input !== "object") return { ok: false, errors: ["Dữ liệu sao lưu không phải object JSON."] };
  const b = input as Partial<BackupBundle>;

  if (b.format !== BACKUP_FORMAT) errors.push(`format phải là "${BACKUP_FORMAT}".`);
  if (
    typeof b.schemaVersion !== "number" ||
    !(SUPPORTED_BACKUP_SCHEMA_VERSIONS as readonly number[]).includes(b.schemaVersion)
  ) {
    errors.push(
      `schemaVersion ${String(b.schemaVersion)} không được hỗ trợ (cần ${SUPPORTED_BACKUP_SCHEMA_VERSIONS.join(" hoặc ")}).`,
    );
  }
  if (typeof b.deviceId !== "string" || !b.deviceId) errors.push("Thiếu deviceId.");
  if (typeof b.exportedAt !== "string" || Number.isNaN(Date.parse(b.exportedAt))) errors.push("exportedAt không hợp lệ.");
  if (typeof b.checksum !== "string" || !/^[0-9a-f]{64}$/.test(b.checksum)) errors.push("checksum không hợp lệ.");
  if (!b.data || typeof b.data !== "object" || Array.isArray(b.data)) {
    errors.push("Thiếu data.");
  } else {
    for (const [key, rows] of Object.entries(b.data)) {
      if (!(ALL_COLLECTIONS as readonly string[]).includes(key)) {
        errors.push(`Collection lạ: ${key}.`);
        continue;
      }
      if (!Array.isArray(rows)) {
        errors.push(`${key} phải là mảng.`);
        continue;
      }
      const idKey = key === "settings" ? "key" : "id";
      rows.forEach((row: unknown, i: number) => {
        if (!row || typeof row !== "object" || typeof (row as Record<string, unknown>)[idKey] !== "string") {
          errors.push(`${key}[${i}] thiếu ${idKey}.`);
        }
      });
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  const actual = await computeChecksum(b.data as BackupData);
  if (actual !== b.checksum) {
    return { ok: false, errors: ["Checksum không khớp — file sao lưu bị hỏng hoặc đã bị sửa."] };
  }
  return { ok: true, bundle: b as BackupBundle };
}

export async function parseBackupJson(text: string): Promise<BundleValidation> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["File không phải JSON hợp lệ."] };
  }
  return validateBackupBundle(parsed);
}

// ============================================================================
// Dexie ↔ Bundle
// ============================================================================

export async function readCollections(db: TechOpsDB, collections: readonly BackupCollection[] = ALL_COLLECTIONS): Promise<BackupData> {
  const data: BackupData = {};
  for (const c of collections) {
    switch (c) {
      case "passports": data.passports = await db.passports.toArray(); break;
      case "recipes": data.recipes = await db.recipes.toArray(); break;
      case "eforms": data.eforms = await db.eforms.toArray(); break;
      case "sparePartItems": data.sparePartItems = await db.sparePartItems.toArray(); break;
      case "sparePartMovements": data.sparePartMovements = await db.sparePartMovements.toArray(); break;
      case "calibrationSessions": data.calibrationSessions = await db.calibrationSessions.toArray(); break;
      case "settings": data.settings = await db.settings.toArray(); break;
      case "fieldReports": data.fieldReports = await db.fieldReports.toArray(); break;
      case "guidedPhotos": data.guidedPhotos = await db.guidedPhotos.toArray(); break;
      case "hrmHsttRecords": data.hrmHsttRecords = await db.hrmHsttRecords.toArray(); break;
      case "handbookBookmarks": data.handbookBookmarks = await db.handbookBookmarks.toArray(); break;
      case "aiInteractions": data.aiInteractions = await db.aiInteractions.toArray(); break;
      case "baseCopyHistory": data.baseCopyHistory = await db.baseCopyHistory.toArray(); break;
      case "baseAdvanceTracking": data.baseAdvanceTracking = await db.baseAdvanceTracking.toArray(); break;
      case "morningBriefings": data.morningBriefings = await db.morningBriefings.toArray(); break;
      case "maintenanceReminders": data.maintenanceReminders = await db.maintenanceReminders.toArray(); break;
    }
  }
  return data;
}

export interface ExportOptions {
  collections?: readonly BackupCollection[];
  /** Chỉ xuất dữ liệu của các passport này (passports, recipes, eforms, movements, sessions, fieldReports lọc theo passportId) */
  passportIds?: string[];
}

export async function exportBackup(db: TechOpsDB, opts: ExportOptions = {}): Promise<BackupBundle> {
  const collections = opts.collections ?? ALL_COLLECTIONS;
  const data = await readCollections(db, collections);
  if (opts.passportIds) {
    const ids = new Set(opts.passportIds);
    const keep = (pid: string | null | undefined) => pid != null && ids.has(pid);
    if (data.passports) data.passports = data.passports.filter((p) => ids.has(p.id));
    if (data.recipes) data.recipes = data.recipes.filter((r) => keep(r.passportId));
    if (data.eforms) data.eforms = data.eforms.filter((e) => keep(e.passportId));
    if (data.sparePartMovements) data.sparePartMovements = data.sparePartMovements.filter((m) => keep(m.passportId));
    if (data.calibrationSessions) data.calibrationSessions = data.calibrationSessions.filter((s) => keep(s.passportId));
    if (data.fieldReports) data.fieldReports = data.fieldReports.filter((r) => keep(r.passportId));
  }
  // Không bao giờ xuất token API và thông tin tài khoản ngân hàng trong backup.
  if (data.settings) data.settings = data.settings.filter((s) => !PRIVATE_SETTING_KEYS.has(s.key));
  return createBackupBundle(data, { deviceId: await getDeviceId(db) });
}

type Row = { updatedAt?: string; createdAt?: string; receivedAt?: string };

function rowTimestamp(row: Row): string {
  return row.updatedAt ?? row.createdAt ?? row.receivedAt ?? "";
}

/** last-write-wins theo updatedAt (hoặc createdAt với bảng như guidedPhotos). */
function isNewer(incoming: Row, existing: Row | undefined): boolean {
  if (!existing) return true;
  return rowTimestamp(incoming) > rowTimestamp(existing);
}

/**
 * Nhập bundle vào Dexie trong 1 transaction.
 * - "merge":   giữ bản mới hơn theo updatedAt (mặc định).
 * - "replace": xoá sạch các collection có trong bundle rồi ghi lại.
 * `device.id` của máy hiện tại không bao giờ bị ghi đè.
 */
export async function importBackup(db: TechOpsDB, bundle: BackupBundle, strategy: ImportStrategy = "merge"): Promise<ImportReport> {
  const report: ImportReport = { strategy, inserted: {}, updated: {}, skipped: {}, errors: [] };
  const tables = bundle.collections.map((c) => db.table(c));

  await db.transaction("rw", tables, async () => {
    for (const c of bundle.collections) {
      const table = db.table(c);
      const keyName = c === "settings" ? "key" : "id";
      let rows = (bundle.data[c] ?? []) as unknown as (Row & Record<string, unknown>)[];
      // Mã thiết bị và cài đặt riêng tư chỉ thuộc máy này: không nhận từ bundle (có thể là của kỹ sư khác).
      if (c === "settings") rows = rows.filter((r) => !isLocalOnlySetting(r[keyName]));

      if (strategy === "replace") {
        if (c === "settings") {
          await table.filter((r: { key?: unknown }) => !isLocalOnlySetting(r.key)).delete();
        } else {
          await table.clear();
        }
        await table.bulkPut(rows);
        report.inserted[c] = rows.length;
        continue;
      }

      let ins = 0;
      let upd = 0;
      let skip = 0;
      const existing = (await table.bulkGet(rows.map((r) => r[keyName] as string))) as (Row | undefined)[];
      const toPut: Record<string, unknown>[] = [];
      rows.forEach((row, i) => {
        const current = existing[i];
        if (!current) {
          ins++;
          toPut.push(row);
        } else if (isNewer(row, current)) {
          upd++;
          toPut.push(row);
        } else {
          skip++;
        }
      });
      if (toPut.length > 0) await table.bulkPut(toPut);
      report.inserted[c] = ins;
      report.updated[c] = upd;
      report.skipped[c] = skip;
    }
  });
  return report;
}

// ============================================================================
// QR ngoại tuyến (nhiều khung)
// ============================================================================

/** Khung QR: "HPQR1|<transferId>|<index>/<total>|<payload>" */
export const QR_PREFIX = "HPQR1";
/** Ký tự payload mỗi khung — đủ nhỏ để camera điện thoại quét ổn định. Tham số app, chỉnh được. */
export const DEFAULT_QR_CHUNK_CHARS = 800;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function randomTransferId(): string {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 6).toUpperCase();
}

export function formatQrFrame(frame: QrFrame): string {
  return `${QR_PREFIX}|${frame.transferId}|${frame.index}/${frame.total}|${frame.payload}`;
}

export function parseQrFrame(text: string): QrFrame | null {
  const m = /^HPQR1\|([0-9A-Z]{1,12})\|(\d+)\/(\d+)\|([A-Za-z0-9_-]*)$/.exec(text.trim());
  if (!m?.[1] || !m[2] || !m[3] || m[4] === undefined) return null;
  const index = Number(m[2]);
  const total = Number(m[3]);
  if (index < 1 || total < 1 || index > total) return null;
  return { transferId: m[1], index, total, payload: m[4] };
}

/** Nén bundle → danh sách chuỗi khung QR. */
export function encodeBundleToQrFrames(
  bundle: BackupBundle,
  opts: { chunkChars?: number; transferId?: string } = {},
): string[] {
  const chunk = Math.max(100, Math.floor(opts.chunkChars ?? DEFAULT_QR_CHUNK_CHARS));
  const transferId = opts.transferId ?? randomTransferId();
  const payload = bytesToBase64Url(zlibSync(strToU8(serializeBundle(bundle, false)), { level: 9 }));
  const total = Math.max(1, Math.ceil(payload.length / chunk));
  const frames: string[] = [];
  for (let i = 0; i < total; i++) {
    frames.push(formatQrFrame({ transferId, index: i + 1, total, payload: payload.slice(i * chunk, (i + 1) * chunk) }));
  }
  return frames;
}

/** Ảnh QR (data URL PNG) cho từng khung — chạy được cả trình duyệt lẫn Node. */
export async function renderQrDataUrls(frames: string[], opts: { width?: number } = {}): Promise<string[]> {
  return Promise.all(
    frames.map((f) => QRCode.toDataURL(f, { errorCorrectionLevel: "M", margin: 2, width: opts.width ?? 512 })),
  );
}

/** Ghép khung QR quét được (thứ tự bất kỳ, bỏ trùng) → bundle đã kiểm checksum. */
export class QrFrameAssembler {
  private transferId: string | null = null;
  private total: number | null = null;
  private readonly parts = new Map<number, string>();

  /** Trả về tiến độ; ném lỗi nếu khung thuộc lượt truyền khác (gọi reset() để đổi lượt). */
  add(text: string): QrAssemblyProgress {
    const frame = parseQrFrame(text);
    if (!frame) throw new Error("Mã QR không phải khung sao lưu Hopphat TechOps (HPQR1).");
    if (this.transferId && frame.transferId !== this.transferId) {
      throw new Error(`Khung thuộc lượt truyền ${frame.transferId}, đang ghép lượt ${this.transferId}.`);
    }
    if (this.total !== null && frame.total !== this.total) throw new Error("Tổng số khung không khớp.");
    this.transferId = frame.transferId;
    this.total = frame.total;
    this.parts.set(frame.index, frame.payload);
    return this.progress();
  }

  progress(): QrAssemblyProgress {
    const missing: number[] = [];
    if (this.total !== null) for (let i = 1; i <= this.total; i++) if (!this.parts.has(i)) missing.push(i);
    return {
      transferId: this.transferId,
      received: this.parts.size,
      total: this.total,
      missing,
      complete: this.total !== null && missing.length === 0,
    };
  }

  async assemble(): Promise<BundleValidation> {
    const p = this.progress();
    if (!p.complete || this.total === null) return { ok: false, errors: [`Còn thiếu khung: ${p.missing.join(", ")}.`] };
    let payload = "";
    for (let i = 1; i <= this.total; i++) payload += this.parts.get(i) ?? "";
    let json: string;
    try {
      json = strFromU8(unzlibSync(base64UrlToBytes(payload)));
    } catch {
      return { ok: false, errors: ["Giải nén dữ liệu QR thất bại — quét lại các khung."] };
    }
    return parseBackupJson(json);
  }

  reset(): void {
    this.transferId = null;
    this.total = null;
    this.parts.clear();
  }
}
