/**
 * HỌC TỪ DỮ LIỆU HẰNG NGÀY — biến dữ liệu hiện trường đã hoàn tất thành tri thức truy xuất được:
 *  - E-Form sự cố / bảo dưỡng / chạy thử đã hoàn tất  ⇒ "ca hiện trường" (field-verified)
 *  - Biên bản hiện trường đã ký (fieldReports)        ⇒ "ca hiện trường" (field-verified)
 *  - Công thức hiệu chỉnh đã lưu (recipes)            ⇒ "công thức" (field-verified)
 *  - Kỹ sư sửa câu trả lời AI                         ⇒ "kỹ sư sửa" (field-verified)
 * Không huấn luyện lại mô hình: AI "thông minh hơn" vì mỗi ngày truy xuất được nhiều ca thực tế hơn.
 */
import { EFORM_DEFINITIONS } from "@/data";
import type { AiInteraction, AiSource, EFormRecord, FieldReport, KnowledgeChunk, Recipe } from "@/types/contracts";
import { summarizeCalibration } from "../calibration-engine";
import { newId, nowIso, type TechOpsDB } from "../db";
import { formatFieldValue } from "../eform-engine";
import { makeChunks } from "./chunk";
import { replaceSourceChunks } from "./store";

/** Loại E-Form mang giá trị tri thức khi đã hoàn tất. */
export const LEARNABLE_EFORMS = new Set(["phieu-khac-phuc-su-co", "phieu-kiem-tra-bao-duong", "bb-chay-thu"]);

export function eformToCaseText(record: EFormRecord): { title: string; content: string; modelCode: string | null } | null {
  if (record.status === "nhap" || !LEARNABLE_EFORMS.has(record.type)) return null;
  const def = EFORM_DEFINITIONS[record.type];
  const skip = new Set(["kyThuatVien", "daiDienKhachHang", "diaChi", "khachHang"]);
  const lines: string[] = [];
  for (const f of def.fields) {
    if (skip.has(f.id)) continue;
    const v = record.values[f.id];
    if (v === undefined || v === null || v === "" || (f.type === "checkbox" && !v)) continue;
    lines.push(`${f.label}: ${formatFieldValue(f, v)}`);
  }
  if (lines.length < 2) return null;
  const modelCode = typeof record.values.modelMay === "string" ? record.values.modelMay : null;
  return { title: `Ca hiện trường — ${def.title}${modelCode ? ` — ${modelCode}` : ""}`, content: lines.join("\n"), modelCode };
}

export function fieldReportToCaseText(r: FieldReport): { title: string; content: string } | null {
  if (r.status !== "hoan-tat") return null;
  const lines: string[] = [`Máy: ${r.modelCode}${r.serial ? ` (S/N ${r.serial})` : ""}`, `Ngày: ${r.date}`];
  for (const [k, v] of Object.entries(r.values)) {
    if (v === null || v === "" || v === false) continue;
    const s = String(v);
    if (s.startsWith("data:")) continue; // bỏ ảnh/chữ ký
    lines.push(`${k}: ${s.length > 400 ? `${s.slice(0, 400)}…` : s}`);
  }
  if (lines.length < 3) return null;
  return { title: `Biên bản hiện trường — ${r.title}`, content: lines.join("\n") };
}

export function recipeToCaseText(r: Recipe, modelCode?: string | null): { title: string; content: string } {
  const head = [`Công thức: ${r.name}`, r.product ? `Sản phẩm: ${r.product}` : null, modelCode ? `Máy: ${modelCode}` : null]
    .filter(Boolean)
    .join(" · ");
  return { title: `Công thức hiệu chỉnh — ${r.name}`, content: `${head}\n${summarizeCalibration(r.hmiSystem, r.values)}${r.notes ? `\nGhi chú: ${r.notes}` : ""}` };
}

export interface LearningReport {
  cases: number;
  calibrations: number;
  chunks: number;
}

