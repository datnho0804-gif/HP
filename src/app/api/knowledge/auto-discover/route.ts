import crypto from "node:crypto";
import { z } from "zod";
import machinesSeed from "@/data/machines.json";
import { buildInitialCalibrationRound, findCalibrationModel } from "@/lib/calibration-advisor";
import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";
import type { KnowledgeChunk } from "@/types/contracts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ALLOWED_DOC_HOSTS = new Set([
  "hopphattech.vn",
  "www.hopphattech.vn",
  "amdcolorsorter.com",
  "www.amdcolorsorter.com",
  "amd-sorters.com",
  "www.amd-sorters.com",
]);

const RequestSchema = z.object({
  modelCode: z.string().trim().min(1).max(64),
  includeWeb: z.boolean().optional().default(true),
});

export function OPTIONS(req: Request) {
  return preflight(req);
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text.trim().toLowerCase()).digest("hex");
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "));
}

/**
 * Extracts structured Vietnamese technical tables and concise spec paragraphs
 * from official Hopphat / AMD product HTML pages without heavy DOM dependencies.
 */
function extractStructuredPageContent(html: string): { title: string; specLines: string[]; summary: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : "";

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ");

  const specLines: string[] = [];
  const rowMatches = cleaned.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  for (const row of rowMatches) {
    const cells = (row.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? []).map(stripTags).filter(Boolean);
    if (cells.length >= 2) {
      const line = `${cells[0]}: ${cells.slice(1).join(" · ")}`;
      if (line.length <= 240 && !specLines.includes(line)) {
        specLines.push(line);
      }
    }
    if (specLines.length >= 20) break;
  }

  const paraMatches = cleaned.match(/<(?:p|li)[^>]*>[\s\S]*?<\/(?:p|li)>/gi) ?? [];
  const highlights: string[] = [];
  for (const p of paraMatches) {
    const txt = stripTags(p);
    if (txt.length >= 35 && txt.length <= 360) {
      const lower = txt.toLowerCase();
      if (
        !lower.includes("copyright") &&
        !lower.includes("cookie") &&
        !lower.includes("đăng nhập") &&
        !lower.includes("hotline") &&
        !lower.includes("0832")
      ) {
        highlights.push(txt);
      }
    }
    if (highlights.length >= 6) break;
  }

  return {
    title,
    specLines,
    summary: highlights.join("\n- "),
  };
}

function isAllowedDocUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && ALLOWED_DOC_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

const MAX_HTML_BYTES = 350_000;
const MAX_REDIRECTS = 3;

async function readStreamCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return (await res.text()).slice(0, maxBytes);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - total;
      if (remaining <= 0) {
        await reader.cancel().catch(() => undefined);
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString("utf8");
}

