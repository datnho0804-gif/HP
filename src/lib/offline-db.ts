/**
 * OFFLINE DB FACADE — Xuất đồng nhất TechOpsDB & các hàm thao tác nhanh cho Passport, Recipe,
 * Biên bản ký tay PDF (FieldReport), Ảnh dự án 6 hạng mục (GuidedPhotoRecord) và Kho tri thức HP.
 */
export {
  APP_VERSION,
  DB_NAME,
  SETTING_KEYS,
  TechOpsDB,
  getDb,
  getDeviceId,
  getSetting,
  newId,
  nowIso,
  setSetting,
} from "./db";
