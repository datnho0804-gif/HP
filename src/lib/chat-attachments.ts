/**
 * Xử lý tệp đính kèm cho khung chat AI — chạy hoàn toàn trên máy (không cần mạng, chạy được trong APK offline).
 *
 * - Ảnh (mọi định dạng, kể cả HEIC/TIFF) ⇒ JPEG ≤ 1280 px.
 * - Video ⇒ trích tối đa 8 khung hình đều theo thời lượng (JPEG ≤ 768 px) + thời lượng, để model đọc được
 *   bằng đường ảnh (DeepSeek V4.1-Flash, Gemini, GPT-4o, Claude… đều nhận ảnh).
 * - Tài liệu ⇒ trích văn bản: PDF (pdf.js; PDF scan không có chữ ⇒ chụp 4 trang đầu thành ảnh), Word (.docx),
 *   Excel (.xlsx), PowerPoint (.pptx), OpenDocument, CSV/TXT/JSON/XML/Markdown/log/mã nguồn.
 */
import type { ChatAttachment, ChatAttachmentKind } from "@/types/contracts";
import { fitWithin, prepareVisionImage } from "./image";
import { IMAGE_FILE_EXTENSIONS, isLikelyImageFile } from "./image-decode";

export const MAX_ATTACHMENTS_PER_MESSAGE = 10;
export const MAX_ATTACHMENT_BYTES = 200 * 1024 * 1024;
export { MAX_ATTACHMENT_TEXT_CHARS } from "./chat-attachment-prompt";
import { MAX_ATTACHMENT_TEXT_CHARS } from "./chat-attachment-prompt";
export const VIDEO_MAX_FRAMES = 8;
export const PDF_MAX_PAGES_TEXT = 60;
export const PDF_SCAN_PAGES_AS_IMAGES = 4;

const VIDEO_EXTENSIONS = [".mp4", ".m4v", ".mov", ".webm", ".mkv", ".3gp", ".avi", ".ogv"] as const;
const TEXT_EXTENSIONS = [
  ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".xml", ".yaml", ".yml", ".log", ".ini", ".cfg", ".conf",
  ".html", ".htm", ".js", ".ts", ".tsx", ".jsx", ".py", ".c", ".cpp", ".h", ".java", ".cs", ".sql", ".st", ".scl",
  ".awl", ".gcode", ".nc", ".bat", ".sh", ".ps1", ".rtf",
] as const;
const OFFICE_EXTENSIONS = [".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp"] as const;

/** Giá trị `accept` cho ô chọn tệp tổng hợp (ảnh + video + tài liệu). */
export const CHAT_ATTACHMENT_ACCEPT = [
  "image/*",
  "video/*",
  ".pdf",
  ...IMAGE_FILE_EXTENSIONS,
  ...VIDEO_EXTENSIONS,
  ...OFFICE_EXTENSIONS,
  ...TEXT_EXTENSIONS,
].join(",");

export type AttachmentRoute = "image" | "video" | "pdf" | "office" | "text" | "unsupported";

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i).toLowerCase() : "";
}

/** Phân loại tệp theo MIME + đuôi (pure, dùng trong test). */
export function classifyAttachment(file: { name: string; type: string }): AttachmentRoute {
  const ext = extOf(file.name);
  const type = (file.type || "").toLowerCase();
  if (type === "application/pdf" || ext === ".pdf") return "pdf";
  if ((OFFICE_EXTENSIONS as readonly string[]).includes(ext)) return "office";
  if (type.startsWith("video/") || (VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return "video";
  if (type.startsWith("image/") || (IMAGE_FILE_EXTENSIONS as readonly string[]).includes(ext)) return "image";
  if (
    type.startsWith("text/") ||
    type === "application/json" ||
    type === "application/xml" ||
    (TEXT_EXTENSIONS as readonly string[]).includes(ext)
  ) {
    return "text";
  }
  if ((type === "" || type === "application/octet-stream") && isLikelyImageFile(file) && ext) return "image";
  return "unsupported";
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "?";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/** Mốc thời gian lấy khung hình: chia đều, tránh khung đen đầu/cuối video. */
export function pickFrameTimes(durationSec: number, maxFrames = VIDEO_MAX_FRAMES): number[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return [0];
  const n = Math.max(1, Math.min(maxFrames, Math.ceil(durationSec / 1.5)));
  return Array.from({ length: n }, (_, i) => Number((((i + 0.5) / n) * durationSec).toFixed(2)));
}

export function clampText(text: string, max = MAX_ATTACHMENT_TEXT_CHARS): { text: string; truncated: boolean } {
  const clean = text.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return clean.length > max ? { text: `${clean.slice(0, max)}\n…`, truncated: true } : { text: clean, truncated: false };
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

/** Word document.xml / PowerPoint slideN.xml / OpenDocument content.xml ⇒ văn bản (pure). */
export function wordprocessingXmlToText(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<w:tab\/>|<a:tab\/>|<text:tab\/>/g, "\t")
      .replace(/<w:br[^>]*\/>|<a:br[^>]*\/>|<text:line-break\/>/g, "\n")
      .replace(/<\/w:p>|<\/a:p>|<\/text:p>|<\/text:h>/g, "\n")
      .replace(/<\/w:tc>|<\/table:table-cell>/g, "\t")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\t+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** sharedStrings.xml ⇒ mảng chuỗi (pure). */
export function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const si of xml.match(/<si>[\s\S]*?<\/si>/g) ?? []) {
    out.push(decodeXmlEntities((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, "")).join("")));
  }
  return out;
}

/** sheetN.xml ⇒ bảng TSV (pure). */
export function sheetXmlToTsv(xml: string, shared: readonly string[], maxRows = 2000): string {
  const rows: string[] = [];
  for (const row of (xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) ?? []).slice(0, maxRows)) {
    const cells: string[] = [];
    for (const c of row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? []) {
      const ref = /\br="([A-Z]+\d+)"/.exec(c)?.[1] ?? "";
      const type = /\bt="([^"]+)"/.exec(c)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(c)?.[1];
      const inline = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(c)?.[1];
      let val = "";
      if (type === "s" && v !== undefined) val = shared[Number(v)] ?? "";
      else if (type === "inlineStr" && inline !== undefined) val = decodeXmlEntities(inline);
      else if (v !== undefined) val = decodeXmlEntities(v);
      const idx = ref ? colIndex(ref) : cells.length;
      while (cells.length < idx) cells.push("");
      cells[idx] = val.replace(/[\t\n]+/g, " ");
    }
    if (cells.some((x) => x.trim())) rows.push(cells.join("\t"));
  }
  return rows.join("\n");
}

