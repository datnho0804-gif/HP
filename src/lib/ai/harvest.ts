/**
 * HARVESTER — tự tìm tài liệu công khai về các máy Hợp Phát phân phối và nạp vào kho tri thức.
 *
 * 2 bước cho mỗi mã máy:
 *  1. Nghiên cứu: Claude + web_search / web_fetch (server tools) → báo cáo có trích nguồn.
 *  2. Trích xuất: structured output → danh sách tài liệu; CHỈ giữ URL thật sự xuất hiện ở bước 1 (chống bịa nguồn).
 *
 * Kết quả luôn là trust "reference" (tham chiếu, chưa xác minh) — KHÔNG ghi đè src/data.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlock, BetaContentBlockParam, BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { COMPANY, MACHINES } from "@/data";
import type { KnowledgeChunk } from "@/types/contracts";
import { sha256Hex } from "../offline-backup";
import { makeChunks } from "../knowledge/chunk";
import { FALLBACK_BETA, getAiModel } from "./anthropic";


export const HARVEST_INSTRUCTIONS = `Bạn là trợ lý nghiên cứu tài liệu kỹ thuật cho ${COMPANY.legalName} (${COMPANY.website}), đơn vị phân phối máy tách màu, X-Ray, cân đóng gói và máy nén khí tại Việt Nam.
Nhiệm vụ: tìm tài liệu CÔNG KHAI về một mã máy cụ thể — trang sản phẩm, catalogue, hướng dẫn vận hành/bảo trì, thông số kỹ thuật, lỗi thường gặp và cách xử lý.
Ưu tiên ${COMPANY.website} và trang của hãng sản xuất. Chỉ ghi nhận thông tin có trong trang bạn đã đọc, kèm URL nguồn cho từng ý. Không suy đoán thông số; nếu không tìm thấy tài liệu đúng mã máy thì nói rõ là không tìm thấy. Bỏ qua trang bán hàng rao vặt và trang không liên quan đến đúng dòng máy.
Viết báo cáo bằng tiếng Việt, ngắn gọn, theo từng nguồn.`;

export const HarvestExtractSchema = z.object({
  documents: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      publisher: z.string().nullable(),
      summary: z.string(),
      facts: z.array(z.object({ label: z.string(), value: z.string() })),
      relevance: z.enum(["high", "medium", "low"]),
    }),
  ),
});
export type HarvestDocument = z.infer<typeof HarvestExtractSchema>["documents"][number];

export interface HarvestTarget {
  code: string;
  familyLabel: string;
}

/** Ngày thứ bao nhiêu kể từ epoch (UTC) — để xoay vòng danh sách máy mà không cần lưu trạng thái. */
export function dayIndexOf(date: Date): number {
  return Math.floor(date.getTime() / 86_400_000);
}

/** Chọn `batch` mã máy cho hôm nay, xoay vòng đều qua toàn bộ danh mục. */
export function pickHarvestTargets(all: HarvestTarget[], date: Date, batch: number): HarvestTarget[] {
  if (all.length === 0) return [];
  const n = Math.min(Math.max(1, Math.floor(batch)), all.length);
  const start = (dayIndexOf(date) * n) % all.length;
  return Array.from({ length: n }, (_, i) => all[(start + i) % all.length]!);
}

export function defaultHarvestTargets(): HarvestTarget[] {
  return MACHINES.map((m) => ({ code: m.code, familyLabel: m.familyLabel }));
}

export function buildResearchPrompt(t: HarvestTarget): string {
  return `Mã máy: ${t.code}
Nhóm máy: ${t.familyLabel} (ngành điều / nông sản)
Tìm tài liệu kỹ thuật công khai cho đúng mã máy này. Cho mỗi nguồn hữu ích: tiêu đề, URL, đơn vị phát hành, tóm tắt nội dung kỹ thuật, các thông số hoặc hướng dẫn cụ thể đọc được trên trang.`;
}

export function isHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Gom URL thật sự có trong phản hồi (kết quả web_search, trích dẫn, web_fetch). */
export function collectSourceUrls(content: BetaContentBlock[]): Map<string, string> {
  const urls = new Map<string, string>();
  for (const block of content) {
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const r of block.content) if (r.type === "web_search_result") urls.set(r.url, r.title);
    } else if (block.type === "text" && block.citations) {
      for (const c of block.citations) {
        if (c.type === "web_search_result_location") urls.set(c.url, c.title ?? c.url);
      }
    } else if (block.type === "web_fetch_tool_result" && block.content.type === "web_fetch_result") {
      urls.set(block.content.url, block.content.url);
    }
  }
  return urls;
}

