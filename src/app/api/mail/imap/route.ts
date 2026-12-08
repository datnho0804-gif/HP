import { NextResponse } from "next/server";
import { fetchImapInboxNode, testImapConnectionNode } from "@/lib/imap-client-node";
import { DEFAULT_HOPPHAT_MAIL_CONFIG, parseRawImapMessage } from "@/lib/imap-parser";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store, max-age=0",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Dữ liệu yêu cầu không phải JSON hợp lệ." }, { status: 400, headers: CORS_HEADERS });
  }

  const action = body.action === "fetch" ? "fetch" : "test";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const username = typeof body.username === "string" && body.username.trim() ? body.username.trim() : email;
  const password = typeof body.password === "string" ? body.password : "";
  const host = typeof body.host === "string" && body.host.trim() ? body.host.trim() : DEFAULT_HOPPHAT_MAIL_CONFIG.imapHost;
  const port = Number(body.port || DEFAULT_HOPPHAT_MAIL_CONFIG.imapPort);
  const mailbox = typeof body.mailbox === "string" && body.mailbox.trim() ? body.mailbox.trim() : "INBOX";
  const imapPathPrefix = typeof body.imapPathPrefix === "string" ? body.imapPathPrefix.trim() : "";

  if (!email || !email.includes("@")) {
    return NextResponse.json({ ok: false, error: "Vui lòng nhập đầy đủ địa chỉ email (VD: dat.nguyen@hopphattech.com.vn)." }, { status: 400, headers: CORS_HEADERS });
  }
  if (!password) {
    return NextResponse.json({ ok: false, error: "Vui lòng nhập mật khẩu hộp thư IMAP." }, { status: 400, headers: CORS_HEADERS });
  }

  try {
    if (action === "test") {
      const res = await testImapConnectionNode({ host, port, email, username, password, mailbox, imapPathPrefix });
      return NextResponse.json(res, { status: 200, headers: CORS_HEADERS });
    }

    const unseenOnly = Boolean(body.unseenOnly);
    const limit = Math.min(50, Math.max(1, Number(body.limit) || 25));
    const res = await fetchImapInboxNode({ host, port, email, username, password, mailbox, imapPathPrefix }, { unseenOnly, limit });
    const syncedAt = new Date().toISOString();
    const emails = res.messages.map((raw) => parseRawImapMessage(raw, email, res.mailbox, syncedAt));

    return NextResponse.json(
      {
        ok: true,
        host: res.host,
        port: res.port,
        mailbox: res.mailbox,
        totalMessages: res.totalMessages,
        unseenCount: res.unseenCount,
        emails,
        syncedAt,
      },
      { status: 200, headers: CORS_HEADERS },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Không thể kết nối máy chủ IMAP.";
    const isAuth = /đăng nhập|mật khẩu|authentication/i.test(msg);
    const isBlocked = /từ chối|không hợp lệ|chỉ hỗ trợ cổng/i.test(msg);
    return NextResponse.json(
      { ok: false, error: msg },
      { status: isBlocked ? 400 : isAuth ? 401 : 502, headers: CORS_HEADERS },
    );
  }
}
