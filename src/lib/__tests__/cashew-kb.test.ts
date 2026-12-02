import { describe, expect, it } from "vitest";
import kb from "@/data/cashew-defect-kb.json";
import { buildAgentGroundingContext } from "@/lib/ai/hopphat-agent";
import { TASK_PROMPTS } from "@/lib/ai/vision";
import { CASHEW_KB_PREFIX, buildCashewKbChunks, buildCashewVisionGuide, searchCashewKbSync } from "@/lib/knowledge/cashew-kb-seed";

describe("Kho lỗi & cỡ hạt điều", () => {
  const chunks = buildCashewKbChunks();

  it("tách đủ: 19 lỗi, 6 cỡ, cấp vỡ, cấp màu, luật phân biệt, hướng dẫn chụp", () => {
    expect(kb.defect_taxonomy.length).toBe(19);
    expect(chunks.filter((c) => c.id.startsWith(`${CASHEW_KB_PREFIX}defect-`))).toHaveLength(19);
    expect(chunks.filter((c) => c.id.startsWith(`${CASHEW_KB_PREFIX}size-`))).toHaveLength(6);
    for (const id of ["breakage-grades", "color-grades", "camera-capture-guide", "disambiguation-1"]) {
      expect(chunks.some((c) => c.id === `${CASHEW_KB_PREFIX}${id}`)).toBe(true);
    }
    expect(new Set(chunks.map((c) => c.id)).size).toBe(chunks.length);
    expect(chunks.every((c) => c.trust === "reference" && c.content.length > 20)).toBe(true);
  });

  it("tra cứu đúng lỗi và đưa vào ngữ cảnh AI Agent", () => {
    expect(searchCashewKbSync("hạt điều bị lụa kim 2 mm")[0]?.title).toContain("Lụa kim");
    expect(searchCashewKbSync("hạt mốc xanh trong khe bụng")[0]?.title).toContain("mốc");
    expect(buildAgentGroundingContext("phân biệt lụa kim và hạt sâu thế nào")).toContain("[LOI_HAT_DIEU");
  });

  it("AI Vision (khay hạt) nhận bảng lỗi, không đổi giữa các lần gọi (prompt caching)", () => {
    expect(TASK_PROMPTS["product-sample"]).toContain("Lụa kim");
    expect(TASK_PROMPTS["product-sample"]).toContain("W320");
    expect(buildCashewVisionGuide()).toBe(buildCashewVisionGuide());
  });
});
