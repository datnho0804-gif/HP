/**
 * SPARE PARTS LOG — nhật ký vật tư mang theo xe + văn bản copy thẳng vào quy trình "Xuất lệnh" Base.vn.
 *
 * Tồn trên xe = Σ nạp-xe − Σ xuất-dùng − Σ trả-kho + Σ điều-chỉnh (có dấu).
 * Hàm thuần (compute/build) tách khỏi hàm Dexie (record/mark) để dễ test và dùng ở UI.
 */
import { COMPANY, getBaseLink, getValveRuleForModel } from "@/data";
import type {
  SparePartItem,
  SparePartMovement,
  SparePartMovementKind,
  ValidationIssue,
  ValveSeries,
  VehicleStockLine,
} from "@/types/contracts";
import { newId, nowIso, type TechOpsDB } from "./db";
import { formatDateVi } from "./text";

export const MOVEMENT_LABELS: Record<SparePartMovementKind, string> = {
  "nap-xe": "Nạp lên xe",
  "xuat-dung": "Xuất dùng",
  "tra-kho": "Trả kho",
  "dieu-chinh": "Điều chỉnh kiểm kê",
};

// ============================================================================
// Tính tồn (thuần)
// ============================================================================

function signedQty(m: SparePartMovement): number {
  switch (m.kind) {
    case "nap-xe": return m.qty;
    case "xuat-dung": return -m.qty;
    case "tra-kho": return -m.qty;
    case "dieu-chinh": return m.qty;
  }
}

export function computeVehicleStock(items: SparePartItem[], movements: SparePartMovement[]): VehicleStockLine[] {
  const byItem = new Map<string, SparePartMovement[]>();
  for (const m of movements) {
    const list = byItem.get(m.itemId) ?? [];
    list.push(m);
    byItem.set(m.itemId, list);
  }
  return items
    .map((item) => {
      const list = byItem.get(item.id) ?? [];
      const sum = (kind: SparePartMovementKind) => list.filter((m) => m.kind === kind).reduce((s, m) => s + m.qty, 0);
      const onHand = list.reduce((s, m) => s + signedQty(m), 0);
      return {
        item,
        onHand,
        loaded: sum("nap-xe"),
        used: sum("xuat-dung"),
        returned: sum("tra-kho"),
        adjusted: sum("dieu-chinh"),
        belowMin: item.minOnVehicle != null && onHand < item.minOnVehicle,
        negative: onHand < 0,
      };
    })
    .sort((a, b) => a.item.code.localeCompare(b.item.code, "vi"));
}

export function onHandOf(itemId: string, movements: SparePartMovement[]): number {
  return movements.filter((m) => m.itemId === itemId).reduce((s, m) => s + signedQty(m), 0);
}

/** Gợi ý dòng van theo mã máy: BS/BF → LD, RC → LT. */
export function suggestValveSeries(modelCode: string): { series: ValveSeries; label: string; note?: string } | null {
  const rule = getValveRuleForModel(modelCode);
  return rule ? { series: rule.series, label: rule.label, note: rule.note } : null;
}

// ============================================================================
// Kiểm tra & ghi nhật ký (Dexie)
// ============================================================================

export interface MovementInput {
  itemId: string;
  kind: SparePartMovementKind;
  qty: number;
  at?: string;
  passportId?: string | null;
  customerName?: string;
  machineSerial?: string;
  reason?: string;
  eformId?: string | null;
  note?: string;
}

export function validateMovement(input: MovementInput, currentOnHand: number): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!Number.isFinite(input.qty) || input.qty === 0) {
    issues.push({ level: "error", field: "qty", message: "Số lượng phải khác 0." });
  } else if (input.kind !== "dieu-chinh" && input.qty < 0) {
    issues.push({ level: "error", field: "qty", message: "Số lượng phải > 0 (dùng 'Điều chỉnh kiểm kê' cho số âm)." });
  }
  if ((input.kind === "xuat-dung" || input.kind === "tra-kho") && input.qty > currentOnHand) {
    issues.push({
      level: "warning",
      field: "qty",
      message: `Tồn trên xe chỉ còn ${currentOnHand} — ghi nhận ${input.qty} sẽ làm tồn âm.`,
    });
  }
  if (input.kind === "xuat-dung" && !input.customerName && !input.passportId) {
    issues.push({ level: "warning", field: "customerName", message: "Nên ghi khách hàng / máy cho vật tư xuất dùng." });
  }
  return issues;
}

