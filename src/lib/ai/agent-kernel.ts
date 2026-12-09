/**
 * AgentKernel — Lõi AI Agent có Tool-Calling cho Hopphat TechOps Pro (v2.16.0).
 *
 * - Hỗ trợ Tool-Calling qua OpenRouter (`deepseek/deepseek-v4.1-flash-1017`), Google Gemini API
 *   (và mọi endpoint chuẩn OpenAI-compat).
 * - Tự động fallback sang `local-rule-engine` + bộ bóc tách ý định tiếng Việt nội bộ khi offline,
 *   chưa cấu hình API Key, hoặc Cloud lỗi/timeout.
 * - 6 công cụ nội bộ chạy trực tiếp trên Dexie v7/v8, BẮT BUỘC 100% đi qua `BaseActionConfirmProvider`
 *   (hỏi xác nhận 2 chạm trước khi ghi DB, mở Base 2.0 hoặc gửi Telegram).
 */
import baseWorkflows from "@/data/base-workflows.json";
import { BASE_PORTAL_MAP, type BaseWorkflowKey } from "@/data/base-policies";
import { findMachine, inferHmiSystem } from "@/data";
import {
  DEFAULT_TECHNICIAN_NAME,
  SETTING_KEYS,
  getDb,
  getSetting,
  newId,
  nowIso,
  resolveTechnicianName,
  type TechOpsDB,
} from "@/lib/db";
import {
  formatBaseTechnicalReport,
  formatVnDate,
  type BasePrefillReportData,
} from "@/lib/base-integration";
import { addLearnedCase, listLearnedCases } from "@/lib/learned-cases-db";
import { parseLocalDate, toLocalDateString } from "@/lib/reminders";
import {
  MACHINE_SUBSYSTEMS,
  OPENROUTER_CHAT_URL,
  OPENROUTER_DEEPSEEK_MODEL,
} from "@/lib/ai/deepseek-agent";
import { extractMentionedModels } from "@/lib/ai/hopphat-agent";
import { runLocalCopilotFallback } from "@/lib/ai/local-rule-engine";
import { rankLearnedCasesForQuery, type RankedLearnedCase } from "@/lib/ai/phase2-field-automation";
import { getAiProviderPreset, resolveEffectiveAiConfig } from "@/lib/ai/providers";
import type {
  BaseActionConfirmContextValue,
  ExternalActionConfirmRequest,
} from "@/components/providers/BaseActionConfirmProvider";
import type {
  CalibrationValues,
  FieldReport,
  HopphatReportType,
  LearnedCase,
  LearnedCaseDraft,
  MachinePassport,
  MachineSubsystem,
  MaintenanceReminder,
  Recipe,
  UserAiConfig,
} from "@/types/contracts";

// ---------------------------------------------------------------------------
// Types & Constants
// ---------------------------------------------------------------------------

export const AGENT_TOOL_NAMES = [
  "create_base_draft",
  "create_eform_draft",
  "save_machine_recipe",
  "schedule_maintenance_reminder",
  "log_learned_case",
  "send_telegram_summary",
] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

export interface AgentToolPropertySchema {
  type: "string" | "number" | "boolean" | "object" | "array";
  description: string;
  enum?: readonly string[];
  items?: { type: "string" | "number" };
}

export interface AgentToolDefinition {
  name: AgentToolName;
  label: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, AgentToolPropertySchema>;
    required: readonly string[];
  };
}

export interface AgentToolCall {
  id: string;
  name: AgentToolName;
  arguments: Record<string, unknown>;
  /** Tiêu đề hiển thị ngắn gọn trên Action Card */
  title: string;
  /** 2–5 dòng xem trước nội dung kỹ thuật trước khi duyệt */
  previewLines: string[];
  /** Nhãn nút bấm chính trên Action Card */
  actionLabel: string;
}

export interface AgentTurnRequest {
  prompt: string;
  modelCodeHint?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  userConfig?: UserAiConfig | null;
  now?: Date;
  isOnline?: boolean;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** Ép chạy offline (local-rule-engine) — dùng cho chế độ Nội bộ hoặc test */
  forceOffline?: boolean;
  /** Tuỳ chọn truyền danh sách ca thực chiến để test (bỏ trống ⇒ tự đọc `listLearnedCases()`) */
  learnedCases?: readonly LearnedCase[];
}

export interface AgentTurnResponse {
  reply: string;
  toolCalls: AgentToolCall[];
  provider: "openrouter" | "gemini" | "openai-compat" | "local-rule-engine";
  model: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  latencyMs: number;
  /** Ca thực chiến khớp điểm cao từ Trí nhớ Kỹ sư Trưởng (ưu tiên số 1) */
  matchedLearnedCases?: RankedLearnedCase[];
}

/** Cổng xác nhận 2 chạm — tương thích 100% với `useBaseActionConfirm()` từ `BaseActionConfirmProvider`. */
export type AgentConfirmGate = Pick<
  BaseActionConfirmContextValue,
  "confirmAction" | "confirmBaseWorkflow" | "confirmTelegramSend"
>;

export interface AgentExecutionDeps {
  db?: TechOpsDB;
  addLearnedCaseImpl?: (draft: LearnedCaseDraft) => Promise<LearnedCase>;
  now?: Date;
}

export interface AgentToolExecutionResult {
  ok: boolean;
  confirmed: boolean;
  toolName: AgentToolName;
  summary: string;
  recordId?: string;
  route?: string;
  detail?: unknown;
}

const VALID_BASE_WORKFLOW_KEYS: readonly BaseWorkflowKey[] = [
  "khac_phuc_su_co",
  "kiem_tra",
  "giao_may",
  "xuat_lenh",
  "mo_may",
];

const VALID_REPORT_TYPES: readonly HopphatReportType[] = [
  "khao-sat",
  "giao-may",
  "tiep-dia",
  "kiem-tra-truoc-vh",
  "chay-thu",
  "luu-mau",
  "nghiem-thu",
];

// ---------------------------------------------------------------------------
// 6 Tool Definitions (OpenAI / OpenRouter & Gemini compatible)
// ---------------------------------------------------------------------------

