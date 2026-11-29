/**
 * CẨM NANG HIỆU CHỈNH 2 BƯỚC — engine thuần, chạy offline 100%.
 *
 *   Bước 1  proposeCalibrationStep1()   → phân tích máy, đề xuất nước bắn, bảng nền, chế độ bắn
 *                                          + tối đa 3 câu hỏi xác nhận.
 *   Bước 2  generateCalibrationStep2()  → hướng dẫn HMI 5 nhóm thao tác (giữ nguyên tên nút).
 *           Không truyền `answers` ⇒ "xuất luôn" (bỏ qua bước xác nhận).
 *
 * Dữ liệu: danh mục máy (`@/data/machines`, `machines.json`), Cẩm nang (`calibration-handbook.ts`),
 * câu chữ & quy tắc (`handbook-two-step.ts`). Không tự gán thông số khi danh mục không có.
 */

import machinesSeed from "@/data/machines.json";
import { findMachine, inferHmiSystem, normalizeModelCode } from "@/data/machines";
import {
  FLOW_1_LAYER_8_PASSES,
  FLOW_2_LAYER_8_PASSES,
  PASS_THROUGHPUT_BENCHMARKS,
} from "@/data/calibration-handbook";
import {
  AI_DEFECT_PHRASES,
  BACKGROUND_REASONS,
  CONFIRMATION_QUESTIONS,
  DEFECT_LEVEL_NOTES,
  PRIORITY_NOTES,
  SIZE_PHRASES,
  SIZE_TOKENS,
  STEP2_TEXT,
} from "@/data/handbook-two-step";
import type {
  HandbookBookmark,
  HandbookConfirmedAnswers,
  HandbookGuideSection,
  HandbookMachineProfile,
  HandbookMachineStructure,
  HandbookStep1Input,
  HandbookStep1Proposal,
  HandbookStep2Guide,
} from "@/types/contracts";

// ---------------------------------------------------------------------------
// Chuẩn hoá chữ (giữ dấu tiếng Việt)
// ---------------------------------------------------------------------------

function lower(text: string): string {
  return text.normalize("NFC").toLocaleLowerCase("vi").trim();
}

function tokens(text: string): Set<string> {
  return new Set(lower(text).split(/[^\p{L}\p{N}-]+/u).filter(Boolean));
}

function hasAny(text: string, phrases: readonly string[]): boolean {
  const t = lower(text);
  return phrases.some((p) => t.includes(p));
}

/** Cần phân size khi phần "lỗi cần loại" có cấp hạt / cỡ / vỡ, hoặc thành phẩm ghi rõ "size"/"cỡ". */
export function detectSizeSorting(goodProduct: string, defectToReject: string): boolean {
  const defectTokens = tokens(defectToReject);
  if (SIZE_TOKENS.some((t) => defectTokens.has(t))) return true;
  if (hasAny(defectToReject, SIZE_PHRASES)) return true;
  const goodTokens = tokens(goodProduct);
  return goodTokens.has("size") || goodTokens.has("cỡ") || hasAny(goodProduct, ["phân cỡ", "phân size"]);
}

/** Lỗi phức tạp (lụa lưng/bụng, sâu, nám, 50-50, sọ khỉ) ⇒ gợi ý bật Thông minh – AI. */
export function isAiRecommended(defectToReject: string): boolean {
  return hasAny(defectToReject, AI_DEFECT_PHRASES);
}

// ---------------------------------------------------------------------------
// Hồ sơ máy từ danh mục offline
// ---------------------------------------------------------------------------

interface CatalogEntry {
  code: string;
  aliases?: string[];
  group: string;
  chutesOrDecks: string;
  features?: string[];
}

interface ChannelRow {
  hmiCode: string;
  cameras: string;
  channels: string;
  decks: string;
}

const CATALOG = (machinesSeed as { cashewCatalog: CatalogEntry[] }).cashewCatalog;
const CHANNEL_TABLE = (machinesSeed as { internalHmiChannelTable: ChannelRow[] }).internalHmiChannelTable;

