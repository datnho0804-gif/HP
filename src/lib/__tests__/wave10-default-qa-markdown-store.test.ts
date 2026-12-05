import "fake-indexeddb/auto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownText } from "@/components/ui/MarkdownText";
import { inferHmiSystem } from "@/data";
import { buildAgentGroundingContext, extractMentionedModels, runHopphatAgent } from "@/lib/ai/hopphat-agent";
import { TechOpsDB, getDb } from "@/lib/db";
import { makeChunks } from "@/lib/knowledge/chunk";
import { buildLinuxZlLsKbChunks, ensureLinuxZlLsKbSeeded } from "@/lib/knowledge/linux-zl-ls-seed";
import { retrieveForQuestion, upsertChunks } from "@/lib/knowledge/store";
import { LEARNED_CASE_CHUNK_PREFIX, purgePoisonedLearnedCases } from "@/lib/learned-cases-db";
import { retrieveLocalContext } from "@/lib/local-rag";
import { isPoisonedOfflineText } from "@/lib/text";

const dbs: TechOpsDB[] = [];
function freshDb(): TechOpsDB {
  const db = new TechOpsDB(`wave10-${crypto.randomUUID()}`);
  dbs.push(db);
  return db;
}

afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
  try {
    await getDb().knowledgeChunks.clear();
  } catch {
    /* noop */
  }
});

