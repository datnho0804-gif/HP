/**
 * Pure Node.js TLS IMAP4rev1 client (RFC 3501, zero external npm dependencies).
 * Dùng cho Route Handler /api/mail/imap (Web/Vercel). Luôn kết nối ở chế độ EXAMINE (chỉ đọc)
 * và dùng BODY.PEEK để không bao giờ làm mất trạng thái "Chưa đọc" trên hộp thư gốc.
 */
import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import { resolveImapMailbox, type RawImapMessage } from "./imap-parser";

export interface ImapCredentialsInput {
  host: string;
  port: number;
  email: string;
  username?: string;
  password: string;
  mailbox?: string;
  imapPathPrefix?: string;
}

export interface ImapTestResult {
  ok: true;
  host: string;
  port: number;
  mailbox: string;
  totalMessages: number;
  unseenCount: number;
  serverBanner: string;
}

export interface ImapFetchResult {
  ok: true;
  host: string;
  port: number;
  mailbox: string;
  totalMessages: number;
  unseenCount: number;
  messages: RawImapMessage[];
}

const ALLOWED_IMAP_PORTS = new Set([993, 143]);

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return true;
  if (clean === "::1" || clean === "::" || clean.startsWith("fe80:") || clean.startsWith("fc") || clean.startsWith("fd")) {
    return true;
  }
  const v4Mapped = clean.startsWith("::ffff:") ? clean.slice(7) : clean;
  if (net.isIPv4(v4Mapped)) {
    const parts = v4Mapped.split(".").map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

/** Kiểm tra host/port chống SSRF trước khi mở socket TLS IMAP. */
export async function validateImapHost(hostRaw: string, port: number): Promise<{ host: string; port: number }> {
  const host = hostRaw.trim().toLowerCase();
  if (!host || host.length > 253 || /[\s/\\:@]/.test(host)) {
    throw new Error("Tên máy chủ IMAP không hợp lệ.");
  }
  if (!ALLOWED_IMAP_PORTS.has(port)) {
    throw new Error("Chỉ hỗ trợ cổng IMAP chuẩn 993 (SSL/TLS) hoặc 143.");
  }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Từ chối kết nối tới địa chỉ mạng nội bộ.");
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) throw new Error("Từ chối kết nối tới IP nội bộ.");
    return { host, port };
  }
  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length) throw new Error(`Không phân giải được tên miền máy chủ IMAP (${host}).`);
  for (const addr of resolved) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error("Từ chối kết nối: tên miền IMAP trỏ về IP nội bộ.");
    }
  }
  return { host, port };
}

function escapeImapQuoted(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]/g, "");
}

interface ImapResponseBlock {
  tagLine: string;
  lines: string[];
  literals: string[];
  rawChunks: Array<{ kind: "line"; text: string } | { kind: "literal"; text: string }>;
}

class SimpleImapSession {
  private socket: tls.TLSSocket;
  private buf: Buffer = Buffer.alloc(0);
  private waiters: Array<() => void> = [];
  private closed = false;
  private socketErr: Error | null = null;
  private tagSeq = 0;

  constructor(socket: tls.TLSSocket) {
    this.socket = socket;
    socket.on("data", (chunk: Buffer) => {
      this.buf = Buffer.concat([this.buf, chunk]);
      this.flushWaiters();
    });
    socket.on("error", (err) => {
      this.socketErr = err;
      this.flushWaiters();
    });
    socket.on("close", () => {
      this.closed = true;
      this.flushWaiters();
    });
  }

  private flushWaiters() {
    const list = this.waiters.splice(0, this.waiters.length);
    for (const w of list) w();
  }

