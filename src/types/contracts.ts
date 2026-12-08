/**
 * Hopphat TechOps Pro v2 — HỢP ĐỒNG DỮ LIỆU DÙNG CHUNG (Track A ↔ Track B)
 *
 * Owner: Track A. Track B chỉ `import type { ... } from "@/types/contracts"`, KHÔNG sửa file này.
 * Cần thêm/đổi field → ghi yêu cầu vào Hộp thư bàn giao trong AGENT_BOARD.md.
 *
 * Quy ước:
 *  - Mọi mốc thời gian là chuỗi ISO 8601 (`new Date().toISOString()`).
 *  - Mọi `id` là chuỗi (UUID v4 từ `newId()` trong `@/lib/db`).
 *  - Thông số chưa có nguồn: giá trị `null` + status "pending" + ghi chú "Đang cập nhật từ Kỹ sư trưởng".
 *  - Thông số mâu thuẫn giữa các nguồn: status "discrepancy" + DataFlag kind "DISCREPANCY".
 */

export const CONTRACTS_VERSION = "2.7.0" as const;

// ============================================================================
// 1. Trạng thái dữ liệu
// ============================================================================

/**
 * verified    — theo dữ liệu Kỹ sư trưởng / tài liệu nội bộ đã cung cấp.
 * pending     — chưa có nguồn: "Đang cập nhật từ Kỹ sư trưởng".
 * discrepancy — các nguồn mâu thuẫn, KHÔNG được tự chọn một giá trị.
 * reference   — tham chiếu tài liệu hãng (vd. manual biến tần), cần đối chiếu đúng model trên máy.
 */
export type DataStatus = "verified" | "pending" | "discrepancy" | "reference";

export type DataFlagKind = "DISCREPANCY" | "PENDING" | "VERIFY";

export interface DataFlag {
  kind: DataFlagKind;
  /** Đã bao gồm tiền tố, vd "[DISCREPANCY] 128 vs 64 súng" */
  message: string;
  /** key của SpecEntry / field liên quan */
  field?: string;
  /** Các giá trị mâu thuẫn, giữ nguyên văn nguồn */
  values?: string[];
}

export interface SpecEntry {
  key: string;
  label: string;
  value: string | number | null;
  unit?: string;
  status: DataStatus;
  note?: string;
  /** Các giá trị thay thế khi status = "discrepancy" */
  alternatives?: string[];
}

// ============================================================================
// 2. Công ty & liên kết Base.vn
// ============================================================================

export interface CompanyInfo {
  legalName: string;
  shortName: string;
  address: string;
  addressParts: { street: string; area: string; ward: string; city: string };
  taxCode: string;
  hotline: string;
  /** Dạng href `tel:` */
  hotlineTel: string;
  website: string;
  websiteUrl: string;
}

export type BaseLinkKey =
  | "mo-may"
  | "giao-chay-thu-nghiem-thu"
  | "kiem-tra-bao-duong"
  | "khac-phuc-su-co"
  | "xuat-lenh"
  | "hrm";

export interface BaseLink {
  key: BaseLinkKey;
  label: string;
  kind: "workflow" | "hrm";
  /** Giữ nguyên văn nguồn */
  slug: string;
  /** URL đầy đủ nếu đã xác nhận; null ⇒ dùng `resolveBaseLinkUrl(link, prefix)` với tiền tố người dùng cài */
  url: string | null;
  status: DataStatus;
  note?: string;
}

// ============================================================================
// 3. Danh mục máy
// ============================================================================

export type HmiSystem = "windows" | "linux";

export type MachineFamily =
  | "bang-tai-nhan-trang"
  | "nhan-song"
  | "mang-truot"
  | "x-ray"
  | "can-chan-khong"
  | "may-nen-khi";

export type ValveSeries = "LD" | "LT";

export interface MachineModel {
  code: string;
  family: MachineFamily;
  familyLabel: string;
  industry: "dieu";
  /** null ⇒ chưa xác nhận hệ HMI */
  hmiSystem: HmiSystem | null;
  valveSeries: ValveSeries | null;
  specs: SpecEntry[];
  flags: DataFlag[];
  status: DataStatus;
  note?: string;
}

export interface HmiCodeRange {
  from: string;
  to: string;
  prefixes: string[];
  hmiSystem: HmiSystem;
  status: DataStatus;
  note: string;
}

// ============================================================================
// 4. HMI — cây menu & hiệu chỉnh (Dual-HMI)
// ============================================================================

export type CalibrationValue = number | string | boolean;
/** key = HmiControl.id */
export type CalibrationValues = Record<string, CalibrationValue>;

export type HmiControlKind =
  | "menu"
  | "number"
  | "enum"
  | "toggle"
  | "action"
  | "info"
  | "text"
  | "list";

export interface HmiOption {
  value: string;
  /** Nhãn đúng nguyên văn trên HMI */
  label: string;
  note?: string;
}

export interface HmiReference {
  value: number | string;
  label: string;
}

export interface HmiControl {
  /** id ổn định, kebab-case */
  id: string;
  /** Nhãn đúng nguyên văn trên màn hình HMI */
  label: string;
  kind: HmiControlKind;
  default?: CalibrationValue;
  unit?: string;
  range?: { min: number; max: number };
  /** Mức cảnh báo khi vượt range: "error" = giá trị không hợp lệ; "warning" = lệch dải khuyến nghị */
  rangeLevel?: "error" | "warning";
  integer?: boolean;
  options?: HmiOption[];
  references?: HmiReference[];
  note?: string;
  status: DataStatus;
  children?: HmiControl[];
}

export interface WizardStepDef {
  /** 1-based */
  index: number;
  id: string;
  title: string;
  description: string;
  controlIds: string[];
}

export interface WizardSkipCommand {
  /** Cụm lệnh nguyên văn, vd "xuất luôn" (so khớp không dấu, không phân biệt hoa thường) */
  phrase: string;
  fromStep: number;
  toStep: number;
  note: string;
}