export async function upsertSparePartItem(
  db: TechOpsDB,
  input: Omit<SparePartItem, "id" | "createdAt" | "updatedAt"> & { id?: string },
): Promise<SparePartItem> {
  const now = nowIso();
  const code = input.code.trim().toUpperCase();
  const existing = input.id ? await db.sparePartItems.get(input.id) : await db.sparePartItems.where("code").equals(code).first();
  const item: SparePartItem = {
    ...input,
    code,
    id: existing?.id ?? input.id ?? newId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await db.sparePartItems.put(item);
  return item;
}

/**
 * Ghi 1 dòng nhật ký. Lỗi mức "error" ⇒ không ghi. Mức "warning" (vd. tồn âm) chỉ ghi khi `allowWarnings`.
 */
export async function recordMovement(
  db: TechOpsDB,
  input: MovementInput,
  opts: { allowWarnings?: boolean } = {},
): Promise<{ ok: true; movement: SparePartMovement; warnings: ValidationIssue[] } | { ok: false; issues: ValidationIssue[] }> {
  const item = await db.sparePartItems.get(input.itemId);
  if (!item) return { ok: false, issues: [{ level: "error", field: "itemId", message: "Vật tư không tồn tại." }] };

  const movements = await db.sparePartMovements.where("itemId").equals(input.itemId).toArray();
  const issues = validateMovement(input, onHandOf(input.itemId, movements));
  if (issues.some((i) => i.level === "error") || (!opts.allowWarnings && issues.some((i) => i.level === "warning"))) {
    return { ok: false, issues };
  }
  const now = nowIso();
  const movement: SparePartMovement = {
    id: newId(),
    itemId: input.itemId,
    kind: input.kind,
    qty: input.qty,
    at: input.at ?? now,
    passportId: input.passportId ?? null,
    customerName: input.customerName,
    machineSerial: input.machineSerial,
    reason: input.reason,
    eformId: input.eformId ?? null,
    exportedToXuatLenhAt: null,
    note: input.note,
    createdAt: now,
    updatedAt: now,
  };
  await db.sparePartMovements.add(movement);
  return { ok: true, movement, warnings: issues };
}

/** Các dòng "xuất dùng" chưa copy sang Xuất lệnh Base.vn. */
export async function pendingXuatLenhMovements(db: TechOpsDB): Promise<SparePartMovement[]> {
  const all = await db.sparePartMovements.where("kind").equals("xuat-dung").toArray();
  return all.filter((m) => !m.exportedToXuatLenhAt).sort((a, b) => a.at.localeCompare(b.at));
}

export async function markExportedToXuatLenh(db: TechOpsDB, movementIds: string[], at: string = nowIso()): Promise<number> {
  return db.sparePartMovements
    .where("id")
    .anyOf(movementIds)
    .modify((m) => {
      m.exportedToXuatLenhAt = at;
      m.updatedAt = at;
    });
}

// ============================================================================
// Văn bản Xuất lệnh Base.vn (thuần)
// ============================================================================

export interface XuatLenhTextInput {
  movements: SparePartMovement[];
  items: SparePartItem[];
  technicianName: string;
  /** Mặc định: ngày của dòng đầu tiên hoặc hôm nay */
  date?: string;
  customerName?: string;
  machine?: { modelCode?: string; serial?: string };
  reason?: string;
  relatedForm?: string;
}

/**
 * Văn bản thuần (không markdown) để dán vào quy trình "Xuất lệnh" Base.vn.
 * Gộp số lượng theo mã vật tư; chỉ lấy dòng "xuất dùng".
 */
export function buildXuatLenhText(input: XuatLenhTextInput): string {
  const itemsById = new Map(input.items.map((i) => [i.id, i]));
  const used = input.movements.filter((m) => m.kind === "xuat-dung");
  const grouped = new Map<string, { item: SparePartItem | undefined; qty: number; notes: string[] }>();
  for (const m of used) {
    const g = grouped.get(m.itemId) ?? { item: itemsById.get(m.itemId), qty: 0, notes: [] };
    g.qty += m.qty;
    if (m.note) g.notes.push(m.note);
    grouped.set(m.itemId, g);
  }
  const rows = [...grouped.values()].sort((a, b) => (a.item?.code ?? "").localeCompare(b.item?.code ?? "", "vi"));

  const firstUse = used.map((m) => m.at).sort()[0];
  const date = formatDateVi(input.date ?? firstUse ?? new Date().toISOString());
  const customer = input.customerName ?? used.find((m) => m.customerName)?.customerName;
  const serial = input.machine?.serial ?? used.find((m) => m.machineSerial)?.machineSerial;
  const link = getBaseLink("xuat-lenh");

  const lines: string[] = [
    `XUẤT LỆNH VẬT TƯ — ${COMPANY.legalName}`,
    `Quy trình Base.vn: ${link.label} (${link.slug})`,
    `Ngày: ${date}`,
    `Kỹ thuật viên: ${input.technicianName}`,
  ];
  if (customer) lines.push(`Khách hàng: ${customer}`);
  if (input.machine?.modelCode || serial) {
    lines.push(`Máy: ${[input.machine?.modelCode, serial ? `S/N ${serial}` : null].filter(Boolean).join(" — ")}`);
  }
  if (input.reason) lines.push(`Lý do: ${input.reason}`);
  if (input.relatedForm) lines.push(`Phiếu liên quan: ${input.relatedForm}`);
  lines.push("", "STT | Mã vật tư | Tên vật tư | SL | ĐVT | Ghi chú");
  if (rows.length === 0) {
    lines.push("(Không có vật tư xuất dùng)");
  } else {
    rows.forEach((r, i) => {
      lines.push(
        [i + 1, r.item?.code ?? "?", r.item?.name ?? "Vật tư không xác định", r.qty, r.item?.unit ?? "", r.notes.join("; ")].join(" | "),
      );
    });
  }
  lines.push("", `Tổng: ${rows.length} mã vật tư, ${rows.reduce((s, r) => s + r.qty, 0)} đơn vị.`);
  return lines.join("\n");
}
