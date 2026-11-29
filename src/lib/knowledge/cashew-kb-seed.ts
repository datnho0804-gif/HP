/**
 * Bộ nạp KHO LỖI & CỠ HẠT ĐIỀU v2 (`src/data/cashew-defect-kb.json`) cho AI Agent, DeepSeek và AI Vision.
 * Nguồn trong tệp: Tài liệu Đào tạo Kỹ sư Hợp Phát (2021), AFI Specifications 2016, VINACAS / TCVN 4850:2010.
 * Tất định (không đổi theo thời gian) ⇒ nạp IndexedDB 1 lần (khử trùng theo hash), tra cứu đồng bộ trong RAM.
 * Trust "reference": tiêu chuẩn tham chiếu, ngưỡng dung sai thương mại vẫn theo hợp đồng khách hàng.
 */
import kb from "@/data/cashew-defect-kb.json";
import type { KnowledgeChunk } from "@/types/contracts";
import type { TechOpsDB } from "@/lib/db";
import { searchChunks } from "@/lib/knowledge/retrieve";
import { upsertChunks, type UpsertResult } from "@/lib/knowledge/store";

const SEED_TIMESTAMP = "2026-11-29T00:00:00.000Z";
export const CASHEW_KB_PREFIX = "cashew-kb:";

type Dict = Record<string, unknown>;

function fnv1a(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `cashew-${(h >>> 0).toString(16).padStart(8, "0")}`;
}

function str(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map(str).filter(Boolean).join("; ");
  if (typeof v === "object") {
    return Object.entries(v as Dict)
      .map(([k, x]) => (str(x) ? `${k}: ${str(x)}` : ""))
      .filter(Boolean)
      .join(" | ");
  }
  return String(v);
}

function chunk(slug: string, title: string, lines: Array<string | false | null | undefined>, sourceUrl: string | null = null): KnowledgeChunk {
  const content = lines.filter(Boolean).join("\n").trim();
  return {
    id: `${CASHEW_KB_PREFIX}${slug}`,
    hash: fnv1a(`${slug}|${content}`),
    title,
    content,
    sourceUrl,
    origin: "manual-import",
    trust: "reference",
    machineCodes: [],
    fetchedAt: SEED_TIMESTAMP,
    updatedAt: SEED_TIMESTAMP,
  };
}

let cached: KnowledgeChunk[] | null = null;