async function extractOfficeText(file: Blob, ext: string): Promise<{ text: string; summary: string }> {
  const { unzipSync, strFromU8 } = await import("fflate");
  const zip = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => /^(word\/document\.xml|xl\/sharedStrings\.xml|xl\/worksheets\/sheet\d+\.xml|xl\/workbook\.xml|ppt\/slides\/slide\d+\.xml|content\.xml)$/.test(f.name),
  });
  const get = (n: string) => (zip[n] ? strFromU8(zip[n]!) : "");
  const num = (n: string) => Number(/(\d+)\.xml$/.exec(n)?.[1] ?? 0);
  if (ext === ".docx") return { text: wordprocessingXmlToText(get("word/document.xml")), summary: "Tài liệu Word" };
  if (ext === ".pptx") {
    const slides = Object.keys(zip).filter((n) => n.startsWith("ppt/slides/")).sort((a, b) => num(a) - num(b));
    return {
      text: slides.map((n, i) => `--- Trang chiếu ${i + 1} ---\n${wordprocessingXmlToText(get(n))}`).join("\n\n"),
      summary: `PowerPoint ${slides.length} trang chiếu`,
    };
  }
  if (ext === ".xlsx") {
    const shared = parseSharedStrings(get("xl/sharedStrings.xml"));
    const names = [...get("xl/workbook.xml").matchAll(/<sheet\b[^>]*\bname="([^"]+)"/g)].map((m) => decodeXmlEntities(m[1]!));
    const sheets = Object.keys(zip).filter((n) => n.startsWith("xl/worksheets/")).sort((a, b) => num(a) - num(b));
    return {
      text: sheets.map((n, i) => `--- Trang tính: ${names[i] ?? `Sheet${i + 1}`} ---\n${sheetXmlToTsv(get(n), shared)}`).join("\n\n"),
      summary: `Excel ${sheets.length} trang tính`,
    };
  }
  return { text: wordprocessingXmlToText(get("content.xml")), summary: "Tài liệu OpenDocument" };
}

async function canvasToJpegDataUrl(canvas: HTMLCanvasElement, quality: number): Promise<string> {
  return canvas.toDataURL("image/jpeg", quality);
}

async function extractPdf(file: Blob): Promise<{ text: string; images: string[]; summary: string }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), {
      type: "module",
    });
  }
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    const n = Math.min(doc.numPages, PDF_MAX_PAGES_TEXT);
    for (let i = 1; i <= n; i += 1) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let line = "";
      const lines: string[] = [];
      for (const it of tc.items as Array<{ str?: string; hasEOL?: boolean }>) {
        line += it.str ?? "";
        if (it.hasEOL) {
          lines.push(line);
          line = "";
        }
      }
      if (line) lines.push(line);
      pages.push(`--- Trang ${i} ---\n${lines.join("\n")}`);
    }
    const text = pages.join("\n\n");
    const letters = text.replace(/--- Trang \d+ ---/g, "").replace(/\s+/g, "").length;
    const images: string[] = [];
    // PDF scan (gần như không có chữ) ⇒ chụp vài trang đầu thành ảnh để model đọc.
    if (letters < 40 * n) {
      for (let i = 1; i <= Math.min(doc.numPages, PDF_SCAN_PAGES_AS_IMAGES); i += 1) {
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const { width } = fitWithin(base.width, base.height, 1280);
        const viewport = page.getViewport({ scale: width / base.width });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) break;
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        images.push(await canvasToJpegDataUrl(canvas, 0.8));
      }
    }
    const more = doc.numPages > n ? ` (đọc ${n} trang đầu)` : "";
    return { text, images, summary: `PDF ${doc.numPages} trang${more}${images.length ? ` · ${images.length} trang dạng ảnh` : ""}` };
  } finally {
    void task.destroy();
  }
}

