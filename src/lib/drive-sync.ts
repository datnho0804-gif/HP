/**
 * DRIVE & WEB KNOWLEDGE SYNC — Quản lý đồng bộ 12 tài liệu Google Drive + 2 Web URLs từ Sổ ghi chú HP.
 * Hoạt động 100% offline dựa trên `hp-sources-manifest.json` và tự động gọi `/api/sync-knowledge` khi có mạng.
 */
import manifestData from "@/data/hp-sources-manifest.json";
import type {
  KnowledgeSourceItem,
  KnowledgeSyncResponse,
  KnowledgeSyncStatus,
  UserRole,
} from "@/types/contracts";
import { isOnline, resolveApiBase, resolveRuntimeApiOptions } from "./api/client";

export const DEFAULT_HP_FOLDER_ID = manifestData.defaultFolderId;
export const HP_NOTEBOOK_URL = manifestData.notebookUrl;

export function getManifestSources(role: UserRole = "field_engineer"): KnowledgeSourceItem[] {
  const all = manifestData.sources as KnowledgeSourceItem[];
  if (role === "customer") {
    return all.filter((s) => !s.internalOnly);
  }
  return all;
}

export function buildOfflineKnowledgeSync(folderId = DEFAULT_HP_FOLDER_ID): KnowledgeSyncResponse {
  const sources = getManifestSources("field_engineer").map((item) => ({
    ...item,
    // Chỉ nạp DANH MỤC (ID tệp / URL) từ manifest — chưa tải nội dung tệp.
    synced: false,
    sizeHint: item.kind === "gdrive" ? "Đã ghim ID tệp — chưa tải nội dung" : "Trang sản phẩm hopphattech.vn",
  }));

  const status: KnowledgeSyncStatus = {
    id: "hp-knowledge-primary",
    folderId: folderId.trim() || DEFAULT_HP_FOLDER_ID,
    syncedAt: new Date().toISOString(),
    totalSources: sources.length,
    verifiedCount: 0,
    mode: "offline-manifest",
    note: `Đã nạp danh mục ${sources.length} nguồn Sổ HP (ID tệp Google Drive & URL). Chưa tải nội dung tệp — cần Google Drive API trên máy chủ để AI đọc được nội dung.`,
  };

  return { ok: true, status, sources };
}

export async function syncHpKnowledge(opts: {
  folderId?: string;
  baseUrl?: string | null;
} = {}): Promise<KnowledgeSyncResponse> {
  const folderId = opts.folderId?.trim() || DEFAULT_HP_FOLDER_ID;
  if (!isOnline()) {
    return buildOfflineKnowledgeSync(folderId);
  }

  try {
    const runtimeOpts = await resolveRuntimeApiOptions({ baseUrl: opts.baseUrl });
    const base = resolveApiBase(runtimeOpts);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (runtimeOpts.token) headers.Authorization = `Bearer ${runtimeOpts.token}`;
    const res = await fetch(`${base}/api/sync-knowledge`, {
      method: "POST",
      headers,
      body: JSON.stringify({ folderId }),
    });
    if (!res.ok) {
      return buildOfflineKnowledgeSync(folderId);
    }
    const json = (await res.json()) as KnowledgeSyncResponse;
    if (json && json.ok) return json;
    return buildOfflineKnowledgeSync(folderId);
  } catch {
    return buildOfflineKnowledgeSync(folderId);
  }
}