export const AGENT_TOOLS: readonly AgentToolDefinition[] = [
  {
    name: "create_base_draft",
    label: "Phiếu Base 2.0",
    description:
      "Tạo bản nháp phiếu chuẩn Base 2.0 (Khắc phục sự cố / Kiểm tra bảo dưỡng / Giao máy nghiệm thu / Xuất lệnh vật tư / Mở máy) để kỹ sư duyệt rồi tự copy & mở app Base 2.0.",
    parameters: {
      type: "object",
      properties: {
        workflowKey: {
          type: "string",
          description: "Loại luồng Base Workflow cần lập phiếu.",
          enum: VALID_BASE_WORKFLOW_KEYS,
        },
        customerName: { type: "string", description: "Tên khách hàng / nhà xưởng." },
        modelCode: { type: "string", description: "Mã máy (VD: P-LQL5, RC7, LQ4, LMS4, NY3...)." },
        serial: { type: "string", description: "Số Serial máy (nếu có)." },
        airPressureMpa: { type: "string", description: "Áp suất khí nén đo được (VD: 0.35 MPa)." },
        voltage: { type: "string", description: "Điện áp đo được (VD: 380V / 220V)." },
        issueSummary: { type: "string", description: "Tóm tắt sự cố / lỗi hiện trường." },
        workDone: { type: "string", description: "Nội dung kiểm tra hoặc xử lý đã thực hiện." },
        sparePartsUsed: { type: "string", description: "Vật tư / linh kiện thay thế hoặc đề nghị xuất." },
      },
      required: ["workflowKey"],
    },
  },
  {
    name: "create_eform_draft",
    label: "Biên bản kỹ thuật PDF",
    description:
      "Điền nháp dữ liệu vào 1 trong 7 Biên bản kỹ thuật PDF (/reports) và lưu nháp vào Dexie để kỹ sư bổ sung chữ ký & xuất PDF.",
    parameters: {
      type: "object",
      properties: {
        reportType: {
          type: "string",
          description: "Loại biên bản kỹ thuật trong 7 mẫu chuẩn Hợp Phát.",
          enum: VALID_REPORT_TYPES,
        },
        customerName: { type: "string", description: "Tên khách hàng / nhà xưởng." },
        customerAddress: { type: "string", description: "Địa chỉ nhà máy." },
        modelCode: { type: "string", description: "Mã model máy." },
        serial: { type: "string", description: "Số serial máy." },
        projectCode: { type: "string", description: "Mã dự án / hợp đồng (nếu có)." },
        customerRepName: { type: "string", description: "Người đại diện khách hàng." },
        values: {
          type: "object",
          description: "Các trường dữ liệu điền sẵn theo mã trường của biên bản (VD: apSuatKhiMpa, dienNguon, nguyenLieuChayThu...).",
        },
        note: { type: "string", description: "Ghi chú thêm cho biên bản." },
      },
      required: ["reportType"],
    },
  },
  {
    name: "save_machine_recipe",
    label: "Lưu cấu hình 40-Slot",
    description:
      "Lưu cấu hình thông số vận hành máy vào 40-Slot Recipe Cloud trên Dexie theo Khách hàng + Model + Serial.",
    parameters: {
      type: "object",
      properties: {
        customerName: { type: "string", description: "Tên khách hàng / nhà xưởng." },
        modelCode: { type: "string", description: "Mã máy (VD: RC6, RC7, P-LQL5, NY3...)." },
        serial: { type: "string", description: "Số serial máy (nếu có)." },
        slot: { type: "number", description: "Ô nhớ 1–40 trên HMI Windows (để trống nếu là máy Linux)." },
        recipeName: { type: "string", description: "Tên gợi nhớ cấu hình (VD: W320 tách lụa tốt)." },
        product: { type: "string", description: "Chủng loại nguyên liệu (VD: Hạt điều W320, Nhân sống...)." },
        values: {
          type: "object",
          description: "Các thông số canh chỉnh (VD: sensitivity, background, airPressureMpa, size...).",
        },
        notes: { type: "string", description: "Ghi chú thực tế tại xưởng." },
      },
      required: ["modelCode", "recipeName"],
    },
  },
  {
    name: "schedule_maintenance_reminder",
    label: "Lịch nhắc bảo dưỡng",
    description:
      "Thêm lịch nhắc bảo dưỡng định kỳ cục bộ trên APK (Dexie `maintenanceReminders` → tự đồng bộ chuông Android LocalNotifications).",
    parameters: {
      type: "object",
      properties: {
        customerName: { type: "string", description: "Tên khách hàng / nhà xưởng." },
        machineLabel: { type: "string", description: "Tên/mã máy và serial (VD: P-LQL5)." },
        dueDate: { type: "string", description: "Ngày đến hạn bảo dưỡng chuẩn ISO yyyy-mm-dd." },
        repeatMonths: { type: "number", description: "Chu kỳ lặp lại theo tháng (nếu có, VD: 3 hoặc 6)." },
        note: { type: "string", description: "Nội dung cần kiểm tra/bảo dưỡng." },
      },
      required: ["customerName", "machineLabel", "dueDate"],
    },
  },
  {
    name: "log_learned_case",
    label: "Lưu ca tự học",
    description:
      "Lưu ca sửa chữa thực tế đã xác nhận thành công vào Sổ tay tự học (`learned-cases-db.ts`) và nhân bản sang Kho tri thức offline.",
    parameters: {
      type: "object",
      properties: {
        modelCode: { type: "string", description: "Mã máy (VD: P-LQL5, RC7, LMS4...)." },
        subsystem: {
          type: "string",
          description: "Phân hệ kỹ thuật liên quan.",
          enum: MACHINE_SUBSYSTEMS,
        },
        symptom: { type: "string", description: "Triệu chứng / hiện tượng lỗi ghi nhận tại xưởng." },
        rootCause: { type: "string", description: "Nguyên nhân gốc đã xác định." },
        verifiedFix: { type: "string", description: "Cách xử lý thực tế đã xác nhận thành công." },
        parameters: { type: "string", description: "Thông số đã chỉnh (nếu có)." },
        tags: {
          type: "array",
          description: "Từ khoá tìm kiếm ngắn gọn.",
          items: { type: "string" },
        },
      },
      required: ["modelCode", "symptom", "verifiedFix"],
    },
  },
  {
    name: "send_telegram_summary",
    label: "Gửi tóm tắt Telegram",
    description:
      "Gửi bản tóm tắt công việc / kết quả sửa chữa sang Telegram Bot (hoặc mở bảng chia sẻ hệ thống khi chưa cấu hình Bot).",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Tiêu đề ngắn gọn của báo cáo." },
        text: { type: "string", description: "Nội dung tóm tắt công việc cần gửi." },
      },
      required: ["text"],
    },
  },
] as const;

export function toOpenAiTools() {
  return AGENT_TOOLS.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

export function toGeminiFunctionDeclarations() {
  const mapType = (t: AgentToolPropertySchema["type"]) => t.toUpperCase();
  return AGENT_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: {
      type: "OBJECT",
      properties: Object.fromEntries(
        Object.entries(tool.parameters.properties).map(([k, v]) => [
          k,
          {
            type: mapType(v.type),
            description: v.description,
            ...(v.enum ? { enum: [...v.enum] } : {}),
            ...(v.items ? { items: { type: v.items.type.toUpperCase() } } : {}),
          },
        ]),
      ),
      required: [...tool.parameters.required],
    },
  }));
}