  private async waitForData(timeoutMs = 15_000): Promise<void> {
    if (this.socketErr) throw this.socketErr;
    if (this.closed) throw new Error("Kết nối IMAP bị đóng đột ngột bởi máy chủ.");
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error("Quá thời gian chờ phản hồi từ máy chủ IMAP."));
      }, timeoutMs);
      this.waiters.push(() => {
        clearTimeout(timer);
        if (this.socketErr) reject(this.socketErr);
        else resolve();
      });
    });
  }

  async readLine(): Promise<string> {
    while (true) {
      const idx = this.buf.indexOf("\r\n");
      if (idx >= 0) {
        const line = this.buf.subarray(0, idx).toString("latin1");
        this.buf = this.buf.subarray(idx + 2);
        return line;
      }
      await this.waitForData();
    }
  }

  async readExactBytes(n: number): Promise<string> {
    while (this.buf.length < n) {
      await this.waitForData();
    }
    const data = this.buf.subarray(0, n).toString("utf8");
    this.buf = this.buf.subarray(n);
    return data;
  }

  async command(cmd: string): Promise<ImapResponseBlock> {
    const tag = `A${String(++this.tagSeq).padStart(3, "0")}`;
    this.socket.write(`${tag} ${cmd}\r\n`, "utf8");

    const lines: string[] = [];
    const literals: string[] = [];
    const rawChunks: ImapResponseBlock["rawChunks"] = [];

    while (true) {
      const line = await this.readLine();
      rawChunks.push({ kind: "line", text: line });

      const litMatch = line.match(/\{(\d+)\}$/);
      if (litMatch) {
        const size = Number(litMatch[1]);
        if (Number.isFinite(size) && size >= 0 && size <= 1_048_576) {
          const litText = await this.readExactBytes(size);
          literals.push(litText);
          rawChunks.push({ kind: "literal", text: litText });
        }
        lines.push(line);
        continue;
      }

      if (line.startsWith(`${tag} `)) {
        const statusPart = line.slice(tag.length + 1).trim();
        if (!statusPart.toUpperCase().startsWith("OK")) {
          if (/AUTHENTICATIONFAILED|NO\b/i.test(statusPart)) {
            throw new Error(`Đăng nhập IMAP thất bại — kiểm tra lại mật khẩu email (${statusPart.slice(0, 120)}).`);
          }
          throw new Error(`Lệnh IMAP lỗi: ${statusPart.slice(0, 160)}`);
        }
        return { tagLine: line, lines, literals, rawChunks };
      }
      lines.push(line);
    }
  }

  close() {
    try {
      this.socket.end();
      this.socket.destroy();
    } catch {
      // ignore
    }
  }
}

async function openImapSession(creds: ImapCredentialsInput): Promise<{
  session: SimpleImapSession;
  banner: string;
  host: string;
  port: number;
}> {
  const { host, port } = await validateImapHost(creds.host, creds.port);
  const socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
    const sock = tls.connect(
      {
        host,
        port,
        servername: host,
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
      },
      () => {
        sock.setTimeout(0);
        resolve(sock);
      },
    );
    sock.setTimeout(12_000, () => {
      sock.destroy(new Error(`Không thể kết nối máy chủ IMAP ${host}:${port} (hết thời gian chờ).`));
    });
    sock.once("error", reject);
  });

  const session = new SimpleImapSession(socket);
  const banner = await session.readLine();
  if (!banner.startsWith("* OK")) {
    session.close();
    throw new Error(`Máy chủ IMAP trả lời không hợp lệ: ${banner.slice(0, 120)}`);
  }

  const loginUser = (creds.username || "").trim() || creds.email.trim();
  await session.command(`LOGIN "${escapeImapQuoted(loginUser)}" "${escapeImapQuoted(creds.password)}"`);
  return { session, banner, host, port };
}

function parseSearchUids(lines: string[]): number[] {
  const uids: number[] = [];
  for (const line of lines) {
    const m = line.match(/^\*\s+SEARCH\s+(.*)$/i);
    if (m && m[1].trim()) {
      for (const tok of m[1].trim().split(/\s+/)) {
        const n = Number(tok);
        if (Number.isInteger(n) && n > 0) uids.push(n);
      }
    }
  }
  return uids;
}

