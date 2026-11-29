import { describe, expect, it } from "vitest";
import { buildOfflineKnowledgeSync } from "@/lib/drive-sync";
import { buildOfflineMachineChunks } from "@/lib/knowledge/auto-discover-client";

describe("Trạng thái nạp Sổ HP trung thực", () => {
  it("chế độ manifest không báo đã xác thực / đã tải nội dung", () => {
    const res = buildOfflineKnowledgeSync();
    expect(res.status.mode).toBe("offline-manifest");
    expect(res.status.verifiedCount).toBe(0);
    expect(res.status.totalSources).toBeGreaterThan(0);
    expect(res.sources.every((s) => s.synced === false)).toBe(true);
    expect(res.status.note).toContain("Chưa tải nội dung");
  });
});

describe("Mốc hiệu chuẩn tự sinh không được gắn 'đã xác nhận'", () => {
  it("đoạn hiệu chuẩn tự động là tham chiếu, ghi rõ chưa xác nhận", () => {
    const chunks = buildOfflineMachineChunks("LQ4");
    const cal = chunks.find((c) => c.id.startsWith("auto-cal:"));
    expect(cal).toBeDefined();
    expect(cal!.trust).toBe("reference");
    expect(cal!.content).toContain("CHƯA được Kỹ sư trưởng xác nhận");
  });
});