// ---------------------------------------------------------------------------
// Helpers: Normalization, Card Formatting, & Date/Entity Parsing
// ---------------------------------------------------------------------------

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : fallback;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const parsed = Number(v.trim().replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function isToolName(name: string): name is AgentToolName {
  return (AGENT_TOOL_NAMES as readonly string[]).includes(name);
}

function normalizeWorkflowKey(raw: unknown): BaseWorkflowKey {
  const v = str(raw).toLowerCase().replace(/-/g, "_");
  if ((VALID_BASE_WORKFLOW_KEYS as readonly string[]).includes(v)) return v as BaseWorkflowKey;
  if (v.includes("su_co") || v.includes("loi")) return "khac_phuc_su_co";
  if (v.includes("xuat") || v.includes("vat_tu")) return "xuat_lenh";
  if (v.includes("giao") || v.includes("nghiem")) return "giao_may";
  if (v.includes("mo_may")) return "mo_may";
  return "kiem_tra";
}

function normalizeReportType(raw: unknown): HopphatReportType {
  const v = str(raw).toLowerCase().replace(/_/g, "-");
  if ((VALID_REPORT_TYPES as readonly string[]).includes(v)) return v as HopphatReportType;
  if (v.includes("khao")) return "khao-sat";
  if (v.includes("giao")) return "giao-may";
  if (v.includes("tiep") || v.includes("dia")) return "tiep-dia";
  if (v.includes("truoc") || v.includes("check")) return "kiem-tra-truoc-vh";
  if (v.includes("chay") || v.includes("thu")) return "chay-thu";
  if (v.includes("luu") || v.includes("mau")) return "luu-mau";
  return "nghiem-thu";
}

function findReportTemplate(reportType: HopphatReportType) {
  return (
    baseWorkflows.fieldReportTemplates.find((t) => t.reportType === reportType) ??
    baseWorkflows.fieldReportTemplates[baseWorkflows.fieldReportTemplates.length - 1]!
  );
}

function normalizeIsoDate(raw: unknown, now: Date = new Date()): string {
  const text = str(raw);
  if (parseLocalDate(text)) return text;
  const parsed = extractDateFromVietnamese(text, now);
  if (parsed) return parsed;
  const fallback = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return toLocalDateString(fallback);
}

/** Xây dựng AgentToolCall đầy đủ tiêu đề + previewLines để hiển thị lên Action Card & ConfirmSheet. */
export function buildAgentToolCall(
  name: AgentToolName,
  rawArgs: Record<string, unknown>,
  now: Date = new Date(),
  id?: string,
): AgentToolCall {
  const callId = id || `tc_${newId().slice(0, 8)}`;

  switch (name) {
    case "create_base_draft": {
      const workflowKey = normalizeWorkflowKey(rawArgs.workflowKey);
      const portal = BASE_PORTAL_MAP[workflowKey];
      const args: Record<string, unknown> = {
        workflowKey,
        customerName: str(rawArgs.customerName),
        modelCode: str(rawArgs.modelCode),
        serial: str(rawArgs.serial),
        airPressureMpa: str(rawArgs.airPressureMpa),
        voltage: str(rawArgs.voltage),
        issueSummary: str(rawArgs.issueSummary),
        workDone: str(rawArgs.workDone),
        sparePartsUsed: str(rawArgs.sparePartsUsed),
      };
      const lines = [
        `Luồng Base 2.0: ${portal.label}`,
        args.customerName ? `Khách hàng: ${args.customerName}` : "",
        args.modelCode ? `Thiết bị: ${args.modelCode}${args.serial ? ` · SN ${args.serial}` : ""}` : "",
        args.airPressureMpa ? `Áp suất khí: ${args.airPressureMpa}` : "",
        args.voltage ? `Điện áp: ${args.voltage}` : "",
        args.issueSummary ? `Sự cố: ${args.issueSummary}` : "",
        args.workDone ? `Xử lý: ${args.workDone}` : "",
        args.sparePartsUsed ? `Vật tư: ${args.sparePartsUsed}` : "",
      ]
        .filter(Boolean)
        .slice(0, 5);
      return {
        id: callId,
        name,
        arguments: args,
        title: `Lập phiếu Base 2.0 — ${portal.shortLabel}`,
        previewLines: lines,
        actionLabel: "Duyệt & Mở Base 2.0",
      };
    }

    case "create_eform_draft": {
      const reportType = normalizeReportType(rawArgs.reportType);
      const tpl = findReportTemplate(reportType);
      const values =
        rawArgs.values && typeof rawArgs.values === "object" && !Array.isArray(rawArgs.values)
          ? (rawArgs.values as Record<string, string>)
          : {};
      const args: Record<string, unknown> = {
        reportType,
        customerName: str(rawArgs.customerName),
        customerAddress: str(rawArgs.customerAddress),
        modelCode: str(rawArgs.modelCode),
        serial: str(rawArgs.serial),
        projectCode: str(rawArgs.projectCode),
        customerRepName: str(rawArgs.customerRepName),
        values,
        note: str(rawArgs.note),
      };
      const valEntries = Object.entries(values)
        .filter(([, v]) => str(v))
        .slice(0, 2)
        .map(([k, v]) => `${k}: ${str(v)}`);
      const lines = [
        `Mẫu PDF: ${tpl.title}`,
        args.customerName ? `Khách hàng: ${args.customerName}` : "",
        args.modelCode ? `Máy: ${args.modelCode}${args.serial ? ` · SN ${args.serial}` : ""}` : "",
        ...valEntries,
        args.note ? `Ghi chú: ${args.note}` : "",
      ]
        .filter(Boolean)
        .slice(0, 5);
      return {
        id: callId,
        name,
        arguments: args,
        title: `Điền nháp ${tpl.title}`,
        previewLines: lines,
        actionLabel: "Duyệt & Lưu nháp PDF",
      };
    }

    case "save_machine_recipe": {
      const modelCode = str(rawArgs.modelCode, "P-LQL5");
      const hmi = inferHmiSystem(modelCode) === "linux" ? "linux" : "windows";
      const rawSlot = num(rawArgs.slot);
      const slot = hmi === "linux" ? null : rawSlot !== null ? Math.min(40, Math.max(1, Math.round(rawSlot))) : null;
      const recipeName = str(rawArgs.recipeName) || `Cấu hình ${modelCode}${str(rawArgs.product) ? ` — ${str(rawArgs.product)}` : ""}`;
      const values =
        rawArgs.values && typeof rawArgs.values === "object" && !Array.isArray(rawArgs.values)
          ? (rawArgs.values as Record<string, unknown>)
          : {};
      const args: Record<string, unknown> = {
        customerName: str(rawArgs.customerName),
        modelCode,
        serial: str(rawArgs.serial),
        slot,
        recipeName,
        product: str(rawArgs.product),
        values,
        notes: str(rawArgs.notes),
      };
      const lines = [
        `Cấu hình: ${recipeName}`,
        `Máy: ${modelCode}${args.serial ? ` · SN ${args.serial}` : ""}${slot ? ` · Ô nhớ #${slot}/40` : hmi === "linux" ? " · HMI Linux" : " · Tự chọn ô trống"}`,
        args.customerName ? `Khách hàng: ${args.customerName}` : "",
        args.product ? `Nguyên liệu: ${args.product}` : "",
        args.notes ? `Ghi chú: ${args.notes}` : "",
      ]
        .filter(Boolean)
        .slice(0, 5);
      return {
        id: callId,
        name,
        arguments: args,
        title: `Lưu cấu hình 40-Slot — ${modelCode}`,
        previewLines: lines,
        actionLabel: "Duyệt & Lưu cấu hình",
      };
    }

    case "schedule_maintenance_reminder": {
      const dueDate = normalizeIsoDate(rawArgs.dueDate, now);
      const customerName = str(rawArgs.customerName, "Khách hàng chưa nêu");
      const machineLabel = str(rawArgs.machineLabel, "Máy tách màu");
      const repeatRaw = num(rawArgs.repeatMonths);
      const repeatMonths = repeatRaw !== null && repeatRaw > 0 ? Math.min(36, Math.round(repeatRaw)) : null;
      const note = str(rawArgs.note);
      const args: Record<string, unknown> = {
        customerName,
        machineLabel,
        dueDate,
        repeatMonths,
        note,
      };
      const lines = [
        `Khách hàng: ${customerName}`,
        `Thiết bị: ${machineLabel}`,
        `Ngày bảo dưỡng: ${formatVnDate(dueDate)} (${dueDate})`,
        repeatMonths ? `Lặp lại: mỗi ${repeatMonths} tháng` : "Nhắc 1 lần (chuông cục bộ APK)",
        note ? `Ghi chú: ${note}` : "",
      ]
        .filter(Boolean)
        .slice(0, 5);
      return {
        id: callId,
        name,
        arguments: args,
        title: `Tạo lịch bảo dưỡng — ${machineLabel}`,
        previewLines: lines,
        actionLabel: "Duyệt & Đặt lịch nhắc",
      };
    }

    case "log_learned_case": {
      const modelCode = str(rawArgs.modelCode, "Chung");
      const rawSub = str(rawArgs.subsystem, "other");
      const subsystem: MachineSubsystem = MACHINE_SUBSYSTEMS.includes(rawSub as MachineSubsystem)
        ? (rawSub as MachineSubsystem)
        : "other";
      const symptom = str(rawArgs.symptom, "Sự cố hiện trường");
      const rootCause = str(rawArgs.rootCause);
      const verifiedFix = str(rawArgs.verifiedFix);
      const parameters = str(rawArgs.parameters);
      const tags = Array.isArray(rawArgs.tags) ? rawArgs.tags.map((t) => str(t)).filter(Boolean) : [];
      const args: Record<string, unknown> = {
        modelCode,
        subsystem,
        symptom,
        rootCause,
        verifiedFix,
        parameters,
        tags,
      };
      const lines = [
        `Máy: ${modelCode} · Phân hệ: ${subsystem}`,
        `Triệu chứng: ${symptom}`,
        rootCause ? `Nguyên nhân: ${rootCause}` : "",
        verifiedFix ? `Cách xử lý: ${verifiedFix}` : "",
        parameters ? `Thông số: ${parameters}` : "",
      ]
        .filter(Boolean)
        .slice(0, 5);
      return {
        id: callId,
        name,
        arguments: args,
        title: `Lưu ca tự học — ${modelCode}`,
        previewLines: lines,
        actionLabel: "Duyệt & Lưu Sổ tay AI",
      };
    }

    case "send_telegram_summary": {
      const title = str(rawArgs.title, "Tóm tắt công việc Hợp Phát");
      const text = str(rawArgs.text);
      const args: Record<string, unknown> = { title, text };
      const preview = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 4);
      return {
        id: callId,
        name,
        arguments: args,
        title: `Gửi Telegram — ${title}`,
        previewLines: preview.length ? preview : [title],
        actionLabel: "Duyệt & Gửi Telegram",
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Deterministic Vietnamese Intent & Entity Extraction (Offline / Local Rule Engine)
// ---------------------------------------------------------------------------

function normalizeAscii(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

/** Tách ngày từ câu tiếng Việt: `15/12/2026`, `15/12`, `2026-12-15`, `ngày mai`, `tuần sau`. */
export function extractDateFromVietnamese(text: string, now: Date = new Date()): string | null {
  const isoMatch = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (isoMatch) {
    const candidate = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    if (parseLocalDate(candidate)) return candidate;
  }

  const dmyMatch = /\b(?:ng[aà]y\s*)?(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{2,4}))?\b/i.exec(text);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    let year = dmyMatch[3] ? Number(dmyMatch[3]) : now.getFullYear();
    if (year < 100) year += 2000;
    const p = (n: number) => String(n).padStart(2, "0");
    let candidate = `${year}-${p(month)}-${p(day)}`;
    let parsed = parseLocalDate(candidate);
    if (parsed && !dmyMatch[3]) {
      // Nếu ngày trong năm nay đã qua > 1 ngày thì tự đẩy sang năm kế tiếp
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (parsed.getTime() < today.getTime()) {
        year += 1;
        candidate = `${year}-${p(month)}-${p(day)}`;
        parsed = parseLocalDate(candidate);
      }
    }
    if (parsed) return candidate;
  }

  const ascii = normalizeAscii(text);
  if (/\bngay mai\b/.test(ascii)) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return toLocalDateString(d);
  }
  if (/\btuan sau\b/.test(ascii)) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
    return toLocalDateString(d);
  }
  if (/\bthang sau\b/.test(ascii)) {
    const d = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
    return toLocalDateString(d);
  }
  return null;
}

function extractCustomerName(text: string): string {
  const m =
    /(?:xưởng|nhà\s*máy|công\s*ty|khách\s*hàng|khách|cơ\s*sở|cty)\s+([^,.;:\n]+?)(?=\s+(?:ngày|máy|model|serial|sn|áp\s*suất|áp\s*khí|điện|lỗi|ô\s*nhớ|ô\s*\d|slot|hạt|nhân|nguyên\s*liệu|lặp|ghi\s*chú|$)|[,.;:\n]|$)/i.exec(
      text,
    );
  if (!m) return "";
  const prefixMatch = /^(xưởng|nhà\s*máy|công\s*ty|cơ\s*sở|cty)\b/i.exec(m[0]);
  const raw = m[1]!.trim();
  if (!raw) return "";
  if (prefixMatch) {
    const p = prefixMatch[1]!.trim();
    const cap = p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
    return `${cap} ${raw}`.trim();
  }
  return raw;
}

function extractSerial(text: string): string {
  const m = /\b(?:serial|sn|số\s*máy|s\/n)\s*[:#-]?\s*([A-Z0-9][A-Z0-9\-_.]{2,24})\b/i.exec(text);
  return m ? m[1]!.trim() : "";
}

function extractAirPressure(text: string): string {
  const m = /(?:áp\s*(?:suất)?\s*khí|áp\s*khí|khí\s*nén)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(mpa|bar|kg)?/i.exec(text);
  if (!m) return "";
  const val = m[1]!.replace(",", ".");
  const unit = m[2] ? (m[2].toLowerCase() === "mpa" ? "MPa" : m[2]) : "MPa";
  return `${val} ${unit}`.trim();
}

function extractVoltage(text: string): string {
  const m = /(?:điện\s*áp|nguồn\s*điện|điện)\s*[:=]?\s*(\d{2,3}(?:\s*\/\s*\d{2,3})?)\s*v\b/i.exec(text);
  return m ? `${m[1]!.replace(/\s+/g, "")}V` : "";
}

function extractSlot(text: string): number | null {
  const m = /(?:ô\s*nhớ|ô|slot|kênh\s*nhớ)\s*#?\s*(\d{1,2})\b/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 40 ? n : null;
}

function extractRepeatMonths(text: string): number | null {
  const m = /(?:lặp|định\s*kỳ|mỗi)\s*(\d{1,2})\s*tháng/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 36 ? n : null;
}

function extractIssueSummary(text: string): string {
  // Ưu tiên cụm "lỗi / triệu chứng / hiện tượng / bị ..." rõ ràng thay vì dính từ "khắc phục sự cố"
  const explicit = /(?:lỗi|triệu\s*chứng|hiện\s*tượng|bị)\s+([^.;\n]+?)(?=\s+(?:nguyên\s*nhân|xử\s*lý|khắc\s*phục|đã\s*thay|áp\s*khí|áp\s*suất|tại\s*xưởng|xưởng)|[.;\n]|$)/i.exec(
    text,
  );
  if (explicit) {
    return `Lỗi ${explicit[1]!.trim()}`.replace(/^Lỗi\s+lỗi\s+/i, "Lỗi ");
  }
  const stripped = text.replace(/khắc\s*phục\s*sự\s*cố/gi, "");
  const fallback = /sự\s*cố\s+([^.;\n]+?)(?=\s+(?:nguyên\s*nhân|xử\s*lý|áp\s*khí|áp\s*suất|tại\s*xưởng|xưởng)|[.;\n]|$)/i.exec(
    stripped,
  );
  return fallback ? `Sự cố ${fallback[1]!.trim()}` : "";
}

function extractExplicitModelCode(text: string): string {
  const m = /\b(?:máy|model)\s+([A-Z]{1,4}[-_]?[A-Z0-9]{1,6}(?:\s*Pro)?)\b/i.exec(text);
  return m ? m[1]!.trim().toUpperCase() : "";
}

function inferSubsystemFromText(text: string): MachineSubsystem {
  const a = normalizeAscii(text);
  if (/bien tan|inverter|err\d+|md290|md310|motor|dong co/.test(a)) return "vfd";
  if (/ap khi|khi nen|sung hoi|van dien|ejector|loc khi|may say khi/.test(a)) return "pneumatic";
  if (/camera|ccd|song nen|canh bien|pixel|den led|sot lua|sot phe|phan loai|do nhay|quang/.test(a)) return "optical";
  if (/hmi|man hinh|linux|windows|vnc|o nho|cau hinh/.test(a)) return "hmi";
  if (/tiep dia|dien ap|nguon|cb|cau chi|bo mach|tdb|jzdcf/.test(a)) return "electrical";
  if (/mang rung|bo rung|bang tai|can gat|lau kinh|co khi/.test(a)) return "mechanical";
  return "other";
}

/** Kiểm tra nhanh xem câu lệnh tự nhiên có yêu cầu thực thi 1 trong 6 công cụ nội bộ hay không. */
export function hasActionableIntent(prompt: string): boolean {
  const a = normalizeAscii(prompt);
  if (!a.trim()) return false;
  return (
    /(?:tao|dat|them|len|nhac)\s+(?:lich\s+)?(?:nhac\s+)?bao\s*duong/.test(a) ||
    /(?:lap|tao|mo|viet)\s+(?:phieu|the|bao\s*cao)\s+(?:base|khac\s*phuc|su\s*co|kiem\s*tra|bao\s*duong|giao\s*may|nghiem\s*thu|xuat\s*lenh|mo\s*may)/.test(a) ||
    /(?:dien|tao|lap|soan)\s+(?:nhap\s+)?(?:bien\s*ban|eform|checklist)/.test(a) ||
    /(?:luu|tao|ghi)\s+(?:cau\s*hinh|cong\s*thuc|recipe|thong\s*so)/.test(a) ||
    /(?:luu|ghi|them)\s+(?:ca\s+(?:sua|xu\s*ly|tu\s*hoc|benh)|kinh\s*nghiem)/.test(a) ||
    /(?:gui|chuyen|bao\s*cao)\s+(?:ban\s+)?(?:tom\s*tat|noi\s*dung|bao\s*cao)?.*?\btelegram\b/.test(a)
  );
}

/**
 * Bộ bóc tách ý định cục bộ (Offline / Fallback) sinh đề xuất Tool-Call chuẩn cho 6 công cụ.
 * Không ghi DB — chỉ trả về danh sách `AgentToolCall` để người dùng duyệt qua `ConfirmSheet`.
 */
export function detectLocalToolProposals(
  prompt: string,
  opts: { modelCodeHint?: string; now?: Date } = {},
): AgentToolCall[] {
  const text = prompt.trim();
  if (!text) return [];
  const a = normalizeAscii(text);
  const now = opts.now ?? new Date();
  const models = extractMentionedModels(text);
  const modelCode = models[0] || extractExplicitModelCode(text) || opts.modelCodeHint || "";
  const customerName = extractCustomerName(text);
  const serial = extractSerial(text);
  const airPressureMpa = extractAirPressure(text);
  const voltage = extractVoltage(text);
  const calls: AgentToolCall[] = [];

  // 1. schedule_maintenance_reminder
  if (/(?:tao|dat|them|len|nhac)\s+(?:lich\s+)?(?:nhac\s+)?bao\s*duong/.test(a)) {
    const dueDate = extractDateFromVietnamese(text, now) ?? normalizeIsoDate("", now);
    const repeatMonths = extractRepeatMonths(text);
    const machineLabel = [modelCode || "Máy tách màu", serial ? `SN ${serial}` : ""].filter(Boolean).join(" · ");
    calls.push(
      buildAgentToolCall(
        "schedule_maintenance_reminder",
        {
          customerName: customerName || "Khách hàng hiện trường",
          machineLabel,
          dueDate,
          repeatMonths,
          note: `Tạo từ AI Kỹ sư: ${text}`,
        },
        now,
      ),
    );
  }

  // 2. create_base_draft
  if (
    /(?:lap|tao|mo|viet)\s+(?:phieu|the|bao\s*cao)\s+(?:base|khac\s*phuc|su\s*co|kiem\s*tra|bao\s*duong|giao\s*may|nghiem\s*thu|xuat\s*lenh|mo\s*may)/.test(
      a,
    )
  ) {
    let workflowKey: BaseWorkflowKey = "khac_phuc_su_co";
    if (/xuat\s*lenh|vat\s*tu|linh\s*kien/.test(a)) workflowKey = "xuat_lenh";
    else if (/giao\s*may|nghiem\s*thu/.test(a)) workflowKey = "giao_may";
    else if (/mo\s*may/.test(a)) workflowKey = "mo_may";
    else if (/kiem\s*tra|bao\s*duong/.test(a) && !/su\s*co|loi/.test(a)) workflowKey = "kiem_tra";

    const issueSummary = extractIssueSummary(text);
    calls.push(
      buildAgentToolCall(
        "create_base_draft",
        {
          workflowKey,
          customerName,
          modelCode: modelCode || undefined,
          serial: serial || undefined,
          airPressureMpa: airPressureMpa || undefined,
          voltage: voltage || undefined,
          issueSummary: issueSummary || (workflowKey === "khac_phuc_su_co" ? text : ""),
          workDone: workflowKey !== "khac_phuc_su_co" ? text : "",
        },
        now,
      ),
    );
  }

  // 3. create_eform_draft
  if (/(?:dien|tao|lap|soan)\s+(?:nhap\s+)?(?:bien\s*ban|eform|checklist)/.test(a)) {
    let reportType: HopphatReportType = "nghiem-thu";
    if (/khao\s*sat/.test(a)) reportType = "khao-sat";
    else if (/giao\s*nhan|giao\s*may/.test(a)) reportType = "giao-may";
    else if (/tiep\s*dia/.test(a)) reportType = "tiep-dia";
    else if (/truoc\s*van\s*hanh|checklist/.test(a)) reportType = "kiem-tra-truoc-vh";
    else if (/chay\s*thu/.test(a)) reportType = "chay-thu";
    else if (/luu\s*mau|niem\s*phong/.test(a)) reportType = "luu-mau";

    const values: Record<string, string> = {};
    if (airPressureMpa) values.apSuatKhiMpa = airPressureMpa;
    if (voltage) values.dienNguon = voltage;

    calls.push(
      buildAgentToolCall(
        "create_eform_draft",
        {
          reportType,
          customerName,
          modelCode: modelCode || undefined,
          serial: serial || undefined,
          values,
          note: text,
        },
        now,
      ),
    );
  }

  // 4. save_machine_recipe
  if (/(?:luu|tao|ghi)\s+(?:cau\s*hinh|cong\s*thuc|recipe|thong\s*so)/.test(a)) {
    const slot = extractSlot(text);
    const prodMatch = /(?:hạt\s*điều\s*[A-Z0-9]+|nhân\s*sống|nhân\s*lụa|w\d{3}|ws|lp|sp|bb)/i.exec(text);
    const product = prodMatch ? prodMatch[0].trim() : "";
    const values: Record<string, number | string> = {};
    const sensMatch = /(?:độ\s*nhạy|nhạy|sensitivity)\s*[:=]?\s*(\d{1,3})/i.exec(text);
    if (sensMatch) values.sensitivity = Number(sensMatch[1]);
    if (airPressureMpa) values.airPressureMpa = airPressureMpa;
    const recipeName = [modelCode || "Máy", product || "Cấu hình hiện trường", slot ? `Ô ${slot}` : ""]
      .filter(Boolean)
      .join(" · ");

    calls.push(
      buildAgentToolCall(
        "save_machine_recipe",
        {
          customerName,
          modelCode: modelCode || "P-LQL5",
          serial: serial || undefined,
          slot,
          recipeName,
          product,
          values,
          notes: text,
        },
        now,
      ),
    );
  }

  // 5. log_learned_case
  if (/(?:luu|ghi|them)\s+(?:ca\s+(?:sua|xu\s*ly|tu\s*hoc|benh)|kinh\s*nghiem)/.test(a)) {
    const symptom = extractIssueSummary(text) || text;
    const rootMatch = /nguyên\s*nhân\s*[:\-]?\s*([^.;\n]+?)(?=\s+(?:xử\s*lý|khắc\s*phục|cách\s*sửa|thông\s*số)|[.;\n]|$)/i.exec(text);
    const fixMatch = /(?:xử\s*lý|khắc\s*phục|cách\s*sửa|đã\s*sửa)\s*[:\-]?\s*([^;\n]+)/i.exec(text);
    calls.push(
      buildAgentToolCall(
        "log_learned_case",
        {
          modelCode: modelCode || "Chung",
          subsystem: inferSubsystemFromText(text),
          symptom,
          rootCause: rootMatch ? rootMatch[1]!.trim() : "",
          verifiedFix: fixMatch ? fixMatch[1]!.trim() : text,
          parameters: airPressureMpa || voltage || undefined,
          tags: [modelCode, inferSubsystemFromText(text)].filter(Boolean),
        },
        now,
      ),
    );
  }

  // 6. send_telegram_summary
  if (/(?:gui|chuyen|bao\s*cao)\s+(?:ban\s+)?(?:tom\s*tat|noi\s*dung|bao\s*cao)?.*?\btelegram\b/.test(a)) {
    const bodyMatch = /telegram\s*[:\-]\s*(.+)$/i.exec(text);
    const body = bodyMatch ? bodyMatch[1]!.trim() : text;
    calls.push(
      buildAgentToolCall(
        "send_telegram_summary",
        {
          title: `Tóm tắt công việc${modelCode ? ` — ${modelCode}` : ""}`,
          text: body,
        },
        now,
      ),
    );
  }

  return calls;
}

// ---------------------------------------------------------------------------
// Cloud Tool-Calling Adapters (OpenRouter DeepSeek V4.1-Flash & Gemini API)
// ---------------------------------------------------------------------------

const HIGH_CONFIDENCE_CASE_SCORE = 6;

function formatRankedLearnedCasesBlock(ranked: readonly RankedLearnedCase[]): string {
  if (ranked.length === 0) return "";
  const lines = ranked.map((r, i) => {
    const c = r.item;
    return [
      `${i + 1}. [${c.modelCode} · ${c.subsystem} · điểm khớp ${r.score}] Triệu chứng: ${c.symptom}`,
      c.rootCause ? `   - Nguyên nhân gốc: ${c.rootCause}` : "",
      `   - Cách xử lý đã xác nhận: ${c.verifiedFix}`,
      c.parameters ? `   - Thông số: ${c.parameters}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });
  return [
    "=== TRÍ NHỚ KỸ SƯ TRƯỞNG (ƯU TIÊN SỐ 1 — CA THỰC CHIẾN ĐÃ XÁC NHẬN) ===",
    "Luôn ưu tiên đối chiếu & trích dẫn kinh nghiệm thực chiến bên dưới trước khi đưa ra khuyến nghị tổng quát:",
    ...lines,
  ].join("\n");
}

function buildAgentSystemPrompt(
  now: Date,
  modelCodeHint?: string,
  rankedCases: readonly RankedLearnedCase[] = [],
): string {
  const todayIso = toLocalDateString(now);
  const memoryBlock = formatRankedLearnedCasesBlock(rankedCases);
  return [
    "Bạn là AI Kỹ sư điều phối công việc hiện trường của Hopphat TechOps Pro (Công ty TNHH Thiết bị Công nghệ Hợp Phát). Trả lời ngắn gọn bằng tiếng Việt.",
    `Ngày hôm nay trên thiết bị: ${todayIso} (${formatVnDate(todayIso)}).`,
    modelCodeHint ? `Máy đang chọn trong giao diện: ${modelCodeHint}.` : "",
    memoryBlock,
    "Khi kỹ sư yêu cầu tạo lịch bảo dưỡng, lập phiếu Base 2.0, điền nháp biên bản PDF, lưu cấu hình 40-Slot, lưu ca sửa chữa hoặc gửi tóm tắt Telegram:",
    "1. Gọi đúng công cụ (function/tool) tương ứng với đầy đủ tham số bóc tách từ câu nói của kỹ sư.",
    "2. KHÔNG tự bịa thông số chưa được nhắc; chỉ điền dữ liệu có thật trong yêu cầu.",
    "3. Kèm 1–2 câu tiếng Việt ngắn gọn xác nhận đã chuẩn bị thẻ hành động để kỹ sư bấm duyệt qua ConfirmSheet.",
    "4. Mọi ngày tháng phải chuẩn hóa sang yyyy-mm-dd dựa trên ngày hôm nay.",
  ]
    .filter(Boolean)
    .join("\n");
}

function safeParseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

async function callOpenAiCompatWithTools(params: {
  url: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  prompt: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  isOpenRouter: boolean;
  now: Date;
  fetchImpl: typeof fetch;
  signal?: AbortSignal;
}): Promise<{ reply: string; toolCalls: AgentToolCall[] }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;
  if (params.isOpenRouter) {
    headers["HTTP-Referer"] = "https://hopphattech.vn";
    headers["X-Title"] = "Hopphat TechOps Pro AgentKernel";
  }

  const messages = [
    { role: "system", content: params.systemPrompt },
    ...params.history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: params.prompt },
  ];

  const resp = await params.fetchImpl(params.url, {
    method: "POST",
    headers,
    signal: params.signal,
    body: JSON.stringify({
      model: params.model,
      messages,
      tools: toOpenAiTools(),
      tool_choice: "auto",
      temperature: 0.2,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status}: ${errText.slice(0, 200) || resp.statusText}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id?: string;
          function?: { name?: string; arguments?: string | Record<string, unknown> };
        }>;
      };
    }>;
  };

  const msg = data.choices?.[0]?.message;
  const reply = str(msg?.content);
  const rawCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
  const toolCalls: AgentToolCall[] = [];
  for (const tc of rawCalls) {
    const fnName = str(tc.function?.name);
    if (!isToolName(fnName)) continue;
    const args = safeParseJsonObject(tc.function?.arguments);
    toolCalls.push(buildAgentToolCall(fnName, args, params.now, tc.id));
  }

  return { reply, toolCalls };
}

async function callGeminiWithTools(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  prompt: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  now: Date;
  fetchImpl: typeof fetch;
  signal?: AbortSignal;
}): Promise<{ reply: string; toolCalls: AgentToolCall[] }> {
  const cleanBase = params.baseUrl.replace(/\/+$/, "");
  const cleanModel = params.model.replace(/^models\//, "");
  const url = `${cleanBase}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const contents = [
    ...params.history.slice(-6).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text: params.prompt }] },
  ];

  const resp = await params.fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: params.systemPrompt }] },
      contents,
      tools: [{ functionDeclarations: toGeminiFunctionDeclarations() }],
      generationConfig: { temperature: 0.2 },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Gemini HTTP ${resp.status}: ${errText.slice(0, 200) || resp.statusText}`);
  }

  const data = (await resp.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          functionCall?: { name?: string; args?: Record<string, unknown> };
        }>;
      };
    }>;
  };

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const textParts: string[] = [];
  const toolCalls: AgentToolCall[] = [];

  for (const part of parts) {
    if (part.text) textParts.push(part.text);
    if (part.functionCall?.name && isToolName(part.functionCall.name)) {
      const args = safeParseJsonObject(part.functionCall.args);
      toolCalls.push(buildAgentToolCall(part.functionCall.name, args, params.now));
    }
  }

  return { reply: textParts.join("\n").trim(), toolCalls };
}

function buildDefaultActionReply(toolCalls: readonly AgentToolCall[]): string {
  if (toolCalls.length === 1) {
    return `Tôi đã chuẩn bị **${toolCalls[0]!.title}**. Bấm nút trên thẻ hành động bên dưới để xem trước và xác nhận thực hiện.`;
  }
  const labels = toolCalls.map((c) => `**${c.title}**`).join(", ");
  return `Tôi đã chuẩn bị ${toolCalls.length} thẻ hành động (${labels}). Bấm từng thẻ bên dưới để kiểm tra và xác nhận thực hiện.`;
}

// ---------------------------------------------------------------------------
// 6 Tool Executors (100% gated by BaseActionConfirmProvider)
// ---------------------------------------------------------------------------

/**
 * Thực thi 1 công cụ nội bộ. BẮT BUỘC đi qua `confirm` (`BaseActionConfirmProvider`).
 * Nếu người dùng bấm Hủy trên `ConfirmSheet`, KHÔNG ghi bất kỳ dữ liệu nào vào Dexie / Base / Telegram.
 */
export async function executeAgentToolCall(
  call: AgentToolCall,
  confirm: AgentConfirmGate,
  deps: AgentExecutionDeps = {},
): Promise<AgentToolExecutionResult> {
  if (!confirm || typeof confirm.confirmAction !== "function") {
    throw new Error("AgentKernel yêu cầu đi qua BaseActionConfirmProvider trước khi thực thi công cụ.");
  }

  const now = deps.now ?? new Date();
  const resolveDb = () => deps.db ?? getDb();

  switch (call.name) {
    case "create_base_draft": {
      const workflowKey = normalizeWorkflowKey(call.arguments.workflowKey);
      const portal = BASE_PORTAL_MAP[workflowKey];
      const prefill: BasePrefillReportData = {
        customerName: str(call.arguments.customerName) || undefined,
        modelCode: str(call.arguments.modelCode) || undefined,
        serial: str(call.arguments.serial) || undefined,
        airPressureMpa: str(call.arguments.airPressureMpa) || undefined,
        voltage: str(call.arguments.voltage) || undefined,
        issueSummary: str(call.arguments.issueSummary) || undefined,
        workDone: str(call.arguments.workDone) || undefined,
        sparePartsUsed: str(call.arguments.sparePartsUsed) || undefined,
      };
      const res = await confirm.confirmBaseWorkflow(workflowKey, prefill, {
        contextSource: "ai-agent-kernel",
      });
      if (!res) {
        return {
          ok: false,
          confirmed: false,
          toolName: call.name,
          summary: `Đã hủy tạo phiếu Base 2.0 (${portal.shortLabel}).`,
        };
      }
      return {
        ok: res.ok,
        confirmed: true,
        toolName: call.name,
        summary: res.toastMessage || `Đã copy nội dung phiếu ${portal.shortLabel} và mở Base 2.0.`,
        route: "/base-docs",
        detail: res,
      };
    }

    case "create_eform_draft": {
      const reportType = normalizeReportType(call.arguments.reportType);
      const tpl = findReportTemplate(reportType);
      let savedId = "";
      const req: ExternalActionConfirmRequest = {
        title: `Xác nhận lưu nháp ${tpl.title}`,
        description: "Sẽ lưu biên bản nháp vào mục Biên bản PDF (/reports) trên máy để kỹ sư kiểm tra, ký tên và xuất PDF.",
        previewLines: call.previewLines,
        confirmLabel: "Lưu nháp biên bản",
        cancelLabel: "Hủy",
        onConfirm: async () => {
          const db = resolveDb();
          const savedTech = await getSetting<string>(db, SETTING_KEYS.technicianName, "");
          const techName = resolveTechnicianName(savedTech) || DEFAULT_TECHNICIAN_NAME;
          const rawVals =
            call.arguments.values && typeof call.arguments.values === "object"
              ? (call.arguments.values as Record<string, string>)
              : {};
          const values: Record<string, string | number | boolean | null> = {};
          for (const f of tpl.fields) {
            if (rawVals[f.id] !== undefined) values[f.id] = str(rawVals[f.id]);
          }
          const note = str(call.arguments.note);
          if (note) {
            const firstTextarea = tpl.fields.find((f) => f.type === "textarea");
            if (firstTextarea && !values[firstTextarea.id]) {
              values[firstTextarea.id] = note;
            }
          }
          const stamp = now.toISOString();
          savedId = newId();
          const record: FieldReport = {
            id: savedId,
            reportType,
            title: tpl.title,
            projectCode: str(call.arguments.projectCode),
            passportId: null,
            customerName: str(call.arguments.customerName),
            customerAddress: str(call.arguments.customerAddress),
            modelCode: str(call.arguments.modelCode),
            serial: str(call.arguments.serial),
            technicianName: techName,
            customerRepName: str(call.arguments.customerRepName),
            date: toLocalDateString(now),
            values,
            engineerSignatureDataUrl: null,
            customerSignatureDataUrl: null,
            status: "nhap",
            createdAt: stamp,
            updatedAt: stamp,
          };
          await db.fieldReports.put(record);
        },
      };
      const accepted = await confirm.confirmAction(req);
      if (!accepted) {
        return { ok: false, confirmed: false, toolName: call.name, summary: "Đã hủy lưu nháp biên bản PDF." };
      }
      return {
        ok: true,
        confirmed: true,
        toolName: call.name,
        recordId: savedId,
        summary: `Đã lưu nháp "${tpl.title}" vào Dexie (/reports).`,
        route: "/reports",
      };
    }

    case "save_machine_recipe": {
      const modelCode = str(call.arguments.modelCode, "P-LQL5");
      const customerName = str(call.arguments.customerName);
      const serial = str(call.arguments.serial);
      const hmiSystem = inferHmiSystem(modelCode) === "linux" ? "linux" : "windows";
      let savedRecipeId = "";
      let assignedSlot: number | null = null;

      const accepted = await confirm.confirmAction({
        title: `Xác nhận lưu cấu hình 40-Slot — ${modelCode}`,
        description: "Sẽ lưu cấu hình vào bảng Recipe Cloud trên Dexie theo Khách hàng + Model + Serial.",
        previewLines: call.previewLines,
        confirmLabel: "Lưu cấu hình",
        cancelLabel: "Hủy",
        onConfirm: async () => {
          const db = resolveDb();
          const stamp = now.toISOString();

          // Tìm hoặc tạo MachinePassport theo Serial hoặc (Customer + Model)
          let passport: MachinePassport | undefined;
          if (serial) {
            passport = await db.passports.where("serial").equals(serial).first();
          }
          if (!passport && customerName) {
            const byModel = await db.passports.where("modelCode").equals(modelCode).toArray();
            passport = byModel.find((p) => p.customerName.toLowerCase() === customerName.toLowerCase());
          }
          if (!passport && (customerName || serial)) {
            const machine = findMachine(modelCode);
            passport = {
              id: newId(),
              modelCode,
              family: machine?.family ?? null,
              hmiSystem,
              serial: serial || `SN-${modelCode}-${toLocalDateString(now).replace(/-/g, "")}`,
              customerName: customerName || "Khách hàng hiện trường",
              events: [],
              createdAt: stamp,
              updatedAt: stamp,
            };
            await db.passports.put(passport);
          }

          const passportId = passport?.id ?? null;
          if (hmiSystem === "windows") {
            const requested = num(call.arguments.slot);
            if (requested !== null) {
              assignedSlot = Math.min(40, Math.max(1, Math.round(requested)));
            } else {
              const existing = passportId
                ? await db.recipes.where("passportId").equals(passportId).toArray()
                : await db.recipes.toArray();
              const usedSlots = new Set(existing.map((r) => r.slot).filter((s): s is number => typeof s === "number"));
              assignedSlot = 1;
              for (let s = 1; s <= 40; s++) {
                if (!usedSlots.has(s)) {
                  assignedSlot = s;
                  break;
                }
              }
            }
          } else {
            assignedSlot = null;
          }

          const rawValues =
            call.arguments.values && typeof call.arguments.values === "object"
              ? (call.arguments.values as CalibrationValues)
              : ({} as CalibrationValues);
          savedRecipeId = newId();
          const recipe: Recipe = {
            id: savedRecipeId,
            passportId,
            hmiSystem,
            slot: assignedSlot,
            name: str(call.arguments.recipeName) || `Cấu hình ${modelCode}`,
            product: str(call.arguments.product) || undefined,
            values: rawValues,
            notes: str(call.arguments.notes) || undefined,
            createdAt: stamp,
            updatedAt: stamp,
          };
          await db.recipes.put(recipe);
        },
      });

      if (!accepted) {
        return { ok: false, confirmed: false, toolName: call.name, summary: "Đã hủy lưu cấu hình 40-Slot." };
      }
      return {
        ok: true,
        confirmed: true,
        toolName: call.name,
        recordId: savedRecipeId,
        summary: `Đã lưu cấu hình ${modelCode}${assignedSlot ? ` vào ô nhớ #${assignedSlot}/40` : " (HMI Linux)"}.`,
        route: "/passports",
      };
    }

    case "schedule_maintenance_reminder": {
      const dueDate = normalizeIsoDate(call.arguments.dueDate, now);
      const customerName = str(call.arguments.customerName, "Khách hàng hiện trường");
      const machineLabel = str(call.arguments.machineLabel, "Máy tách màu");
      const repeatRaw = num(call.arguments.repeatMonths);
      const repeatMonths = repeatRaw !== null && repeatRaw > 0 ? Math.min(36, Math.round(repeatRaw)) : null;
      const note = str(call.arguments.note);
      let savedId = "";

      const accepted = await confirm.confirmAction({
        title: `Xác nhận thêm lịch nhắc bảo dưỡng`,
        description: "Sẽ lưu vào bảng lịch bảo dưỡng cục bộ trên máy và tự đồng bộ chuông nhắc Android.",
        previewLines: call.previewLines,
        confirmLabel: "Đặt lịch bảo dưỡng",
        cancelLabel: "Hủy",
        onConfirm: async () => {
          const db = resolveDb();
          savedId = newId();
          const reminder: MaintenanceReminder = {
            id: savedId,
            customerName,
            machineLabel,
            dueDate,
            repeatMonths,
            note: note || undefined,
            status: "active",
            updatedAt: nowIso(),
          };
          await db.maintenanceReminders.put(reminder);
        },
      });

      if (!accepted) {
        return { ok: false, confirmed: false, toolName: call.name, summary: "Đã hủy thêm lịch nhắc bảo dưỡng." };
      }
      return {
        ok: true,
        confirmed: true,
        toolName: call.name,
        recordId: savedId,
        summary: `Đã đặt lịch bảo dưỡng ${machineLabel} (${customerName}) ngày ${formatVnDate(dueDate)}.`,
        route: "/cai-dat#nhac-viec",
      };
    }

    case "log_learned_case": {
      const modelCode = str(call.arguments.modelCode, "Chung");
      const rawSub = str(call.arguments.subsystem, "other");
      const subsystem: MachineSubsystem = MACHINE_SUBSYSTEMS.includes(rawSub as MachineSubsystem)
        ? (rawSub as MachineSubsystem)
        : "other";
      const symptom = str(call.arguments.symptom, "Sự cố hiện trường");
      const rootCause = str(call.arguments.rootCause);
      const verifiedFix = str(call.arguments.verifiedFix);
      const parameters = str(call.arguments.parameters);
      const tags = Array.isArray(call.arguments.tags) ? call.arguments.tags.map((t) => str(t)).filter(Boolean) : [];
      let savedCase: LearnedCase | null = null;

      const accepted = await confirm.confirmAction({
        title: `Xác nhận lưu ca sửa chữa vào Sổ tay tự học`,
        description: "Sẽ ghi nhận ca đã xác nhận vào HopphatLearnedCasesDB và nhân bản sang Kho tri thức offline.",
        previewLines: call.previewLines,
        confirmLabel: "Lưu ca tự học",
        cancelLabel: "Hủy",
        onConfirm: async () => {
          const addFn = deps.addLearnedCaseImpl ?? addLearnedCase;
          savedCase = await addFn({
            modelCode,
            subsystem,
            symptom,
            rootCause,
            verifiedFix,
            parameters: parameters || undefined,
            tags,
          });
        },
      });

      if (!accepted) {
        return { ok: false, confirmed: false, toolName: call.name, summary: "Đã hủy lưu ca sửa chữa." };
      }
      return {
        ok: true,
        confirmed: true,
        toolName: call.name,
        recordId: (savedCase as LearnedCase | null)?.id,
        summary: `Đã lưu ca sửa chữa ${modelCode} vào Sổ tay tự học & Kho tri thức.`,
        route: "/ai-copilot?tab=research",
      };
    }

    case "send_telegram_summary": {
      const title = str(call.arguments.title, "Tóm tắt công việc Hợp Phát");
      const text = str(call.arguments.text);
      const res = await confirm.confirmTelegramSend(text, title);
      if (!res) {
        return { ok: false, confirmed: false, toolName: call.name, summary: "Đã hủy gửi Telegram." };
      }
      return {
        ok: res.ok,
        confirmed: true,
        toolName: call.name,
        summary: res.message || "Đã gửi bản tóm tắt công việc sang Telegram.",
        detail: res,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// AgentKernel Class
// ---------------------------------------------------------------------------

export interface AgentKernelOptions {
  /** Model mặc định cho OpenRouter (chuẩn Hopphat TechOps Pro v2.16.0) */
  defaultOpenRouterModel?: string;
  /** Model mặc định cho Google Gemini */
  defaultGeminiModel?: string;
}

export class AgentKernel {
  private readonly defaultOpenRouterModel: string;
  private readonly defaultGeminiModel: string;

  constructor(options: AgentKernelOptions = {}) {
    this.defaultOpenRouterModel = options.defaultOpenRouterModel ?? OPENROUTER_DEEPSEEK_MODEL;
    this.defaultGeminiModel = options.defaultGeminiModel ?? "gemini-3.5-flash-lite";
  }

  getTools(): readonly AgentToolDefinition[] {
    return AGENT_TOOLS;
  }

  /**
   * Lập kế hoạch cho 1 lượt hội thoại:
   * - Online + có API Key (OpenRouter / Gemini / OpenAI-compat) → gọi Tool-Calling API.
   * - Offline / chưa có Key / Cloud lỗi → tự động fallback sang `local-rule-engine` + bộ nhận diện ý định nội bộ.
   */
  async planTurn(req: AgentTurnRequest): Promise<AgentTurnResponse> {
    const t0 = Date.now();
    const now = req.now ?? new Date();
    const prompt = req.prompt.trim();
    const history = req.history ?? [];
    const online =
      typeof req.isOnline === "boolean"
        ? req.isOnline
        : typeof navigator === "undefined"
          ? true
          : navigator.onLine !== false;

    // Trí nhớ Kỹ sư Trưởng (Closed-Loop): luôn chấm điểm ca thực chiến đã xác nhận trước khi gọi AI tổng quát
    const allCases: readonly LearnedCase[] =
      req.learnedCases !== undefined
        ? req.learnedCases
        : typeof indexedDB !== "undefined"
          ? await listLearnedCases().catch(() => [])
          : [];
    const matchedLearnedCases = rankLearnedCasesForQuery(prompt, allCases, req.modelCodeHint, 3).filter(
      (r) => r.score >= HIGH_CONFIDENCE_CASE_SCORE,
    );

    const runOfflineFallback = (fallbackReason?: string): AgentTurnResponse => {
      const toolCalls = detectLocalToolProposals(prompt, { modelCodeHint: req.modelCodeHint, now });
      if (toolCalls.length > 0) {
        const memoryHint =
          matchedLearnedCases.length > 0
            ? `\n\n> **Trí nhớ Kỹ sư Trưởng (${matchedLearnedCases[0]!.item.modelCode}):** ${matchedLearnedCases[0]!.item.verifiedFix}`
            : "";
        return {
          reply: buildDefaultActionReply(toolCalls) + memoryHint,
          toolCalls,
          provider: "local-rule-engine",
          model: "hopphat-local-agent-kernel-v1",
          fallbackUsed: true,
          fallbackReason,
          latencyMs: Math.max(1, Date.now() - t0),
          ...(matchedLearnedCases.length > 0 ? { matchedLearnedCases } : {}),
        };
      }
      const localRes = runLocalCopilotFallback({
        question: prompt,
        context: req.modelCodeHint ? { modelCode: req.modelCodeHint } : undefined,
        history,
      });
      const memoryPrefix =
        matchedLearnedCases.length > 0
          ? `**Trí nhớ Kỹ sư Trưởng (ưu tiên #1 — ${matchedLearnedCases[0]!.item.modelCode}):** ${matchedLearnedCases[0]!.item.verifiedFix}\n\n`
          : "";
      return {
        reply: memoryPrefix + localRes.answer,
        toolCalls: [],
        provider: "local-rule-engine",
        model: localRes.model || "hopphat-local-rule-engine",
        fallbackUsed: true,
        fallbackReason,
        latencyMs: Math.max(1, Date.now() - t0),
        ...(matchedLearnedCases.length > 0 ? { matchedLearnedCases } : {}),
      };
    };

    if (req.forceOffline || !online) {
      return runOfflineFallback(!online ? "Thiết bị đang offline" : "Chế độ nội bộ (offline)");
    }

    const cfg = req.userConfig;
    if (!cfg || !cfg.enabled) {
      return runOfflineFallback("Chưa bật API Key AI Cloud");
    }

    const resolved = resolveEffectiveAiConfig(cfg);
    const preset = getAiProviderPreset(resolved.provider);
    if (preset.requiresKey && !resolved.apiKey) {
      return runOfflineFallback("Chưa cấu hình API Key");
    }

    const fetchImpl = req.fetchImpl ?? globalThis.fetch;
    if (typeof fetchImpl !== "function") {
      return runOfflineFallback("Fetch không khả dụng");
    }

    const systemPrompt = buildAgentSystemPrompt(now, req.modelCodeHint, matchedLearnedCases);

    try {
      if (resolved.provider === "gemini" || resolved.provider === "vertex") {
        const model = cfg.model.trim() || this.defaultGeminiModel;
        const { reply, toolCalls } = await callGeminiWithTools({
          baseUrl: resolved.baseUrl,
          apiKey: resolved.apiKey,
          model,
          systemPrompt,
          prompt,
          history,
          now,
          fetchImpl,
          signal: req.signal,
        });
        return {
          reply: reply || (toolCalls.length ? buildDefaultActionReply(toolCalls) : "Đã nhận yêu cầu."),
          toolCalls,
          provider: "gemini",
          model,
          fallbackUsed: false,
          latencyMs: Math.max(1, Date.now() - t0),
          ...(matchedLearnedCases.length > 0 ? { matchedLearnedCases } : {}),
        };
      }

      if (resolved.provider === "openrouter" || resolved.apiKey.startsWith("sk-or-")) {
        const model = cfg.model.trim() || this.defaultOpenRouterModel;
        const url = resolved.baseUrl.endsWith("/chat/completions")
          ? resolved.baseUrl
          : OPENROUTER_CHAT_URL;
        const { reply, toolCalls } = await callOpenAiCompatWithTools({
          url,
          apiKey: resolved.apiKey,
          model,
          systemPrompt,
          prompt,
          history,
          isOpenRouter: true,
          now,
          fetchImpl,
          signal: req.signal,
        });
        return {
          reply: reply || (toolCalls.length ? buildDefaultActionReply(toolCalls) : "Đã nhận yêu cầu."),
          toolCalls,
          provider: "openrouter",
          model,
          fallbackUsed: false,
          latencyMs: Math.max(1, Date.now() - t0),
          ...(matchedLearnedCases.length > 0 ? { matchedLearnedCases } : {}),
        };
      }

      if (preset.protocol === "openai-compat") {
        const cleanBase = resolved.baseUrl.replace(/\/+$/, "");
        const url = cleanBase.endsWith("/chat/completions") ? cleanBase : `${cleanBase}/chat/completions`;
        const { reply, toolCalls } = await callOpenAiCompatWithTools({
          url,
          apiKey: resolved.apiKey,
          model: resolved.model,
          systemPrompt,
          prompt,
          history,
          isOpenRouter: false,
          now,
          fetchImpl,
          signal: req.signal,
        });
        return {
          reply: reply || (toolCalls.length ? buildDefaultActionReply(toolCalls) : "Đã nhận yêu cầu."),
          toolCalls,
          provider: "openai-compat",
          model: resolved.model,
          fallbackUsed: false,
          latencyMs: Math.max(1, Date.now() - t0),
          ...(matchedLearnedCases.length > 0 ? { matchedLearnedCases } : {}),
        };
      }

      return runOfflineFallback(`Provider ${resolved.provider} chưa hỗ trợ tool-calling trực tiếp`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Lỗi kết nối AI Cloud";
      return runOfflineFallback(reason);
    }
  }

  /** Ủy quyền thực thi công cụ — bắt buộc 100% đi qua BaseActionConfirmProvider. */
  async executeToolCall(
    call: AgentToolCall,
    confirm: AgentConfirmGate,
    deps?: AgentExecutionDeps,
  ): Promise<AgentToolExecutionResult> {
    return executeAgentToolCall(call, confirm, deps);
  }
}

export const agentKernel = new AgentKernel();

/** Helper xuất xem trước nội dung Base để hiển thị gọn trên UI nếu cần. */
export function previewBaseToolText(call: AgentToolCall): string {
  if (call.name !== "create_base_draft") return call.previewLines.join("\n");
  return formatBaseTechnicalReport(normalizeWorkflowKey(call.arguments.workflowKey), {
    customerName: str(call.arguments.customerName) || undefined,
    modelCode: str(call.arguments.modelCode) || undefined,
    serial: str(call.arguments.serial) || undefined,
    airPressureMpa: str(call.arguments.airPressureMpa) || undefined,
    voltage: str(call.arguments.voltage) || undefined,
    issueSummary: str(call.arguments.issueSummary) || undefined,
    workDone: str(call.arguments.workDone) || undefined,
    sparePartsUsed: str(call.arguments.sparePartsUsed) || undefined,
  });
}
