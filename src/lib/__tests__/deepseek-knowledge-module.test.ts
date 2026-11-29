import { beforeEach, describe, expect, it } from "vitest";

// Môi trường Node: giả lập localStorage tối thiểu (không cần jsdom).
const store = new Map<string, string>();
Object.assign(globalThis, {
  window: globalThis,
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});
import {
  buildDeepSeekContext,
  clearAllKnowledge,
  importKnowledgePack,
  loadAllKnowledge,
  validateKnowledgePack,
} from "@/components/ai/DeepSeekKnowledgeModule";

const pack = {
  schemaVersion: "1.0",
  packId: "test",
  packName: "Gói thử",
  updatedAt: "2026-11-29T00:00:00Z",
  entries: [
    { id: "a", category: "calibration", models: ["NY3"], title: "Chỉnh sóng nền NY3", keywords: ["sóng nền"], priority: "high", content: "Đưa sóng nền về 64–192." },
    { id: "b", category: "lạ", models: ["RC6"], title: "Lọc khí", keywords: [], content: "Xả nước lọc mỗi ca." },
  ],
};

describe("DeepSeekKnowledgeModule", () => {
  beforeEach(() => clearAllKnowledge());

  it("kiểm định gói: thiếu trường thì báo lỗi, category lạ ⇒ general", () => {
    expect(validateKnowledgePack({ schemaVersion: "2.0" }).valid).toBe(false);
    const r = validateKnowledgePack(pack);
    expect(r.valid).toBe(true);
    expect(r.pack?.entries[1]?.category).toBe("general");
  });

  it("nạp gộp / ghi đè và dựng ngữ cảnh DeepSeek theo câu hỏi", () => {
    const p = validateKnowledgePack(pack).pack!;
    expect(importKnowledgePack(p)).toEqual({ total: 2, added: 2, updated: 0 });
    expect(importKnowledgePack(p, "merge").updated).toBe(2);
    expect(loadAllKnowledge()).toHaveLength(2);
    const ctx = buildDeepSeekContext("sóng nền máy NY3 thấp");
    expect(ctx).toContain("TRI THỨC TỪ SỔ TAY TỰ HỌC");
    expect(ctx).toContain("Chỉnh sóng nền NY3");
    expect(buildDeepSeekContext("zzz")).toBe("");
  });
});

describe("Sao lưu Google Drive", () => {
  it("không gửi API key AI và mã Drive", async () => {
    const { collectBackupData } = await import("@/components/ai/DeepSeekKnowledgeModule");
    const ls = globalThis.localStorage as unknown as { key?: (i: number) => string | null; length?: number };
    // bổ sung key()/length cho stub
    Object.assign(ls, {
      get length() { return store.size; },
      key: (i: number) => [...store.keys()][i] ?? null,
    });
    store.set("hp.userAiConfig.v1", '{"apiKey":"sk-secret"}');
    store.set("hp_drive_backup_config_v1", '{"token":"x"}');
    store.set("hp_deepseek_knowledge_entries_v1", "[]");
    const data = collectBackupData();
    expect(Object.keys(data)).toEqual(["hp_deepseek_knowledge_entries_v1"]);
  });
});