function waitEvent(el: HTMLMediaElement, ok: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      cleanup();
      reject(new Error("timeout"));
    }, timeoutMs);
    const onOk = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error("media error"));
    };
    const cleanup = () => {
      clearTimeout(t);
      el.removeEventListener(ok, onOk);
      el.removeEventListener("error", onErr);
    };
    el.addEventListener(ok, onOk, { once: true });
    el.addEventListener("error", onErr, { once: true });
  });
}

async function extractVideoFrames(file: Blob): Promise<{ images: string[]; duration: number; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  try {
    video.src = url;
    await waitEvent(video, "loadeddata", 20_000);
    let duration = video.duration;
    if (!Number.isFinite(duration)) {
      // WebM ghi từ trình duyệt đôi khi báo Infinity ⇒ tua tới cuối để lấy thời lượng thật.
      video.currentTime = 1e7;
      await waitEvent(video, "seeked", 10_000).catch(() => undefined);
      duration = Number.isFinite(video.duration) ? video.duration : 0;
    }
    const { width, height } = fitWithin(video.videoWidth || 640, video.videoHeight || 360, 768);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    const images: string[] = [];
    for (const t of pickFrameTimes(duration)) {
      if (Math.abs(video.currentTime - t) > 0.01) {
        video.currentTime = t;
        await waitEvent(video, "seeked", 10_000);
      }
      ctx.drawImage(video, 0, 0, width, height);
      images.push(await canvasToJpegDataUrl(canvas, 0.72));
    }
    return { images, duration, width: video.videoWidth, height: video.videoHeight };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

function newAttachmentId(): string {
  return `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Xử lý 1 tệp người dùng chọn / kéo thả / dán thành ChatAttachment. Lỗi ⇒ ném Error tiếng Việt dễ hiểu. */
export async function prepareChatAttachment(file: File): Promise<ChatAttachment> {
  const route = classifyAttachment(file);
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(`"${file.name}" nặng ${formatBytes(file.size)}, vượt giới hạn ${formatBytes(MAX_ATTACHMENT_BYTES)}.`);
  }
  const base = { id: newAttachmentId(), name: file.name || "tep-dinh-kem", mimeType: file.type || "application/octet-stream", sizeBytes: file.size };
  const make = (kind: ChatAttachmentKind, rest: Partial<ChatAttachment>): ChatAttachment => ({ ...base, kind, ...rest });

  switch (route) {
    case "image": {
      const img = await prepareVisionImage(file, { maxSide: 1280, quality: 0.82 });
      const dims = img.width && img.height ? `${img.width}×${img.height}` : "";
      return make("image", { images: [`data:${img.mediaType};base64,${img.imageBase64}`], summary: `Ảnh ${dims}`.trim() });
    }
    case "video": {
      try {
        const v = await extractVideoFrames(file);
        return make("video", {
          images: v.images,
          summary: `Video ${formatDuration(v.duration)} · ${v.width}×${v.height} · ${v.images.length} khung hình`,
        });
      } catch {
        throw new Error(
          `Không giải mã được video "${file.name}" trên thiết bị này (có thể là mã hoá HEVC/H.265). Hãy quay lại ở chế độ "Tương thích nhất" (H.264) hoặc chụp vài ảnh màn hình.`,
        );
      }
    }
    case "pdf": {
      try {
        const pdf = await extractPdf(file);
        const t = clampText(pdf.text);
        return make("document", { text: t.text, truncated: t.truncated, images: pdf.images.length ? pdf.images : undefined, summary: pdf.summary });
      } catch {
        throw new Error(`Không đọc được PDF "${file.name}" (tệp có mật khẩu hoặc bị hỏng).`);
      }
    }
    case "office": {
      try {
        const o = await extractOfficeText(file, extOf(file.name));
        const t = clampText(o.text);
        return make("document", { text: t.text, truncated: t.truncated, summary: o.summary });
      } catch {
        throw new Error(`Không đọc được "${file.name}". Hãy lưu lại dạng .docx / .xlsx / .pptx hoặc PDF.`);
      }
    }
    case "text": {
      const t = clampText(await file.text());
      const lines = t.text ? t.text.split("\n").length : 0;
      return make("document", { text: t.text, truncated: t.truncated, summary: `Văn bản ${lines} dòng` });
    }
    default:
      throw new Error(
        `Chưa hỗ trợ loại tệp "${file.name}". Hỗ trợ: ảnh (JPG, PNG, HEIC…), video (MP4, MOV, WebM…), PDF, Word, Excel, PowerPoint, CSV, TXT, JSON.`,
      );
  }
}

export { attachmentImages, attachmentsToPromptText } from "./chat-attachment-prompt";
