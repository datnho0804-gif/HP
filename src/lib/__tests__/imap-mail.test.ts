import { describe, expect, it } from "vitest";
import {
  DEFAULT_HOPPHAT_MAIL_CONFIG,
  buildLocalBriefingFromEmails,
  decodeBase64Text,
  decodeMimeWord,
  decodeQuotedPrintable,
  parseRawImapMessage,
  resolveImapMailbox,
  resolveImapUsername,
} from "@/lib/imap-parser";
import { isPrivateOrReservedIp, validateImapHost } from "@/lib/imap-client-node";
import { SETTING_KEYS } from "@/lib/db";
import { PRIVATE_SETTING_KEYS } from "@/lib/offline-backup";

describe("Hopphat IMAP Mail Integration (dat.nguyen@hopphattech.com.vn)", () => {
  it("uses official Hopphat pro207.emailserver.vn SSL/TLS defaults", () => {
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.email).toBe("dat.nguyen@hopphattech.com.vn");
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.username).toBe("dat.nguyen@hopphattech.com.vn");
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.imapHost).toBe("pro207.emailserver.vn");
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.imapPort).toBe(993);
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.imapTls).toBe(true);
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.imapPathPrefix).toBe("");
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.smtpHost).toBe("pro207.emailserver.vn");
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.smtpPort).toBe(465);
    expect(DEFAULT_HOPPHAT_MAIL_CONFIG.webmailUrl).toBe("https://pro207.emailserver.vn:2096");
  });

  it("resolves IMAP username and optional IMAP path prefix cleanly", () => {
    expect(resolveImapUsername({ email: "dat.nguyen@hopphattech.com.vn" })).toBe("dat.nguyen@hopphattech.com.vn");
    expect(resolveImapUsername({ email: "dat.nguyen@hopphattech.com.vn", username: "  dat.custom  " })).toBe("dat.custom");
    expect(resolveImapMailbox("INBOX", "")).toBe("INBOX");
    expect(resolveImapMailbox("INBOX", "INBOX")).toBe("INBOX");
    expect(resolveImapMailbox("Sent", "INBOX.")).toBe("INBOX.Sent");
    expect(resolveImapMailbox("INBOX.Archive", "INBOX")).toBe("INBOX.Archive");
  });

  it("decodes RFC 2047 UTF-8 Base64 & Quoted-Printable Vietnamese headers accurately", () => {
    const b64Subject = `=?UTF-8?B?${Buffer.from("Lịch hiệu chỉnh máy LQ4 Bình Phước", "utf8").toString("base64")}?=`;
    expect(decodeMimeWord(b64Subject)).toBe("Lịch hiệu chỉnh máy LQ4 Bình Phước");

    const qpDecoded = decodeQuotedPrintable("C=C3=B4ng=20t=C3=A1c=20ph=C3=AD", "utf-8", false);
    expect(qpDecoded).toBe("Công tác phí");

    const b64Body = decodeBase64Text(Buffer.from("Khắc phục lỗi Err04 biến tần Inovance", "utf8").toString("base64"));
    expect(b64Body).toBe("Khắc phục lỗi Err04 biến tần Inovance");
  });

  it("classifies @base.vn job notifications vs work emails vs promotional spam", () => {
    const baseEmail = parseRawImapMessage(
      {
        uid: 101,
        flags: [],
        rawHeaders: [
          "From: Base Workflow <noreply@base.vn>",
          "To: dat.nguyen@hopphattech.com.vn",
          `Subject: =?UTF-8?B?${Buffer.from("[Khắc phục sự cố] Máy T2020 lỗi van khí", "utf8").toString("base64")}?=`,
          "Date: Tue, 08 Dec 2026 07:15:00 +0700",
        ].join("\r\n"),
        rawBody: "Khach hang nha may dieu Binh Phuoc bao may bao loi ap suat.",
      },
      "dat.nguyen@hopphattech.com.vn",
      "INBOX",
      "2026-12-08T00:20:00.000Z",
    );
    expect(baseEmail.category).toBe("base_job");
    expect(baseEmail.unread).toBe(true);
    expect(baseEmail.isPromotional).toBe(false);
    expect(baseEmail.subject).toContain("Khắc phục sự cố");

    const promoEmail = parseRawImapMessage(
      {
        uid: 102,
        flags: ["\\Seen"],
        rawHeaders: [
          "From: Shopee Promo <noreply@mail.shopee.vn>",
          "To: dat.nguyen@hopphattech.com.vn",
          "Subject: Khuyen mai giam gia 50% hom nay",
          "Date: Tue, 08 Dec 2026 06:00:00 +0700",
        ].join("\r\n"),
        rawBody: "Click here to unsubscribe from newsletter.",
      },
      "dat.nguyen@hopphattech.com.vn",
      "INBOX",
      "2026-12-08T00:20:00.000Z",
    );
    expect(promoEmail.category).toBe("work_email");
    expect(promoEmail.unread).toBe(false);
    expect(promoEmail.isPromotional).toBe(true);

    const workEmail = parseRawImapMessage(
      {
        uid: 103,
        flags: [],
        rawHeaders: [
          "From: Nha May Dieu Binh Phuoc <kythuat@dieubinhphuoc.vn>",
          "To: dat.nguyen@hopphattech.com.vn",
          "Subject: Xac nhan lich bao tri may LQ4 thu 5",
          "Date: Tue, 08 Dec 2026 07:05:00 +0700",
        ].join("\r\n"),
        rawBody: "Nho ky su Dat ho tro kiem tra he thong khi nen luc 08:30.",
      },
      "dat.nguyen@hopphattech.com.vn",
      "INBOX",
      "2026-12-08T00:20:00.000Z",
    );
    expect(workEmail.category).toBe("work_email");
    expect(workEmail.isPromotional).toBe(false);

    const briefing = buildLocalBriefingFromEmails([baseEmail, promoEmail, workEmail], new Date("2026-12-08T07:00:00+07:00"));
    expect(briefing.date).toBe("08/12/2026");
    expect(briefing.counts.p0).toBeGreaterThanOrEqual(1);
    expect(briefing.counts.emails).toBe(1); // includes workEmail, excludes promoEmail
    expect(briefing.fullText).toContain("1. TỔNG QUAN 30 GIÂY");
    expect(briefing.fullText).toContain("6. NHÁP PHẢN HỒI NHANH");
  });

  it("blocks private/loopback hosts and invalid ports against SSRF", async () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);

    await expect(validateImapHost("localhost", 993)).rejects.toThrow(/nội bộ/i);
    await expect(validateImapHost("127.0.0.1", 993)).rejects.toThrow(/nội bộ/i);
    await expect(validateImapHost("pro207.emailserver.vn", 22)).rejects.toThrow(/993/);
  });

  it("keeps mailImapPassword strictly local-only in PRIVATE_SETTING_KEYS", () => {
    expect(PRIVATE_SETTING_KEYS.has(SETTING_KEYS.mailImapPassword)).toBe(true);
  });
});
