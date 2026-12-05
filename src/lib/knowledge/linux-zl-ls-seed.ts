/**
 * Bộ nạp KNOWLEDGE BASE MÁY TÁCH MÀU LINUX ĐỜI MỚI (`src/data/linux-color-sorter-zl-ls.json`)
 * cho dòng ZL_LS / AMD RC7 Linux (giao diện 6 menu tiếng Việt, HSV-A, SVMB, TT máy ảnh, Chia pixel, Nguồn CCS,
 * và bộ thông số chuẩn tham chiếu phương án `BAN CAPHE TUOI`).
 *
 * Tất định (hash cố định) ⇒ nạp vào IndexedDB (`db.knowledgeChunks`) 1 lần, đồng thời hỗ trợ tra cứu
 * đồng bộ siêu tốc (< 1 ms) ngay trong `runHopphatAgent` & `buildAgentGroundingContext`.
 */
import kb from "@/data/linux-color-sorter-zl-ls.json";
import type { TechOpsDB } from "@/lib/db";
import { searchChunks } from "@/lib/knowledge/retrieve";
import { upsertChunks, type UpsertResult } from "@/lib/knowledge/store";
import type { KnowledgeChunk } from "@/types/contracts";

const SEED_TIMESTAMP = "2026-12-05T00:00:00.000Z";
export const LINUX_ZL_LS_PREFIX = "linux-zl-ls:";

function fnv1a(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `zlls-${(h >>> 0).toString(16).padStart(8, "0")}`;
}

function makeChunk(slug: string, title: string, lines: string[], machineCodes: string[]): KnowledgeChunk {
  const content = lines.filter(Boolean).join("\n").trim();
  return {
    id: `${LINUX_ZL_LS_PREFIX}${slug}`,
    hash: fnv1a(`${slug}|${content}`),
    title,
    content,
    sourceUrl: null,
    origin: "manual-import",
    trust: "field-verified",
    machineCodes,
    fetchedAt: SEED_TIMESTAMP,
    updatedAt: SEED_TIMESTAMP,
  };
}

let cached: KnowledgeChunk[] | null = null;

