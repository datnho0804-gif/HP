import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TechOpsDB } from "@/lib/db";
import {
  AGENT_TOOL_NAMES,
  AgentKernel,
  buildAgentToolCall,
  detectLocalToolProposals,
  executeAgentToolCall,
  hasActionableIntent,
  toGeminiFunctionDeclarations,
  toOpenAiTools,
  type AgentConfirmGate,
} from "@/lib/ai/agent-kernel";
import type { LearnedCase, UserAiConfig } from "@/types/contracts";

function makeTestDb() {
  return new TechOpsDB(`agent-kernel-test-${crypto.randomUUID()}`);
}

function makeConfirmGate(accept: boolean): {
  gate: AgentConfirmGate;
  confirmAction: ReturnType<typeof vi.fn>;
  confirmBaseWorkflow: ReturnType<typeof vi.fn>;
  confirmTelegramSend: ReturnType<typeof vi.fn>;
} {
  const confirmAction = vi.fn(async (req: { onConfirm?: () => void | Promise<void> }) => {
    if (!accept) return false;
    if (req.onConfirm) await req.onConfirm();
    return true;
  });
  const confirmBaseWorkflow = vi.fn(async (workflowKey: string, prefillData?: unknown) => {
    if (!accept) return null;
    return {
      ok: true,
      workflowKey,
      url: "https://workflow.base.vn/amkhacphucsucohp-940",
      copied: true,
      copiedText: JSON.stringify(prefillData ?? {}),
      toastMessage: "Đã copy nội dung — đang mở app Base 2.0!",
      openedTarget: "native-app" as const,
    };
  });
  const confirmTelegramSend = vi.fn(async (text: string, title?: string) => {
    if (!accept) return null;
    return {
      ok: true,
      via: "telegram" as const,
      message: `Đã gửi Telegram (${title ?? ""}): ${text.slice(0, 30)}`,
    };
  });

  return {
    gate: {
      confirmAction,
      confirmBaseWorkflow,
      confirmTelegramSend,
    } as unknown as AgentConfirmGate,
    confirmAction,
    confirmBaseWorkflow,
    confirmTelegramSend,
  };
}

