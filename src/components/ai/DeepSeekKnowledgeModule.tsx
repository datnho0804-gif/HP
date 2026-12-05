// src/components/ai/DeepSeekKnowledgeModule.tsx
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { saveTextFile } from '@/lib/save-text-file';
import { normalizeVi } from '@/lib/text';

/* ============================================================================
 * 1. CHUẨN DỮ LIỆU HOPPHAT KNOWLEDGE PACK v1.0
 * ============================================================================ */
export type KnowledgeCategory =
  | 'calibration'
  | 'troubleshooting'
  | 'specs'
  | 'workflow'
  | 'safety'
  | 'general';

export interface KnowledgeEntry {
  id: string;
  category: KnowledgeCategory;
  models: string[];
  title: string;
  keywords: string[];
  priority: 'high' | 'normal';
  content: string;
  updatedAt?: string;
}

export interface HopphatKnowledgePack {
  schemaVersion: '1.0';
  packId: string;
  packName: string;
  updatedAt: string;
  entries: KnowledgeEntry[];
}

export interface ValidationResult {
  valid: boolean;
  pack?: HopphatKnowledgePack;
  errors: string[];
}

export interface FullAppBackup {
  backupVersion: '1.0';
  exportedAt: string;
  localStorageData: Record<string, string>;
}

const STORAGE_KEY = 'hp_deepseek_knowledge_entries_v1';
const DRIVE_CFG_KEY = 'hp_drive_backup_config_v1';

/**
 * Khoá localStorage KHÔNG gửi lên Drive và KHÔNG bị ghi đè khi khôi phục:
 * API key AI (BYOK) và chính URL/mã bảo mật Drive — chỉ nằm trên máy này.
 */
export const DRIVE_PRIVATE_KEYS: ReadonlySet<string> = new Set([
  'hp.userAiConfig.v1',
  'hp_deepseek_api_key',
  'hp_openrouter_api_key',
  DRIVE_CFG_KEY,
]);
const VALID_CATEGORIES = new Set<KnowledgeCategory>([
  'calibration',
  'troubleshooting',
  'specs',
  'workflow',
  'safety',
  'general',
]);

/* ============================================================================
 * 2. BỘ KIỂM ĐỊNH FILE JSON CHUẨN
 * ============================================================================ */
export function validateKnowledgePack(raw: unknown): ValidationResult {
  const errors: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['File không phải là đối tượng JSON hợp lệ.'] };
  }

  const obj = raw as Record<string, unknown>;

  if (obj.schemaVersion !== '1.0') {
    errors.push('Sai phiên bản chuẩn: bắt buộc "schemaVersion": "1.0".');
  }
  if (typeof obj.packId !== 'string' || !obj.packId.trim()) {
    errors.push('Thiếu trường "packId" (mã định danh gói tri thức).');
  }
  if (typeof obj.packName !== 'string' || !obj.packName.trim()) {
    errors.push('Thiếu trường "packName" (tên gói tri thức).');
  }
  if (!Array.isArray(obj.entries) || obj.entries.length === 0) {
    errors.push('Trường "entries" phải là mảng và có ít nhất 1 mục kiến thức.');
  }

  const normalizedEntries: KnowledgeEntry[] = [];
  if (Array.isArray(obj.entries)) {
    obj.entries.forEach((item, index) => {
      const e = item as Record<string, unknown>;
      if (!e || typeof e !== 'object') {
        errors.push(`Mục #${index + 1}: không hợp lệ.`);
        return;
      }
      if (typeof e.id !== 'string' || !e.id.trim()) {
        errors.push(`Mục #${index + 1}: thiếu "id".`);
      }
      if (typeof e.title !== 'string' || !e.title.trim()) {
        errors.push(`Mục #${index + 1}: thiếu "title".`);
      }
      if (typeof e.content !== 'string' || !e.content.trim()) {
        errors.push(`Mục #${index + 1}: thiếu "content".`);
      }

      const category = VALID_CATEGORIES.has(e.category as KnowledgeCategory)
        ? (e.category as KnowledgeCategory)
        : 'general';

      normalizedEntries.push({
        id: String(e.id ?? `auto-${index}`).trim(),
        category,
        models: Array.isArray(e.models) ? e.models.map(String) : ['ALL'],
        title: String(e.title ?? '').trim(),
        keywords: Array.isArray(e.keywords) ? e.keywords.map(String) : [],
        priority: e.priority === 'high' ? 'high' : 'normal',
        content: String(e.content ?? '').trim(),
        updatedAt: String(obj.updatedAt ?? new Date().toISOString()),
      });
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    pack: {
      schemaVersion: '1.0',
      packId: String(obj.packId).trim(),
      packName: String(obj.packName).trim(),
      updatedAt: String(obj.updatedAt ?? new Date().toISOString()),
      entries: normalizedEntries,
    },
  };
}

/* ============================================================================
 * 3. LƯU TRỮ OFFLINE & TRUY XUẤT NGỮ CẢNH CHO DEEPSEEK
 * ============================================================================ */
export function loadAllKnowledge(): KnowledgeEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as KnowledgeEntry[]) : [];
  } catch {
    return [];
  }
}

