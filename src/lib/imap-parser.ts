/**
 * Bộ giải mã MIME / RFC 2047 / Quoted-Printable / Base64 & phân loại Email Hợp Phát (100% thuần TS).
 * Cấu hình chuẩn theo tài liệu nội bộ "5.1 HPT_ Huong dan cai dat email.pdf" của Công ty TNHH Thiết bị Công nghệ Hợp Phát.
 */
import { formatVnDate, type MorningBriefingRecord } from "@/lib/base-integration";

export interface HopphatMailConfig {
  email: string;
  /** Tên đăng nhập IMAP (tùy chọn — mặc định trùng địa chỉ Email theo chuẩn pro207.emailserver.vn). */
  username?: string;
  imapHost: string;
  imapPort: number;
  imapTls: boolean;
  /** Tiền tố đường dẫn IMAP (tùy chọn — để trống dùng INBOX mặc định). */
  imapPathPrefix?: string;
  smtpHost: string;
  smtpPort: number;
  smtpTls: boolean;
  mailbox: string;
  webmailUrl: string;
}

export const DEFAULT_HOPPHAT_MAIL_CONFIG: HopphatMailConfig = {
  email: "dat.nguyen@hopphattech.com.vn",
  username: "dat.nguyen@hopphattech.com.vn",
  imapHost: "pro207.emailserver.vn",
  imapPort: 993,
  imapTls: true,
  imapPathPrefix: "",
  smtpHost: "pro207.emailserver.vn",
  smtpPort: 465,
  smtpTls: true,
  mailbox: "INBOX",
  webmailUrl: "https://pro207.emailserver.vn:2096",
};

/** Lấy tên đăng nhập IMAP thực tế (ưu tiên username nếu người dùng đặt riêng, ngược lại dùng email). */
export function resolveImapUsername(config: Pick<HopphatMailConfig, "email" | "username">): string {
  const custom = typeof config.username === "string" ? config.username.trim() : "";
  return custom || config.email.trim();
}

/** Ghép tiền tố đường dẫn IMAP (nếu có) với tên thư mục (mặc định INBOX). */
export function resolveImapMailbox(mailbox?: string, imapPathPrefix?: string): string {
  const folder = (mailbox || "INBOX").trim() || "INBOX";
  const prefix = (imapPathPrefix || "").trim().replace(/[./]+$/, "");
  if (!prefix) return folder;
  if (folder.toLowerCase() === prefix.toLowerCase() || folder.toLowerCase().startsWith(`${prefix.toLowerCase()}.`)) {
    return folder;
  }
  return `${prefix}.${folder}`;
}

export interface RawImapMessage {
  uid: number;
  flags: string[];
  internalDate?: string;
  rawHeaders: string;
  rawBody: string;
}

export interface ParsedImapEmail {
  id: string;
  uid: number;
  mailbox: string;
  accountEmail: string;
  category: "base_job" | "work_email";
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  receivedAt: string;
  unread: boolean;
  isPromotional: boolean;
  snippet: string;
  body: string;
  syncedAt: string;
}

const SPAM_PATTERNS = [
  /unsubscribe/i,
  /hủy đăng ký nhận tin/i,
  /newsletter/i,
  /khuyến mãi/i,
  /quảng cáo/i,
  /noreply@.*(facebook|linkedin|shopee|lazada|tiktok|grab|tiki)/i,
];

function bytesToUtf8(bytes: Uint8Array, charset = "utf-8"): string {
  const normalized = charset.toLowerCase().replace(/[^a-z0-9-]/g, "");
  try {
    if (normalized === "iso-8859-1" || normalized === "latin1" || normalized === "windows-1252") {
      return new TextDecoder("windows-1252", { fatal: false }).decode(bytes);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, "");
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(cleaned, "base64"));
  }
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function decodeBase64Text(b64: string, charset = "utf-8"): string {
  try {
    return bytesToUtf8(base64ToBytes(b64), charset);
  } catch {
    return b64;
  }
}

export function decodeQuotedPrintable(input: string, charset = "utf-8", isHeader = false): string {
  // Gỡ soft line breaks `=\r\n` hoặc `=\n`
  const unfolded = isHeader ? input.replace(/_/g, " ") : input.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i];
    if (ch === "=" && i + 2 < unfolded.length && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = unfolded.charCodeAt(i);
      if (code < 128) {
        bytes.push(code);
      } else {
        const enc = new TextEncoder().encode(ch);
        for (const b of enc) bytes.push(b);
      }
    }
  }
  return bytesToUtf8(new Uint8Array(bytes), charset);
}

