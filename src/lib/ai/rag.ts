/** RAG: đưa tri thức truy xuất vào câu hỏi AI và gắn danh sách nguồn vào câu trả lời. Hàm thuần. */
import type { AiSource, CopilotResponse, KnowledgeSnippet } from "@/types/contracts";
import { TRUST_LABELS } from "../knowledge/retrieve";

export const MAX_SNIPPETS = 8;

function snippetKey(s: KnowledgeSnippet): string {
  return `${s.title}|${s.content.slice(0, 80)}`;
}

export function mergeSnippets(primary: KnowledgeSnippet[], extra: KnowledgeSnippet[], max = MAX_SNIPPETS): KnowledgeSnippet[] {
  const seen = new Set<string>();
  const out: KnowledgeSnippet[] = [];
  for (const s of [...primary, ...extra]) {
    const k = snippetKey(s);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

/** Khối tri thức đánh số [1], [2]… đặt trong lượt user (sau prefix cache của system prompt). */
export function buildKnowledgeBlock(snippets: KnowledgeSnippet[]): string {
  if (snippets.length === 0) return "";
  const items = snippets.map((s, i) => {
    const head = `[${i + 1}] ${s.title} — ${TRUST_LABELS[s.trust]}${s.sourceUrl ? ` — ${s.sourceUrl}` : ""}`;
    return `${head}\n${s.content}`;
  });
  return `<tri_thuc_truy_xuat>\n${items.join("\n\n")}\n</tri_thuc_truy_xuat>\n\n`;
}

export function snippetSources(snippets: KnowledgeSnippet[]): AiSource[] {
  return snippets.map((s) => ({ title: s.title, url: s.sourceUrl, origin: s.origin, trust: s.trust }));
}

export function liveWebSources(urls: Map<string, string>): AiSource[] {
  return [...urls].map(([url, title]) => ({ title: title || url, url, origin: "web-live" as const, trust: "reference" as const }));
}

export function dedupeSources(list: AiSource[]): AiSource[] {
  const seen = new Set<string>();
  return list.filter((s) => {
    const k = s.url ?? `title:${s.title}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function sourceLabel(s: AiSource): string {
  if (s.origin === "web-live") return "tra cứu web, chưa xác minh";
  if (s.origin === "static-data") return "dữ liệu chuẩn";
  return TRUST_LABELS[s.trust].toLowerCase();
}

/** Thêm mục "Nguồn tham khảo" vào cuối câu trả lời — giao diện cũ vẫn hiển thị được mà không cần sửa. */
export function appendSourcesSection(answer: string, sources: AiSource[]): string {
  if (sources.length === 0) return answer;
  const lines = sources.map((s, i) => `[${i + 1}] ${s.title} — ${sourceLabel(s)}${s.url ? ` (${s.url})` : ""}`);
  return `${answer.trim()}\n\nNguồn tham khảo:\n${lines.join("\n")}`;
}

/** Bộ trả lời nội bộ (offline / chưa cấu hình AI): kèm trích đoạn tài liệu liên quan trong kho tri thức. */
export function withLocalKnowledge(res: CopilotResponse, snippets: KnowledgeSnippet[]): CopilotResponse {
  if (snippets.length === 0) return res;
  const items = snippets.slice(0, 3).map((s, i) => {
    const excerpt = s.content.length > 320 ? `${s.content.slice(0, 320)}…` : s.content;
    return `[${i + 1}] ${s.title} (${TRUST_LABELS[s.trust].toLowerCase()})\n${excerpt}`;
  });
  return {
    ...res,
    answer: `${res.answer.trim()}\n\nTài liệu liên quan trong kho tri thức của máy:\n${items.join("\n\n")}`,
    sources: dedupeSources([...(res.sources ?? []), ...snippetSources(snippets.slice(0, 3))]),
  };
}