export function importKnowledgePack(
  pack: HopphatKnowledgePack,
  mode: 'merge' | 'replace' = 'merge'
): { total: number; added: number; updated: number } {
  const existing = mode === 'replace' ? [] : loadAllKnowledge();
  const map = new Map<string, KnowledgeEntry>(existing.map((e) => [e.id, e]));

  let added = 0;
  let updated = 0;

  for (const entry of pack.entries) {
    if (map.has(entry.id)) {
      updated += 1;
    } else {
      added += 1;
    }
    map.set(entry.id, { ...entry, updatedAt: pack.updatedAt });
  }

  const merged = Array.from(map.values());
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    throw new Error('Bộ nhớ trình duyệt (localStorage) đã đầy — hãy xuất sao lưu rồi xoá bớt mục cũ trước khi nạp gói lớn.');
  }
  return { total: merged.length, added, updated };
}

export function exportKnowledgeAsPack(): HopphatKnowledgePack {
  return {
    schemaVersion: '1.0',
    packId: 'hp-exported-notebook',
    packName: 'Sổ tay Tự học DeepSeek — Hợp Phát',
    updatedAt: new Date().toISOString(),
    entries: loadAllKnowledge(),
  };
}

export function clearAllKnowledge(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_KEY);
  }
}

const PACK_STOPWORDS = new Set(
  'la cua va cho khi co the nao gi bao nhieu duoc trong voi nhu mot cac nhung thi de tren duoi ra vao lai roi se da dang hay hoac neu ma vi bang tu den theo cung nen can phai lam sao bi khong ve toi giup xem huong dan cach xu ly may hat'.split(
    ' '
  )
);

/**
 * Gọi hàm này trước khi gửi request tới DeepSeek API để nhúng tri thức liên quan nhất vào systemPrompt.
 * Chuẩn hoá không dấu (normalizeVi), lọc stop-word tiếng Việt và yêu cầu khớp thực sự (không kéo lạc đề nhờ priority).
 */
export function buildDeepSeekContext(userQuery: string, topK = 6, modelCodeHint?: string): string {
  const entries = loadAllKnowledge();
  if (entries.length === 0) return '';

  const normalizedQuery = normalizeVi(userQuery).replace(/[^\p{L}\p{N}\-/.]+/gu, ' ');
  const tokens = [...new Set(normalizedQuery.split(/\s+/).filter((t) => t.length >= 2 && !PACK_STOPWORDS.has(t)))];
  if (tokens.length === 0) return '';

  const normHint = modelCodeHint && normalizeVi(modelCodeHint) !== 'chung' ? normalizeVi(modelCodeHint) : '';

  const scored = entries
    .map((entry) => {
      let matchScore = 0;
      const normModels = entry.models.map((m) => normalizeVi(m));
      const normKeywords = entry.keywords.map((k) => normalizeVi(k));
      const normTitle = normalizeVi(entry.title);
      const haystack = normalizeVi(
        `${entry.title} ${entry.models.join(' ')} ${entry.keywords.join(' ')} ${entry.content}`
      );

      for (const token of tokens) {
        if (normModels.some((m) => m === token)) matchScore += 6;
        if (normKeywords.some((k) => k.includes(token))) matchScore += 4;
        if (normTitle.includes(token)) matchScore += 3;
        if (haystack.includes(token)) matchScore += 1;
      }

      if (matchScore < 3) return { entry, score: 0 };

      let score = matchScore + (entry.priority === 'high' ? 2 : 0);
      if (normHint && normModels.length > 0 && !normModels.includes('all') && !normModels.includes('chung')) {
        if (normModels.some((m) => m === normHint || normHint.startsWith(m))) {
          score += 3;
        } else {
          score *= 0.3;
        }
      }
      return { entry, score };
    })
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  if (scored.length === 0) return '';

  return [
    '### TRI THỨC TỪ SỔ TAY TỰ HỌC HỢP PHÁT (ƯU TIÊN TUÂN THỦ):',
    ...scored.map(
      ({ entry }, i) =>
        `${i + 1}. [${entry.category.toUpperCase()} | Model: ${entry.models.join(', ')}] ${entry.title}\n${entry.content}`
    ),
  ].join('\n\n');
}

