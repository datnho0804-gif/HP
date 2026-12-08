import type { BaseWorkflowKey, LearnedCase, LearnedCaseDraft, MachineSubsystem } from "@/types/contracts";
import type { BasePrefillReportData } from "@/lib/base-integration";

export interface VoiceFieldDraft {
  workflowKey: BaseWorkflowKey;
  customerName: string;
  machineModel: string;
  serialNumber: string;
  airPressureMpa: string;
  voltage: string;
  issueSummary: string;
  workDone: string;
  partsUsed: string;
  subsystem: MachineSubsystem;
  rawTranscript: string;
  confidence: "high" | "medium" | "low";
}

export interface EmailJobInput {
  from: string;
  subject: string;
  body: string;
  date?: string;
}

export interface EmailJobDraft extends VoiceFieldDraft {
  isFromBase: boolean;
  suggestedReminderDate: string; // yyyy-mm-dd (+3 ngày)
  sourceSubject: string;
  sourceFrom: string;
}

export interface RankedLearnedCase {
  item: LearnedCase;
  score: number;
  matchedTerms: string[];
}

/** Danh sách mã máy thật Hợp Phát (sắp từ dài đến ngắn để tránh match nhầm tiền tố) */
const KNOWN_MACHINE_MODELS: readonly string[] = [
  "BS1200DY-2FX",
  "BF1200CJ-2FX",
  "BS1200DY-FX",
  "BF1200CJ-FX",
  "BS600DY-FX",
  "BS300DY-FX",
  "LZB-150-M3/S",
  "LZB-150-M3S",
  "LZB-120-M3",
  "KIX640 Pro",
  "X4808-BS",
  "CS-AP3/S",
  "P-LQL5",
  "P-LQS4",
  "P-LYS6",
  "GI4 Pro",
  "X400-P",
  "LMS4",
  "RC12",
  "RC10",
  "LQ4",
  "LM4",
  "LM2",
  "LM1",
  "RC7",
  "RC5",
  "RC3",
  "RC2",
  "RC1",
  "NY3",
  "KD4",
  "ACOMP",
];

