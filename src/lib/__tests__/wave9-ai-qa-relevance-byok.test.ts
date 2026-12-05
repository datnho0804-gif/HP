import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDeepSeekContext,
  clearAllKnowledge,
  importKnowledgePack,
  type HopphatKnowledgePack,
} from "@/components/ai/DeepSeekKnowledgeModule";
import { runHopphatAgent } from "@/lib/ai/hopphat-agent";
import {
  buildOfflineAnswer,
  extractLearnedCaseFromTurn,
  runCopilotTurn,
  stripOfflineBanner,
} from "@/lib/copilot-api-client";
import { searchChunks } from "@/lib/knowledge/retrieve";
import {
  addLearnedCase,
  getLearnedCasesDb,
  isPoisonedLearnedCaseText,
  listLearnedCases,
  purgePoisonedLearnedCases,
  sanitizeImportedCases,
} from "@/lib/learned-cases-db";
import { retrieveLocalContext } from "@/lib/local-rag";
import type { CopilotCitation, CopilotMessage, KnowledgeChunk, LearnedCase } from "@/types/contracts";

function makeMsg(content: string): CopilotMessage {
  return { id: "u1", role: "user", content, createdAt: "2026-12-05T03:00:00.000Z" };
}

function makeMockStorage(initial?: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    dispatchEvent: () => true,
  });
  return store;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  try {
    await getLearnedCasesDb().learnedCases.clear();
  } catch {
    /* noop */
  }
});

