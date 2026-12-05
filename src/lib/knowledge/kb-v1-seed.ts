/**
 * BỘ NẠP KHO TRI THỨC HỢP PHÁT KB v1 (`src/data/hopphat-kb-v1.json`) CHO AI AGENT & INDEXEDDB.
 *
 * Chuyển đổi toàn bộ hồ sơ công ty, lịch sử, hệ sinh thái OEM (AMD, Toshiba, Jialong, ACOMP),
 * 8 dòng máy bắn màu băng tải, dòng RC1–RC12 & NY3, 8 dòng máy đa ngành (Gạo, Đậu, Nhựa, Khoáng sản)
 * và 2 dòng máy X-Ray (X4808-BS, KIX640 Pro) thành các `KnowledgeChunk` chuẩn:
 *  - Tự động nạp vào IndexedDB (`db.knowledgeChunks`) 1 lần (khử trùng theo hash).
 *  - Hỗ trợ tra cứu đồng bộ siêu tốc (< 2 ms) ngay trong `runHopphatAgent` & `buildAgentGroundingContext`.
 */
import kbV1 from "@/data/hopphat-kb-v1.json";
import type { KnowledgeChunk } from "@/types/contracts";
import type { TechOpsDB } from "@/lib/db";
import { searchChunks } from "@/lib/knowledge/retrieve";
import { upsertChunks, type UpsertResult } from "@/lib/knowledge/store";

const SEED_TIMESTAMP = "2026-11-29T00:00:00.000Z";

function fnv1aHash(text: string): string {
  let h = 2166136261;
  const s = text.trim().toLowerCase();
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `kbv1-${(h >>> 0).toString(16).padStart(8, "0")}`;
}

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function flattenRecordLines(obj: Record<string, unknown>, prefix = ""): string[] {
  const lines: string[] = [];
  for (const [key, val] of Object.entries(obj)) {
    if (val === null || val === undefined || val === "") continue;
    const label = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(val)) {
      if (val.length === 0) continue;
      if (val.every((x) => typeof x === "string" || typeof x === "number")) {
        lines.push(`- ${label}: ${val.join("; ")}`);
      } else {
        for (const item of val) {
          if (item && typeof item === "object") {
            lines.push(...flattenRecordLines(item as Record<string, unknown>, label));
          }
        }
      }
    } else if (typeof val === "object") {
      lines.push(...flattenRecordLines(val as Record<string, unknown>, label));
    } else {
      lines.push(`- ${label}: ${String(val)}`);
    }
  }
  return lines;
}

function makeChunk(
  slug: string,
  title: string,
  content: string,
  machineCodes: string[],
  sourceUrl = "https://hopphattech.vn/",
): KnowledgeChunk {
  const body = content.trim();
  return {
    id: `kb-v1:${slug}`,
    hash: fnv1aHash(`${slug}|${body}`),
    title,
    content: body,
    sourceUrl,
    origin: "manual-import",
    trust: "reference",
    machineCodes: Array.from(new Set(machineCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))),
    fetchedAt: SEED_TIMESTAMP,
    updatedAt: SEED_TIMESTAMP,
  };
}

let cachedChunks: KnowledgeChunk[] | null = null;

