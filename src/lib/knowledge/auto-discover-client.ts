import machinesSeed from "@/data/machines.json";
import { buildInitialCalibrationRound, findCalibrationModel } from "@/lib/calibration-advisor";
import { getDb } from "@/lib/db";
import { upsertChunks } from "@/lib/knowledge/store";
import { isOnline, resolveApiBase } from "@/lib/api/client";
import type { KnowledgeChunk } from "@/types/contracts";

export interface AutoDiscoverResult {
  ok: boolean;
  modelCode: string;
  mode: "live-web" | "offline-catalog";
  fetchedUrls: string[];
  inserted: number;
  updated: number;
  skipped: number;
  totalChunks: number;
  warnings: string[];
}

function simpleHash(text: string): string {
  let h = 2166136261;
  const s = text.trim().toLowerCase();
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a-${(h >>> 0).toString(16).padStart(8, "0")}`;
}

export function buildOfflineMachineChunks(modelCode: string): KnowledgeChunk[] {
  const upCode = modelCode.trim().toUpperCase();
  const now = new Date().toISOString();
  const chunks: KnowledgeChunk[] = [];

  const catalogMatch = machinesSeed.cashewCatalog.find(
    (m) =>
      m.code.toUpperCase() === upCode ||
      (m.aliases ?? []).some((a) => a.toUpperCase() === upCode),
  );
  const calModel = findCalibrationModel(modelCode);
  const round1 = buildInitialCalibrationRound({
    modelCode: calModel.code,
    material: calModel.defaultMaterial,
    targetDefect: calModel.defaultTarget,
  });

  if (catalogMatch) {
    const specContent = [
      `${catalogMatch.code} — ${catalogMatch.displayName} (${catalogMatch.groupLabel})`,
      `- Năng suất: ${catalogMatch.capacity}`,
      `- Cấu hình: ${catalogMatch.chutesOrDecks}`,
      `- Súng hơi / Van: ${catalogMatch.valves}`,
      `- Công suất điện: ${catalogMatch.power}${catalogMatch.voltage ? ` · ${catalogMatch.voltage}` : ""}`,
      `- Khí nén: ${catalogMatch.airSpec ?? (catalogMatch.compressorHp ? `≥ ${catalogMatch.compressorHp} HP` : "Theo cấu hình")}`,
      `- Kích thước: ${catalogMatch.dimensionsMm ?? "Đang cập nhật"} · Trọng lượng: ${catalogMatch.weight}`,
      catalogMatch.accuracy ? `- Độ chính xác: ${catalogMatch.accuracy}` : "",
      `- Đặc điểm nổi bật: ${catalogMatch.features.join("; ")}`,
    ]
      .filter(Boolean)
      .join("\n");

    chunks.push({
      id: `auto-spec:${catalogMatch.code.toUpperCase()}`,
      hash: simpleHash(specContent),
      title: `Thông số chuẩn ${catalogMatch.code} (${catalogMatch.displayName})`,
      content: specContent,
      sourceUrl: catalogMatch.productUrl ?? "https://hopphattech.vn/",
      origin: "manual-import",
      trust: "verified",
      machineCodes: [catalogMatch.code.toUpperCase()],
      fetchedAt: now,
      updatedAt: now,
    });
  }

  const calText = [
    `Mốc khởi điểm hiệu chuẩn ${round1.modelCode} (${round1.hmiLabel}) — gợi ý, chưa xác nhận:`,
    ...round1.params.map((p) => `- ${p.label} (${p.hmiPath}): ${p.value}${p.unit ? ` ${p.unit}` : ""} — ${p.why}`),
    "Mốc khởi điểm để dò tại xưởng — CHƯA được Kỹ sư trưởng xác nhận (dải Độ trễ mới / Mở mới / Giữ mới: Đang cập nhật từ Kỹ sư trưởng).",
  ].join("\n");

  chunks.push({
    id: `auto-cal:${round1.modelCode.toUpperCase()}`,
    hash: simpleHash(calText),
    title: `Mốc khởi điểm hiệu chuẩn ${round1.modelCode} (gợi ý)`,
    content: calText,
    sourceUrl: catalogMatch?.productUrl ?? null,
    origin: "calibration",
    // Trị số do bộ gợi ý hiệu chuẩn sinh ra, chưa có nguồn Kỹ sư trưởng ⇒ chỉ là tham chiếu.
    trust: "reference",
    machineCodes: [round1.modelCode.toUpperCase()],
    fetchedAt: now,
    updatedAt: now,
  });

  return chunks;
}

/**
 * Tự động tìm tài liệu trực tuyến (hopphattech.vn / amdcolorsorter.com) cho 1 mã máy
 * và lưu trực tiếp vào IndexedDB (`db.knowledgeChunks`) để AI Agent tra cứu tức thì kể cả khi offline.
 */
export async function discoverMachineDocs(modelCode: string): Promise<AutoDiscoverResult> {
  const db = getDb();
  const cleanCode = modelCode.trim() || "P-LQL5";

  if (isOnline()) {
    try {
      const { resolveRuntimeApiOptions } = await import("@/lib/api/client");
      const runtimeOpts = await resolveRuntimeApiOptions();
      const base = resolveApiBase(runtimeOpts);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (runtimeOpts.token) headers.Authorization = `Bearer ${runtimeOpts.token}`;
      const res = await fetch(`${base}/api/knowledge/auto-discover`, {
        method: "POST",
        headers,
        body: JSON.stringify({ modelCode: cleanCode, includeWeb: true }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          modelCode?: string;
          fetchedUrls?: string[];
          chunks?: KnowledgeChunk[];
          warnings?: string[];
        };
        if (data.ok && Array.isArray(data.chunks) && data.chunks.length > 0) {
          const saved = await upsertChunks(db, data.chunks);
          return {
            ok: true,
            modelCode: data.modelCode ?? cleanCode,
            mode: (data.fetchedUrls?.length ?? 0) > 0 ? "live-web" : "offline-catalog",
            fetchedUrls: data.fetchedUrls ?? [],
            inserted: saved.inserted,
            updated: saved.updated,
            skipped: saved.skipped,
            totalChunks: data.chunks.length,
            warnings: data.warnings ?? [],
          };
        }
      }
    } catch {
      // Fallback sang dữ liệu nội bộ nếu không có API server (APK offline)
    }
  }

  const offlineChunks = buildOfflineMachineChunks(cleanCode);
  const saved = await upsertChunks(db, offlineChunks);
  return {
    ok: true,
    modelCode: cleanCode,
    mode: "offline-catalog",
    fetchedUrls: [],
    inserted: saved.inserted,
    updated: saved.updated,
    skipped: saved.skipped,
    totalChunks: offlineChunks.length,
    warnings: isOnline()
      ? ["Đang chạy bản tĩnh (APK/Offline) — đã nạp đầy đủ bộ thông số chuẩn & hiệu chuẩn nội bộ vào kho AI."]
      : ["Đang ngoại tuyến — đã nạp bộ thông số chuẩn nội bộ vào kho AI."],
  };
}

/**
 * Quét tự động toàn bộ danh mục 23 máy Hợp Phát + PA10-GV vào IndexedDB.
 */
export async function discoverAllMachineDocs(
  onProgress?: (current: number, total: number, modelCode: string) => void,
): Promise<{
  totalModels: number;
  webModels: number;
  inserted: number;
  updated: number;
  skipped: number;
}> {
  const allCodes = [
    ...machinesSeed.cashewCatalog.map((m) => m.code),
    "PA10-GV",
  ];

  let webModels = 0;
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (let i = 0; i < allCodes.length; i += 1) {
    const code = allCodes[i];
    onProgress?.(i + 1, allCodes.length, code);
    const r = await discoverMachineDocs(code);
    if (r.mode === "live-web") webModels += 1;
    inserted += r.inserted;
    updated += r.updated;
    skipped += r.skipped;
  }

  return {
    totalModels: allCodes.length,
    webModels,
    inserted,
    updated,
    skipped,
  };
}