describe("Wave 9 — Chống nhiễm bẩn Sổ tay tự học (Offline Poisoning Guard)", () => {
  const poisonedText =
    "[Chế độ Offline — Bản APK chưa có máy chủ API — gắn API key DeepSeek ở tab Vision & API để hỏi thẳng DeepSeek trên điện thoại]";

  it("nhận diện chính xác văn bản lỗi Offline, chặn addLearnedCase và lọc sạch khi import JSON", async () => {
    expect(isPoisonedLearnedCaseText(poisonedText)).toBe(true);
    expect(isPoisonedLearnedCaseText("Hạ ngưỡng độ nhạy hạt dầu xuống 42 và tăng áp khí lên 0.65 MPa")).toBe(false);

    await expect(
      addLearnedCase({
        modelCode: "P-LQL5",
        subsystem: "optical",
        symptom: "hiệu chỉnh máy tách hạt dầu giữ hạt LP",
        rootCause: "",
        verifiedFix: poisonedText,
        tags: ["offline"],
      }),
    ).rejects.toThrow(/Không lưu thông báo Chế độ Offline/i);

    const sanitized = sanitizeImportedCases([
      {
        id: "bad-1",
        modelCode: "P-LQL5",
        subsystem: "optical",
        symptom: "hiệu chỉnh máy tách hạt dầu giữ hạt LP",
        rootCause: "",
        verifiedFix: poisonedText,
      },
      {
        id: "good-1",
        modelCode: "RC7",
        subsystem: "optical",
        symptom: "RC7 bắn sót hạt dầu khi chạy hàng LP",
        rootCause: "Độ nhạy kênh dầu đặt quá thấp",
        verifiedFix: "Tăng độ nhạy kênh Hạt dầu từ 35 lên 48, giữ nguyên ngưỡng LP ở mức bảo vệ",
      },
    ]);
    expect(sanitized).toHaveLength(1);
    expect(sanitized[0]?.id).toBe("good-1");
  });

  it("purgePoisonedLearnedCases tự dọn ca lỗi đã tồn tại trong IndexedDB và giữ lại ca chuẩn", async () => {
    const db = getLearnedCasesDb();
    const now = "2026-12-05T02:00:00.000Z";
    await db.learnedCases.bulkPut([
      {
        id: "legacy-poison",
        modelCode: "P-LQL5",
        subsystem: "optical",
        symptom: "hiệu chỉnh máy tách hạt dầu giữ hạt LP",
        rootCause: "",
        verifiedFix: poisonedText,
        tags: [],
        verifiedByUser: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "valid-case",
        modelCode: "RC7",
        subsystem: "pneumatic",
        symptom: "Sụt áp khí nén cuối máng 7",
        rootCause: "Tắc lọc tách dầu",
        verifiedFix: "Xả nước bình tích áp và thay lõi lọc tinh",
        tags: ["khi-nen"],
        verifiedByUser: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const removed = await purgePoisonedLearnedCases();
    expect(removed).toBe(1);
    const remaining = await listLearnedCases();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe("valid-case");
  });

  it("stripOfflineBanner và extractLearnedCaseFromTurn không bao giờ đưa tiêu đề Offline vào verifiedFix", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const stripped = stripOfflineBanner("**[Chế độ Offline — Thiết bị đang ngoại tuyến]**\nHạ tần số rung xuống 45 Hz.");
    expect(stripped).toBe("Hạ tần số rung xuống 45 Hz.");

    const draft = await extractLearnedCaseFromTurn({
      question: "Chỉnh RC7 tách hạt dầu",
      answer: poisonedText,
      modelCodeHint: "RC7",
    });
    expect(isPoisonedLearnedCaseText(draft.verifiedFix)).toBe(false);
    expect(draft.verifiedFix).toBe("");
  });
});

describe("Wave 9 — Lọc nhiễu RAG, Cách ly Model & Stop-words tiếng Việt", () => {
  const poisonedPlql5Case: LearnedCase = {
    id: "c-poison",
    modelCode: "P-LQL5",
    subsystem: "optical",
    symptom: "hiệu chỉnh máy tách hạt dầu giữ hạt LP",
    rootCause: "",
    verifiedFix: "[Chế độ Offline — Bản APK chưa có máy chủ API — gắn API key DeepSeek ở tab Vision & API]",
    tags: [],
    verifiedByUser: true,
    createdAt: "2026-12-05T01:00:00.000Z",
    updatedAt: "2026-12-05T01:00:00.000Z",
  };

  const cleanPlql5Case: LearnedCase = {
    id: "c-plql5",
    modelCode: "P-LQL5",
    subsystem: "mechanical",
    symptom: "Băng tải bị lệch mép phải khi chạy tốc độ cao",
    rootCause: "Con lăn căng băng lệch 2 mm",
    verifiedFix: "Cân lại bulông tăng băng tải bên phải 1/2 vòng",
    tags: ["bang-tai"],
    verifiedByUser: true,
    createdAt: "2026-12-05T01:00:00.000Z",
    updatedAt: "2026-12-05T01:00:00.000Z",
  };

  const cleanRc7Case: LearnedCase = {
    id: "c-rc7",
    modelCode: "RC7",
    subsystem: "optical",
    symptom: "RC7 tách hạt dầu còn lẫn hạt LP",
    rootCause: "Ngưỡng nhận diện hạt dầu rộng quá",
    verifiedFix: "Tách riêng kênh hạt dầu ở chế độ Deep Learning và khóa nhãn LP thành phẩm",
    tags: ["hat-dau", "lp"],
    verifiedByUser: true,
    createdAt: "2026-12-05T01:00:00.000Z",
    updatedAt: "2026-12-05T01:00:00.000Z",
  };

  it("retrieveLocalContext loại ca nhiễm bẩn, không kéo nhầm ca P-LQL5 sang câu hỏi RC7", async () => {
    const rag = await retrieveLocalContext("hiệu chỉnh máy tách hạt dầu giữ hạt LP", {
      modelCodeHint: "RC7",
      cases: [poisonedPlql5Case, cleanPlql5Case, cleanRc7Case],
    });
    expect(rag.matchedCases.map((c) => c.id)).toEqual(["c-rc7"]);
    expect(rag.localContext).not.toContain("P-LQL5");
    expect(rag.localContext).not.toContain("Bản APK chưa có máy chủ API");

    const unrelated = await retrieveLocalContext("thời tiết hôm nay thế nào", {
      modelCodeHint: "RC7",
      cases: [poisonedPlql5Case, cleanPlql5Case, cleanRc7Case],
    });
    expect(unrelated.matchedCases).toHaveLength(0);
    expect(unrelated.matchedDocs).toHaveLength(0);
  });

  it("searchChunks phạt điểm đoạn tri thức thuộc model khác khi đã chỉ định machineCode", () => {
    const chunks: KnowledgeChunk[] = [
      {
        id: "ch-plql5",
        hash: "h1",
        title: "Hiệu chuẩn độ trễ băng tải P-LQL5",
        content: "Hướng dẫn chỉnh độ trễ bắn khí nén cho máy tách màu P-LQL5 đạt độ chính xác cao.",
        sourceUrl: null,
        origin: "manual-import",
        trust: "verified",
        machineCodes: ["P-LQL5"],
        fetchedAt: "2026-12-05T00:00:00.000Z",
        updatedAt: "2026-12-05T00:00:00.000Z",
      },
      {
        id: "ch-rc7",
        hash: "h2",
        title: "Hiệu chuẩn độ trễ máng đứng RC7",
        content: "Hướng dẫn chỉnh độ trễ bắn khí nén cho máy tách màu RC7 đạt độ chính xác cao.",
        sourceUrl: null,
        origin: "manual-import",
        trust: "verified",
        machineCodes: ["RC7"],
        fetchedAt: "2026-12-05T00:00:00.000Z",
        updatedAt: "2026-12-05T00:00:00.000Z",
      },
      {
        id: "ch-other",
        hash: "h3",
        title: "Quy trình nghiệm thu điện nguồn",
        content: "Kiểm tra nối đất PE dưới 4 Ohm và ổn áp 3 pha trước khi đóng điện.",
        sourceUrl: null,
        origin: "manual-import",
        trust: "verified",
        machineCodes: [],
        fetchedAt: "2026-12-05T00:00:00.000Z",
        updatedAt: "2026-12-05T00:00:00.000Z",
      },
    ];

    const res = searchChunks(chunks, "chỉnh độ trễ bắn khí nén", { machineCode: "RC7", k: 3, minScore: 0.1 });
    expect(res[0]?.chunk.id).toBe("ch-rc7");
    expect(res.length).toBeGreaterThanOrEqual(2);
    expect(res[0]!.score).toBeGreaterThan(res[1]!.score * 3);
  });

  it("buildDeepSeekContext không bị priority='high' kéo tài liệu lạc đề và ưu tiên đúng model đang chọn", () => {
    makeMockStorage();
    const pack: HopphatKnowledgePack = {
      schemaVersion: "1.0",
      packId: "test-pack",
      packName: "Test Pack",
      updatedAt: "2026-12-05T00:00:00.000Z",
      entries: [
        {
          id: "e-plql5-high",
          category: "calibration",
          models: ["P-LQL5"],
          title: "Cân băng tải P-LQL5",
          keywords: ["bang tai", "con lan", "p-lql5"],
          priority: "high",
          content: "Chỉnh bulông tăng băng tải cho P-LQL5 khi chạy hạt lớn.",
        },
        {
          id: "e-rc7-normal",
          category: "calibration",
          models: ["RC7"],
          title: "Tách hạt dầu giữ LP trên RC7",
          keywords: ["hat dau", "lp", "rc7"],
          priority: "normal",
          content: "Bật phân loại Deep Learning tách hạt dầu và giữ hạt LP trên máng đứng RC7.",
        },
      ],
    };
    importKnowledgePack(pack, "replace");

    // Câu chung chung toàn stop-words ⇒ không trả bừa mục priority='high'
    expect(buildDeepSeekContext("hướng dẫn cách xử lý máy hạt", 6, "RC7")).toBe("");

    // Câu chuyên môn hạt dầu + LP trên RC7 ⇒ chỉ lấy đúng mục RC7
    const ctx = buildDeepSeekContext("tách hạt dầu giữ LP", 6, "RC7");
    expect(ctx).toContain("Tách hạt dầu giữ LP trên RC7");
    expect(ctx).not.toContain("Cân băng tải P-LQL5");

    clearAllKnowledge();
  });
});

describe("Wave 9 — Hopphat AI Agent đúng trọng tâm (Cashew KB + Honest Guard)", () => {
  it("hỏi 'hiệu chỉnh máy tách hạt dầu giữ hạt LP' trên RC7 trả lời đúng RC7 + kho lỗi hạt dầu & LP", () => {
    const res = runHopphatAgent({
      question: "hiệu chỉnh máy tách hạt dầu giữ hạt LP",
      context: { modelCode: "RC7", hmiSystem: "windows" },
    });
    expect(res.ok).toBe(true);
    expect(res.toolsUsed.some((t) => t.tool === "calibration_advisor")).toBe(true);
    expect(res.toolsUsed.some((t) => t.tool === "cashew_defect_kb")).toBe(true);
    expect(res.answer).toContain("RC7");
    expect(res.answer.toLowerCase()).toContain("hạt dầu");
    expect(res.answer).toContain("LP");
    expect(res.answer).not.toContain("bắt sạch hiệu chỉnh máy");
    expect(res.answer).not.toContain("P-LQL5");
  });

  it("câu hỏi ngoài phạm vi hoặc chứa từ 'ở đâu' không kích hoạt nhầm bảng hiệu chuẩn hay lỗi hạt dầu", () => {
    const res1 = runHopphatAgent({
      question: "thời tiết hôm nay ở đâu đẹp nhất?",
      context: { modelCode: "RC7" },
    });
    expect(res1.toolsUsed.map((t) => t.tool)).toEqual(["honest_guard"]);
    expect(res1.answer).toContain("Chưa có mục khớp trực tiếp");
    expect(res1.answer).toContain("RC7");
    expect(res1.answer).not.toContain("Vòng 1");

    const res2 = runHopphatAgent({
      question: "tư vấn mua cổ phiếu tuần sau",
      context: { modelCode: "RC7" },
    });
    expect(res2.toolsUsed.map((t) => t.tool)).toEqual(["honest_guard"]);
  });
});

describe("Wave 9 — Multi-Provider BYOK Routing & Smart Offline Synthesis trong runCopilotTurn", () => {
  it("APK serverless với Gemini BYOK gọi thẳng Gemini API (không rơi về Offline nói chỉ hỗ trợ DeepSeek)", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubEnv("NEXT_PUBLIC_BUILD_TARGET", "capacitor");
    makeMockStorage({
      "hp.userAiConfig.v1": JSON.stringify({
        enabled: true,
        provider: "gemini",
        apiKey: "AIza-test-gemini-key",
        model: "gemini-2.5-flash",
      }),
    });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: "Trên máy RC7, tách hạt dầu và giữ hạt LP bằng cách khóa nhãn LP trong AI Deep Learning." }],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    let answer = "";
    let err = "";
    let done: { citations: CopilotCitation[]; isOfflineFallback: boolean } | null = null;
    await runCopilotTurn(
      {
        messages: [makeMsg("hiệu chỉnh máy tách hạt dầu giữ hạt LP")],
        effort: "high",
        enableWebSearch: false,
        modelCodeHint: "RC7",
      },
      {
        onText: (d) => {
          answer += d;
        },
        onError: (m) => {
          err = m;
        },
        onDone: (res) => {
          done = res;
        },
      },
    );

    expect(err).toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("generativelanguage.googleapis.com");
    expect(answer).toContain("RC7");
    expect(done).not.toBeNull();
    expect(done!.isOfflineFallback).toBe(false);
  });

  it("Web có server trả AI_NOT_CONFIGURED nhưng user đã gắn OpenAI BYOK ⇒ tự định tuyến sang OpenAI", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubEnv("NEXT_PUBLIC_BUILD_TARGET", "");
    makeMockStorage({
      "hp.userAiConfig.v1": JSON.stringify({
        enabled: true,
        provider: "openai",
        apiKey: "sk-openai-test-key",
        model: "gpt-4o-mini",
      }),
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error: "AI_NOT_CONFIGURED", message: "missing key" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "Kiểm tra áp khí nén RC7 tối thiểu 0.6 MPa và độ nhạy kênh dầu." } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    let answer = "";
    let isOffline = true;
    await runCopilotTurn(
      {
        messages: [makeMsg("RC7 bị sót hạt dầu")],
        effort: "high",
        enableWebSearch: false,
        modelCodeHint: "RC7",
      },
      {
        onText: (d) => {
          answer += d;
        },
        onDone: (res) => {
          isOffline = res.isOfflineFallback;
        },
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("api.openai.com");
    expect(isOffline).toBe(false);
    expect(answer).toContain("RC7");
  });

  it("APK serverless chưa gắn API Key vẫn tổng hợp câu trả lời đúng trọng tâm từ Hopphat AI Agent (không xả dữ liệu thô lệch máy)", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubEnv("NEXT_PUBLIC_BUILD_TARGET", "capacitor");
    makeMockStorage();

    let answer = "";
    let isOffline = false;
    await runCopilotTurn(
      {
        messages: [makeMsg("hiệu chỉnh máy tách hạt dầu giữ hạt LP")],
        effort: "high",
        enableWebSearch: false,
        modelCodeHint: "RC7",
      },
      {
        onText: (d) => {
          answer += d;
        },
        onDone: (res) => {
          isOffline = res.isOfflineFallback;
        },
      },
    );

    expect(isOffline).toBe(true);
    expect(answer).toContain("RC7");
    expect(answer).toContain("LP");
    expect(answer).not.toContain("[SPEC ");
    expect(answer).not.toContain("P-LQL5");

    // Kiểm tra tương thích ngược buildOfflineAnswer(rag, reason) 2 tham số
    const legacy = buildOfflineAnswer(
      { localContext: "", localCitations: [], matchedCases: [], matchedDocs: [], groundTruth: "RC7 — 7 máng" },
      "Test reason",
    );
    expect(legacy).toContain("Chế độ Offline — Test reason");
    expect(legacy).toContain("RC7 — 7 máng");
  });
});