/** Xây dựng danh sách đầy đủ `KnowledgeChunk` từ `src/data/hopphat-kb-v1.json` (tất định, cache trong RAM). */
export function buildKbV1Chunks(): KnowledgeChunk[] {
  if (cachedChunks) return cachedChunks;
  const chunks: KnowledgeChunk[] = [];

  // 1. Hồ sơ công ty, lịch sử 2017–2025 & hệ sinh thái OEM
  const co = kbV1.ho_so_cong_ty;
  const coContent = [
    `${co.ten_day_du} (${co.ten_tieng_anh}) — MST: ${co.ma_so_thue}`,
    `- Năm thành lập: ${co.nam_thanh_lap.gia_tri_uu_tien} (${co.nam_thanh_lap.ghi_chu_sai_lech})`,
    `- Quy mô: ${co.quy_mo_nhan_su} · Phạm vi: ${co.pham_vi_dich_vu}`,
    `- Sứ mệnh: ${co.su_menh}`,
    `- Tầm nhìn: ${co.tam_nhin}`,
    `- Trụ sở chính TP.HCM: ${co.dia_chi.tru_so_chinh_hcm}`,
    `- Văn phòng Đồng Nai (Bình Phước cũ): ${co.dia_chi.van_phong_dong_nai}`,
    `- Liên hệ: Fax ${co.lien_he.fax} · Email ${co.lien_he.email_chinh_thuc} · Web ${co.lien_he.website_chinh_thuc}`,
    `- Đối tác OEM & hệ sinh thái: Máy tách màu ${co.doi_tac_oem_he_sinh_thai.may_tach_mau}; Cân hút chân không ${co.doi_tac_oem_he_sinh_thai.can_hut_chan_khong}; Khí nén ${co.doi_tac_oem_he_sinh_thai.khi_nen}`,
    "- Các mốc lịch sử: " + co.cac_moc_lich_su.map((m) => `${m.giai_doan}: ${m.su_kien}`).join(" | "),
  ].join("\n");
  chunks.push(makeChunk("ho-so-cong-ty", "Hồ sơ Công ty Hợp Phát, Lịch sử 2017–2025 & Hệ sinh thái OEM (AMD/Jialong/ACOMP)", coContent, []));

  // 2. Máy tách màu điều băng tải (8 model)
  for (const item of kbV1.thiet_bi.may_tach_mau_dieu_bang_tai) {
    const rec = item as Record<string, unknown>;
    const model = String(rec.model ?? "");
    const aliases = Array.isArray(rec.ma_tham_chieu_khac) ? (rec.ma_tham_chieu_khac as string[]) : [];
    const title = `[KB Hợp Phát] ${model} — ${String(rec.ten_san_pham ?? model)}`;
    const content = flattenRecordLines(rec).join("\n");
    chunks.push(makeChunk(`bang-tai-${slugifyId(model)}`, title, content, [model, ...aliases]));
  }

  // 3. Máy tách màu máng trượt đứng (RC Series + từng model RC1..RC12 + NY3)
  for (const entry of kbV1.thiet_bi.may_tach_mau_mang_truot_dung) {
    const rec = entry as Record<string, unknown>;
    if (Array.isArray(rec.cac_model)) {
      const commonTech = Array.isArray(rec.cong_nghe_chung) ? (rec.cong_nghe_chung as string[]).join("; ") : "";
      const rcCodes = (rec.cac_model as Array<Record<string, unknown>>).map((m) => String(m.model ?? ""));
      const rcSummary = [
        `${String(rec.dong_may ?? "RC Series")}`,
        `- Công nghệ chung: ${commonTech}`,
        ...(rec.cac_model as Array<Record<string, unknown>>).map(
          (m) => `- ${String(m.model)}: ${flattenRecordLines(m).map((l) => l.replace(/^- /, "")).join(" | ")}`,
        ),
      ].join("\n");
      chunks.push(makeChunk("rc-series", "[KB Hợp Phát] Dòng máy máng trượt đứng RC Series (RC1–RC12)", rcSummary, rcCodes));
    } else {
      const model = String(rec.model ?? "NY3");
      const codes = model.split("/").map((s) => s.trim());
      chunks.push(
        makeChunk(
          `mang-truot-${slugifyId(model)}`,
          `[KB Hợp Phát] ${model} — Máy tách màu máng trượt đứng`,
          flattenRecordLines(rec).join("\n"),
          codes,
        ),
      );
    }
  }

  // 4. Máy tách màu đa ngành (Gạo, Đậu, Nhựa tái chế, Khoáng sản)
  for (const item of kbV1.thiet_bi.may_tach_mau_da_nganh) {
    const rec = item as Record<string, unknown>;
    const model = String(rec.model ?? "");
    const nganh = String(rec.nganh ?? "Đa ngành");
    const extraModels = Array.isArray(rec.cac_model_cung_dong) ? (rec.cac_model_cung_dong as string[]) : [];
    const splitCodes = model.split("/").map((s) => s.trim());
    const title = `[KB Hợp Phát · ${nganh}] ${model}`;
    chunks.push(
      makeChunk(
        `da-nganh-${slugifyId(model)}`,
        title,
        flattenRecordLines(rec).join("\n"),
        [...splitCodes, ...extraModels],
      ),
    );
  }

  // 5. Máy dò tạp chất X-Ray (X4808-BS, KIX640 Pro)
  for (const item of kbV1.thiet_bi.may_do_tap_chat_x_ray) {
    const rec = item as Record<string, unknown>;
    const model = String(rec.model ?? "");
    const aliases = Array.isArray(rec.ma_tham_chieu_khac)
      ? (rec.ma_tham_chieu_khac as string[]).map((s) => s.split(" ")[0] ?? s)
      : [];
    const title = `[KB Hợp Phát · X-Ray] ${model}`;
    chunks.push(
      makeChunk(`xray-${slugifyId(model)}`, title, flattenRecordLines(rec).join("\n"), [model, ...aliases]),
    );
  }

  cachedChunks = chunks;
  return chunks;
}

/** Danh sách mã máy mở rộng có trong KB v1 (gồm cả máy đa ngành Gạo / Đậu / Nhựa / Khoáng sản). */
export function getKbV1MachineCodes(): string[] {
  const set = new Set<string>();
  for (const ch of buildKbV1Chunks()) {
    for (const c of ch.machineCodes) set.add(c);
  }
  return Array.from(set);
}

/** Nạp tự động toàn bộ gói KB v1 vào IndexedDB (`db.knowledgeChunks`), khử trùng an toàn theo hash. */
export async function ensureKbV1Seeded(db: TechOpsDB): Promise<UpsertResult> {
  return upsertChunks(db, buildKbV1Chunks());
}

/** Tra cứu đồng bộ siêu tốc (< 2 ms) trên gói KB v1 — dùng trực tiếp trong `runHopphatAgent` & Cloud grounding. */
export function searchKbV1Sync(
  question: string,
  opts: { machineCode?: string | null; k?: number; minScore?: number } = {},
): KnowledgeChunk[] {
  const minScore = opts.minScore ?? 1.5;
  const scored = searchChunks(buildKbV1Chunks(), question, {
    machineCode: opts.machineCode ?? null,
    k: opts.k ?? 3,
    minScore,
  });
  return scored.filter((s) => s.score >= minScore).map((s) => s.chunk);
}
