import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TechOpsDB } from "@/lib/db";
import { evaluateSafeMathExpression, solveEngineeringCalculations } from "@/lib/ai/reasoning-calc";
import { buildAgentGroundingContext, runHopphatAgent } from "@/lib/ai/hopphat-agent";
import {
  BUILT_IN_RESEARCH_CURRICULUM,
  DEFAULT_RESEARCH_CONFIG,
  executeContinuousResearchCycle,
  pickNextResearchTopic,
} from "@/lib/ai/continuous-research";
import { listAiMemories, memorizeAiAnswer, memorizeResearchTopic } from "@/lib/knowledge/auto-memory";
import { buildKbV1Chunks, ensureKbV1Seeded, searchKbV1Sync } from "@/lib/knowledge/kb-v1-seed";
import {
  buildLocalOpticalVisionResponse,
  computeOpticalMetricsFromRgba,
} from "@/lib/ai/vision-local-analyzer";
import { callUniversalCopilot } from "@/lib/ai/providers";

const dbs: TechOpsDB[] = [];
function freshDb(): TechOpsDB {
  const db = new TechOpsDB(`v250-${crypto.randomUUID()}`);
  dbs.push(db);
  return db;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const db of dbs.splice(0)) await db.delete();
});

describe("Bộ máy tính toán kỹ thuật & suy luận định lượng (reasoning-calc)", () => {
  it("đánh giá chính xác biểu thức toán học an toàn không dùng eval", () => {
    expect(evaluateSafeMathExpression("(1250 - 38) / 1250 * 100")).toBeCloseTo(96.96, 2);
    expect(evaluateSafeMathExpression("sqrt(144) + 2^3")).toBe(20);
    expect(evaluateSafeMathExpression("3,5 * 2 + 6,4")).toBeCloseTo(13.4, 2);
    expect(evaluateSafeMathExpression("10 / 0")).toBeNull();
    expect(evaluateSafeMathExpression("process.exit(1)")).toBeNull();
  });

  it("tính đúng dòng điện 3 pha, CB, kWh cho cụm máy Hợp Phát và nhúng vào grounding", () => {
    const res = solveEngineeringCalculations("Tính dòng điện 3 pha cho 2 máy P-LQL5 và 1 máy LQ4 chạy 10 giờ/ngày");
    expect(res.items.some((i) => i.id === "electrical-power")).toBe(true);
    expect(res.items.some((i) => i.id === "multi-machine-infra")).toBe(true);
    expect(res.markdown).toContain("kW");
    expect(res.markdown).toContain("kWh");
    expect(res.groundingBlock).toContain("<ket_qua_tinh_toan_chuan>");

    const grounding = buildAgentGroundingContext("Tính dòng điện 3 pha cho 2 máy P-LQL5 và 1 máy LQ4");
    expect(grounding).toContain("<ket_qua_tinh_toan_chuan>");
  });

  it("quy đổi áp suất MPa/bar/psi, cảnh báo tụt áp < 0,6 MPa và tính động học rơi tự do ms", () => {
    const res = solveEngineeringCalculations("Áp suất khí tụt 0,52 MPa ảnh hưởng gì và thời gian rơi tự do 120 mm là bao nhiêu ms?");
    const pneu = res.items.find((i) => i.id === "pneumatic");
    const kin = res.items.find((i) => i.id === "kinematics-delay");
    expect(pneu?.result).toContain("5,2 bar");
    expect(pneu?.note).toContain("THẤP hơn ngưỡng chuẩn");
    expect(kin?.result).toContain("156,4 ms");
  });
});

describe("Kho tri thức Hợp Phát KB v1 (techops_pro_hopphat_kb_v1.json)", () => {
  it("chuyển đổi thành >= 20 KnowledgeChunk sạch, không chứa số điện thoại cấm", async () => {
    const chunks = buildKbV1Chunks();
    expect(chunks.length).toBeGreaterThanOrEqual(20);
    expect(JSON.stringify(chunks)).not.toContain("0832 093 093");

    const db = freshDb();
    const seeded1 = await ensureKbV1Seeded(db);
    expect(seeded1.inserted).toBe(chunks.length);
    const seeded2 = await ensureKbV1Seeded(db);
    expect(seeded2.inserted).toBe(0);
    expect(seeded2.skipped).toBe(chunks.length);
  });

  it("tra cứu tức thì máy đa ngành (GI4 Pro, KD4, RG*10-64X) & hồ sơ OEM ngay trong Hopphat AI Agent", () => {
    const gi4Hits = searchKbV1Sync("Thông số máy tách chất nhựa GI4 Pro?");
    expect(gi4Hits.length).toBeGreaterThan(0);
    expect(gi4Hits[0]?.content).toContain("99.98");

    const agentRes = runHopphatAgent({ question: "Máy tách màu khoáng sản KD4 năng suất bao nhiêu?" });
    expect(agentRes.toolsUsed.some((t) => t.tool === "hopphat_kb_v1")).toBe(true);
    expect(agentRes.answer).toContain("KD4");
    expect(agentRes.answer).toContain("20 - 50");

    const oemRes = runHopphatAgent({ question: "Mã số thuế 0314484873 và đối tác ACOMP Jialong của Hợp Phát?" });
    expect(oemRes.answer).toContain("0314484873");
    expect(oemRes.answer).toContain("ACOMP");
  });
});

