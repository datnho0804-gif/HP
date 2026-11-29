// src/components/ai/DeepSeekKnowledgeModule.tsx
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { saveTextFile } from '@/lib/save-text-file';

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

const STORAGE_KEY = 'hp_deepseek_knowledge_entries_v1';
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
  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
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

/**
 * Gọi hàm này trước khi gửi request tới DeepSeek API để nhúng tri thức liên quan nhất vào systemPrompt.
 */
export function buildDeepSeekContext(userQuery: string, topK = 6): string {
  const entries = loadAllKnowledge();
  if (entries.length === 0) return '';

  const q = userQuery.toLowerCase();
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);

  const scored = entries
    .map((entry) => {
      let score = entry.priority === 'high' ? 2 : 0;
      const haystack = `${entry.title} ${entry.models.join(' ')} ${entry.keywords.join(' ')} ${entry.content}`.toLowerCase();

      for (const token of tokens) {
        if (entry.models.some((m) => m.toLowerCase() === token)) score += 6;
        if (entry.keywords.some((k) => k.toLowerCase().includes(token))) score += 4;
        if (entry.title.toLowerCase().includes(token)) score += 3;
        if (haystack.includes(token)) score += 1;
      }
      return { entry, score };
    })
    .filter((item) => item.score > 2)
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
 * 4. GIAO DIỆN Ô NẠP / XUẤT FILE TRI THỨC CHUẨN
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

  useEffect(() => {
    const total = loadAllKnowledge().length;
    setCount(total);
    onCountChange?.(total);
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

  const handleConfirmImport = (mode: 'merge' | 'replace') => {
    if (!previewPack) return;
    const res = importKnowledgePack(previewPack, mode);
    setCount(res.total);
    onCountChange?.(res.total);
    setPreviewPack(null);
    setStatusMsg(
      `Đã nạp thành công: +${res.added} mục mới, cập nhật ${res.updated} mục (Tổng: ${res.total}).`
    );
  };

  // Dùng saveTextFile: trên APK Android ghi vào Documents/HopPhatTechOps (WebView chặn tải blob:).
  const handleExport = async () => {
    const pack = exportKnowledgeAsPack();
    const saved = await saveTextFile(
      `hopphat-ai-knowledge-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(pack, null, 2)
    );
    setStatusMsg(`Đã xuất ${pack.entries.length} mục vào ${saved.displayPath}.`);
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
        <div className="flex gap-2">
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

      {errors.length > 0 && (
        <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
          <div className="font-bold">File không đúng chuẩn:</div>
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
              onClick={() => handleConfirmImport('merge')}
              className="min-h-[44px] rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white"
            >
              Gộp vào bộ nhớ hiện tại
            </button>
            <button
              type="button"
              onClick={() => handleConfirmImport('replace')}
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