export interface WizardDef {
  steps: WizardStepDef[];
  skipCommands: WizardSkipCommand[];
  status: DataStatus;
  note?: string;
}

export type HmiMemoryDef =
  | { kind: "slots"; label: string; count: number }
  | { kind: "named-list"; label: string; addLabel: string };

export type RemoteSupportDef =
  | { kind: "vnc"; buttonLabel: string; codeDigits: number; note: string }
  | { kind: "lan"; menuLabel: string; defaultIp: string; defaultPassword: string; note: string };

export interface HmiProfile {
  system: HmiSystem;
  title: string;
  appliesTo: string;
  controls: HmiControl[];
  wizard: WizardDef;
  memory: HmiMemoryDef;
  remote: RemoteSupportDef;
}

export type IssueLevel = "error" | "warning" | "info";

export interface ValidationIssue {
  level: IssueLevel;
  message: string;
  controlId?: string;
  field?: string;
}

export interface WizardContext {
  modelCode: string | null;
  /** Số van/súng hơi của máy (Linux "Kiểm tra nhanh" 1→N) */
  valveCount: number | null;
}

export interface WizardState {
  system: HmiSystem;
  context: WizardContext;
  /** 1-based */
  currentStep: number;
  totalSteps: number;
  completedSteps: number[];
  skippedSteps: number[];
  values: CalibrationValues;
  issues: ValidationIssue[];
  finished: boolean;
  /** Nhật ký hành động (không có timestamp để reducer thuần) */
  log: string[];
}

export type WizardAction =
  | { type: "SET_VALUE"; controlId: string; value: CalibrationValue }
  | { type: "UNSET_VALUE"; controlId: string }
  | { type: "NEXT" }
  | { type: "BACK" }
  | { type: "GOTO"; step: number }
  | { type: "XUAT_LUON" }
  | { type: "COMMAND"; text: string }
  | { type: "FINISH" }
  | { type: "RESET" };