describe("AgentKernel — Tool-Calling & Offline Fallback (v2.16.0)", () => {
  const fixedNow = new Date(2026, 11, 8, 9, 0, 0); // 08/12/2026

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("khai báo đủ 6 công cụ nội bộ và chuyển đổi chuẩn sang OpenRouter/OpenAI & Gemini schema", () => {
    const kernel = new AgentKernel();
    const tools = kernel.getTools();
    expect(tools.map((t) => t.name)).toEqual([...AGENT_TOOL_NAMES]);
    expect(tools).toHaveLength(6);

    const openAiTools = toOpenAiTools();
    expect(openAiTools).toHaveLength(6);
    expect(openAiTools[0]?.type).toBe("function");
    expect(openAiTools[0]?.function.name).toBe("create_base_draft");

    const geminiDecls = toGeminiFunctionDeclarations();
    expect(geminiDecls).toHaveLength(6);
    expect(geminiDecls[0]?.parameters.type).toBe("OBJECT");
    expect(geminiDecls.map((d) => d.name)).toContain("schedule_maintenance_reminder");
  });

  it("gọi OpenRouter (deepseek/deepseek-v4.1-flash-1017) với tool-calling và bóc tách AgentToolCall", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        model: string;
        tools: unknown[];
        tool_choice: string;
      };
      expect(body.model).toBe("deepseek/deepseek-v4.1-flash-1017");
      expect(body.tools).toHaveLength(6);
      expect(body.tool_choice).toBe("auto");

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "Đã chuẩn bị lịch bảo dưỡng máy P-LQL5 tại xưởng Minh Hưng ngày 15/12/2026.",
                tool_calls: [
                  {
                    id: "call_or_1",
                    type: "function",
                    function: {
                      name: "schedule_maintenance_reminder",
                      arguments: JSON.stringify({
                        customerName: "Xưởng Minh Hưng",
                        machineLabel: "P-LQL5",
                        dueDate: "2026-12-15",
                        note: "Bảo dưỡng định kỳ",
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const userConfig: UserAiConfig = {
      enabled: true,
      provider: "openrouter",
      apiKey: "sk-or-v1-test-key",
      model: "",
      baseUrl: "",
    };

    const kernel = new AgentKernel();
    const res = await kernel.planTurn({
      prompt: "Tạo lịch bảo dưỡng máy P-LQL5 xưởng Minh Hưng ngày 15/12",
      userConfig,
      now: fixedNow,
      isOnline: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.provider).toBe("openrouter");
    expect(res.model).toBe("deepseek/deepseek-v4.1-flash-1017");
    expect(res.fallbackUsed).toBe(false);
    expect(res.toolCalls).toHaveLength(1);
    expect(res.toolCalls[0]?.name).toBe("schedule_maintenance_reminder");
    expect(res.toolCalls[0]?.arguments).toMatchObject({
      customerName: "Xưởng Minh Hưng",
      machineLabel: "P-LQL5",
      dueDate: "2026-12-15",
    });
  });

  it("gọi Google Gemini API với functionDeclarations và bóc tách functionCall", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain("generativelanguage.googleapis.com");
      expect(url).toContain("generateContent");
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        tools: Array<{ functionDeclarations: unknown[] }>;
      };
      expect(body.tools[0]?.functionDeclarations).toHaveLength(6);

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: "Đã soạn phiếu Khắc phục sự cố cho máy RC7." },
                  {
                    functionCall: {
                      name: "create_base_draft",
                      args: {
                        workflowKey: "khac_phuc_su_co",
                        modelCode: "RC7",
                        airPressureMpa: "0.35 MPa",
                        issueSummary: "Lỗi sót lụa do áp khí thấp",
                      },
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const userConfig: UserAiConfig = {
      enabled: true,
      provider: "gemini",
      apiKey: "AIzaSyTestGeminiKey",
      model: "gemini-2.5-flash",
      baseUrl: "",
    };

    const kernel = new AgentKernel();
    const res = await kernel.planTurn({
      prompt: "Lập phiếu khắc phục sự cố máy RC7 áp khí 0.35 MPa lỗi sót lụa",
      userConfig,
      now: fixedNow,
      isOnline: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res.provider).toBe("gemini");
    expect(res.fallbackUsed).toBe(false);
    expect(res.toolCalls).toHaveLength(1);
    expect(res.toolCalls[0]?.name).toBe("create_base_draft");
    expect(res.toolCalls[0]?.arguments).toMatchObject({
      workflowKey: "khac_phuc_su_co",
      modelCode: "RC7",
      airPressureMpa: "0.35 MPa",
    });
  });

  it("tự fallback sang local-rule-engine khi offline và nhận diện đúng yêu cầu tạo lịch bảo dưỡng & lập phiếu Base", async () => {
    const kernel = new AgentKernel();

    const r1 = await kernel.planTurn({
      prompt: "Tạo lịch bảo dưỡng máy P-LQL5 xưởng Minh Hưng ngày 15/12",
      isOnline: false,
      now: fixedNow,
    });
    expect(r1.provider).toBe("local-rule-engine");
    expect(r1.fallbackUsed).toBe(true);
    expect(r1.toolCalls).toHaveLength(1);
    expect(r1.toolCalls[0]?.name).toBe("schedule_maintenance_reminder");
    expect(r1.toolCalls[0]?.arguments).toMatchObject({
      customerName: "Xưởng Minh Hưng",
      machineLabel: "P-LQL5",
      dueDate: "2026-12-15",
    });

    const r2 = await kernel.planTurn({
      prompt: "Lập phiếu khắc phục sự cố máy RC7 áp khí 0.35 MPa lỗi sót lụa",
      isOnline: false,
      now: fixedNow,
    });
    expect(r2.provider).toBe("local-rule-engine");
    expect(r2.toolCalls).toHaveLength(1);
    expect(r2.toolCalls[0]?.name).toBe("create_base_draft");
    expect(r2.toolCalls[0]?.arguments).toMatchObject({
      workflowKey: "khac_phuc_su_co",
      modelCode: "RC7",
      airPressureMpa: "0.35 MPa",
    });
    expect(String(r2.toolCalls[0]?.arguments.issueSummary)).toContain("sót lụa");
  });

  it("tự fallback sang local-rule-engine khi Cloud API trả HTTP 500", async () => {
    const fetchMock = vi.fn(async () => new Response("Upstream error", { status: 500 }));
    const kernel = new AgentKernel();
    const res = await kernel.planTurn({
      prompt: "Điền biên bản nghiệm thu máy LQ4 xưởng Bình Phước",
      userConfig: { enabled: true, provider: "openrouter", apiKey: "sk-or-test", model: "", baseUrl: "" },
      isOnline: true,
      now: fixedNow,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res.fallbackUsed).toBe(true);
    expect(res.provider).toBe("local-rule-engine");
    expect(res.fallbackReason).toContain("500");
    expect(res.toolCalls[0]?.name).toBe("create_eform_draft");
    expect(res.toolCalls[0]?.arguments.reportType).toBe("nghiem-thu");
  });

  it("nhận diện hasActionableIntent chính xác cho 6 nhóm lệnh và không nhầm câu hỏi kỹ thuật thuần", () => {
    expect(hasActionableIntent("Tạo lịch bảo dưỡng máy P-LQL5 xưởng Minh Hưng ngày 15/12")).toBe(true);
    expect(hasActionableIntent("Lập phiếu khắc phục sự cố máy RC7 áp khí 0.35 MPa lỗi sót lụa")).toBe(true);
    expect(hasActionableIntent("Điền biên bản chạy thử máy LMS4 xưởng An Phát")).toBe(true);
    expect(hasActionableIntent("Lưu cấu hình ô 5 máy RC6 xưởng Minh Hưng hạt điều W320")).toBe(true);
    expect(hasActionableIntent("Lưu ca sửa chữa máy P-LQL5 lỗi sót lụa xử lý thay lọc khí")).toBe(true);
    expect(hasActionableIntent("Gửi tóm tắt công việc sang Telegram: Đã xong máy RC7")).toBe(true);
    expect(hasActionableIntent("Biến tần MD290 báo Err04 là lỗi gì?")).toBe(false);
  });

  it("BẮT BUỘC đi qua BaseActionConfirmProvider — hủy trên ConfirmSheet thì KHÔNG ghi bất kỳ dữ liệu nào vào Dexie", async () => {
    const db = makeTestDb();
    const addLearnedMock = vi.fn();
    const { gate } = makeConfirmGate(false);

    const calls = [
      buildAgentToolCall("create_base_draft", { workflowKey: "khac_phuc_su_co", modelCode: "RC7" }, fixedNow),
      buildAgentToolCall("create_eform_draft", { reportType: "nghiem-thu", customerName: "Xưởng A", modelCode: "LQ4" }, fixedNow),
      buildAgentToolCall("save_machine_recipe", { customerName: "Xưởng A", modelCode: "RC6", serial: "SN-01", slot: 5, recipeName: "W320" }, fixedNow),
      buildAgentToolCall("schedule_maintenance_reminder", { customerName: "Xưởng Minh Hưng", machineLabel: "P-LQL5", dueDate: "2026-12-15" }, fixedNow),
      buildAgentToolCall("log_learned_case", { modelCode: "P-LQL5", symptom: "Sót lụa", verifiedFix: "Thay lọc khí" }, fixedNow),
      buildAgentToolCall("send_telegram_summary", { title: "Báo cáo", text: "Xong việc" }, fixedNow),
    ];

    for (const call of calls) {
      const result = await executeAgentToolCall(call, gate, { db, addLearnedCaseImpl: addLearnedMock, now: fixedNow });
      expect(result.ok).toBe(false);
      expect(result.confirmed).toBe(false);
    }

    expect(await db.fieldReports.count()).toBe(0);
    expect(await db.recipes.count()).toBe(0);
    expect(await db.passports.count()).toBe(0);
    expect(await db.maintenanceReminders.count()).toBe(0);
    expect(addLearnedMock).not.toHaveBeenCalled();

    await db.delete();
  });

  it("thực thi đầy đủ cả 6 công cụ vào Dexie / Base 2.0 / Telegram sau khi kỹ sư bấm Xác nhận", async () => {
    const db = makeTestDb();
    const addLearnedMock = vi.fn(async (draft): Promise<LearnedCase> => ({
      id: "case-123",
      ...draft,
      verifiedByUser: true,
      createdAt: fixedNow.toISOString(),
      updatedAt: fixedNow.toISOString(),
    }));
    const { gate, confirmAction, confirmBaseWorkflow, confirmTelegramSend } = makeConfirmGate(true);

    // 1. create_base_draft
    const baseCall = buildAgentToolCall(
      "create_base_draft",
      { workflowKey: "khac_phuc_su_co", modelCode: "RC7", airPressureMpa: "0.35 MPa", issueSummary: "Lỗi sót lụa" },
      fixedNow,
    );
    const rBase = await executeAgentToolCall(baseCall, gate, { db, now: fixedNow });
    expect(rBase.ok).toBe(true);
    expect(rBase.confirmed).toBe(true);
    expect(confirmBaseWorkflow).toHaveBeenCalledTimes(1);

    // 2. create_eform_draft
    const eformCall = buildAgentToolCall(
      "create_eform_draft",
      {
        reportType: "kiem-tra-truoc-vh",
        customerName: "Xưởng Minh Hưng",
        modelCode: "RC7",
        values: { apSuatKhiMpa: "0.65 MPa" },
      },
      fixedNow,
    );
    const rEform = await executeAgentToolCall(eformCall, gate, { db, now: fixedNow });
    expect(rEform.ok).toBe(true);
    const reports = await db.fieldReports.toArray();
    expect(reports).toHaveLength(1);
    expect(reports[0]?.reportType).toBe("kiem-tra-truoc-vh");
    expect(reports[0]?.values.apSuatKhiMpa).toBe("0.65 MPa");

    // 3. save_machine_recipe (40-Slot Recipe Cloud + MachinePassport)
    const recipeCall = buildAgentToolCall(
      "save_machine_recipe",
      {
        customerName: "Xưởng Minh Hưng",
        modelCode: "RC6",
        serial: "HP-RC6-009",
        slot: 12,
        recipeName: "W320 tách lụa",
        product: "Hạt điều W320",
        values: { sensitivity: 88 },
      },
      fixedNow,
    );
    const rRecipe = await executeAgentToolCall(recipeCall, gate, { db, now: fixedNow });
    expect(rRecipe.ok).toBe(true);
    const passports = await db.passports.toArray();
    const recipes = await db.recipes.toArray();
    expect(passports).toHaveLength(1);
    expect(passports[0]?.serial).toBe("HP-RC6-009");
    expect(recipes).toHaveLength(1);
    expect(recipes[0]?.slot).toBe(12);
    expect(recipes[0]?.passportId).toBe(passports[0]?.id);

    // 4. schedule_maintenance_reminder
    const remCall = buildAgentToolCall(
      "schedule_maintenance_reminder",
      {
        customerName: "Xưởng Minh Hưng",
        machineLabel: "P-LQL5",
        dueDate: "2026-12-15",
        repeatMonths: 3,
      },
      fixedNow,
    );
    const rRem = await executeAgentToolCall(remCall, gate, { db, now: fixedNow });
    expect(rRem.ok).toBe(true);
    const reminders = await db.maintenanceReminders.toArray();
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.dueDate).toBe("2026-12-15");
    expect(reminders[0]?.repeatMonths).toBe(3);

    // 5. log_learned_case
    const caseCall = buildAgentToolCall(
      "log_learned_case",
      {
        modelCode: "P-LQL5",
        subsystem: "pneumatic",
        symptom: "Sót lụa khi chạy tải cao",
        rootCause: "Lọc khí nghẹt làm tụt áp xuống 0.35 MPa",
        verifiedFix: "Thay lõi lọc 1 µm và chỉnh áp lên 0.65 MPa",
      },
      fixedNow,
    );
    const rCase = await executeAgentToolCall(caseCall, gate, { db, addLearnedCaseImpl: addLearnedMock, now: fixedNow });
    expect(rCase.ok).toBe(true);
    expect(rCase.recordId).toBe("case-123");
    expect(addLearnedMock).toHaveBeenCalledTimes(1);

    // 6. send_telegram_summary
    const tgCall = buildAgentToolCall(
      "send_telegram_summary",
      { title: "Báo cáo ca sáng", text: "Đã xử lý xong máy RC7 tại xưởng Minh Hưng." },
      fixedNow,
    );
    const rTg = await executeAgentToolCall(tgCall, gate, { db, now: fixedNow });
    expect(rTg.ok).toBe(true);
    expect(confirmTelegramSend).toHaveBeenCalledTimes(1);

    // 4 công cụ Dexie đi qua confirmAction + 2 công cụ Base/Telegram đi qua confirmBaseWorkflow/confirmTelegramSend
    expect(confirmAction).toHaveBeenCalledTimes(4);

    await db.delete();
  });

  it("bóc tách đúng các câu lệnh cục bộ cho lưu cấu hình, lưu ca sửa chữa và gửi Telegram", () => {
    const pRecipe = detectLocalToolProposals("Lưu cấu hình ô 7 máy RC6 xưởng An Phát hạt điều W320 độ nhạy 84", {
      now: fixedNow,
    });
    expect(pRecipe[0]?.name).toBe("save_machine_recipe");
    expect(pRecipe[0]?.arguments.slot).toBe(7);
    expect(pRecipe[0]?.arguments.modelCode).toBe("RC6");

    const pCase = detectLocalToolProposals(
      "Lưu ca sửa chữa máy P-LQL5 lỗi sót lụa nguyên nhân nghẹt lọc khí xử lý thay lõi lọc 1um",
      { now: fixedNow },
    );
    expect(pCase[0]?.name).toBe("log_learned_case");
    expect(pCase[0]?.arguments.subsystem).toBe("pneumatic");

    const pTg = detectLocalToolProposals("Gửi tóm tắt công việc sang Telegram: Đã bàn giao xong máy LQ4 xưởng Bình Phước", {
      now: fixedNow,
    });
    expect(pTg[0]?.name).toBe("send_telegram_summary");
    expect(String(pTg[0]?.arguments.text)).toContain("LQ4");
  });

  it("Trí nhớ Kỹ sư Trưởng (Closed-Loop): chèn ca thực chiến khớp điểm cao làm ngữ cảnh ưu tiên #1 trước khi gọi AI", async () => {
    const verifiedCases: LearnedCase[] = [
      {
        id: "case-plql5-silk",
        modelCode: "P-LQL5",
        subsystem: "optical",
        symptom: "Sót lụa kim mặt sau khi chạy W320",
        rootCause: "Kính quang học bám bụi dầu điều",
        verifiedFix: "Lau sạch kính camera sau và canh lại sóng nền 128, tăng độ nhạy 42",
        parameters: "Áp khí: 0.65 MPa | Độ nhạy: 42",
        tags: ["P-LQL5", "sót lụa kim"],
        verifiedByUser: true,
        createdAt: "2026-12-02T00:00:00Z",
        updatedAt: "2026-12-02T00:00:00Z",
      },
    ];

    let capturedSystemPrompt = "";
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        messages: Array<{ role: string; content: string }>;
      };
      capturedSystemPrompt = body.messages[0]?.content ?? "";
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Áp dụng theo ca thực chiến đã xác nhận." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const kernel = new AgentKernel();
    const res = await kernel.planTurn({
      prompt: "Máy P-LQL5 đang bị sót lụa kim mặt sau xử lý sao?",
      modelCodeHint: "P-LQL5",
      userConfig: { enabled: true, provider: "openrouter", apiKey: "sk-or-v1-test", model: "", baseUrl: "" },
      learnedCases: verifiedCases,
      now: fixedNow,
      isOnline: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res.matchedLearnedCases).toHaveLength(1);
    expect(res.matchedLearnedCases?.[0]?.item.id).toBe("case-plql5-silk");
    expect(capturedSystemPrompt).toContain("TRÍ NHỚ KỸ SƯ TRƯỞNG (ƯU TIÊN SỐ 1");
    expect(capturedSystemPrompt).toContain("Lau sạch kính camera sau và canh lại sóng nền 128");
  });
});