/** Giải mã tiêu đề / tên người gửi RFC 2047 (`=?UTF-8?B?...?=` hoặc `=?UTF-8?Q?...?=`). */
export function decodeMimeWord(raw: string): string {
  if (!raw) return "";
  // RFC 2047: khoảng trắng giữa 2 encoded-word liền kề được bỏ qua
  const joined = raw.replace(/\?=\s+=\?/g, "?==?");
  return joined.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_m, charset: string, enc: string, text: string) => {
    if (enc.toUpperCase() === "B") return decodeBase64Text(text, charset);
    return decodeQuotedPrintable(text, charset, true);
  });
}

export function parseRawHeaders(rawHeaders: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const unfolded = rawHeaders.replace(/\r?\n([ \t]+)/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (!headers[key]) headers[key] = val;
  }
  return headers;
}

export function parseAddressHeader(rawFrom: string): { name: string; email: string } {
  const decoded = decodeMimeWord(rawFrom || "").trim();
  const angle = decoded.match(/^(.*?)<([^<>@\s]+@[^<>@\s]+)>/);
  if (angle) {
    const name = angle[1].replace(/^["'\s]+|["'\s]+$/g, "").trim();
    const email = angle[2].trim().toLowerCase();
    return { name: name || email, email };
  }
  const plainEmail = decoded.match(/([^\s<>,"']+@[^\s<>,"']+)/);
  if (plainEmail) {
    const email = plainEmail[1].trim().toLowerCase();
    return { name: email, email };
  }
  return { name: decoded || "(Không rõ người gửi)", email: "" };
}

export function stripHtmlToCleanText(htmlOrText: string): string {
  let text = String(htmlOrText || "");
  text = text.replace(/<style[\s\S]*?<\/style>/gi, " ");
  text = text.replace(/<script[\s\S]*?<\/script>/gi, " ");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n");
  text = text.replace(/<[^>]+>/g, " ");
  text = text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\r\n/g, "\n");

  return text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    .join("\n")
    .trim();
}

export function buildEmailSnippet(cleanBody: string, maxLen = 500): string {
  let text = cleanBody;
  const cutMarkers = [
    /\n\s*On .+wrote:\s*\n/i,
    /\n\s*From:\s*.+\n\s*Sent:\s*/i,
    /\n\s*-----Original Message-----/i,
    /\n\s*--\s*\n/,
    /\n\s*(Trân trọng|Best regards|Thanks & Regards|Kind regards)[,\s]*\n/i,
  ];
  for (const re of cutMarkers) {
    const idx = text.search(re);
    if (idx > 40) text = text.slice(0, idx);
  }
  text = text
    .split("\n")
    .filter((line) => !/^>/.test(line.trim()))
    .join("\n")
    .trim();
  return text.slice(0, maxLen);
}

function decodeMimePartBody(partBody: string, contentType: string, transferEncoding: string): string {
  const charsetMatch = contentType.match(/charset=["']?([^;"'\s]+)/i);
  const charset = charsetMatch ? charsetMatch[1] : "utf-8";
  const enc = transferEncoding.trim().toLowerCase();
  let decoded = partBody;
  if (enc === "base64") {
    decoded = decodeBase64Text(partBody, charset);
  } else if (enc === "quoted-printable") {
    decoded = decodeQuotedPrintable(partBody, charset, false);
  }
  if (/text\/html/i.test(contentType) || /<(html|body|div|p|br|table)\b/i.test(decoded)) {
    return stripHtmlToCleanText(decoded);
  }
  return decoded.replace(/\r\n/g, "\n").trim();
}

export function extractCleanEmailBody(rawBody: string, topContentType = "", topTransferEncoding = ""): string {
  if (!rawBody) return "";
  const boundaryMatch = topContentType.match(/boundary=["']?([^;"'\r\n]+)/i);
  if (boundaryMatch) {
    const boundary = boundaryMatch[1].trim();
    const parts = rawBody.split(`--${boundary}`).slice(1);
    let plainText = "";
    let htmlText = "";

    for (const part of parts) {
      if (part.startsWith("--")) break;
      const splitIdx = part.search(/\r?\n\r?\n/);
      if (splitIdx < 0) continue;
      const pHeaders = parseRawHeaders(part.slice(0, splitIdx));
      const pBody = part.slice(splitIdx).replace(/^\r?\n\r?\n/, "");
      const pCt = pHeaders["content-type"] || "text/plain";
      const pEnc = pHeaders["content-transfer-encoding"] || "";

      if (/multipart\//i.test(pCt)) {
        const nested = extractCleanEmailBody(pBody, pCt, pEnc);
        if (nested && !plainText) plainText = nested;
        continue;
      }
      if (/text\/plain/i.test(pCt) && !plainText) {
        plainText = decodeMimePartBody(pBody, pCt, pEnc);
      } else if (/text\/html/i.test(pCt) && !htmlText) {
        htmlText = decodeMimePartBody(pBody, pCt, pEnc);
      }
    }
    const chosen = plainText.trim() || htmlText.trim();
    if (chosen) return chosen.slice(0, 6000);
  }

  return decodeMimePartBody(rawBody, topContentType, topTransferEncoding).slice(0, 6000);
}

export function parseRawImapMessage(
  raw: RawImapMessage,
  accountEmail: string,
  mailbox = "INBOX",
  syncedAt = new Date().toISOString(),
): ParsedImapEmail {
  const headers = parseRawHeaders(raw.rawHeaders || "");
  const fromParsed = parseAddressHeader(headers["from"] || "");
  const subject = decodeMimeWord(headers["subject"] || "").trim() || "(Không có tiêu đề)";
  const to = decodeMimeWord(headers["to"] || "").trim();

  const rawDate = headers["date"] || raw.internalDate || "";
  const parsedTs = rawDate ? Date.parse(rawDate) : Number.NaN;
  const receivedAt = Number.isNaN(parsedTs) ? syncedAt : new Date(parsedTs).toISOString();

  const body = extractCleanEmailBody(
    raw.rawBody || "",
    headers["content-type"] || "",
    headers["content-transfer-encoding"] || "",
  );
  const snippet = buildEmailSnippet(body, 420);

  const isBase =
    /@base\.vn\b/i.test(fromParsed.email) ||
    /base\.vn/i.test(headers["from"] || "") ||
    /\[Base\s*(Workflow|Request|HRM)\]/i.test(subject);

  const combinedForSpam = `${fromParsed.email}\n${subject}\n${snippet}`;
  const isPromotional = !isBase && SPAM_PATTERNS.some((re) => re.test(combinedForSpam));
  const unread = !raw.flags.some((f) => f.toLowerCase() === "\\seen");

  return {
    id: `${accountEmail.toLowerCase()}::${mailbox}::${raw.uid}`,
    uid: raw.uid,
    mailbox,
    accountEmail: accountEmail.toLowerCase(),
    category: isBase ? "base_job" : "work_email",
    fromName: fromParsed.name,
    fromEmail: fromParsed.email,
    to,
    subject: subject.slice(0, 220),
    receivedAt,
    unread,
    isPromotional,
    snippet: snippet || "(Thư không có nội dung văn bản)",
    body: body || "(Thư không có nội dung văn bản)",
    syncedAt,
  };
}

/** Tổng hợp nhanh Bản tin sáng 6 mục hoàn toàn trung thực từ các email thật đã đồng bộ (0 bịa đặt). */
export function buildLocalBriefingFromEmails(
  emails: readonly ParsedImapEmail[],
  now: Date = new Date(),
): MorningBriefingRecord {
  const activeEmails = emails.filter((e) => !e.isPromotional);
  const baseJobs = activeEmails.filter((e) => e.category === "base_job");
  const workEmails = activeEmails.filter((e) => e.category === "work_email");
  const urgentRe = /(khẩn|gấp|sự cố|dừng máy|lỗi|err\d+|urgent|p0|khắc phục)/i;

  const p0Items = baseJobs.filter((e) => urgentRe.test(`${e.subject} ${e.snippet}`));
  const p1Items = baseJobs.filter((e) => !p0Items.includes(e) && e.unread);
  const p2Items = baseJobs.filter((e) => !p0Items.includes(e) && !p1Items.includes(e));

  const unreadWork = workEmails.filter((e) => e.unread);
  const fyiWork = workEmails.filter((e) => !e.unread);

  const dateVn = formatVnDate(now);
  const topFocus = p0Items[0]
    ? `Xử lý việc khẩn Base.vn: ${p0Items[0].subject}`
    : unreadWork[0]
      ? `Phản hồi email mới: ${unreadWork[0].subject} (${unreadWork[0].fromName})`
      : baseJobs[0]
        ? `Theo dõi thẻ Base.vn: ${baseJobs[0].subject}`
        : "Không có sự cố khẩn trong hộp thư — kiểm tra lịch bảo dưỡng & hoàn thiện hồ sơ.";

  const summary = `Hộp thư Hợp Phát ngày ${dateVn}: ${baseJobs.length} thông báo Base.vn (${p0Items.length} P0 / ${p1Items.length} P1 / ${p2Items.length} P2) · ${workEmails.length} email công việc (${unreadWork.length} chưa đọc).\nTrọng tâm số 1: ${topFocus}`;

  const lines: string[] = [
    `1. TỔNG QUAN 30 GIÂY (${dateVn})`,
    `- Việc Base.vn: ${p0Items.length} P0 Khẩn | ${p1Items.length} P1 Trong ngày | ${p2Items.length} P2 Theo dõi`,
    `- Email công việc: ${workEmails.length} (${unreadWork.length} chưa đọc cần phản hồi)`,
    `- Trọng tâm số 1 hôm nay: ${topFocus}`,
    "",
    "2. DANH SÁCH VIỆC BASE.VN",
    ...(baseJobs.length === 0
      ? ["- Không có thông báo việc Base.vn mới trong danh sách đã đồng bộ."]
      : [
          ...p0Items.slice(0, 5).map((j) => `- [P0] ${j.subject} (${j.fromName})`),
          ...p1Items.slice(0, 5).map((j) => `- [P1] ${j.subject} (${j.fromName})`),
          ...p2Items.slice(0, 5).map((j) => `- [P2] ${j.subject} (${j.fromName})`),
        ]),
    "",
    "3. TÓM TẮT EMAIL QUAN TRỌNG",
    "- Nhóm A — Cần phản hồi hôm nay:",
    ...(unreadWork.length === 0
      ? ["  + Không có email công việc chưa đọc."]
      : unreadWork.slice(0, 6).map((e) => `  + ${e.subject} — ${e.fromName}: ${e.snippet.slice(0, 120)}`)),
    "- Nhóm B — Đọc nắm thông tin (FYI):",
    ...(fyiWork.length === 0
      ? ["  + Không có mục FYI mới."]
      : fyiWork.slice(0, 5).map((e) => `  + ${e.subject} — ${e.fromName}`)),
    "",
    "4. KẾ HOẠCH HÀNH ĐỘNG THEO KHUNG GIỜ",
    "- 07:30–08:30: Check-in GPS \"Làm việc ngoài văn phòng\", rà soát đồ nghề & xác nhận giờ với khách hàng.",
    "- 08:30–12:00: Ưu tiên xử lý mục P0 / email khẩn buổi sáng.",
    "- 13:00–17:00: Xử lý các mục P1, bảo dưỡng & phản hồi email kỹ thuật.",
    "- 16:30–17:30: Cập nhật báo cáo lên Base.vn, chụp ảnh biên bản & check-out >= 17:00.",
    "",
    "5. CHECKLIST CHUẨN BỊ & NHẮC VIỆC NỘI BỘ",
    "- Đồ nghề: Cụm van LT (máy máng RC) / LD (băng tải BS/BF), đồng hồ đo điện, kiểm tra áp khí >= 0.4 MPa & tiếp địa.",
    "- Base HRM & HSTT: Duyệt trước đơn công tác/OT, xin dấu Giấy đi đường PL07, giữ hóa đơn GTGT MST 0314484873 (chốt HSTT trước 12h00 Thứ 5, hoàn ứng tối đa 30 ngày).",
    "",
    "6. NHÁP PHẢN HỒI NHANH",
    ...(unreadWork[0]
      ? [
          `- Gửi ${unreadWork[0].fromName} (Re: ${unreadWork[0].subject}): "Chào anh/chị, em Đạt bên Kỹ thuật Hợp Phát đã nhận được thông tin. Em sẽ kiểm tra và phản hồi chi tiết / sắp xếp lịch hỗ trợ sớm nhất trong hôm nay ạ."`,
        ]
      : ["- Không có email chưa đọc cần soạn nháp phản hồi ngay."]),
  ];

  return {
    id: `imap-briefing-${dateVn.replace(/\//g, "")}`,
    date: dateVn,
    summary,
    fullText: lines.join("\n"),
    counts: {
      p0: p0Items.length,
      p1: p1Items.length,
      p2: p2Items.length,
      emails: workEmails.length,
    },
    source: "hopphat-imap-sync",
    receivedAt: now.toISOString(),
  };
}

export function formatImapConfigSummary(config: HopphatMailConfig): string {
  return [
    "[CẤU HÌNH EMAIL IMAP/SMTP — HỢP PHÁT]",
    `• Địa chỉ Email / Tên người dùng: ${config.email}`,
    `• Máy chủ nhận (IMAP): ${config.imapHost} · Cổng: ${config.imapPort} · Bảo mật: ${config.imapTls ? "SSL/TLS" : "Không mã hóa"}`,
    `• Máy chủ gửi (SMTP): ${config.smtpHost} · Cổng: ${config.smtpPort} · Bảo mật: ${config.smtpTls ? "SSL/TLS" : "Không mã hóa"}`,
    `• Webmail chính: ${config.webmailUrl}`,
  ].join("\n");
}