export function buildCashewKbChunks(): KnowledgeChunk[] {
  if (cached) return cached;
  const d = kb as unknown as Dict;
  const out: KnowledgeChunk[] = [];

  const defects = (d.defect_taxonomy as Dict[]) ?? [];
  for (const f of defects) {
    const cues = (f.visual_cues as Dict) ?? {};
    out.push(
      chunk(
        `defect-${String(f.id)}`,
        `Lỗi hạt điều: ${String(f.name_vi)} (${String(f.name_en ?? "")})`,
        [
          `Mã lỗi: ${String(f.id)} · Nhóm AFI: ${String(f.afi_category ?? "")}`,
          `Định nghĩa: ${str(f.definition_vi)}`,
          cues.color ? `Màu: ${str(cues.color)}` : null,
          cues.texture ? `Bề mặt: ${str(cues.texture)}` : null,
          cues.shape ? `Hình dạng: ${str(cues.shape)}` : null,
          cues.shape_and_color ? `Hình dạng & màu: ${str(cues.shape_and_color)}` : null,
          cues.location ? `Vị trí: ${str(cues.location)}` : null,
          cues.size_threshold_mm ? `Ngưỡng kích thước: ${str(cues.size_threshold_mm)}` : null,
          f.camera_detection_rules ? `Nhận diện qua camera: ${str(f.camera_detection_rules)}` : null,
          f.confusion_pairs ? `Dễ nhầm với: ${str(f.confusion_pairs)}` : null,
          f.afi_tolerance_note ? `Dung sai AFI: ${str(f.afi_tolerance_note)}` : null,
          f.sorter_mode_hint ? `Gợi ý chế độ máy tách màu: ${str(f.sorter_mode_hint)}` : null,
        ],
        Array.isArray(f.reference_urls) ? String(f.reference_urls[0]) : null,
      ),
    );
  }

  const tax = (d.size_and_grade_taxonomy as Dict) ?? {};
  for (const s of (tax.whole_kernel_sizes_afi as Dict[]) ?? []) {
    out.push(
      chunk(`size-${String(s.code)}`, `Cỡ hạt điều nguyên ${String(s.code)} — ${String(s.name_vi)}`, [
        `Số hạt / pound (454 g): ${str(s.kernels_per_lb_454g)}`,
        `Khối lượng trung bình / hạt: ${str(s.estimated_avg_weight_g)} g`,
        `Nhận biết bằng mắt: ${str(s.visual_size_cue)}`,
        s.afi_tolerance ? `Dung sai AFI: ${str(s.afi_tolerance)}` : null,
      ]),
    );
  }
  const breakage = ((tax.breakage_grades_afi as Dict[]) ?? [])
    .map(
      (b) =>
        `- ${String(b.code)} (${String(b.name_vi)} / ${String(b.name_en)}): ${str(b.definition)} Sàng AFI tối thiểu: ${b.afi_sieve_min_mm ?? "—"} mm; sàng xưởng: ${b.factory_sieve_mm ?? "—"} mm. Camera: ${str(b.camera_shape_cue)}`,
    );
  if (breakage.length) out.push(chunk("breakage-grades", "Cấp độ bể / vỡ hạt điều (W, B, WS, LP, SP, B-B)", breakage));
  const colors = ((tax.color_grades_afi as Dict[]) ?? []).map(
    (c) => `- ${String(c.code)} (${String(c.name_vi)} / ${String(c.name_en)}): ${str(c.description)}`,
  );
  if (colors.length) out.push(chunk("color-grades", "Cấp màu hạt điều AFI (W, S, SS, LB, B, DB, DW)", colors));
  const raw = (tax.raw_cashew_and_post_shelling_states as Dict) ?? {};
  out.push(
    chunk("raw-and-shelling", "Điều thô (cỡ sàng) & trạng thái sau chẻ vỏ (nhân sống, 50-50, sọ khỉ, vỏ cứng)", [
      ...((raw.raw_cashew_sieve_sizes_mm as Dict[]) ?? []).map((r) => `- Điều thô loại ${String(r.grade)}: sàng ${String(r.sieve_diameter_mm)} mm`),
      ...((raw.post_shelling_raw_kernel_classes as Dict[]) ?? []).map((r) => `- ${String(r.name_vi)}: ${str(r.visual_cue)}`),
    ]),
  );

  ((d.confusion_matrix_disambiguation_rules as Dict[]) ?? []).forEach((r, i) => {
    out.push(chunk(`disambiguation-${i + 1}`, `Phân biệt lỗi dễ nhầm: ${String(r.pair)}`, (r.decision_logic as string[]) ?? []));
  });

  const pipe = (d.realtime_mobile_camera_pipeline as Dict) ?? {};
  const env = (pipe.capture_environment_guidance as Dict) ?? {};
  const scale = (pipe.size_estimation_without_scale as Dict) ?? {};
  out.push(
    chunk("camera-capture-guide", "Hướng dẫn chụp ảnh khay hạt điều để AI nhận diện lỗi & cỡ hạt", [
      `Nền: ${str(env.recommended_background)}`,
      `Khoảng cách camera: ${str(env.camera_distance_cm)}`,
      `Bày hạt: ${str(env.kernel_arrangement)}`,
      `Ánh sáng: ${str(env.lighting)}`,
      `Ước lượng cỡ hạt: ${str(scale.method)} — ${str(scale.calibration_options)}`,
      `Công thức: ${str(scale.estimation_formula)}`,
      `Lưu ý độ chính xác: ${str(scale.accuracy_caveat)}`,
    ]),
  );

  const dir = (d.agent_system_directives as Dict) ?? {};
  const learn = (dir.continuous_learning_protocol as Dict) ?? {};
  out.push(
    chunk("hard-negative-pairs", "Các cặp lỗi hạt điều hay nhầm (ưu tiên kiểm tra kỹ)", [
      ...(((learn.mechanisms as Dict[]) ?? []).find((m) => Array.isArray(m.focus_pairs))?.focus_pairs as string[] | undefined ?? []).map((p) => `- ${p}`),
    ]),
  );

  cached = out.filter((c) => c.content.length > 0);
  return cached;
}

export async function ensureCashewKbSeeded(db: TechOpsDB): Promise<UpsertResult> {
  return upsertChunks(db, buildCashewKbChunks());
}

export function searchCashewKbSync(question: string, k = 2): KnowledgeChunk[] {
  return searchChunks(buildCashewKbChunks(), question, { machineCode: null, k })
    .filter((s) => s.score >= 1.5)
    .map((s) => s.chunk);
}

/**
 * Bảng tra rút gọn cho AI Vision (task product-sample): tên lỗi, nhóm AFI, ngưỡng mm, luật phân biệt, cỡ W.
 * Tất định ⇒ không phá prompt caching.
 */
export function buildCashewVisionGuide(): string {
  const d = kb as unknown as Dict;
  const defects = ((d.defect_taxonomy as Dict[]) ?? []).map((f) => {
    const cues = (f.visual_cues as Dict) ?? {};
    const thr = cues.size_threshold_mm ? ` [${str(cues.size_threshold_mm)}]` : "";
    return `- ${String(f.name_vi)} (${String(f.afi_category)})${thr}: ${str(cues.color || cues.shape || cues.shape_and_color)}`;
  });
  const rules = ((d.confusion_matrix_disambiguation_rules as Dict[]) ?? []).map((r) => `- ${String(r.pair)}: ${str(r.decision_logic)}`);
  const sizes = ((((d.size_and_grade_taxonomy as Dict) ?? {}).whole_kernel_sizes_afi as Dict[]) ?? []).map(
    (s) => `${String(s.code)}=${str(s.kernels_per_lb_454g)} hạt/lb`,
  );
  return [
    "BẢNG LỖI HẠT ĐIỀU (Hợp Phát + AFI):",
    ...defects,
    "LUẬT PHÂN BIỆT LỖI DỄ NHẦM:",
    ...rules,
    `CỠ HẠT NGUYÊN: ${sizes.join("; ")}. Không có vật chuẩn tỷ lệ trong ảnh ⇒ chỉ ước lượng tương đối, ghi độ tin cậy và khuyến nghị cân mẫu 454 g.`,
    "Hạt mốc, sâu đục lỗ, dị vật, đen hư = Serious Damage ⇒ cảnh báo ngay dù chỉ 1 hạt.",
  ].join("\n");
}