function parseFetchMessages(chunks: ImapResponseBlock["rawChunks"]): RawImapMessage[] {
  const results: RawImapMessage[] = [];
  let current: RawImapMessage | null = null;
  let expectingPart: "headers" | "body" | null = null;

  for (const ch of chunks) {
    if (ch.kind === "line") {
      const line = ch.text;
      if (/^\*\s+\d+\s+FETCH\s+\(/i.test(line)) {
        if (current) results.push(current);
        const uidMatch = line.match(/\bUID\s+(\d+)/i);
        const flagsMatch = line.match(/\bFLAGS\s+\(([^)]*)\)/i);
        const dateMatch = line.match(/\bINTERNALDATE\s+"([^"]+)"/i);
        current = {
          uid: uidMatch ? Number(uidMatch[1]) : 0,
          flags: flagsMatch && flagsMatch[1].trim() ? flagsMatch[1].trim().split(/\s+/) : [],
          internalDate: dateMatch ? dateMatch[1] : undefined,
          rawHeaders: "",
          rawBody: "",
        };
      }
      if (current) {
        if (/BODY\[HEADER\.FIELDS/i.test(line)) expectingPart = "headers";
        else if (/BODY\[TEXT\]/i.test(line)) expectingPart = "body";
        else {
          const uidM = line.match(/\bUID\s+(\d+)/i);
          if (uidM && !current.uid) current.uid = Number(uidM[1]);
          const flM = line.match(/\bFLAGS\s+\(([^)]*)\)/i);
          if (flM && current.flags.length === 0 && flM[1].trim()) {
            current.flags = flM[1].trim().split(/\s+/);
          }
        }
      }
    } else if (ch.kind === "literal" && current) {
      if (expectingPart === "headers") {
        current.rawHeaders = ch.text;
        expectingPart = null;
      } else if (expectingPart === "body") {
        current.rawBody = ch.text;
        expectingPart = null;
      } else if (!current.rawHeaders) {
        current.rawHeaders = ch.text;
      } else if (!current.rawBody) {
        current.rawBody = ch.text;
      }
    }
  }
  if (current && current.uid > 0) results.push(current);
  return results.sort((a, b) => b.uid - a.uid);
}

export async function testImapConnectionNode(creds: ImapCredentialsInput): Promise<ImapTestResult> {
  const mailbox = resolveImapMailbox(creds.mailbox, creds.imapPathPrefix);
  const { session, banner, host, port } = await openImapSession(creds);
  try {
    const examine = await session.command(`EXAMINE "${escapeImapQuoted(mailbox)}"`);
    let totalMessages = 0;
    for (const line of examine.lines) {
      const m = line.match(/^\*\s+(\d+)\s+EXISTS/i);
      if (m) totalMessages = Number(m[1]);
    }
    const unseenRes = await session.command("UID SEARCH UNSEEN");
    const unseenCount = parseSearchUids(unseenRes.lines).length;
    try {
      await session.command("LOGOUT");
    } catch {
      // ignore logout errors
    }
    return { ok: true, host, port, mailbox, totalMessages, unseenCount, serverBanner: banner };
  } finally {
    session.close();
  }
}

export async function fetchImapInboxNode(
  creds: ImapCredentialsInput,
  options?: { unseenOnly?: boolean; limit?: number },
): Promise<ImapFetchResult> {
  const mailbox = resolveImapMailbox(creds.mailbox, creds.imapPathPrefix);
  const limit = Math.min(50, Math.max(1, Math.trunc(options?.limit ?? 25)));
  const { session, host, port } = await openImapSession(creds);

  try {
    const examine = await session.command(`EXAMINE "${escapeImapQuoted(mailbox)}"`);
    let totalMessages = 0;
    for (const line of examine.lines) {
      const m = line.match(/^\*\s+(\d+)\s+EXISTS/i);
      if (m) totalMessages = Number(m[1]);
    }

    const unseenRes = await session.command("UID SEARCH UNSEEN");
    const unseenUids = parseSearchUids(unseenRes.lines);
    const unseenCount = unseenUids.length;

    let targetUids: number[];
    if (options?.unseenOnly) {
      targetUids = unseenUids.slice(-limit);
    } else {
      const allRes = await session.command("UID SEARCH ALL");
      targetUids = parseSearchUids(allRes.lines).slice(-limit);
    }

    let messages: RawImapMessage[] = [];
    if (targetUids.length > 0) {
      const fetchRes = await session.command(
        `UID FETCH ${targetUids.join(",")} (UID FLAGS INTERNALDATE BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID CONTENT-TYPE CONTENT-TRANSFER-ENCODING)] BODY.PEEK[TEXT]<0.16384>)`,
      );
      messages = parseFetchMessages(fetchRes.rawChunks);
    }

    try {
      await session.command("LOGOUT");
    } catch {
      // ignore
    }
    return { ok: true, host, port, mailbox, totalMessages, unseenCount, messages };
  } finally {
    session.close();
  }
}