/* ============================================================================
 * 4. SAO LƯU & KHÔI PHỤC GOOGLE DRIVE (GOOGLE APPS SCRIPT WEBHOOK)
 *    Phạm vi: dữ liệu localStorage của app (Sổ tay gói tri thức DeepSeek, tuỳ chọn giao diện…).
 *    Dữ liệu chính trong IndexedDB (biên bản, công thức, Sổ tay ca) dùng Cài đặt → Sao lưu & khôi phục.
 * ============================================================================ */
const DRIVE_SYNC_TIMEOUT_MS = 20_000;

export function validateDriveWebhookUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'URL Google Apps Script bắt buộc dùng giao thức HTTPS (https://...).' };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, error: 'URL Google Apps Script không hợp lệ.' };
  }
}

export function getDriveConfig(): { url: string; token: string } {
  if (typeof window === 'undefined') return { url: '', token: '' };
  try {
    const raw = localStorage.getItem(DRIVE_CFG_KEY);
    if (raw) return JSON.parse(raw) as { url: string; token: string };
  } catch {
    // Bỏ qua lỗi parse
  }
  return {
    url: process.env.NEXT_PUBLIC_DRIVE_BACKUP_URL || '',
    token: process.env.NEXT_PUBLIC_DRIVE_BACKUP_TOKEN || '',
  };
}

export function saveDriveConfig(url: string, token: string): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(DRIVE_CFG_KEY, JSON.stringify({ url: url.trim(), token: token.trim() }));
    } catch {
      /* bỏ qua nếu bộ nhớ đầy */
    }
  }
}

/** Gom localStorage để sao lưu, bỏ các khoá riêng tư (DRIVE_PRIVATE_KEYS). Hàm thuần theo localStorage — test được. */
export function collectBackupData(): Record<string, string> {
  const localStorageData: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && !DRIVE_PRIVATE_KEYS.has(key)) {
      const val = localStorage.getItem(key);
      if (val !== null) localStorageData[key] = val;
    }
  }
  return localStorageData;
}

export async function backupAllToDrive(
  customUrl?: string,
  customToken?: string
): Promise<{ ok: boolean; savedAt?: string; error?: string }> {
  const cfg = getDriveConfig();
  const url = (customUrl ?? cfg.url).trim();
  const token = (customToken ?? cfg.token).trim();

  if (!url || !token) {
    return { ok: false, error: 'Chưa cấu hình URL hoặc Mã bảo mật (Token) Google Drive.' };
  }
  const checkedUrl = validateDriveWebhookUrl(url);
  if (!checkedUrl.ok) return { ok: false, error: checkedUrl.error };

  const backup: FullAppBackup = {
    backupVersion: '1.0',
    exportedAt: new Date().toISOString(),
    localStorageData: collectBackupData(),
  };

  try {
    // Dùng text/plain để tránh lỗi CORS Preflight trên Android WebView
    const res = await fetch(checkedUrl.url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token, data: backup }),
      signal: AbortSignal.timeout(DRIVE_SYNC_TIMEOUT_MS),
    });
    if (!res.ok) {
      return { ok: false, error: `Google Apps Script trả về lỗi HTTP ${res.status}.` };
    }
    const payload = (await res.json().catch(() => null)) as { ok?: boolean; savedAt?: string; error?: string } | null;
    if (!payload || typeof payload !== 'object') {
      return { ok: false, error: 'Phản hồi từ Google Apps Script không phải JSON hợp lệ (kiểm tra quyền triển khai Web App).' };
    }
    return { ok: Boolean(payload.ok), savedAt: payload.savedAt, error: payload.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Lỗi kết nối mạng.' };
  }
}