/** Xây dựng các KnowledgeChunk chuẩn từ `src/data/linux-color-sorter-zl-ls.json` (tất định, cache RAM). */
export function buildLinuxZlLsKbChunks(): KnowledgeChunk[] {
  if (cached) return cached;
  const ui = kb.uiIdentification;
  const hw = ui.hardwareSampleProfile;
  const fn = kb.functionalModules;
  const sens = fn.sensitivityAlgorithms;
  const adv = fn.advancedSettings;
  const rec = kb.referenceRecipe;
  const ej = rec.ejectorSettings;
  const px = rec.pixelDivisionChute1;
  const tagsLine = `Từ khoá tìm kiếm: ${kb.tags.join(", ")}.`;

  const chunks: KnowledgeChunk[] = [
    makeChunk(
      "ui-and-hardware",
      "Nhận diện máy tách màu Linux đời mới (ZL_LS / AMD RC7 Linux) — Giao diện 6 menu & Phần cứng",
      [
        `Dòng máy: ${kb.title}.`,
        `- Giao diện UI: ${ui.visualStyle}`,
        `- Thanh điều khiển nhanh dưới cùng: ${ui.bottomQuickControls.toggleStyle} cho ${ui.bottomQuickControls.toggles.join(" và ")}; kèm các nút: ${ui.bottomQuickControls.buttons.join(", ")}.`,
        `- Cấu trúc 6 Menu chính bên trái: ${ui.mainMenu6Items.map((m, i) => `${i + 1}. ${m}`).join(" | ")}.`,
        `- Phần cứng mẫu ghi nhận thực tế: Mã máy ${hw.machineCode}, ${hw.chutes} cửa (máng), ${hw.controlBoards} bảng điều khiển, ${hw.valvesPerChute} van/cửa (${hw.mainValvesLabel}), camera ${hw.cameraLayout}.`,
        tagsLine,
      ],
      ["ZL_LS", "RC7"],
    ),
    makeChunk(
      "sensitivity-hsv-svmb",
      "Chức năng Độ nhạy trên máy Linux đời mới (ZL_LS / RC7 Linux): Màu khác A, XANH, Xám A, HSV-A & SVMB/AI",
      [
        `Menu chính: '${sens.menu}'.`,
        `- Kênh màu chuẩn (${sens.standardColorChannels.channels.join(", ")}): chọn kênh (${sens.standardColorChannels.colorModes.join(", ")}), chế độ bắt ${sens.standardColorChannels.polarityModes.join(" / ")}, tuỳ chọn ${sens.standardColorChannels.options.join(", ")}. ${sens.standardColorChannels.protectionLink}`,
        `- Vòng tròn màu HSV ('${sens.hsvColorWheel.channel}'): ${sens.hsvColorWheel.chart}. Tinh chỉnh 3 dải (Giới hạn dưới – Giới hạn trên): ${sens.hsvColorWheel.parameters.map((p) => `${p.name} (${p.en})`).join("; ")}.`,
        `- Phân loại thông minh SVM / AI ('${sens.smartSvmAi.channel}'): ${sens.smartSvmAi.modes.join("; ")}.`,
        `- Bộ lọc hình học & chống nhiễu chung: ${sens.commonGeometricFilters.map((f) => `${f.name} (${f.meaning})`).join(" | ")}.`,
        tagsLine,
      ],
      ["ZL_LS", "RC7"],
    ),
    makeChunk(
      "operations-and-advanced",
      "Vận hành & Cài đặt Cao cấp máy Linux đời mới (ZL_LS / RC7 Linux): Tốc độ, Thổi bụi, Súng hơi, TT máy ảnh, Chia pixel, Nguồn CCS",
      [
        `- '${fn.speed.menu}': ${fn.speed.controls.join("; ")}.`,
        `- '${fn.dustCleaning.menu}': ${fn.dustCleaning.controls.join("; ")}.`,
        `- '${fn.ejectors.menu}': ${fn.ejectors.submenus.valveCheck} | ${fn.ejectors.submenus.other}`,
        `- '${fn.profiles.menu}': ${fn.profiles.actions.join(", ")}.`,
        `- '${adv.menu}' → '${adv.cameraWaveform.name}': ${adv.cameraWaveform.details}`,
        `- '${adv.menu}' → '${adv.pixelDivision.name}': ${adv.pixelDivision.details}`,
        `- '${adv.menu}' → '${adv.ccsLighting.name}': ${adv.ccsLighting.details}`,
        `- Tiện ích hệ thống trong '${adv.menu}': ${adv.systemUtilities.join(", ")}.`,
        tagsLine,
      ],
      ["ZL_LS", "RC7"],
    ),
    makeChunk(
      "recipe-ban-caphe-tuoi",
      `Thông số chuẩn tham chiếu phương án '${rec.recipeName}' (${rec.material} — ${rec.machineCode})`,
      [
        `Phương án: ${rec.recipeName} (${rec.material}) trên máy ${rec.machineCode}.`,
        `- Súng hơi ('${ej.menu}'): Bình thường Thời gian trễ = ${ej.normalDelayMs.toFixed(1)} ms | Thời gian trễ 2 = ${ej.delay2Ms.toFixed(1)} ms | Mô hình Thời gian trễ = ${ej.modelDelayMs.toFixed(1)} ms | TG thổi = ${ej.blowTimeMs.toFixed(1)} ms | Thổi 2 = ${ej.blow2Ms.toFixed(1)} ms | ValvePhòng thủThời gian = ${ej.valveDefendTime.toFixed(1)} | ValveUndefendTime = ${ej.valveUndefendTime.toFixed(1)} | Chế độ hạt = ${ej.grainWeightMode}.`,
        ...rec.colorChannels.map((ch) => {
          const parts = [
            `Kênh '${ch.channel}'`,
            ch.baseValue ? `Giá trị cơ sở = ${ch.baseValue}` : "",
            ch.color ? `Màu = ${ch.color}` : "",
            ch.mode ? `Chế độ = ${ch.mode}` : "",
            ch.ratio ? `Tỉ lệ = ${ch.ratio}` : "",
            `Kích thước = ${ch.size}`,
            `Đốm = ${ch.spot}`,
            ch.edgeCut !== undefined ? `Cắt cạnh = ${ch.edgeCut}` : "",
            ch.lightLowerLimit !== undefined ? `GH dưới ánh sáng = ${ch.lightLowerLimit}` : "",
            ch.delayChannel ? `Trì hoãn = ${ch.delayChannel}` : "",
            ch.saveProtectionLink ? `Liên kết Lưu: ${ch.saveProtectionLink}` : "",
            ch.hsvRanges
              ? `Dải HSV: Sắc độ (${ch.hsvRanges.sacDo}), Tinh khiết (${ch.hsvRanges.tinhKhiet}), Bão hòa (${ch.hsvRanges.baoHoa})`
              : "",
          ].filter(Boolean);
          return `- ${parts.join(" | ")}.`;
        }),
        `- Canh biên tham chiếu ('${px.menu}'): Pixel đầu = ${px.pixelStart} | PX cuối = ${px.pixelEnd} | ejectstart = ${px.ejectStart} | ejectend = ${px.ejectEnd}.`,
        tagsLine,
      ],
      ["ZL_LS", "RC7"],
    ),
  ];

  cached = chunks;
  return chunks;
}

/** Nạp tự động Knowledge Base Linux ZL_LS / AMD RC7 Linux vào IndexedDB (khử trùng theo hash). */
export async function ensureLinuxZlLsKbSeeded(db: TechOpsDB): Promise<UpsertResult> {
  return upsertChunks(db, buildLinuxZlLsKbChunks());
}

/** Tra cứu đồng bộ siêu tốc (< 1 ms) trên Knowledge Base máy tách màu Linux đời mới ZL_LS / RC7 Linux. */
export function searchLinuxZlLsKbSync(
  question: string,
  opts: { machineCode?: string | null; k?: number; minScore?: number } = {},
): KnowledgeChunk[] {
  const minScore = opts.minScore ?? 1.2;
  const scored = searchChunks(buildLinuxZlLsKbChunks(), question, {
    machineCode: opts.machineCode ?? null,
    k: opts.k ?? 2,
    minScore,
  });
  return scored.filter((s) => s.score >= minScore).map((s) => s.chunk);
}