function textOf(content: BetaContentBlock[]): string {
  return content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("\n")
    .trim();
}

/** Bước 1 — nghiên cứu có web search; tự tiếp tục khi gặp pause_turn (tối đa 4 lần). */
export async function researchTarget(client: Anthropic, t: HarvestTarget): Promise<{ report: string; urls: Map<string, string> }> {
  const messages: BetaMessageParam[] = [{ role: "user", content: buildResearchPrompt(t) }];
  const urls = new Map<string, string>();
  const parts: string[] = [];
  for (let turn = 0; turn < 5; turn++) {
    const res = await client.beta.messages.create({
      model: getAiModel(),
      max_tokens: 8000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: HARVEST_INSTRUCTIONS,
      tools: [
        { type: "web_search_20260209", name: "web_search", max_uses: 4 },
        { type: "web_fetch_20260209", name: "web_fetch", max_uses: 3 },
      ],
      messages,
    });
    for (const [u, title] of collectSourceUrls(res.content)) urls.set(u, title);
    const text = textOf(res.content);
    if (text) parts.push(text);
    if (res.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: res.content as unknown as BetaContentBlockParam[] });
  }
  return { report: parts.join("\n\n"), urls };
}

/** Bước 2 — trích xuất có cấu trúc, chỉ giữ tài liệu có URL thật từ bước 1. */
export async function extractDocuments(client: Anthropic, t: HarvestTarget, report: string, urls: Map<string, string>): Promise<HarvestDocument[]> {
  if (!report || urls.size === 0) return [];
  const list = [...urls].map(([u, title]) => `- ${title} — ${u}`).join("\n");
  const res = await client.beta.messages.parse({
    model: getAiModel(),
    max_tokens: 8000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(HarvestExtractSchema) },
    messages: [
      {
        role: "user",
        content: `Mã máy: ${t.code} (${t.familyLabel}).
Từ báo cáo nghiên cứu dưới đây, liệt kê các tài liệu hữu ích cho kỹ sư dịch vụ. Chỉ dùng URL có trong DANH SÁCH NGUỒN. Tóm tắt (≤ 600 ký tự) và facts chỉ chứa thông tin có trong báo cáo, giữ nguyên số liệu và đơn vị. relevance = "low" nếu tài liệu không đúng mã máy.

<danh_sach_nguon>
${list}
</danh_sach_nguon>

<bao_cao>
${report.slice(0, 30_000)}
</bao_cao>`,
      },
    ],
  });
  const docs = res.parsed_output?.documents ?? [];
  return docs.filter((d) => urls.has(d.url) && isHttpUrl(d.url) && d.relevance !== "low");
}

export async function documentsToChunks(code: string, docs: HarvestDocument[], fetchedAt: string): Promise<KnowledgeChunk[]> {
  const out: KnowledgeChunk[] = [];
  for (const d of docs) {
    const facts = d.facts.map((f) => `- ${f.label}: ${f.value}`).join("\n");
    const content = [d.summary.trim(), facts, `Nguồn: ${d.publisher ?? new URL(d.url).host} — ${d.url}`, "Mức tin cậy: tham chiếu web, CHƯA được Kỹ sư trưởng xác minh."]
      .filter(Boolean)
      .join("\n");
    const urlKey = (await sha256Hex(d.url)).slice(0, 16);
    out.push(
      ...(await makeChunks({
        idPrefix: `web:${code}:${urlKey}`,
        title: `${d.title} [${code}]`,
        content,
        sourceUrl: d.url,
        origin: "web-harvest",
        trust: "reference",
        machineCodes: [code],
        fetchedAt,
      })),
    );
  }
  return out;
}

export interface HarvestRun {
  models: string[];
  chunks: KnowledgeChunk[];
  errors: string[];
}

export async function harvestTargets(client: Anthropic, targets: HarvestTarget[], now = new Date()): Promise<HarvestRun> {
  const run: HarvestRun = { models: targets.map((t) => t.code), chunks: [], errors: [] };
  for (const t of targets) {
    try {
      const { report, urls } = await researchTarget(client, t);
      const docs = await extractDocuments(client, t, report, urls);
      run.chunks.push(...(await documentsToChunks(t.code, docs, now.toISOString())));
    } catch (e) {
      run.errors.push(`${t.code}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return run;
}