async function fetchSafeHtml(url: string): Promise<{ ok: boolean; html: string; finalUrl: string; error?: string }> {
  if (!isAllowedDocUrl(url)) {
    return { ok: false, html: "", finalUrl: url, error: "Domain không nằm trong danh sách tin cậy." };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    let currentUrl = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await fetch(currentUrl, {
        method: "GET",
        headers: {
          "User-Agent": "HopphatTechOpsBot/2.2 (+https://hopphattech.vn)",
          Accept: "text/html,application/xhtml+xml",
        },
        redirect: "manual",
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        await res.body?.cancel().catch(() => undefined);
        if (!loc) {
          return { ok: false, html: "", finalUrl: currentUrl, error: `Chuyển hướng không có Location (HTTP ${res.status}).` };
        }
        let nextUrl: string;
        try {
          nextUrl = new URL(loc, currentUrl).toString();
        } catch {
          return { ok: false, html: "", finalUrl: currentUrl, error: "Địa chỉ chuyển hướng không hợp lệ." };
        }
        if (!isAllowedDocUrl(nextUrl)) {
          return { ok: false, html: "", finalUrl: nextUrl, error: "Chuyển hướng ra ngoài domain cho phép." };
        }
        if (hop === MAX_REDIRECTS) {
          return { ok: false, html: "", finalUrl: nextUrl, error: "Quá nhiều lần chuyển hướng." };
        }
        currentUrl = nextUrl;
        continue;
      }

      if (!res.ok) return { ok: false, html: "", finalUrl: currentUrl, error: `HTTP ${res.status}` };
      const text = await readStreamCapped(res, MAX_HTML_BYTES);
      return { ok: true, html: text, finalUrl: currentUrl };
    }
    return { ok: false, html: "", finalUrl: currentUrl, error: "Quá nhiều lần chuyển hướng." };
  } catch (err) {
    return {
      ok: false,
      html: "",
      finalUrl: url,
      error: err instanceof Error ? err.message : "Lỗi mạng khi tải tài liệu.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;

  const body = await readJsonBody(req, 16 * 1024);
  if (!body.ok) return body.response;

  const parsed = RequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return apiError(req, 400, "BAD_REQUEST", "Thiếu mã máy hợp lệ để tìm kiếm tài liệu.");
  }

  const rawCode = parsed.data.modelCode.trim();
  const upCode = rawCode.toUpperCase();
  const now = new Date().toISOString();
  const chunks: KnowledgeChunk[] = [];
  const fetchedUrls: string[] = [];
  const warnings: string[] = [];

  // 1) Local verified datasheet chunk + calibration baseline chunk (always 100% accurate)
  const catalogMatch = machinesSeed.cashewCatalog.find(
    (m) =>
      m.code.toUpperCase() === upCode ||
      (m.aliases ?? []).some((a) => a.toUpperCase() === upCode),
  );
  const calModel = findCalibrationModel(rawCode);
  const round1 = buildInitialCalibrationRound({
    modelCode: calModel.code,
    material: calModel.defaultMaterial,
    targetDefect: calModel.defaultTarget,
  });

  if (catalogMatch) {
    const specContent = [
      `${catalogMatch.code} — ${catalogMatch.displayName} (${catalogMatch.groupLabel})`,
      `- Năng suất: ${catalogMatch.capacity}`,
      `- Cấu hình: ${catalogMatch.chutesOrDecks}`,
      `- Súng hơi / Van: ${catalogMatch.valves}`,
      `- Công suất điện: ${catalogMatch.power}${catalogMatch.voltage ? ` · Nguồn ${catalogMatch.voltage}` : ""}`,
      `- Khí nén: ${catalogMatch.airSpec ?? (catalogMatch.compressorHp ? `≥ ${catalogMatch.compressorHp} HP` : "Theo cấu hình")}`,
      `- Kích thước: ${catalogMatch.dimensionsMm ?? "Đang cập nhật"} · Trọng lượng: ${catalogMatch.weight}`,
      catalogMatch.accuracy ? `- Độ chính xác: ${catalogMatch.accuracy}` : "",
      `- Điểm nổi bật: ${catalogMatch.features.join("; ")}`,
      catalogMatch.discrepancy ? `- Lưu ý đối chiếu: ${catalogMatch.discrepancy}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    chunks.push({
      id: `auto-spec:${catalogMatch.code.toUpperCase()}`,
      hash: sha256(specContent),
      title: `Thông số chuẩn ${catalogMatch.code} (${catalogMatch.displayName})`,
      content: specContent,
      sourceUrl: catalogMatch.productUrl ?? "https://hopphattech.vn/",
      origin: "manual-import",
      trust: "verified",
      machineCodes: [catalogMatch.code.toUpperCase()],
      fetchedAt: now,
      updatedAt: now,
    });
  }

  const calSummary = [
    `Mốc khởi điểm hiệu chuẩn ${round1.modelCode} (${round1.hmiLabel}) — gợi ý, chưa xác nhận:`,
    ...round1.params.map((p) => `- ${p.label} (${p.hmiPath}): ${p.value}${p.unit ? ` ${p.unit}` : ""} — ${p.why}`),
    "Mốc khởi điểm để dò tại xưởng — CHƯA được Kỹ sư trưởng xác nhận (dải Độ trễ mới / Mở mới / Giữ mới: Đang cập nhật từ Kỹ sư trưởng).",
  ].join("\n");

  chunks.push({
    id: `auto-cal:${round1.modelCode.toUpperCase()}`,
    hash: sha256(calSummary),
    title: `Mốc khởi điểm hiệu chuẩn ${round1.modelCode} (gợi ý)`,
    content: calSummary,
    sourceUrl: catalogMatch?.productUrl ?? null,
    origin: "calibration",
    // Trị số do bộ gợi ý hiệu chuẩn sinh ra, chưa có nguồn Kỹ sư trưởng ⇒ chỉ là tham chiếu.
    trust: "reference",
    machineCodes: [round1.modelCode.toUpperCase()],
    fetchedAt: now,
    updatedAt: now,
  });

  // 2) Live Web Discovery from verified official sources (hopphattech.vn / amdcolorsorter.com)
  if (parsed.data.includeWeb) {
    const candidateUrls: string[] = [];
    if (catalogMatch?.productUrl && isAllowedDocUrl(catalogMatch.productUrl)) {
      candidateUrls.push(catalogMatch.productUrl);
    } else {
      candidateUrls.push(`https://hopphattech.vn/?s=${encodeURIComponent(rawCode)}`);
    }

    for (const url of candidateUrls.slice(0, 2)) {
      const fetched = await fetchSafeHtml(url);
      if (!fetched.ok) {
        warnings.push(`${url}: ${fetched.error ?? "không truy cập được"}`);
        continue;
      }

      const extracted = extractStructuredPageContent(fetched.html);
      if (extracted.specLines.length === 0 && !extracted.summary) {
        warnings.push(`${url}: không trích xuất được bảng thông số mới.`);
        continue;
      }

      const webContent = [
        extracted.title ? `Trang sản phẩm: ${extracted.title}` : `Tài liệu web: ${upCode}`,
        extracted.specLines.length ? `Bảng thông số trích xuất từ web:\n- ${extracted.specLines.join("\n- ")}` : "",
        extracted.summary ? `Mô tả kỹ thuật chính thức:\n- ${extracted.summary}` : "",
      ]
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 3600);

      fetchedUrls.push(fetched.finalUrl);
      chunks.push({
        id: `web-doc:${upCode}:${sha256(fetched.finalUrl).slice(0, 8)}`,
        hash: sha256(webContent),
        title: `Tài liệu web tự động: ${extracted.title || upCode}`,
        content: webContent,
        sourceUrl: fetched.finalUrl,
        origin: "web-harvest",
        trust: "reference",
        machineCodes: [upCode],
        fetchedAt: now,
        updatedAt: now,
      });
    }
  }

  return json(req, {
    ok: true,
    modelCode: calModel.code,
    ranAt: now,
    fetchedUrls,
    chunks,
    warnings,
  });
}