const SORTER_GROUPS = new Set(["bang-tai-nhan-trang", "nhan-song", "mang-truot"]);

function findCatalogEntry(code: string): CatalogEntry | null {
  const key = normalizeModelCode(code);
  return (
    CATALOG.find(
      (m) => normalizeModelCode(m.code) === key || (m.aliases ?? []).some((a) => normalizeModelCode(a) === key),
    ) ?? null
  );
}

function parseChutes(text: string): number | null {
  const m = text.match(/(\d+)\s*máng/i);
  return m ? Number(m[1]) : null;
}

export function resolveHandbookMachine(modelCode: string): { profile: HandbookMachineProfile; warnings: string[] } {
  const code = normalizeModelCode(modelCode);
  const warnings: string[] = [];
  const machine = findMachine(code);
  const entry = findCatalogEntry(code);
  const channel = CHANNEL_TABLE.find((r) => normalizeModelCode(r.hmiCode) === code) ?? null;

  const group = machine?.family ?? entry?.group ?? null;
  let structure: HandbookMachineStructure = "khac";
  if (group === "mang-truot" || /^(RC\d|NY3)/.test(code)) structure = "mang-truot";
  else if (group === "bang-tai-nhan-trang" || group === "nhan-song" || /^B[SF]\d/.test(code)) structure = "bang-tai";

  const deckText = [entry?.chutesOrDecks ?? "", channel?.decks ?? ""].join(" ");
  let decks: 1 | 2 = /2\s*(tầng|băng)/i.test(deckText) || /-2FX$/.test(code) ? 2 : 1;
  const fullText = [entry?.chutesOrDecks ?? "", ...(entry?.features ?? [])].join(" ");
  if (/1 tầng/i.test(fullText) && /2 tầng/i.test(fullText)) {
    warnings.push(`${code}: danh mục ghi có cả bản 1 tầng và 2 tầng — xác nhận cấu hình thực tế của máy trước khi chỉnh.`);
  }

  let chutes = parseChutes(entry?.chutesOrDecks ?? "");
  const rc = code.match(/^RC(\d{1,2})$/);
  if (chutes === null && rc) chutes = Number(rc[1]);
  const bsbf = code.match(/^B[SF](\d{3,4})/);
  if (chutes === null && bsbf) chutes = Math.max(1, Math.round(Number(bsbf[1]) / 300));
  if (decks === 1 && /^B[SF]\d+.*-2FX$/.test(code)) decks = 2;

  const known = Boolean(machine || entry || channel);
  if (!known) {
    warnings.push(`Chưa có mã máy "${code}" trong danh mục offline — đề xuất dựa trên quy tắc chung, cần kỹ sư đối chiếu.`);
  } else if (group && !SORTER_GROUPS.has(group) && !channel) {
    warnings.push(`${code} không phải máy bắn màu — Cẩm nang hiệu chỉnh 2 bước chỉ áp dụng cho máy tách màu.`);
  }

  return {
    profile: {
      code,
      known,
      structure,
      decks,
      chutes,
      channelNote: channel ? `${channel.cameras} · ${channel.channels} · ${channel.decks}` : null,
      hmiSystem: inferHmiSystem(code),
    },
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Bước 1
// ---------------------------------------------------------------------------

function pickPass(decks: 1 | 2, defect: string, needSize: boolean): string {
  const d = lower(defect);
  if (d.includes("lụa kim")) return "Bắn Lụa Kim";
  if (d.includes("lụa")) return decks === 2 ? "Bắn Sâu Lụa" : "Bắn Lụa";
  if (d.includes("sâu")) return decks === 2 ? "Bắn Sâu Sâu" : "Bắn Sâu";
  if (needSize) return "Bắn Size";
  return "Bắn Trắng 1";
}

function passDetail(decks: 1 | 2, pass: string): HandbookStep1Proposal["passDetail"] {
  const flow = decks === 2 ? FLOW_2_LAYER_8_PASSES : FLOW_1_LAYER_8_PASSES;
  const found = flow.find((f) => f.title.replace(/\s*\*$/, "") === pass);
  return found ? { rejects: found.pp, accepts: found.tp } : null;
}

function rateFor(pass: string): string {
  const main = ["Bắn Trắng 1", "Bắn Trắng 2", "Bắn Size"].includes(pass);
  const row = main
    ? PASS_THROUGHPUT_BENCHMARKS.find((r) => r.name === (pass === "Bắn Size" ? "Bắn Phân Size" : pass))
    : PASS_THROUGHPUT_BENCHMARKS.find((r) => r.name.startsWith("Nước phụ"));
  return row?.rate ?? "";
}

function throughputHint(pass: string, chutes: number | null): string {
  const rate = rateFor(pass);
  if (!rate) return "";
  const m = rate.match(/(\d+)\s*–\s*(\d+)/);
  if (!m || !chutes) return `Năng suất tham chiếu ${rate}.`;
  const lo = (Number(m[1]) * chutes) / 1000;
  const hi = (Number(m[2]) * chutes) / 1000;
  const fmt = (v: number) => v.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  return `Năng suất tham chiếu ${rate} → ước tính ${fmt(lo)}–${fmt(hi)} tấn/h cho ${chutes} máng.`;
}

export function proposeCalibrationStep1(input: HandbookStep1Input): HandbookStep1Proposal {
  const { profile, warnings } = resolveHandbookMachine(input.modelCode);
  const needSize = detectSizeSorting(input.goodProduct, input.defectToReject);
  const useAi = isAiRecommended(input.defectToReject);
  const d = lower(input.defectToReject);

  const blue = needSize || d.includes("trắng") || d.includes("lụa");
  const backgroundPlate = blue ? "Xanh lam" : "Trắng";
  const backgroundReason = needSize
    ? BACKGROUND_REASONS.sizeRule
    : blue
      ? BACKGROUND_REASONS.blueContrast
      : BACKGROUND_REASONS.white;

  const recommendedPass = pickPass(profile.decks, input.defectToReject, needSize);

  const modes: string[] = [];
  if (d.includes("đen") || d.includes("vỏ") || d.includes("sâu")) {
    modes.push("Giá trị Cao (gtrị C / val-h)", "Xanh dương Thấp (Xdương nhạt / blue-l)");
  }
  if (d.includes("vàng") || d.includes("nám") || d.includes("lụa")) {
    modes.push("Bão hòa Cao (bhoà C / sat-h)", "Màu sắc (Màu / hue)");
  }
  if (needSize) modes.push("Phân size: Bắn nhỏ (small) hoặc Bắn lớn (big)");
  if (useAi) modes.push("Thông minh – AI (Phân tích thông minh / Svm Ana)");
  if (modes.length === 0) modes.push("Màu sắc (Màu / hue)", "Giá trị Cao (gtrị C / val-h)");

  const structureText =
    profile.structure === "mang-truot" ? "Máy máng trượt" : profile.structure === "bang-tai" ? "Máy băng tải" : "Máy";
  const chuteText = profile.chutes ? `${profile.chutes} máng, ` : "";

  return {
    machine: profile,
    summary: `${profile.code} (${structureText}, ${chuteText}${profile.decks} tầng) · Giữ: ${input.goodProduct.trim() || "—"} · Loại: ${input.defectToReject.trim() || "—"}`,
    recommendedPass,
    passDetail: passDetail(profile.decks, recommendedPass),
    backgroundPlate,
    backgroundCode: backgroundPlate === "Xanh lam" ? "A" : "B",
    backgroundReason,
    sortingModes: Array.from(new Set(modes)),
    sizeSorting: needSize,
    aiRecommended: useAi,
    priorityNote: profile.decks === 2 ? PRIORITY_NOTES.twoDeck : PRIORITY_NOTES.oneDeck,
    throughputHint: throughputHint(recommendedPass, profile.chutes),
    confirmationQuestions: CONFIRMATION_QUESTIONS.slice(0, 3),
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Bước 2
// ---------------------------------------------------------------------------

export function generateCalibrationStep2(
  input: HandbookStep1Input,
  proposal: HandbookStep1Proposal,
  answers?: HandbookConfirmedAnswers,
): HandbookStep2Guide {
  const sections: HandbookGuideSection[] = [
    {
      id: "pre-checks",
      title: "Kiểm tra trước khi chỉnh",
      steps: [
        STEP2_TEXT.preChecks[0],
        STEP2_TEXT.backgroundStep(proposal.backgroundPlate, proposal.backgroundCode),
        STEP2_TEXT.preChecks[1],
      ],
    },
    {
      id: "modes",
      title: "Bật chế độ bắn",
      steps: [
        STEP2_TEXT.modeEntry,
        `Bật các chế độ đề xuất: ${proposal.sortingModes.join("; ")}.`,
        ...(proposal.sizeSorting ? [STEP2_TEXT.sizeEntry] : []),
      ],
    },
    {
      id: "sensitivity",
      title: "Độ nhạy",
      steps: [
        STEP2_TEXT.sensitivityPrinciple,
        STEP2_TEXT.sensitivityColor,
        ...(proposal.sizeSorting ? [STEP2_TEXT.sensitivitySize] : []),
        ...(proposal.aiRecommended ? [STEP2_TEXT.sensitivityAi] : []),
      ],
    },
    {
      id: "delay-memory",
      title: "Độ trễ, cấp liệu & bộ nhớ",
      steps: [
        STEP2_TEXT.delay,
        STEP2_TEXT.feeder(rateFor(proposal.recommendedPass) || "theo Cẩm nang"),
        STEP2_TEXT.glass,
        STEP2_TEXT.memory,
      ],
    },
    {
      id: "factory-tuning",
      title: "Tinh chỉnh tại xưởng",
      steps: [
        answers ? (answers.priority === "sach_toi_da" ? PRIORITY_NOTES.cleanest : PRIORITY_NOTES.throughput) : proposal.priorityNote,
        ...(answers ? [DEFECT_LEVEL_NOTES[answers.inputDefectLevel]] : []),
        STEP2_TEXT.ledBalance,
        STEP2_TEXT.stillDirty,
        ...(answers?.extraNotes?.trim() ? [`Ghi chú hiện trường: ${answers.extraNotes.trim()}`] : []),
      ],
    },
  ];

  return {
    title: `${proposal.machine.code} · ${proposal.recommendedPass} · ${input.goodProduct.trim() || "—"} / ${input.defectToReject.trim() || "—"}`,
    bypassedConfirmation: !answers,
    sections,
    disclaimer: STEP2_TEXT.disclaimer,
  };
}

/** Văn bản thuần để sao chép / chia sẻ / lưu ghi chú. */
export function guideToPlainText(guide: HandbookStep2Guide): string {
  const lines = [guide.title, ""];
  guide.sections.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.title}`);
    s.steps.forEach((step) => lines.push(`   - ${step}`));
    lines.push("");
  });
  lines.push(`Lưu ý: ${guide.disclaimer}`);
  return lines.join("\n");
}

export function createHandbookBookmark(
  input: HandbookStep1Input,
  guide: HandbookStep2Guide,
  opts: { id: string; now?: string; notes?: string },
): HandbookBookmark {
  const now = opts.now ?? new Date().toISOString();
  return {
    id: opts.id,
    modelCode: normalizeModelCode(input.modelCode),
    title: guide.title,
    goodProduct: input.goodProduct.trim(),
    defectToReject: input.defectToReject.trim(),
    guide,
    notes: opts.notes?.trim() ?? "",
    createdAt: now,
    updatedAt: now,
  };
}