function stripVietnameseTones(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function cleanSnippet(value: string): string {
  return value.replace(/\s+/g, " ").replace(/^[,;:\-.\s]+|[,;:\-.\s]+$/g, "").trim();
}

export function detectMachineModel(text: string): string {
  const normalized = text.toUpperCase();
  for (const model of KNOWN_MACHINE_MODELS) {
    const escaped = model.toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|[^A-Z0-9])${escaped}($|[^A-Z0-9])`, "i");
    if (regex.test(normalized)) {
      return model;
    }
  }
  // Bắt biến thể viết dính như "PLQL5", "PLQS4"
  if (/\bPLQL5\b/i.test(text)) return "P-LQL5";
  if (/\bPLQS4\b/i.test(text)) return "P-LQS4";
  if (/12\s*h[ộo]c/i.test(text)) return "Máy tách màu điều 12 hộc";
  return "";
}

export function detectSubsystem(text: string): MachineSubsystem {
  const s = stripVietnameseTones(text);
  if (/sung|van\s*(ld|lt|hoi|phun)|mach\s*sung|jzdcf|ejector/.test(s)) return "ejector";
  if (/camera|song\s*nen|canh\s*bien|pixel|kinh|led|bang\s*nen|lau\s*kinh|quang\s*hoc/.test(s)) return "optical";
  if (/khi\s*nen|ap\s*suat|mpa|may\s*nen|acomp|loc\s*khi|say\s*khi/.test(s)) return "pneumatic";
  if (/dien|bien\s*tan|inovance|err\d+|nguon|24v|48v|tiep\s*dia|relay|cau\s*chi|on\s*ap/.test(s)) return "electrical";
  if (/bo\s*rung|bang\s*tai|bac\s*dan|curoa|mang\s*truot|le\s*cap\s*lieu/.test(s)) return "mechanical";
  if (/hmi|bo\s*nho|do\s*nhay|do\s*tre|svm|ai|vnc|phan\s*size|lua\s*kim|lua\s*lung|sau|nam/.test(s)) return "software";
  return "general";
}

export function detectBaseWorkflowKey(text: string): BaseWorkflowKey {
  const s = stripVietnameseTones(text);
  if (/xuat\s*lenh|thay\s*\d*\s*(van|sung|relay|bo\s*mach|linh\s*kien|vat\s*tu)|cap\s*vat\s*tu/.test(s)) {
    return "xuat_lenh";
  }
  if (/giao\s*may|chay\s*thu|nghiem\s*thu|lap\s*dat\s*moi|ban\s*giao/.test(s)) {
    return "giao_may";
  }
  if (/mo\s*may|ma\s*mo\s*khoa|gia\s*han/.test(s)) {
    return "mo_may";
  }
  if (/bao\s*duong|bao\s*tri|kiem\s*tra\s*dinh\s*ky/.test(s)) {
    return "kiem_tra";
  }
  return "khac_phuc_su_co";
}

/**
 * Bóc tách giọng nói tiếng Việt tự nhiên ngoài xưởng thành bản nháp có cấu trúc
 * (chạy 100% offline, dùng trực tiếp hoặc làm fallback cho AgentKernel).
 */
export function parseVoiceTranscriptToFieldDraft(transcript: string): VoiceFieldDraft {
  const raw = transcript.trim();
  const machineModel = detectMachineModel(raw);
  const subsystem = detectSubsystem(raw);
  const workflowKey = detectBaseWorkflowKey(raw);

  // Khách hàng / Nhà máy / Xưởng
  const customerMatch = raw.match(
    /(?:khách\s*hàng|nhà\s*máy|xưởng|công\s*ty)\s*[:\-]?\s*([^,.;\n]{2,60})/i
  );
  const customerName = customerMatch ? cleanSnippet(customerMatch[1]) : "";

  // Số Serial
  const serialMatch = raw.match(/(?:serial|số\s*máy|s\/n|sn)\s*[:#\-]?\s*([A-Z0-9\-/]{3,24})/i);
  const serialNumber = serialMatch ? serialMatch[1].trim().toUpperCase() : "";

  // Áp suất khí (MPa)
  const pressureMatch = raw.match(
    /(?:áp\s*suất|áp\s*khí|khí\s*nén|áp\s*hơi)?\s*(\d+[.,]\d+)\s*(?:mpa|bar)/i
  );
  const airPressureMpa = pressureMatch ? pressureMatch[1].replace(",", ".") : "";

  // Điện áp (V)
  const voltageMatch =
    raw.match(/(?:điện\s*áp|điện)\s*[:\-]?\s*(\d{2,3}\s*v(?:ac|dc)?)/i) ??
    raw.match(/\b(220\s*v|380\s*v|24\s*v|48\s*v)\b/i);
  const voltage = voltageMatch ? voltageMatch[1].replace(/\s+/g, "").toUpperCase() : "";

  // Hiện trạng / Lỗi
  const issueMatch = raw.match(
    /(?:lỗi|hiện\s*trạng|triệu\s*chứng|bị)\s*[:\-]?\s*([^.;\n]{4,160}?)(?=(?:,?\s*(?:đã|hướng\s*xử\s*lý|hạng\s*mục|thay|linh\s*kiện|vật\s*tư))|$)/i
  );
  const issueSummary = issueMatch ? cleanSnippet(issueMatch[1]) : raw.slice(0, 140);

  // Hạng mục đã làm
  const workMatch = raw.match(
    /(?:đã\s*(?:làm|xử\s*lý|vệ\s*sinh|chỉnh|cân|kiểm\s*tra|thay|cài)|hạng\s*mục\s*đã\s*làm)\s*[:\-]?\s*([^.;\n]{4,180}?)(?=(?:,?\s*(?:linh\s*kiện|vật\s*tư))|$)/i
  );
  const workDone = workMatch ? cleanSnippet(workMatch[0]) : "";

  // Linh kiện sử dụng
  const partsMatch = raw.match(
    /(?:linh\s*kiện(?:\s*sử\s*dụng)?|vật\s*tư|thay\s+\d+\s+[^,.;\n]{2,60})\s*[:\-]?\s*([^.;\n]{2,120})/i
  );
  const partsUsed = partsMatch ? cleanSnippet(partsMatch[1] || partsMatch[0]) : "";

  const filledCore = [customerName, machineModel, issueSummary, workDone].filter(Boolean).length;
  const confidence: VoiceFieldDraft["confidence"] =
    filledCore >= 3 ? "high" : filledCore >= 2 ? "medium" : "low";

  return {
    workflowKey,
    customerName,
    machineModel,
    serialNumber,
    airPressureMpa,
    voltage,
    issueSummary,
    workDone,
    partsUsed,
    subsystem,
    rawTranscript: raw,
    confidence,
  };
}

/**
 * Biến 1 email sự cố / thông báo Base.vn thành bản nháp phiếu Base + gợi ý lịch nhắc (+3 ngày)
 */
export function parseEmailToJobDraft(
  email: EmailJobInput,
  now: Date = new Date()
): EmailJobDraft {
  const combined = `${email.subject}\n${email.body}`.trim();
  const baseDraft = parseVoiceTranscriptToFieldDraft(combined);
  const isFromBase =
    email.from.toLowerCase().includes("base.vn") ||
    email.subject.toLowerCase().includes("[base");

  const reminderDate = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  const yyyy = reminderDate.getFullYear();
  const mm = String(reminderDate.getMonth() + 1).padStart(2, "0");
  const dd = String(reminderDate.getDate()).padStart(2, "0");

  return {
    ...baseDraft,
    issueSummary: baseDraft.issueSummary || cleanSnippet(email.subject),
    isFromBase,
    suggestedReminderDate: `${yyyy}-${mm}-${dd}`,
    sourceSubject: email.subject,
    sourceFrom: email.from,
  };
}

/**
 * Chuyển VoiceFieldDraft sang đúng định dạng BasePrefillReportData của base-integration.ts
 */
export function fieldDraftToBasePrefill(draft: VoiceFieldDraft): BasePrefillReportData {
  return {
    customerName: draft.customerName || undefined,
    modelCode: draft.machineModel || undefined,
    serial: draft.serialNumber || undefined,
    airPressureMpa: draft.airPressureMpa || undefined,
    voltage: draft.voltage || undefined,
    issueSummary: draft.issueSummary || undefined,
    workDone: draft.workDone || undefined,
    sparePartsUsed: draft.partsUsed || undefined,
  };
}

/**
 * Tạo bản nháp lưu vào Trí nhớ Kỹ sư Trưởng (`HopphatLearnedCasesDB`)
 */
export function buildLearnedCaseDraftFromFieldDraft(draft: VoiceFieldDraft): LearnedCaseDraft {
  const params: string[] = [];
  if (draft.airPressureMpa) params.push(`Áp khí: ${draft.airPressureMpa} MPa`);
  if (draft.voltage) params.push(`Điện áp: ${draft.voltage}`);
  if (draft.partsUsed) params.push(`Linh kiện: ${draft.partsUsed}`);

  const tags = [draft.machineModel, draft.subsystem, draft.customerName]
    .map((t) => t.trim())
    .filter(Boolean);

  return {
    modelCode: draft.machineModel || "CHUNG",
    subsystem: draft.subsystem,
    symptom: draft.issueSummary || draft.rawTranscript.slice(0, 140),
    rootCause: draft.issueSummary
      ? `Ghi nhận thực tế tại ${draft.customerName || "xưởng"}: ${draft.issueSummary}`
      : "Ghi nhận thực chiến ngoài xưởng",
    verifiedFix: draft.workDone || "Đã xử lý đạt yêu cầu vận hành",
    parameters: params.length > 0 ? params.join(" | ") : undefined,
    tags,
  };
}

/**
 * Trí nhớ Kỹ sư Trưởng (Closed-Loop Field Memory):
 * Chấm điểm & ưu tiên các ca thực chiến của chính kỹ sư trước khi gọi AI tổng quát.
 */
export function rankLearnedCasesForQuery(
  query: string,
  cases: readonly LearnedCase[],
  modelCode?: string,
  limit = 3
): RankedLearnedCase[] {
  if (!query.trim() || cases.length === 0) return [];

  const queryNorm = stripVietnameseTones(query);
  const terms = Array.from(
    new Set(
      queryNorm
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2)
    )
  );
  const detectedModel = (modelCode || detectMachineModel(query)).toUpperCase();

  const scored: RankedLearnedCase[] = [];

  for (const item of cases) {
    const haystack = stripVietnameseTones(
      [
        item.modelCode,
        item.subsystem,
        item.symptom,
        item.rootCause,
        item.verifiedFix,
        item.parameters ?? "",
        ...item.tags,
      ].join(" ")
    );

    const matchedTerms = terms.filter((t) => haystack.includes(t));
    if (matchedTerms.length === 0 && (!detectedModel || item.modelCode.toUpperCase() !== detectedModel)) {
      continue;
    }

    let score = matchedTerms.length * 3;
    if (detectedModel && item.modelCode.toUpperCase() === detectedModel) {
      score += 8;
    }
    if (item.verifiedByUser) {
      score += 4;
    }

    scored.push({ item, score, matchedTerms });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