export async function restoreAllFromDrive(
  customUrl?: string,
  customToken?: string
): Promise<{ ok: boolean; restoredKeys?: number; exportedAt?: string; error?: string }> {
  const cfg = getDriveConfig();
  const url = (customUrl ?? cfg.url).trim();
  const token = (customToken ?? cfg.token).trim();

  if (!url || !token) {
    return { ok: false, error: 'Chưa cấu hình URL hoặc Mã bảo mật (Token) Google Drive.' };
  }
  const checkedUrl = validateDriveWebhookUrl(url);
  if (!checkedUrl.ok) return { ok: false, error: checkedUrl.error };

  try {
    const restoreUrl = new URL(checkedUrl.url.toString());
    restoreUrl.searchParams.set('token', token);
    const res = await fetch(restoreUrl.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(DRIVE_SYNC_TIMEOUT_MS),
    });
    if (!res.ok) {
      return { ok: false, error: `Google Apps Script trả về lỗi HTTP ${res.status}.` };
    }
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      data?: { exportedAt?: string; localStorageData?: Record<string, string> };
    } | null;
    if (!json || !json.ok || !json.data?.localStorageData) {
      return { ok: false, error: json?.error || 'Dữ liệu sao lưu không hợp lệ.' };
    }

    const entries = Object.entries(json.data.localStorageData).filter(
      ([key, value]) => !DRIVE_PRIVATE_KEYS.has(key) && typeof value === 'string'
    );
    try {
      for (const [key, value] of entries) {
        localStorage.setItem(key, value);
      }
    } catch {
      return { ok: false, error: 'Bộ nhớ trình duyệt không đủ dung lượng để khôi phục toàn bộ dữ liệu.' };
    }

    return {
      ok: true,
      restoredKeys: entries.length,
      exportedAt: json.data.exportedAt,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Lỗi kết nối mạng.' };
  }
}

/* ============================================================================
 * 5. GIAO DIỆN NẠP FILE CHUẨN & ĐỒNG BỘ GOOGLE DRIVE
 * ============================================================================ */
