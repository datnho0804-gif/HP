/** PASSPORT MÁY — tạo hồ sơ, thêm sự kiện, tóm tắt cho Copilot. Hàm thuần (không gọi Dexie). */
import { FAMILY_LABELS, findMachine, inferHmiSystem } from "@/data";
import type { MachinePassport, PassportEvent, PassportEventKind, ValidationIssue } from "@/types/contracts";
import { newId, nowIso } from "./db";
import { formatDateVi } from "./text";

export const PASSPORT_EVENT_LABELS: Record<PassportEventKind, string> = {
  "lap-dat": "Lắp đặt",
  "mo-may": "Mở máy",
  "chay-thu": "Chạy thử",
  "nghiem-thu": "Nghiệm thu",
  "bao-duong": "Bảo dưỡng",
  "su-co": "Sự cố",
  "thay-vat-tu": "Thay vật tư",
  "hieu-chinh": "Hiệu chỉnh",
  khac: "Khác",
};

export type PassportInput = Pick<MachinePassport, "modelCode" | "serial" | "customerName"> &
  Partial<Omit<MachinePassport, "id" | "events" | "createdAt" | "updatedAt">>;

export function validatePassport(input: Partial<PassportInput>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!input.modelCode?.trim()) issues.push({ level: "error", field: "modelCode", message: "Chưa nhập mã máy." });
  if (!input.customerName?.trim()) issues.push({ level: "error", field: "customerName", message: "Chưa nhập khách hàng." });
  if (!input.serial?.trim()) issues.push({ level: "warning", field: "serial", message: "Chưa có số serial." });
  if (input.modelCode?.trim() && !findMachine(input.modelCode) && !inferHmiSystem(input.modelCode)) {
    issues.push({ level: "info", field: "modelCode", message: "Mã máy chưa có trong danh mục — hệ HMI cần chọn tay." });
  }
  return issues;
}

/** Tạo passport mới; tự suy nhóm máy & hệ HMI nếu người dùng không chọn. */
export function createPassport(input: PassportInput): MachinePassport {
  const now = nowIso();
  const modelCode = input.modelCode.trim();
  return {
    ...input,
    id: newId(),
    modelCode,
    serial: input.serial.trim(),
    customerName: input.customerName.trim(),
    family: input.family ?? findMachine(modelCode)?.family ?? null,
    hmiSystem: input.hmiSystem ?? inferHmiSystem(modelCode),
    events: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function updatePassport(p: MachinePassport, patch: Partial<Omit<MachinePassport, "id" | "createdAt">>): MachinePassport {
  return { ...p, ...patch, updatedAt: nowIso() };
}

/** Thêm sự kiện, sắp mới nhất lên đầu. */
export function addPassportEvent(
  p: MachinePassport,
  event: { kind: PassportEventKind; summary: string; at?: string; eformId?: string | null },
): MachinePassport {
  const e: PassportEvent = { id: newId(), at: event.at ?? nowIso(), kind: event.kind, summary: event.summary.trim(), eformId: event.eformId ?? null };
  const events = [e, ...p.events].sort((a, b) => b.at.localeCompare(a.at));
  return { ...p, events, updatedAt: nowIso() };
}

/** Tóm tắt gửi kèm câu hỏi Copilot (context.passportSummary). */
export function passportSummary(p: MachinePassport, maxEvents = 5): string {
  const lines = [
    `${p.modelCode} · S/N ${p.serial || "—"} · ${p.customerName}`,
    `Nhóm: ${p.family ? FAMILY_LABELS[p.family] : "—"} · HMI: ${p.hmiSystem ?? "chưa xác định"}`,
  ];
  if (p.installDate) lines.push(`Lắp đặt: ${formatDateVi(p.installDate)}`);
  if (p.boardVersions?.length) {
    lines.push(`TT phiên bản: ${p.boardVersions.map((b) => `${b.board} ${b.ok ? "✓" : "✗"}${b.version ? ` ${b.version}` : ""}`).join(", ")}`);
  }
  for (const e of p.events.slice(0, maxEvents)) {
    lines.push(`- ${formatDateVi(e.at)} ${PASSPORT_EVENT_LABELS[e.kind]}: ${e.summary}`);
  }
  return lines.join("\n");
}