describe("Động cơ tự nghiên cứu liên tục & Bộ nhớ AI dài hạn", () => {
  it("ưu tiên chủ đề kỹ sư giao trước giáo trình 18 chủ đề và lưu/đọc bộ nhớ bền vững", async () => {
    const db = freshDb();
    expect(BUILT_IN_RESEARCH_CURRICULUM.length).toBe(18);

    const custom = [
      {
        id: "custom-matrix",
        title: "So sánh van Matrix và van điện từ Đức",
        category: "hoc-thuat" as const,
        prompt: "Phân tích so sánh van điện từ Matrix và van Đức trên máy tách màu.",
        custom: true,
      },
    ];
    const picked1 = await pickNextResearchTopic(db, DEFAULT_RESEARCH_CONFIG, custom);
    expect(picked1?.id).toBe("custom-matrix");

    const saved = await memorizeResearchTopic(db, {
      topicId: "custom-matrix",
      title: custom[0]!.title,
      category: "hoc-thuat",
      content: "Nguyên lý van điện từ tần số cao: thời gian đáp ứng ~0,6–1,0 ms, tuổi thọ 5–10 tỷ chu kỳ, yêu cầu khí nén lọc 0,01 µm không dầu để tránh kẹt màng van.",
      model: "gemini:gemini-2.5-flash",
    });
    expect(saved.chunksSaved).toBeGreaterThanOrEqual(1);

    const picked2 = await pickNextResearchTopic(db, DEFAULT_RESEARCH_CONFIG, custom);
    expect(picked2?.id).toBe(BUILT_IN_RESEARCH_CURRICULUM[0]!.id);

    await memorizeAiAnswer(db, {
      question: "Vì sao áp suất khí nén thấp làm sót hạt điều sâu nặng?",
      answer:
        "Khi áp suất khí nén giảm dưới 0,6 MPa (6 bar), xung lực tia khí đẩy hạt điều ra khỏi quỹ đạo rơi bị suy giảm mạnh theo định luật bảo toàn động lượng. Hạt điều sâu hoặc hạt nguyên kích thước lớn có khối lượng lớn nên không bị lệch đủ góc vào cửa phế, dẫn tới sót phế trong thành phẩm.",
      machineCode: "P-LQL5",
      model: "gemini:gemini-2.5-flash",
    });
    const mems = await listAiMemories(db, 10);
    expect(mems.length).toBe(2);

    const cycle = await executeContinuousResearchCycle(db, { forceManual: true });
    expect(cycle.ran).toBe(true);
    expect(cycle.log?.ok).toBe(true);
  });

  it("gửi webSearch google_search grounding và mode deep cho Gemini API", async () => {
    const origFetch = globalThis.fetch;
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: "Phân tích chuyên sâu theo định luật Beer-Lambert và chuẩn AFI." }] },
              groundingMetadata: {
                groundingChunks: [{ web: { uri: "https://hopphattech.vn/", title: "Hợp Phát Tech" } }],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 80 },
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    try {
      const res = await callUniversalCopilot(
        {
          question: "Tính công suất 3 pha 15 kW và giải thích phổ NIR?",
          webSearch: true,
          mode: "deep",
        },
        { enabled: true, provider: "gemini", apiKey: "AIzaTestDeep", model: "gemini-2.5-flash", baseUrl: "" },
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.sources?.some((s) => s.url === "https://hopphattech.vn/")).toBe(true);
      }
      const reqBody = JSON.parse(String(mockFetch.mock.calls[0]?.[1]?.body ?? "{}")) as Record<string, unknown>;
      expect(reqBody.tools).toEqual([{ google_search: {} }]);
      expect(JSON.stringify(reqBody)).toContain("ket_qua_tinh_toan_chuan");
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe("Bộ phân tích quang học AI Vision nội bộ (vision-local-analyzer)", () => {
  it("tính đúng tỷ lệ điểm ảnh đỏ/tối/sáng và sinh chẩn đoán có enrichVision", () => {
    // 4 pixels: 1 bright red, 1 dark spot, 2 bright ivory cashew kernels
    const rgba = new Uint8ClampedArray([
      240, 20, 20, 255, // red alert
      20, 20, 20, 255, // dark spot
      220, 205, 170, 255, // bright kernel
      215, 200, 165, 255, // bright kernel
    ]);
    const metrics = computeOpticalMetricsFromRgba(rgba, 2, 2);
    expect(metrics.redAlertPct).toBe(25);
    expect(metrics.darkSpotPct).toBe(25);
    expect(metrics.brightKernelPct).toBe(50);

    const alarmRes = buildLocalOpticalVisionResponse(metrics, {
      task: "alarm",
      hint: { modelCode: "LQ4", note: "Màn hình biến tần hiện Err04" },
    });
    expect(alarmRes.ok).toBe(true);
    expect(alarmRes.enrichment.inverterFaults.some((f) => f.code === "Err04")).toBe(true);
    expect(alarmRes.analysis.readings.length).toBeGreaterThanOrEqual(4);
  });
});