export interface CalibrationSession {
  id: string;
  passportId: string | null;
  system: HmiSystem;
  modelCode: string | null;
  values: CalibrationValues;
  skippedSteps: number[];
  issues: ValidationIssue[];
  recipeId: string | null;
  notes?: string;
  startedAt: string;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 5. Passport máy & Recipe
// ============================================================================

export type PassportEventKind =
  | "lap-dat"
  | "mo-may"
  | "chay-thu"
  | "nghiem-thu"
  | "bao-duong"
  | "su-co"
  | "thay-vat-tu"
  | "hieu-chinh"
  | "khac";

export interface PassportEvent {
  id: string;
  at: string;
  kind: PassportEventKind;
  summary: string;
  eformId?: string | null;
}

export interface MachinePassport {
  id: string;
  modelCode: string;
  family: MachineFamily | null;
  hmiSystem: HmiSystem | null;
  serial: string;
  customerName: string;
  customerAddress?: string;
  customerContact?: string;
  installDate?: string | null;
  warrantyUntil?: string | null;
  /** Số giờ hoạt động thực tế ("Giờ hđ") để cảnh báo bảo trì định kỳ */
  operatingHours?: number | null;
  /** Mốc giờ bảo trì kế tiếp (mặc định 1500 giờ nếu chưa đặt) */
  nextMaintenanceHours?: number | null;
  /** Windows: 4 số cuối mã "Htrợ từ xa" (VNC) */
  remoteSupportCode?: string | null;
  /** Linux: IP "ĐK từ xa" nếu khác mặc định */
  lanIp?: string | null;
  /** Linux "TT phiên bản": ghi nhận từng bo đã ✓ */
  boardVersions?: { board: string; ok: boolean; version?: string }[];
  notes?: string;
  events: PassportEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface Recipe {
  id: string;
  passportId: string | null;
  hmiSystem: HmiSystem;
  /** Windows: ô "Cđ bộ nhớ" 1..40. Linux: null */
  slot: number | null;
  /** Linux: tên trong danh sách "Cấu hình" (Add Model). Windows: nhãn gợi nhớ */
  name: string;
  product?: string;
  values: CalibrationValues;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 6. Tính mẫu (sample-calculator)
// ============================================================================

export interface SampleInput {
  /** Mẫu đầu vào: khối lượng mẫu & khối lượng hạt lỗi nhặt được (g) */
  feed?: { sampleG: number; defectG: number };
  /** Mẫu thành phẩm (cửa hạt tốt): khối lượng mẫu & hạt lỗi còn sót (g) */
  accept: { sampleG: number; defectG: number };
  /** Mẫu phế (cửa bắn): khối lượng mẫu & hạt tốt lẫn vào (g) */
  reject: { sampleG: number; goodG: number };
  /** Khối lượng toàn mẻ chạy thử (g) — cần để tính % Tỷ lệ thu hồi & cân bằng khối lượng */
  batch?: { feedG?: number; acceptG: number; rejectG: number };
  product?: string;
  note?: string;
}

export interface SampleResult {
  /** % Lỗi đầu vào */
  loiDauVaoPct: number | null;
  loiDauVaoSource: "mau-dau-vao" | "can-bang-khoi-luong" | null;
  /** % Sạch thành phẩm */
  sachThanhPhamPct: number;
  /** % Lẫn hạt tốt trong phế */
  lanHatTotTrongPhePct: number;
  /** % Tỷ lệ thu hồi (null nếu thiếu khối lượng mẻ) */
  tyLeThuHoiPct: number | null;
  /** % sai lệch cân bằng khối lượng mẻ (null nếu thiếu batch.feedG) */
  massBalanceErrorPct: number | null;
  warnings: ValidationIssue[];
}

export type SampleCalcOutcome =
  | { ok: true; result: SampleResult }
  | { ok: false; issues: ValidationIssue[] };

// ============================================================================
// 7. E-Forms (7 biểu mẫu)
// ============================================================================

export type EFormType =
  | "phieu-mo-may"
  | "bb-chay-thu"
  | "bb-giao-nghiem-thu"
  | "form-luu-mau"
  | "phieu-kiem-tra-bao-duong"
  | "phieu-khac-phuc-su-co"
  | "phieu-xuat-lenh-vat-tu";

export type EFormFieldType =
  | "text"
  | "textarea"
  | "number"
  | "percent"
  | "date"
  | "datetime"
  | "select"
  | "checkbox"
  | "signature-name";

export type EFormFieldSource = "sample-calculator" | "passport" | "spare-parts" | "settings" | "calibration";

export interface EFormFieldDef {
  id: string;
  label: string;
  type: EFormFieldType;
  required?: boolean;
  unit?: string;
  options?: string[];
  /** Field được tự điền từ engine nào */
  source?: EFormFieldSource;
  note?: string;
}

export interface EFormDefinition {
  type: EFormType;
  title: string;
  shortTitle: string;
  baseLinkKey: BaseLinkKey | null;
  description: string;
  fields: EFormFieldDef[];
  status: DataStatus;
  note?: string;
}

export type EFormFieldValue = string | number | boolean | null;

export type EFormStatus = "nhap" | "hoan-tat" | "da-gui-base";

export interface EFormRecord {
  id: string;
  type: EFormType;
  passportId: string | null;
  status: EFormStatus;
  values: Record<string, EFormFieldValue>;
  submittedToBaseAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 8. Vật tư mang theo xe (spare-parts-log)
// ============================================================================

export interface SparePartItem {
  id: string;
  code: string;
  name: string;
  unit: string;
  series: ValveSeries | null;
  /** Tồn tối thiểu mong muốn trên xe (người dùng tự đặt) */
  minOnVehicle: number | null;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

/** nap-xe: lấy từ kho lên xe; xuat-dung: dùng cho máy khách; tra-kho: trả về kho; dieu-chinh: kiểm kê (+/-) */
export type SparePartMovementKind = "nap-xe" | "xuat-dung" | "tra-kho" | "dieu-chinh";

export interface SparePartMovement {
  id: string;
  itemId: string;
  kind: SparePartMovementKind;
  /** > 0 cho nap-xe/xuat-dung/tra-kho; ≠ 0 (có dấu) cho dieu-chinh */
  qty: number;
  at: string;
  passportId: string | null;
  customerName?: string;
  machineSerial?: string;
  reason?: string;
  eformId?: string | null;
  /** Đã copy sang quy trình "Xuất lệnh" Base.vn lúc nào */
  exportedToXuatLenhAt: string | null;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleStockLine {
  item: SparePartItem;
  onHand: number;
  loaded: number;
  used: number;
  returned: number;
  adjusted: number;
  belowMin: boolean;
  negative: boolean;
}

// ============================================================================
// 9. Chẩn đoán phần cứng
// ============================================================================

export interface InverterFault {
  /** "Err02" … "Err14" */
  code: string;
  name: string;
  causes: string[];
  checks: string[];
  status: DataStatus;
  note?: string;
}

export interface DipSwitchRule {
  board: string;
  switchNo: number;
  position: "ON" | "OFF";
  appliesTo: "camera-mat-sau" | "camera-mat-truoc";
  meaning: string;
  status: DataStatus;
  note?: string;
}

export interface ValvePartRule {
  series: ValveSeries;
  /** Tiền tố mã máy áp dụng, vd ["BS","BF"] */
  appliesToPrefixes: string[];
  label: string;
  /** Mã phụ tùng đầy đủ — rỗng khi chưa có nguồn */
  partNumbers: string[];
  status: DataStatus;
  note?: string;
}

// ============================================================================
// 10. Sao lưu ngoại tuyến (offline-backup)
// ============================================================================

export const BACKUP_FORMAT = "hopphat-techops-backup" as const;
export const BACKUP_SCHEMA_VERSION = 2 as const;

export type BackupCollection =
  | "passports"
  | "recipes"
  | "eforms"
  | "sparePartItems"
  | "sparePartMovements"
  | "calibrationSessions"
  | "settings"
  | "fieldReports"
  | "guidedPhotos"
  | "hrmHsttRecords"
  | "handbookBookmarks"
  | "aiInteractions"
  | "baseCopyHistory"
  | "baseAdvanceTracking"
  | "morningBriefings"
  | "maintenanceReminders";

export interface SettingEntry {
  key: string;
  /** JSON-serializable */
  value: unknown;
  updatedAt: string;
}

export interface BackupData {
  passports?: MachinePassport[];
  recipes?: Recipe[];
  eforms?: EFormRecord[];
  sparePartItems?: SparePartItem[];
  sparePartMovements?: SparePartMovement[];
  calibrationSessions?: CalibrationSession[];
  settings?: SettingEntry[];
  fieldReports?: FieldReport[];
  guidedPhotos?: GuidedPhotoRecord[];
  hrmHsttRecords?: HptOfficialFormRecord[];
  handbookBookmarks?: HandbookBookmark[];
  aiInteractions?: AiInteraction[];
  /** Từ CONTRACTS 2.6.0 (Dexie v6, phân hệ /base-docs) */
  baseCopyHistory?: BaseCopyHistoryRecord[];
  baseAdvanceTracking?: BaseAdvanceRecord[];
  morningBriefings?: MorningBriefingRecord[];
  /** Từ CONTRACTS 2.7.0 (Dexie v7, nhắc việc trên máy) */
  maintenanceReminders?: MaintenanceReminder[];
}

export interface BackupBundle {
  format: typeof BACKUP_FORMAT;
  schemaVersion: 1 | typeof BACKUP_SCHEMA_VERSION;
  appVersion: string;
  exportedAt: string;
  deviceId: string;
  collections: BackupCollection[];
  counts: Partial<Record<BackupCollection, number>>;
  data: BackupData;
  /** SHA-256 hex của canonical JSON của `data` */
  checksum: string;
}

export type ImportStrategy = "merge" | "replace";

export interface ImportReport {
  strategy: ImportStrategy;
  inserted: Partial<Record<BackupCollection, number>>;
  updated: Partial<Record<BackupCollection, number>>;
  skipped: Partial<Record<BackupCollection, number>>;
  errors: string[];
}

export interface QrFrame {
  transferId: string;
  /** 1-based */
  index: number;
  total: number;
  payload: string;
}

export interface QrAssemblyProgress {
  transferId: string | null;
  received: number;
  total: number | null;
  missing: number[];
  complete: boolean;
}

// ============================================================================
// 11. API contracts (/api/ai/copilot, /api/ai/vision, /api/sync-backup)
// ============================================================================

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "PAYLOAD_TOO_LARGE"
  | "CHECKSUM_MISMATCH"
  | "AI_NOT_CONFIGURED"
  | "SUPABASE_NOT_CONFIGURED"
  | "RATE_LIMITED"
  | "REFUSED"
  | "UPSTREAM_ERROR";

export interface ApiError {
  ok: false;
  error: ApiErrorCode;
  message: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export type AiProviderId =
  | "auto"
  | "gemini"
  | "vertex"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "deepseek"
  | "groq"
  | "xai"
  | "mistral"
  | "perplexity"
  | "ollama"
  | "custom";

export type AiProtocol = "gemini" | "anthropic" | "openai-compat";

export interface AiProviderPreset {
  id: Exclude<AiProviderId, "auto">;
  label: string;
  vendor: string;
  protocol: AiProtocol;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: readonly string[];
  keyPlaceholder: string;
  keyPrefixHints: readonly string[];
  requiresKey: boolean;
  supportsVision: boolean;
  docsUrl: string;
  note: string;
}

export interface UserAiConfig {
  enabled: boolean;
  provider: AiProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
  updatedAt?: string;
}

export interface AiConnectionTestResult {
  ok: boolean;
  provider: Exclude<AiProviderId, "auto">;
  providerLabel: string;
  model: string;
  latencyMs: number;
  reply?: string;
  error?: string;
}

export interface CopilotRequest {
  question: string;
  /** Tối đa 20 lượt gần nhất */
  history?: ChatTurn[];
  context?: {
    modelCode?: string;
    hmiSystem?: HmiSystem;
    /** Tóm tắt passport/hiện trường do UI tự soạn */
    passportSummary?: string;
    /** Màn hình/menu HMI đang thao tác */
    screen?: string;
  };
  /** Cấu hình API AI đa hãng do người dùng gắn trực tiếp trong app (BYOK) */
  providerConfig?: UserAiConfig;
  /** Đoạn tri thức truy xuất trên máy (RAG) gửi kèm — tối đa 8 đoạn */
  knowledge?: KnowledgeSnippet[];
  /** Cho phép AI tra cứu web trực tiếp khi trả lời (cần mạng, chỉ đường Claude) */
  webSearch?: boolean;
  /** "fast": trả lời nhanh (effort thấp) · "deep": suy luận kỹ (effort cao). Mặc định "fast". */
  mode?: "fast" | "deep";
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number | null;
}

export interface CopilotResponse {
  ok: true;
  answer: string;
  model: string;
  stopReason: string | null;
  usage: AiUsage;
  /** Nguồn đã dùng: tri thức trên máy, ca hiện trường, trang web tra cứu */
  sources?: AiSource[];  /** Id nhật ký hỏi đáp trên thiết bị (để kỹ sư đánh giá / sửa câu trả lời) */
  interactionId?: string;
}

export type VisionTask = "auto" | "hmi-screen" | "nameplate" | "alarm" | "product-sample";

export type VisionMediaType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

export interface VisionRequest {
  /** base64 thuần (không có tiền tố data:) */
  imageBase64: string;
  mediaType: VisionMediaType;
  task?: VisionTask;
  hint?: { modelCode?: string; hmiSystem?: HmiSystem; note?: string };
  /** Cấu hình API AI đa hãng do người dùng gắn trực tiếp trong app (BYOK) */
  providerConfig?: UserAiConfig;
}

export interface VisionReading {
  label: string;
  value: string;
  unit: string | null;
  confidence: "high" | "medium" | "low";
}

export interface VisionNameplate {
  brand: string | null;
  model: string | null;
  serial: string | null;
  voltage: string | null;
  power: string | null;
  manufactureDate: string | null;
}

export interface VisionAnalysis {
  detectedType: "hmi-windows" | "hmi-linux" | "nameplate" | "alarm-screen" | "product-sample" | "other";
  hmiSystem: HmiSystem | null;
  screenTitle: string | null;
  readings: VisionReading[];
  nameplate: VisionNameplate | null;
  alarmCodes: string[];
  summary: string;
  uncertainties: string[];
}

export interface VisionEnrichment {
  matchedModel: MachineModel | null;
  inverterFaults: InverterFault[];
  readingIssues: ValidationIssue[];
}

export interface VisionResponse {
  ok: true;
  analysis: VisionAnalysis;
  enrichment: VisionEnrichment;
  model: string;
  usage: AiUsage;
}

export interface SyncBackupPostResponse {
  ok: true;
  id: string;
  checksum: string;
  storedAt: string;
  deduplicated: boolean;
  warning?: string;
  omittedCollections?: BackupCollection[];
}

export interface SyncBackupListItem {
  id: string;
  deviceId: string;
  checksum: string;
  exportedAt: string;
  storedAt: string;
  sizeBytes: number;
  counts: Partial<Record<BackupCollection, number>>;
}

export interface SyncBackupListResponse {
  ok: true;
  items: SyncBackupListItem[];
}

export interface SyncBackupGetResponse {
  ok: true;
  id: string;
  storedAt: string;
  bundle: BackupBundle;
}

export type ApiResult<T> = T | ApiError;

// ============================================================================
// 12. Mở rộng Full-Stack Field Lab, Hạ tầng, Troubleshooting, PDF & Kho HP
// ============================================================================

/** Vai trò dùng cho Role Preview Switcher & phân quyền bảo mật dữ liệu nội bộ */
export type UserRole = "field_engineer" | "admin" | "customer";

export type CalibrationRecipe = Recipe;

// --- Tính toán hạ tầng nhà máy (Infrastructure Calculator) ---
export type CashewProcessStage = "nhan-song" | "nhan-trang";
export type PlatformHeightMm = 400 | 600 | 1800;

export interface InfrastructureMachineSelection {
  modelCode: string;
  qty: number;
}

export interface InfrastructureCalcInput {
  machines: InfrastructureMachineSelection[];
  stage: CashewProcessStage;
  platformHeightMm: PlatformHeightMm;
  includeDustSuction: boolean;
}

export interface InfrastructureCalcResult {
  totalMachinePowerKw: number;
  minCompressorHp: number;
  recommendedCompressorTierHp: 10 | 15 | 20 | 30 | 40 | 50 | 60;
  airPressureMpaRange: string;
  lowPressureAlarmMpa: number;
  stabilizerKva: number;
  conveyorRecommendation: string;
  elevatorBeltWidthMm: string;
  dustSystemRecommendation: string;
  platformNote: string;
  groundingWarning: string;
  warnings: string[];
}

// --- Strict 2-Step AI/Rule Calibration Proposal & HMI Guide ---
export interface CalibrationStep1Input {
  modelCode: string;
  keepProduct: string;
  rejectDefect: string;
  sortBySize: boolean;
  xuatLuon: boolean;
}

export interface CalibrationConfirmQuestion {
  id: string;
  question: string;
  options: string[];
  defaultAnswer: string;
}

export interface CalibrationStep1Proposal {
  modelCode: string;
  hmiSystem: HmiSystem;
  nuocBan: string;
  colorChannel: "Xanh lam" | "Trắng" | "Đỏ + Xanh lục";
  colorChannelReason: string;
  suggestedModes: string[];
  confirmQuestions: CalibrationConfirmQuestion[];
  bypassedStep1: boolean;
}

export interface CalibrationStep2Item {
  stepNo: number;
  buttonPath: string[];
  parameterSummary: string;
  detail: string;
}

export interface CalibrationStep2Guide {
  modelCode: string;
  hmiSystem: HmiSystem;
  steps: CalibrationStep2Item[];
  safetyNotes: string[];
}

// --- Optical Wave & Pixel Boundary Validator ---
export interface OpticalCheckInput {
  series: "RC-BS" | "BF";
  redWave: number;
  greenWave: number;
  blueWave: number;
  pixelLeft: number;
  pixelRight: number;
}

export interface OpticalCheckResult {
  passed: boolean;
  waveStatus: "pass" | "fail";
  pixelStatus: "pass" | "fail";
  activePixelSpan: number;
  pixelSumCheck: number;
  issues: ValidationIssue[];
  screwInstructions: string[];
}

// --- Interactive Electrical Schematic ---
export interface ElectricalNode {
  id: string;
  code: string;
  title: string;
  category: "power" | "control" | "camera" | "pneumatic" | "drive";
  svgRect: { x: number; y: number; w: number; h: number };
  voltageIn: string;
  voltageOut: string;
  pinout: string[];
  ledIndicators: string[];
  commonFaults: string[];
  safetyNote?: string;
}

// --- Interactive Troubleshooting Decision Tree ---
export interface TroubleshootingOption {
  label: string;
  nextNodeId: string;
}

export interface TroubleshootingNode {
  id: string;
  prompt: string;
  checkDetail: string;
  isLeaf?: boolean;
  resolution?: string;
  severity?: "normal" | "warning" | "danger";
  options?: TroubleshootingOption[];
}

export interface TroubleshootingTree {
  id: string;
  title: string;
  category: "classic-6" | "x-ray" | "vacuum-lzb";
  symptom: string;
  rootNodeId: string;
  nodes: Record<string, TroubleshootingNode>;
}

// --- 7 Hopphat Field Reports (Signed PDF) & Guided Photos ---
export type HopphatReportType =
  | "khao-sat"
  | "giao-may"
  | "tiep-dia"
  | "kiem-tra-truoc-vh"
  | "chay-thu"
  | "luu-mau"
  | "nghiem-thu";

export interface FieldReport {
  id: string;
  reportType: HopphatReportType;
  title: string;
  projectCode: string;
  passportId: string | null;
  customerName: string;
  customerAddress: string;
  modelCode: string;
  serial: string;
  technicianName: string;
  customerRepName: string;
  date: string;
  values: Record<string, string | number | boolean | null>;
  engineerSignatureDataUrl: string | null;
  customerSignatureDataUrl: string | null;
  status: "nhap" | "hoan-tat";
  createdAt: string;
  updatedAt: string;
}

export interface GuidedPhotoRecord {
  id: string;
  projectCode: string;
  slotKey: string;
  slotLabel: string;
  fileName: string;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
}

// --- Sổ ghi chú HP / Google Drive Knowledge Sync ---
export interface KnowledgeSourceItem {
  id: string;
  title: string;
  kind: "gdrive" | "web";
  driveFileId?: string;
  url: string;
  category: "ky-thuat" | "quy-che" | "web-san-pham";
  internalOnly: boolean;
}

export interface KnowledgeSyncStatus {
  id: string;
  folderId: string;
  syncedAt: string | null;
  totalSources: number;
  verifiedCount: number;
  mode: "live-gdrive" | "offline-manifest";
  note: string;
}

export interface KnowledgeSyncResponse {
  ok: true;
  status: KnowledgeSyncStatus;
  sources: (KnowledgeSourceItem & { synced: boolean; sizeHint?: string })[];
}

// ============================================================================
// 13. Kho tri thức tự học (Knowledge base & learning) — v2.1.0
// ============================================================================

/**
 * Nguồn gốc một đoạn tri thức:
 *  - web-harvest: thu thập tự động từ web theo mã máy (tham chiếu, CHƯA xác minh)
 *  - field-case: ca sự cố / bảo dưỡng / biên bản đã hoàn tất trên máy
 *  - calibration: công thức hiệu chỉnh đã lưu
 *  - engineer-correction: kỹ sư sửa câu trả lời AI
 *  - manual-import: nhập tay từ gói tri thức
 */
export type KnowledgeOrigin = "web-harvest" | "field-case" | "calibration" | "engineer-correction" | "manual-import";

/**
 * Mức tin cậy:
 *  - verified: Kỹ sư trưởng đã xác nhận
 *  - field-verified: từ thực tế hiện trường do kỹ sư ghi nhận
 *  - reference: tham chiếu (web/tài liệu hãng), chưa xác minh — không ghi đè src/data
 */
export type KnowledgeTrust = "verified" | "field-verified" | "reference";

export interface KnowledgeChunk {
  id: string;
  /** SHA-256 hex của nội dung đã chuẩn hoá — khử trùng */
  hash: string;
  title: string;
  content: string;
  sourceUrl: string | null;
  origin: KnowledgeOrigin;
  trust: KnowledgeTrust;
  /** Mã máy liên quan (chuẩn hoá viết hoa), rỗng = chung */
  machineCodes: string[];
  fetchedAt: string;
  updatedAt: string;
}

/** Đoạn tri thức gửi kèm câu hỏi AI */
export interface KnowledgeSnippet {
  title: string;
  content: string;
  sourceUrl: string | null;
  origin: KnowledgeOrigin;
  trust: KnowledgeTrust;
}

export interface AiSource {
  title: string;
  url: string | null;
  origin: KnowledgeOrigin | "web-live" | "static-data";
  trust: KnowledgeTrust;
}

export const KNOWLEDGE_PACK_FORMAT = "hopphat-knowledge-pack" as const;

export interface KnowledgePack {
  format: typeof KNOWLEDGE_PACK_FORMAT;
  version: 1;
  generatedAt: string;
  chunks: KnowledgeChunk[];
  /** SHA-256 hex của canonical JSON phần chunks */
  checksum: string;
}

export interface AiInteraction {
  id: string;
  at: string;
  kind: "copilot" | "vision";
  question: string;
  answer: string;
  machineCode: string | null;
  sources: AiSource[];
  model: string | null;
  rating: "up" | "down" | null;
  /** Câu trả lời đúng do kỹ sư sửa — trở thành tri thức field-verified */
  correction: string | null;
  updatedAt: string;
}

export interface KnowledgeHarvestReport {
  ok: true;
  ranAt: string;
  models: string[];
  inserted: number;
  skipped: number;
  errors: string[];
}

export interface KnowledgeContributeResponse {
  ok: true;
  inserted: number;
  skipped: number;
}

// ============================================================================
// 14. Biểu mẫu chuẩn Công ty Hợp Phát — HSTT (HPT-TCKT-QTTT001) & Base HRM 2026
// ============================================================================

export type HptHsttFormId =
  | "dntt"
  | "dntu-oh"
  | "dntttu-oh"
  | "dntu-ctp"
  | "dntttu-ctp"
  | "qd-cong-tac"
  | "giay-di-duong";

export type HptHrmFormId =
  | "hrm-ot"
  | "hrm-cong-tac"
  | "hrm-nghi-phep"
  | "hrm-vang-mat"
  | "hrm-checkin-out";

export type HptOfficialFormId = HptHsttFormId | HptHrmFormId;

export type HptJobLevelId =
  | "nhan-vien"
  | "truong-nhom"
  | "pho-phong"
  | "truong-phong"
  | "pho-ban"
  | "giam-doc-khoi"
  | "ban-tgd";

export type HptPaymentMethod = "chuyen-khoan" | "tien-mat";

export interface HsttExpenseLine {
  id: string;
  /** Nhóm chi phí chuẩn 1..6 (dành cho Phụ lục 04/05) hoặc STT tự do */
  categoryKey?: string;
  categoryLabel?: string;
  description: string;
  amountVnd: number;
  expenseDate: string;
  invoiceNo: string;
  costGroup: string;
  projectOrNote: string;
}

export interface TravelLegRow {
  id: string;
  fromPlace: string;
  toPlace: string;
  departDate: string;
  arriveDate: string;
  vehicle: string;
  distanceKm: string;
  businessDays: string;
  lodgingReason: string;
}

export interface HptOfficialFormRecord {
  id: string;
  formId: HptOfficialFormId;
  category: "hstt" | "hrm";
  appendixCode: string;
  officialTitle: string;
  /** Số chứng từ chuẩn (VD: ĐNTTTU-CTP/HPT/260116/260519 hoặc .../26/HPT/QĐ) hoặc tiêu đề Base HRM */
  documentCode: string;
  /** Ngày lập dd/mm/yyyy */
  createdDate: string;
  /** Thông tin nhân sự đề nghị */
  employeeName: string;
  employeeCode: string;
  department: string;
  positionTitle: string;
  jobLevelId: HptJobLevelId;
  /** Thông tin dự án / ngân sách (HSTT) */
  projectName: string;
  projectCode: string;
  deptCostCenter: string;
  budgetCode: string;
  paymentDueDate: string;
  advanceVoucherNo: string;
  advanceAmountVnd: number;
  paymentMethod: HptPaymentMethod;
  /** Thông tin tài khoản ngân hàng người nhận tiền */
  bankAccountName: string;
  bankAccountNumber: string;
  bankName: string;
  /** Thời gian & địa điểm công tác / đơn HRM */
  fromDate: string;
  toDate: string;
  businessDaysCount: number;
  destinationOrg: string;
  destinationAddress: string;
  vehicleType: string;
  purposeOrContent: string;
  /** Tham chiếu QĐ công tác cho Giấy đi đường (Phụ lục 07) */
  decisionNumber: string;
  decisionDate: string;
  approvedAmountNote: string;
  /** Chi tiết dòng tiền (Phụ lục 01–05) & Lộ trình (Phụ lục 07) */
  expenseLines: HsttExpenseLine[];
  travelLegs: TravelLegRow[];
  /** Chứng từ gốc đính kèm (danh sách nhãn đã tích) */
  attachments: string[];
  otherAttachmentNote: string;
  /** Trường chuyên biệt Base HRM 2026 */
  hrmSubType: string;
  hrmScheduleName: string;
  hrmShiftMode: "ca-ngay" | "ca-sang" | "ca-chieu" | "theo-gio" | "den-muon" | "ve-som";
  hrmStartTime: string;
  hrmEndTime: string;
  hrmOvernight: boolean;
  hrmLateEarlyMinutes: number;
  hrmDirectManager: string;
  hrmHrFollower: string;
  /** Chữ ký người đề nghị / người làm đơn */
  requesterSignatureDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 15. Cẩm nang hiệu chỉnh 2 bước (Đề xuất → Xác nhận → Hướng dẫn HMI) — v2.2.0
//     Engine thuần: `@/lib/handbook-calibration`. Chỉ bổ sung, không đổi kiểu cũ.
// ============================================================================

export type HandbookBackgroundPlate = "Xanh lam" | "Trắng";
export type HandbookMachineStructure = "mang-truot" | "bang-tai" | "khac";
export type HandbookDefectLevel = "thap" | "trung_binh" | "cao";
export type HandbookPriority = "sach_toi_da" | "giu_nang_suat";

export interface HandbookStep1Input {
  modelCode: string;
  /** Thành phẩm cần giữ (vd. "W320") */
  goodProduct: string;
  /** Lỗi / phế phẩm cần loại (vd. "Lụa kim, Sâu") */
  defectToReject: string;
}

/** Cấu hình máy suy ra từ danh mục offline — không tự bịa khi thiếu nguồn. */
export interface HandbookMachineProfile {
  code: string;
  /** false ⇒ mã máy không có trong danh mục offline */
  known: boolean;
  structure: HandbookMachineStructure;
  decks: 1 | 2;
  /** null ⇒ chưa xác định số máng */
  chutes: number | null;
  /** Ghi chú bảng kênh HMI nội bộ (camera / kênh), null nếu không có */
  channelNote: string | null;
  hmiSystem: HmiSystem | null;
}

export interface HandbookStep1Proposal {
  machine: HandbookMachineProfile;
  summary: string;
  recommendedPass: string;
  /** Phế phẩm / thành phẩm của nước bắn đề xuất theo Cẩm nang (null nếu không có trong bảng) */
  passDetail: { rejects: string; accepts: string } | null;
  backgroundPlate: HandbookBackgroundPlate;
  /** Mã bảng nền trong mục Cđ nền: A = Xanh lam, B = Trắng */
  backgroundCode: "A" | "B";
  backgroundReason: string;
  sortingModes: string[];
  sizeSorting: boolean;
  aiRecommended: boolean;
  priorityNote: string;
  throughputHint: string;
  /** Tối đa 3 câu hỏi xác nhận ngắn trước khi xuất hướng dẫn */
  confirmationQuestions: string[];
  warnings: string[];
}

export interface HandbookConfirmedAnswers {
  inputDefectLevel: HandbookDefectLevel;
  priority: HandbookPriority;
  extraNotes?: string;
}

export type HandbookGuideSectionId = "pre-checks" | "modes" | "sensitivity" | "delay-memory" | "factory-tuning";

export interface HandbookGuideSection {
  id: HandbookGuideSectionId;
  title: string;
  steps: string[];
}

export interface HandbookStep2Guide {
  title: string;
  /** true ⇒ xuất luôn, bỏ qua bước xác nhận */
  bypassedConfirmation: boolean;
  sections: HandbookGuideSection[];
  disclaimer: string;
}

/** Hướng dẫn đã lưu để mở lại offline (bảng Dexie `handbookBookmarks`). */
export interface HandbookBookmark {
  id: string;
  modelCode: string;
  title: string;
  goodProduct: string;
  defectToReject: string;
  guide: HandbookStep2Guide;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// DeepSeek V4.1-Flash AI Agent (Thinking + Web Tools) & Sổ tay tự học
// ============================================================================

/** reasoning_effort của DeepSeek (thinking mode) — app chỉ dùng 2 mức */
export type ThinkingEffort = "high" | "max";

export type MachineSubsystem =
  | "optical"
  | "vfd"
  | "pneumatic"
  | "hmi"
  | "electrical"
  | "mechanical"
  | "other"
  | "ejector"
  | "software"
  | "general";

/** Ca hiện trường đã xử lý thành công, kỹ sư duyệt rồi mới lưu (DB riêng `HopphatLearnedCasesDB`) */
export interface LearnedCase {
  id: string;
  modelCode: string;
  subsystem: MachineSubsystem;
  symptom: string;
  rootCause: string;
  verifiedFix: string;
  parameters?: string;
  tags: string[];
  verifiedByUser: boolean;
  createdAt: string;
  updatedAt: string;
}

export type LearnedCaseDraft = Omit<LearnedCase, "id" | "verifiedByUser" | "createdAt" | "updatedAt">;

export interface CopilotCitation {
  type: "learned_case" | "local_kb" | "web";
  title: string;
  url?: string;
  sourceId?: string;
  snippet?: string;
}

export type ChatAttachmentKind = "image" | "video" | "document";

/** Tệp đính kèm trong khung chat AI (đã xử lý trên máy, không cần mạng). */
export interface ChatAttachment {
  id: string;
  kind: ChatAttachmentKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  /** Ảnh JPEG (data URL) gửi cho model: ảnh đã chuẩn hoá, khung hình trích từ video, hoặc trang PDF dạng ảnh */
  images?: string[];
  /** Văn bản trích từ tệp (PDF, Word, Excel, PowerPoint, CSV, TXT, JSON…) */
  text?: string;
  /** Mô tả ngắn: "Video 0:42 · 8 khung hình", "PDF 12 trang" */
  summary?: string;
  /** Văn bản đã bị cắt bớt vì quá dài */
  truncated?: boolean;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Chuỗi suy luận DeepSeek — BẮT BUỘC gửi lại ở lượt sau khi request có `tools` (thiếu ⇒ HTTP 400) */
  reasoningContent?: string;
  /** `server_tool_calls` của DeepSeek (kèm `signature`) — gửi lại nguyên vẹn ở lượt sau */
  serverToolCalls?: unknown[];
  citations?: CopilotCitation[];
  /** Ảnh dạng data URL (data:image/jpeg;base64,...) */
  imageBase64?: string;
  /** Ảnh / video / tệp đính kèm (từ CONTRACTS 2.4.0) */
  attachments?: ChatAttachment[];
  isOfflineFallback?: boolean;
  createdAt: string;
}

export interface CopilotRequestPayload {
  /** Phân biệt với CopilotRequest (Claude/BYOK) trên cùng route /api/ai/copilot */
  engine: "deepseek";
  messages: CopilotMessage[];
  localContext: string;
  localCitations: CopilotCitation[];
  effort: ThinkingEffort;
  enableWebSearch: boolean;
  modelCodeHint?: string;
  /** API key DeepSeek do người dùng tự gắn (BYOK) — chỉ dùng khi máy chủ chưa đặt DEEPSEEK_API_KEY */
  byokApiKey?: string;
}

export type CopilotStreamEvent =
  | { type: "thinking"; delta: string }
  | { type: "tool_status"; label: string; raw?: unknown }
  | { type: "text"; delta: string }
  | { type: "done"; citations: CopilotCitation[]; serverToolCalls?: unknown[]; isOfflineFallback?: boolean }
  | { type: "error"; message: string };

export interface LocalKbDocument {
  id: string;
  title: string;
  modelCode?: string;
  subsystem?: MachineSubsystem;
  content: string;
  sourceLabel?: string;
}

// ============================================================================
// Phân hệ Hồ sơ & Giấy tờ Base.vn (/base-docs) — Dexie v6 (từ CONTRACTS 2.6.0)
// ============================================================================

/** 7 cổng Base.vn trong `src/data/base-policies.ts` (5 Workflow + Base Request + Base HRM) */
export type BaseWorkflowKey =
  | "mo_may"
  | "giao_may"
  | "kiem_tra"
  | "khac_phuc_su_co"
  | "xuat_lenh"
  | "de_xuat"
  | "cham_cong";

/** Bảng `baseCopyHistory`: nội dung đã sao chép để dán vào Base (giữ 30 bản gần nhất) */
export interface BaseCopyHistoryRecord {
  id: string;
  workflowKey: BaseWorkflowKey;
  workflowLabel: string;
  url: string;
  content: string;
  contextSource?: string;
  createdAt: string;
}

/** Bảng `baseAdvanceTracking`: theo dõi tạm ứng đến khi hoàn ứng */
export interface BaseAdvanceRecord {
  id: string;
  documentCode: string;
  purpose: string;
  customerOrDestination: string;
  amountVnd: number;
  /** yyyy-mm-dd */
  advanceDate: string;
  status: "open" | "settled";
  settledAt?: string;
  note?: string;
  updatedAt: string;
}

export interface MorningBriefingCounts {
  p0: number;
  p1: number;
  p2: number;
  emails: number;
}

/** Bảng `morningBriefings`: Bản tin sáng 07:00 (n8n) lưu trên máy */
export interface MorningBriefingRecord {
  id: string;
  date: string;
  summary: string;
  fullText: string;
  counts: MorningBriefingCounts;
  source?: string;
  receivedAt: string;
}

// ============================================================================
// Nhắc việc & thông báo cục bộ trên máy (Android APK) — Dexie v7 (từ CONTRACTS 2.7.0)
// ============================================================================

/** Loại nhắc việc. Lập lịch hoàn toàn trên máy, không cần mạng/máy chủ. */
export type ReminderKind = "advance" | "hstt" | "checkin" | "checkout" | "maintenance";

/** Giờ dạng "HH:mm" (24 giờ, giờ máy). */
export type ClockTime = string;

/** Thiết lập nhắc việc — lưu ở `settings` khoá `notify.settings`. */
export interface ReminderSettings {
  /** Công tắc tổng */
  enabled: boolean;
  advance: boolean;
  advanceTime: ClockTime;
  hstt: boolean;
  hsttTime: ClockTime;
  checkIn: boolean;
  checkInTime: ClockTime;
  checkOut: boolean;
  checkOutTime: ClockTime;
  /** Ngày làm việc nhắc check-in/out: 0 = CN … 6 = T7 */
  workdays: number[];
  maintenance: boolean;
  maintenanceTime: ClockTime;
  /** Nhắc trước hạn bảo dưỡng bao nhiêu ngày (ngoài nhắc đúng ngày) */
  maintenanceLeadDays: number;
}

/** Bảng `maintenanceReminders`: lịch bảo dưỡng do kỹ sư tự nhập (không suy ra từ dữ liệu hãng). */
export interface MaintenanceReminder {
  id: string;
  customerName: string;
  machineLabel: string;
  passportId?: string;
  /** yyyy-mm-dd */
  dueDate: string;
  /** Lặp lại sau N tháng khi bấm "Đã làm" — người dùng nhập; trống = một lần */
  repeatMonths?: number | null;
  note?: string;
  status: "active" | "done";
  lastDoneAt?: string;
  updatedAt: string;
}

/** Một thông báo đã lập lịch (đầu ra hàm thuần `planReminders`). */
export interface PlannedNotification {
  /** Số nguyên 31-bit, tất định theo `key` (Android cần id kiểu int) */
  id: number;
  key: string;
  kind: ReminderKind;
  title: string;
  body: string;
  /** ISO thời điểm hiển thị */
  at: string;
  /** Trang mở khi bấm thông báo */
  route: string;
}