/** Quét dữ liệu hiện trường và cập nhật kho tri thức. Chạy lại nhiều lần vẫn an toàn (id ổn định theo bản ghi). */
export async function indexFieldLearning(db: TechOpsDB): Promise<LearningReport> {
  const report: LearningReport = { cases: 0, calibrations: 0, chunks: 0 };
  const [eforms, reports, recipes, passports] = await Promise.all([
    db.eforms.toArray(),
    db.fieldReports.toArray(),
    db.recipes.toArray(),
    db.passports.toArray(),
  ]);
  const modelByPassport = new Map(passports.map((p) => [p.id, p.modelCode]));

  for (const e of eforms) {
    const prefix = `case:eform:${e.id}`;
    const text = eformToCaseText(e);
    if (!text) {
      await replaceSourceChunks(db, prefix, []);
      continue;
    }
    const model = text.modelCode ?? (e.passportId ? modelByPassport.get(e.passportId) ?? null : null);
    const chunks = await makeChunks({ idPrefix: prefix, title: text.title, content: text.content, origin: "field-case", trust: "field-verified", machineCodes: model ? [model] : [], fetchedAt: e.updatedAt });
    await replaceSourceChunks(db, prefix, chunks);
    report.cases++;
    report.chunks += chunks.length;
  }

  for (const r of reports) {
    const prefix = `case:report:${r.id}`;
    const text = fieldReportToCaseText(r);
    if (!text) continue;
    const chunks = await makeChunks({ idPrefix: prefix, title: text.title, content: text.content, origin: "field-case", trust: "field-verified", machineCodes: r.modelCode ? [r.modelCode] : [], fetchedAt: r.updatedAt });
    await replaceSourceChunks(db, prefix, chunks);
    report.cases++;
    report.chunks += chunks.length;
  }

  for (const r of recipes) {
    const prefix = `calibration:${r.id}`;
    const model = r.passportId ? modelByPassport.get(r.passportId) ?? null : null;
    const text = recipeToCaseText(r, model);
    const chunks = await makeChunks({ idPrefix: prefix, title: text.title, content: text.content, origin: "calibration", trust: "field-verified", machineCodes: model ? [model] : [], fetchedAt: r.updatedAt });
    await replaceSourceChunks(db, prefix, chunks);
    report.calibrations++;
    report.chunks += chunks.length;
  }
  return report;
}

// ---------------------------------------------------------------------------
// Nhật ký hỏi đáp & phản hồi của kỹ sư
// ---------------------------------------------------------------------------

export async function recordInteraction(
  db: TechOpsDB,
  input: { kind: AiInteraction["kind"]; question: string; answer: string; machineCode?: string | null; sources?: AiSource[]; model?: string | null },
): Promise<AiInteraction> {
  const now = nowIso();
  const it: AiInteraction = {
    id: newId(),
    at: now,
    kind: input.kind,
    question: input.question,
    answer: input.answer,
    machineCode: input.machineCode ?? null,
    sources: input.sources ?? [],
    model: input.model ?? null,
    rating: null,
    correction: null,
    updatedAt: now,
  };
  await db.aiInteractions.add(it);
  return it;
}

/**
 * Kỹ sư đánh giá câu trả lời. Có `correction` ⇒ lưu thành tri thức field-verified,
 * lần sau hỏi câu tương tự AI sẽ được đưa câu trả lời đúng này.
 */
export async function rateInteraction(
  db: TechOpsDB,
  id: string,
  rating: "up" | "down",
  correction?: string | null,
): Promise<{ interaction: AiInteraction; chunks: KnowledgeChunk[] } | null> {
  const it = await db.aiInteractions.get(id);
  if (!it) return null;
  const fixed = correction?.trim() || null;
  const updated: AiInteraction = { ...it, rating, correction: fixed ?? it.correction, updatedAt: nowIso() };
  await db.aiInteractions.put(updated);

  const prefix = `correction:${id}`;
  let chunks: KnowledgeChunk[] = [];
  if (updated.correction) {
    chunks = await makeChunks({
      idPrefix: prefix,
      title: `Kỹ sư sửa: ${it.question.slice(0, 80)}`,
      content: `Câu hỏi: ${it.question}\nCâu trả lời đúng (kỹ sư hiện trường xác nhận): ${updated.correction}`,
      origin: "engineer-correction",
      trust: "field-verified",
      machineCodes: it.machineCode ? [it.machineCode] : [],
    });
  }
  await replaceSourceChunks(db, prefix, chunks);
  return { interaction: updated, chunks };
}
