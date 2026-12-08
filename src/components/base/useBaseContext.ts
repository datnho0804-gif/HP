"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { BASE_WORKFLOW_PREFIX_SUGGESTION } from "@/data";
import { SETTING_KEYS, getDb, resolveTechnicianName, setSetting } from "@/lib/db";

/** Tiền tố URL Base Workflow + tên kỹ sư đang lưu trên máy (đọc trực tiếp Dexie, chạy offline). */
export function useBaseContext(): { loaded: boolean; workflowPrefix: string; technicianName: string } {
  const row = useLiveQuery(async () => {
    const db = getDb();
    const [prefix, tech] = await Promise.all([
      db.settings.get(SETTING_KEYS.baseWorkflowUrlPrefix),
      db.settings.get(SETTING_KEYS.technicianName),
    ]);
    return {
      workflowPrefix: typeof prefix?.value === "string" ? prefix.value.trim() : "",
      technicianName: resolveTechnicianName(typeof tech?.value === "string" ? tech.value : ""),
    };
  }, []);
  return { loaded: row !== undefined, workflowPrefix: row?.workflowPrefix ?? "", technicianName: row?.technicianName ?? "" };
}

/** Người dùng bấm "Dùng gợi ý" — lưu tiền tố gợi ý (chưa kiểm, cờ [CẦN XÁC NHẬN]) */
export async function applySuggestedWorkflowPrefix(): Promise<void> {
  await setSetting(getDb(), SETTING_KEYS.baseWorkflowUrlPrefix, BASE_WORKFLOW_PREFIX_SUGGESTION.value);
}
