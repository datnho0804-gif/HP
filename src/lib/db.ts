import Dexie, { type EntityTable } from "dexie";
import type { ParsedImapEmail } from "@/lib/imap-parser";
import type {
  AiInteraction,
  BaseAdvanceRecord,
  BaseCopyHistoryRecord,
  KnowledgeChunk,
  CalibrationSession,
  EFormRecord,
  FieldReport,
  GuidedPhotoRecord,
  HandbookBookmark,
  HptOfficialFormRecord,
  KnowledgeSyncStatus,
  MachinePassport,
  MaintenanceReminder,
  MorningBriefingRecord,
  Recipe,
  SettingEntry,
  SparePartItem,
  SparePartMovement,
} from "@/types/contracts";

/**
 * IndexedDB (Dexie) — nguồn dữ liệu CHÍNH của app (Offline-First).
 * Supabase chỉ là bản sao lưu / đồng bộ tùy chọn khi có mạng.
 */
export const DB_NAME = "hopphat-techops-v2";
export const APP_VERSION = "3.1.0";
export const DEFAULT_TECHNICIAN_NAME = "Ks. Nguyễn Thành Đạt";
export const DEFAULT_BANK_ACCOUNT_NAME = "NGUYỄN THÀNH ĐẠT";

const LEGACY_PLACEHOLDER_NAMES = new Set([
  "KS. Trần Minh Hợp Phát",
  "Trần Minh Hợp Phát",
  "Kỹ sư Hợp Phát",
]);

export function resolveTechnicianName(saved?: string | null): string {
  const trimmed = typeof saved === "string" ? saved.trim() : "";
  if (!trimmed || LEGACY_PLACEHOLDER_NAMES.has(trimmed)) return DEFAULT_TECHNICIAN_NAME;
  return trimmed;
}

export class TechOpsDB extends Dexie {
  passports!: EntityTable<MachinePassport, "id">;
  recipes!: EntityTable<Recipe, "id">;
  eforms!: EntityTable<EFormRecord, "id">;
  sparePartItems!: EntityTable<SparePartItem, "id">;
  sparePartMovements!: EntityTable<SparePartMovement, "id">;
  calibrationSessions!: EntityTable<CalibrationSession, "id">;
  settings!: EntityTable<SettingEntry, "key">;
  fieldReports!: EntityTable<FieldReport, "id">;
  guidedPhotos!: EntityTable<GuidedPhotoRecord, "id">;
  knowledgeSync!: EntityTable<KnowledgeSyncStatus, "id">;
  knowledgeChunks!: EntityTable<KnowledgeChunk, "id">;
  aiInteractions!: EntityTable<AiInteraction, "id">;
  hrmHsttRecords!: EntityTable<HptOfficialFormRecord, "id">;
  handbookBookmarks!: EntityTable<HandbookBookmark, "id">;
  baseCopyHistory!: EntityTable<BaseCopyHistoryRecord, "id">;
  baseAdvanceTracking!: EntityTable<BaseAdvanceRecord, "id">;
  morningBriefings!: EntityTable<MorningBriefingRecord, "id">;
  maintenanceReminders!: EntityTable<MaintenanceReminder, "id">;
  cachedEmails!: EntityTable<ParsedImapEmail, "id">;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      passports: "id, serial, modelCode, customerName, updatedAt",
      recipes: "id, passportId, hmiSystem, slot, name, updatedAt",
      eforms: "id, type, passportId, status, createdAt, updatedAt",
      sparePartItems: "id, &code, updatedAt",
      sparePartMovements: "id, itemId, kind, at, passportId, exportedToXuatLenhAt, updatedAt",
      calibrationSessions: "id, passportId, system, startedAt, updatedAt",
      settings: "key",
    });

    this.version(2).stores({
      passports: "id, serial, modelCode, customerName, updatedAt",
      recipes: "id, passportId, hmiSystem, slot, name, updatedAt",
      eforms: "id, type, passportId, status, createdAt, updatedAt",
      sparePartItems: "id, &code, updatedAt",
      sparePartMovements: "id, itemId, kind, at, passportId, exportedToXuatLenhAt, updatedAt",
      calibrationSessions: "id, passportId, system, startedAt, updatedAt",
      settings: "key",
      fieldReports: "id, reportType, projectCode, passportId, status, updatedAt",
      guidedPhotos: "id, projectCode, slotKey, createdAt",
      knowledgeSync: "id, syncedAt",
    });

    // v3 — kho tri thức tự học (chỉ thêm bảng, không đổi bảng cũ)
    this.version(3).stores({
      knowledgeChunks: "id, hash, origin, trust, *machineCodes, updatedAt",
      aiInteractions: "id, at, kind, rating, machineCode, updatedAt",
    });

    // v4 — biểu mẫu chuẩn Công ty Hợp Phát (HSTT HPT-TCKT-QTTT001 & Base HRM 2026)
    this.version(4).stores({
      hrmHsttRecords: "id, formId, category, documentCode, employeeCode, updatedAt",
    });

    // v5 — Cẩm nang hiệu chỉnh 2 bước: hướng dẫn đã lưu để mở lại offline (chỉ thêm bảng)
    this.version(5).stores({
      handbookBookmarks: "id, modelCode, updatedAt",
    });

    // v6 — Phân hệ Base.vn (/base-docs) & Bản tin sáng n8n 07:00 (chỉ thêm bảng, giữ nguyên 100% bảng cũ)
    this.version(6).stores({
      baseCopyHistory: "id, workflowKey, createdAt",
      baseAdvanceTracking: "id, documentCode, advanceDate, status, updatedAt",
      morningBriefings: "id, date, receivedAt",
    });

    // v7 — Nhắc việc trên máy: lịch bảo dưỡng do kỹ sư tự nhập (chỉ thêm bảng)
    this.version(7).stores({
      maintenanceReminders: "id, dueDate, status, updatedAt",
    });

    // v8 — Hộp thư IMAP Hợp Phát lưu offline (dat.nguyen@hopphattech.com.vn · chỉ thêm bảng)
    this.version(8).stores({
      cachedEmails: "id, accountEmail, category, receivedAt, unread, syncedAt",
    });
  }
}