export function DeepSeekKnowledgeImporter({
  onCountChange,
}: {
  onCountChange?: (count: number) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState(0);
  const [previewPack, setPreviewPack] = useState<HopphatKnowledgePack | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // State cho đồng bộ Google Drive
  const [showDrivePanel, setShowDrivePanel] = useState(false);
  const [driveUrl, setDriveUrl] = useState('');
  const [driveToken, setDriveToken] = useState('');
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const total = loadAllKnowledge().length;
    setCount(total);
    onCountChange?.(total);

    const cfg = getDriveConfig();
    setDriveUrl(cfg.url);
    setDriveToken(cfg.token);
  }, [onCountChange]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrors([]);
    setStatusMsg('');
    setPreviewPack(null);

    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const result = validateKnowledgePack(parsed);

      if (!result.valid || !result.pack) {
        setErrors(result.errors);
        return;
      }
      setPreviewPack(result.pack);
    } catch {
      setErrors([
        'Không thể đọc file: nội dung không phải JSON hợp lệ (kiểm tra dấu phẩy/ngoặc kép).',
      ]);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async (mode: 'merge' | 'replace') => {
    if (!previewPack) return;
    setErrors([]);
    let res: { total: number; added: number; updated: number };
    try {
      res = importKnowledgePack(previewPack, mode);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Không thể lưu gói tri thức vào bộ nhớ máy.']);
      return;
    }
    setCount(res.total);
    onCountChange?.(res.total);
    setPreviewPack(null);
    setStatusMsg(
      `Đã nạp: +${res.added} mục mới, cập nhật ${res.updated} mục (Tổng: ${res.total}).`
    );

    // Tự động sao lưu ngầm lên Drive nếu đã cấu hình URL & Token
    if (driveUrl.trim() && driveToken.trim()) {
      const bk = await backupAllToDrive(driveUrl, driveToken);
      if (bk.ok) {
        setStatusMsg(
          `Đã nạp (${res.total} mục) và tự động sao lưu lên Google Drive thành công.`
        );
      }
    }
  };

  // Dùng saveTextFile: trên APK Android ghi vào Documents/HopPhatTechOps (WebView chặn tải blob:).
  const handleExport = async () => {
    setErrors([]);
    try {
      const pack = exportKnowledgeAsPack();
      const saved = await saveTextFile(
        `hopphat-ai-knowledge-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(pack, null, 2)
      );
      setStatusMsg(`Đã xuất ${pack.entries.length} mục vào ${saved.displayPath}.`);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Không thể xuất tệp Sổ tay tri thức.']);
    }
  };

  const handleDriveBackup = async () => {
    setErrors([]);
    setStatusMsg('');
    setSyncing(true);
    saveDriveConfig(driveUrl, driveToken);
    const res = await backupAllToDrive(driveUrl, driveToken);
    setSyncing(false);
    if (res.ok) {
      setStatusMsg('Đã sao lưu Sổ tay gói tri thức & cài đặt app lên Google Drive (không gửi API key AI).');
    } else {
      setErrors([res.error || 'Sao lưu lên Drive thất bại.']);
    }
  };

  const handleDriveRestore = async () => {
    setErrors([]);
    setStatusMsg('');
    setSyncing(true);
    saveDriveConfig(driveUrl, driveToken);
    const res = await restoreAllFromDrive(driveUrl, driveToken);
    setSyncing(false);
    if (res.ok) {
      const total = loadAllKnowledge().length;
      setCount(total);
      onCountChange?.(total);
      setStatusMsg(
        `Đã khôi phục thành công ${res.restoredKeys ?? 0} khóa dữ liệu (Sổ tay: ${total} mục).`
      );
    } else {
      setErrors([res.error || 'Khôi phục từ Drive thất bại.']);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Sổ tay Tự học DeepSeek ({count})
          </h3>
          <p className="text-xs text-slate-500">
            Chuẩn nhận file: <code className="font-mono">HopphatKnowledgePack v1.0 (.json)</code>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowDrivePanel((v) => !v)}
            className="min-h-[44px] rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#0B4EA2] dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
          >
            {showDrivePanel ? 'Ẩn Drive' : 'Google Drive'}
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-600"
          >
            Xuất JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] rounded-lg bg-[#0B4EA2] px-3 py-1.5 text-xs font-semibold text-white"
          >
            Nhập JSON
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileSelect}
        className="hidden"
      />

      {showDrivePanel && (
        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
          <div className="font-bold text-slate-800 dark:text-slate-100">
            Đồng bộ Sổ tay gói tri thức & cài đặt app với Google Drive
          </div>
          <p className="text-slate-600 dark:text-slate-300">
            Không gửi API key AI. Biên bản, công thức, Sổ tay ca: dùng Cài đặt → Sao lưu & khôi phục.
          </p>
          <input
            type="url"
            aria-label="URL Google Apps Script"
            placeholder="URL Google Apps Script (https://script.google.com/macros/s/.../exec)"
            value={driveUrl}
            onChange={(e) => setDriveUrl(e.target.value)}
            className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-600 dark:bg-slate-900"
          />
          <input
            type="password"
            aria-label="Mã bảo mật Google Drive"
            placeholder="Mã bảo mật (SECRET_TOKEN)"
            value={driveToken}
            onChange={(e) => setDriveToken(e.target.value)}
            className="min-h-[44px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-600 dark:bg-slate-900"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleDriveBackup}
              className="min-h-[44px] rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              {syncing ? 'Đang xử lý...' : 'Sao lưu lên Drive'}
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={handleDriveRestore}
              className="min-h-[44px] rounded-md bg-amber-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              {syncing ? 'Đang xử lý...' : 'Khôi phục từ Drive'}
            </button>
          </div>
        </div>
      )}

      {errors.length > 0 && (
        <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <div className="font-bold">Lỗi:</div>
          <ul className="mt-1 list-disc pl-4">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {previewPack && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs dark:border-blue-800 dark:bg-blue-950/40">
          <div className="font-bold text-[#0B4EA2] dark:text-blue-300">
            Sẵn sàng nạp: {previewPack.packName} ({previewPack.entries.length} mục)
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleConfirmImport('merge')}
              className="min-h-[44px] rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white"
            >
              Gộp vào bộ nhớ hiện tại
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmImport('replace')}
              className="min-h-[44px] rounded-md bg-amber-700 px-3 py-1.5 font-semibold text-white"
            >
              Ghi đè toàn bộ
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-lg bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}
    </div>
  );
}