describe("Wave 10 — Bảo vệ Kho tri thức & Tab Hỏi đáp mặc định", () => {
  it("isPoisonedOfflineText nhận diện chính xác thông báo Offline lỗi và không chặn mẹo kỹ thuật thật", () => {
    expect(isPoisonedOfflineText("[Chế độ Offline — Bản APK chưa có máy chủ API]")).toBe(true);
    expect(isPoisonedOfflineText("Chế độ Offline - Thiết bị đang ngoại tuyến")).toBe(true);
    expect(isPoisonedOfflineText("Máy chủ chưa đặt DEEPSEEK_API_KEY")).toBe(true);
    expect(isPoisonedOfflineText("Đặt Độ trễ mới = 7.0 ms và Mở mới = 2.0 ms trên RC7")).toBe(false);
    expect(isPoisonedOfflineText(null)).toBe(false);
  });

  it("retrieveForQuestion tự loại bỏ đoạn tri thức nhiễm bẩn thông báo Offline và tôn trọng minScore", async () => {
    const db = freshDb();
    const [poisoned] = await makeChunks({
      idPrefix: `${LEARNED_CASE_CHUNK_PREFIX}old-poison`,
      title: "Ca đã xử lý: P-LQL5 — hiệu chỉnh máy tách hạt dầu giữ hạt LP",
      content:
        "Máy: P-LQL5 · Triệu chứng: hiệu chỉnh máy tách hạt dầu giữ hạt LP\nCách xử lý: [Chế độ Offline — Bản APK chưa có máy chủ API — gắn API key DeepSeek ở tab Vision & API]",
      origin: "field-case",
      trust: "field-verified",
      machineCodes: ["P-LQL5"],
    });
    const [cleanRc7] = await makeChunks({
      idPrefix: `${LEARNED_CASE_CHUNK_PREFIX}good-rc7`,
      title: "Ca đã xử lý: RC7 — tách hạt dầu giữ hạt LP",
      content:
        "Máy: RC7 · Triệu chứng: tách hạt dầu giữ hạt LP bị sót 2%\nCách xử lý: Tăng độ nhạy kênh hạt dầu lên 52 điểm, giữ ngưỡng bảo vệ LP.",
      origin: "field-case",
      trust: "field-verified",
      machineCodes: ["RC7"],
    });
    await upsertChunks(db, [poisoned!, cleanRc7!]);

    const res = await retrieveForQuestion(db, "hiệu chỉnh tách hạt dầu giữ hạt LP", {
      machineCode: "RC7",
      k: 5,
    });
    expect(res.snippets).toHaveLength(1);
    expect(res.snippets[0]?.title).toContain("RC7");
    expect(res.snippets[0]?.content).not.toContain("Bản APK chưa có máy chủ API");

    // Ngưỡng minScore cao loại bỏ truy vấn không liên quan
    const strictNone = await retrieveForQuestion(db, "thời tiết hôm nay đẹp", {
      machineCode: "RC7",
      minScore: 1.8,
    });
    expect(strictNone.snippets).toHaveLength(0);
  });

  it("purgePoisonedLearnedCases quét sạch cả bản nhân mồ côi trong bảng knowledgeChunks", async () => {
    const mainDb = getDb();
    const [orphanPoison] = await makeChunks({
      idPrefix: `${LEARNED_CASE_CHUNK_PREFIX}orphan-1`,
      title: "Ca lỗi cũ",
      content: "Cách xử lý: [Chế độ Offline — Bản APK chưa có máy chủ API]",
      origin: "field-case",
      trust: "field-verified",
      machineCodes: ["P-LQL5"],
    });
    const [cleanDoc] = await makeChunks({
      idPrefix: `${LEARNED_CASE_CHUNK_PREFIX}clean-1`,
      title: "Ca chuẩn RC7",
      content: "Cách xử lý: Xả nước bình tích áp và giữ áp suất 0,7 MPa.",
      origin: "field-case",
      trust: "field-verified",
      machineCodes: ["RC7"],
    });
    await upsertChunks(mainDb, [orphanPoison!, cleanDoc!]);

    await purgePoisonedLearnedCases();

    const remaining = await mainDb.knowledgeChunks.toArray();
    expect(remaining.map((c) => c.id)).toEqual([cleanDoc!.id]);
  });

  it("MarkdownText hiển thị sạch tiêu đề, bảng cuộn ngang, đậm, nghiêng, mã, trích dẫn, đường kẻ và chống tiêm HTML", () => {
    const md = [
      "### Hướng dẫn hiệu chuẩn Vòng 1: RC7",
      "- **Độ nhạy:** `50 điểm` *(Menu: Cài đặt thông số → C.kim)*",
      "> 🔧 **Dòng van chuẩn:** Van LD tốc độ cao",
      "| Thông số | Giá trị |",
      "|---|---|",
      "| Độ trễ | 1.5 ms |",
      "---",
      "1. Chạy thử 500 g _(Chế độ Offline — Test)_",
      "<script>alert(1)</script>",
    ].join("\n");

    const html = renderToStaticMarkup(createElement(MarkdownText, { text: md }));
    expect(html).toContain("<strong>Độ nhạy:</strong>");
    expect(html).toContain("<code");
    expect(html).toContain("50 điểm</code>");
    expect(html).toContain("<table");
    expect(html).toContain("1.5 ms");
    expect(html).toContain("<hr");
    expect(html).not.toContain("### ");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});

describe("Wave 10 — Knowledge Base Máy tách màu Linux đời mới (ZL_LS / AMD RC7 Linux)", () => {
  it("tạo 4 KnowledgeChunk chuẩn field-verified, sạch ký tự rác và nạp idempotent vào IndexedDB", async () => {
    const chunks = buildLinuxZlLsKbChunks();
    expect(chunks).toHaveLength(4);
    const serialized = JSON.stringify(chunks);
    expect(serialized).not.toContain("[span_");
    expect(serialized).toContain("BAN CAPHE TUOI");
    expect(serialized).toContain("HSV-A");
    expect(serialized).toContain("SVMB");
    expect(serialized).toContain("2003");
    expect(chunks.every((c) => c.trust === "field-verified")).toBe(true);

    const db = freshDb();
    const first = await ensureLinuxZlLsKbSeeded(db);
    expect(first.inserted).toBe(4);
    const second = await ensureLinuxZlLsKbSeeded(db);
    expect(second.inserted).toBe(0);
    expect(second.skipped).toBe(4);
  });

  it("nhận diện ZL_LS là hệ Linux, trích xuất đúng tên nút tiếng Việt & bộ thông số BAN CAPHE TUOI trên cả AI Agent lẫn DeepSeek RAG", async () => {
    expect(inferHmiSystem("ZL_LS")).toBe("linux");
    expect(extractMentionedModels("Chỉnh HSV-A và Chia pixel trên máy ZL_LS")).toContain("ZL_LS");

    const recipeRes = runHopphatAgent({
      question: "Thông số chuẩn phương án BAN CAPHE TUOI trên máy Linux ZL_LS (súng hơi, HSV-A, Chia pixel)?",
      context: { modelCode: "ZL_LS", hmiSystem: "linux" },
    });
    expect(recipeRes.toolsUsed.some((t) => t.tool === "linux_zl_ls_kb")).toBe(true);
    expect(recipeRes.answer).toContain("BAN CAPHE TUOI");
    expect(recipeRes.answer).toContain("1.5 ms");
    expect(recipeRes.answer).toContain("5.5 ms");
    expect(recipeRes.answer).toContain("3.0 ms");
    expect(recipeRes.answer).toContain("Pixel đầu = 45");
    expect(recipeRes.answer).toContain("PX cuối = 2003");
    expect(recipeRes.answer).toContain("HSV-A");

    const grounding = buildAgentGroundingContext("Cách chỉnh Chia pixel và TT máy ảnh trên ZL_LS", "ZL_LS");
    expect(grounding).toContain("[LINUX_ZL_LS");
    expect(grounding).toContain("Chia pixel");

    const rag = await retrieveLocalContext("Thông số BAN CAPHE TUOI và kênh HSV-A trên ZL_LS", {
      modelCodeHint: "ZL_LS",
      cases: [],
    });
    expect(rag.matchedDocs.some((d) => d.id.startsWith("kb-linux-zl-ls"))).toBe(true);
    expect(rag.localContext).toContain("BAN CAPHE TUOI");
  });
});