let instance: TechOpsDB | null = null;

/** Singleton DB phía trình duyệt. Gọi trong Client Component / effect, KHÔNG gọi khi SSR. */
export function getDb(): TechOpsDB {
  if (typeof indexedDB === "undefined") {
    throw new Error("IndexedDB không khả dụng (đang chạy SSR?) — chỉ gọi getDb() phía client.");
  }
  instance ??= new TechOpsDB();
  return instance;
}

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Settings (key-value)
// ---------------------------------------------------------------------------

export const SETTING_KEYS = {
  deviceId: "device.id",
  technicianName: "user.technicianName",
  employeeCode: "user.employeeCode",
  employeeDepartment: "user.department",
  employeePosition: "user.positionTitle",
  employeeJobLevel: "user.jobLevelId",
  employeeBankAccountName: "user.bankAccountName",
  employeeBankAccountNumber: "user.bankAccountNumber",
  employeeBankName: "user.bankName",
  baseWorkflowUrlPrefix: "base.workflowUrlPrefix",
  apiBaseUrl: "api.baseUrl",
  apiToken: "api.token",
  lastBackupAt: "backup.lastExportAt",
  previewRole: "ui.previewRole",
  darkMode: "ui.darkMode",
  gdriveFolderId: "hp.gdriveFolderId",
  knowledgeLastDailyRunAt: "knowledge.lastDailyRunAt",
  knowledgeLastPackSyncAt: "knowledge.lastPackSyncAt",
  knowledgeLastContributeAt: "knowledge.lastContributeAt",
  aiWebSearch: "ai.webSearch",
  aiMode: "ai.mode",
  aiAutoMemorize: "ai.autoMemorize",
  aiResearchConfig: "ai.researchConfig",
  aiResearchCustomTopics: "ai.researchCustomTopics",
  aiResearchLogs: "ai.researchLogs",
  autoCheckUpdates: "app.autoCheckUpdates",
  updateManifestUrl: "app.updateManifestUrl",
  lastUpdateCheckAt: "app.lastUpdateCheckAt",
  dismissedUpdateVersion: "app.dismissedUpdateVersion",
  notifySettings: "notify.settings",
  telegramBotToken: "telegram.botToken",
  telegramChatId: "telegram.chatId",
  mailImapConfig: "mail.imapConfig",
  mailImapPassword: "mail.imapPassword",
  preferBaseNativeApp: "base.preferNativeApp",
  lastBaseCheckinAt: "base.lastCheckinAt",
  completedNotificationKeys: "notify.completedKeys",
  fieldLabEjectorLogs: "fieldLab.ejectorLogs",
  edgeWorkerUrl: "hybridCloud.workerUrl",
  edgeSyncSecret: "hybridCloud.syncSecret",
  edgeVaultVersion: "hybridCloud.vaultVersion",
  edgeLastSyncAt: "hybridCloud.lastSyncAt",
} as const;

export async function getSetting<T>(db: TechOpsDB, key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export async function setSetting(db: TechOpsDB, key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value, updatedAt: nowIso() });
}

/** ID thiết bị ổn định (sinh 1 lần) — gắn vào mỗi bản backup. */
export async function getDeviceId(db: TechOpsDB): Promise<string> {
  const existing = await getSetting<string | null>(db, SETTING_KEYS.deviceId, null);
  if (existing) return existing;
  const id = newId();
  await setSetting(db, SETTING_KEYS.deviceId, id);
  return id;
}
