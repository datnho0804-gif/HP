package vn.hopphattech.techops;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Native Capacitor IMAP4rev1 (SSL/TLS) plugin for Hopphat TechOps Pro Android APK.
 * Connects directly from the engineer's phone to pro207.emailserver.vn:993 without any relay server.
 * Always opens mailboxes in EXAMINE (read-only) mode and fetches via BODY.PEEK so unread state is never modified.
 */
@CapacitorPlugin(name = "HopphatImap")
public class HopphatImapPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private static final Pattern LITERAL_END = Pattern.compile("\\{(\\d+)\\}$");
    private static final Pattern EXISTS_PATTERN = Pattern.compile("^\\*\\s+(\\d+)\\s+EXISTS", Pattern.CASE_INSENSITIVE);
    private static final Pattern SEARCH_PATTERN = Pattern.compile("^\\*\\s+SEARCH\\s+(.*)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern FETCH_START = Pattern.compile("^\\*\\s+\\d+\\s+FETCH\\s+\\(", Pattern.CASE_INSENSITIVE);
    private static final Pattern UID_PATTERN = Pattern.compile("\\bUID\\s+(\\d+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern FLAGS_PATTERN = Pattern.compile("\\bFLAGS\\s+\\(([^)]*)\\)", Pattern.CASE_INSENSITIVE);
    private static final Pattern DATE_PATTERN = Pattern.compile("\\bINTERNALDATE\\s+\"([^\"]+)\"", Pattern.CASE_INSENSITIVE);

    @PluginMethod
    public void testConnection(PluginCall call) {
        final String host = trimOrDefault(call.getString("host"), "pro207.emailserver.vn");
        final int port = call.getInt("port", 993);
        final String email = trimOrDefault(call.getString("email"), "");
        final String loginUser = trimOrDefault(call.getString("username"), email);
        final String password = call.getString("password", "");
        final String rawMailbox = trimOrDefault(call.getString("mailbox"), "INBOX");
        final String prefix = trimOrDefault(call.getString("imapPathPrefix"), "");
        final String mailbox = resolveMailbox(rawMailbox, prefix);

        if (loginUser.isEmpty() || password == null || password.isEmpty()) {
            call.reject("Vui lòng nhập đầy đủ địa chỉ email và mật khẩu IMAP.");
            return;
        }

        executor.execute(() -> {
            ImapConn conn = null;
            try {
                conn = openAndLogin(host, port, loginUser, password);
                ImapReply examine = conn.command("EXAMINE \"" + escapeQuoted(mailbox) + "\"");
                int totalMessages = parseExists(examine.lines);
                ImapReply unseen = conn.command("UID SEARCH UNSEEN");
                int unseenCount = parseSearchUids(unseen.lines).size();
                try {
                    conn.command("LOGOUT");
                } catch (Exception ignored) {
                }

                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("host", host);
                ret.put("port", port);
                ret.put("mailbox", mailbox);
                ret.put("totalMessages", totalMessages);
                ret.put("unseenCount", unseenCount);
                ret.put("serverBanner", conn.banner);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Lỗi kết nối IMAP.");
            } finally {
                if (conn != null) conn.close();
            }
        });
    }

    @PluginMethod
    public void fetchInbox(PluginCall call) {
        final String host = trimOrDefault(call.getString("host"), "pro207.emailserver.vn");
        final int port = call.getInt("port", 993);
        final String email = trimOrDefault(call.getString("email"), "");
        final String loginUser = trimOrDefault(call.getString("username"), email);
        final String password = call.getString("password", "");
        final String rawMailbox = trimOrDefault(call.getString("mailbox"), "INBOX");
        final String prefix = trimOrDefault(call.getString("imapPathPrefix"), "");
        final String mailbox = resolveMailbox(rawMailbox, prefix);
        final boolean unseenOnly = Boolean.TRUE.equals(call.getBoolean("unseenOnly", false));
        final int limit = Math.min(50, Math.max(1, call.getInt("limit", 25)));

        if (loginUser.isEmpty() || password == null || password.isEmpty()) {
            call.reject("Vui lòng nhập đầy đủ địa chỉ email và mật khẩu IMAP.");
            return;
        }

        executor.execute(() -> {
            ImapConn conn = null;
            try {
                conn = openAndLogin(host, port, loginUser, password);
                ImapReply examine = conn.command("EXAMINE \"" + escapeQuoted(mailbox) + "\"");
                int totalMessages = parseExists(examine.lines);
                ImapReply unseen = conn.command("UID SEARCH UNSEEN");
                List<Integer> unseenUids = parseSearchUids(unseen.lines);

                List<Integer> sourceUids;
                if (unseenOnly) {
                    sourceUids = unseenUids;
                } else {
                    ImapReply allRes = conn.command("UID SEARCH ALL");
                    sourceUids = parseSearchUids(allRes.lines);
                }

                int start = Math.max(0, sourceUids.size() - limit);
                List<Integer> targetUids = sourceUids.subList(start, sourceUids.size());

                JSArray messages = new JSArray();
                if (!targetUids.isEmpty()) {
                    StringBuilder uidCsv = new StringBuilder();
                    for (int i = 0; i < targetUids.size(); i++) {
                        if (i > 0) uidCsv.append(',');
                        uidCsv.append(targetUids.get(i));
                    }
                    String fetchCmd = "UID FETCH " + uidCsv
                        + " (UID FLAGS INTERNALDATE BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID CONTENT-TYPE CONTENT-TRANSFER-ENCODING)] BODY.PEEK[TEXT]<0.16384>)";
                    ImapReply fetchReply = conn.command(fetchCmd);
                    messages = parseFetchChunks(fetchReply.chunks);
                }

                try {
                    conn.command("LOGOUT");
                } catch (Exception ignored) {
                }

                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("host", host);
                ret.put("port", port);
                ret.put("mailbox", mailbox);
                ret.put("totalMessages", totalMessages);
                ret.put("unseenCount", unseenUids.size());
                ret.put("messages", messages);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Không thể tải hộp thư IMAP.");
            } finally {
                if (conn != null) conn.close();
            }
        });
    }

    private ImapConn openAndLogin(String host, int port, String email, String password) throws Exception {
        SSLSocketFactory factory = (SSLSocketFactory) SSLSocketFactory.getDefault();
        SSLSocket socket = (SSLSocket) factory.createSocket();
        socket.connect(new InetSocketAddress(host, port), 12_000);
        socket.setSoTimeout(20_000);
        socket.startHandshake();

        ImapConn conn = new ImapConn(socket);
        conn.banner = conn.readLine();
        if (conn.banner == null || !conn.banner.startsWith("* OK")) {
            conn.close();
            throw new IOException("Máy chủ IMAP trả lời không hợp lệ: " + conn.banner);
        }
        conn.command("LOGIN \"" + escapeQuoted(email) + "\" \"" + escapeQuoted(password) + "\"");
        return conn;
    }

    private static String trimOrDefault(String s, String fallback) {
        if (s == null) return fallback;
        String t = s.trim();
        return t.isEmpty() ? fallback : t;
    }

    private static String escapeQuoted(String s) {
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\r", "").replace("\n", "");
    }

    private static int parseExists(List<String> lines) {
        int total = 0;
        for (String line : lines) {
            Matcher m = EXISTS_PATTERN.matcher(line);
            if (m.find()) {
                total = Integer.parseInt(m.group(1));
            }
        }
        return total;
    }

    private static List<Integer> parseSearchUids(List<String> lines) {
        List<Integer> list = new ArrayList<>();
        for (String line : lines) {
            Matcher m = SEARCH_PATTERN.matcher(line);
            if (m.find()) {
                String rest = m.group(1).trim();
                if (!rest.isEmpty()) {
                    for (String tok : rest.split("\\s+")) {
                        try {
                            int n = Integer.parseInt(tok);
                            if (n > 0) list.add(n);
                        } catch (NumberFormatException ignored) {
                        }
                    }
                }
            }
        }
        return list;
    }

    private static JSArray parseFetchChunks(List<Chunk> chunks) {
        List<RawMsg> list = new ArrayList<>();
        RawMsg current = null;
        String expecting = null;

        for (Chunk ch : chunks) {
            if (!ch.isLiteral) {
                String line = ch.text;
                if (FETCH_START.matcher(line).find()) {
                    if (current != null && current.uid > 0) list.add(current);
                    current = new RawMsg();
                    Matcher u = UID_PATTERN.matcher(line);
                    if (u.find()) current.uid = Integer.parseInt(u.group(1));
                    Matcher f = FLAGS_PATTERN.matcher(line);
                    if (f.find()) current.flags = f.group(1).trim();
                    Matcher d = DATE_PATTERN.matcher(line);
                    if (d.find()) current.internalDate = d.group(1);
                }
                if (current != null) {
                    String upper = line.toUpperCase(Locale.US);
                    if (upper.contains("BODY[HEADER.FIELDS")) {
                        expecting = "headers";
                    } else if (upper.contains("BODY[TEXT]")) {
                        expecting = "body";
                    } else {
                        if (current.uid == 0) {
                            Matcher u = UID_PATTERN.matcher(line);
                            if (u.find()) current.uid = Integer.parseInt(u.group(1));
                        }
                        if (current.flags.isEmpty()) {
                            Matcher f = FLAGS_PATTERN.matcher(line);
                            if (f.find()) current.flags = f.group(1).trim();
                        }
                    }
                }
            } else if (current != null) {
                if ("headers".equals(expecting)) {
                    current.rawHeaders = ch.text;
                    expecting = null;
                } else if ("body".equals(expecting)) {
                    current.rawBody = ch.text;
                    expecting = null;
                } else if (current.rawHeaders.isEmpty()) {
                    current.rawHeaders = ch.text;
                } else if (current.rawBody.isEmpty()) {
                    current.rawBody = ch.text;
                }
            }
        }
        if (current != null && current.uid > 0) list.add(current);

        // Sort descending by UID (newest first)
        list.sort((a, b) -> Integer.compare(b.uid, a.uid));

        JSArray arr = new JSArray();
        for (RawMsg msg : list) {
            JSObject obj = new JSObject();
            obj.put("uid", msg.uid);
            JSArray flagArr = new JSArray();
            if (!msg.flags.isEmpty()) {
                for (String fl : msg.flags.split("\\s+")) {
                    if (!fl.isEmpty()) flagArr.put(fl);
                }
            }
            obj.put("flags", flagArr);
            obj.put("internalDate", msg.internalDate);
            obj.put("rawHeaders", msg.rawHeaders);
            obj.put("rawBody", msg.rawBody);
            arr.put(obj);
        }
        return arr;
    }

    private static final class RawMsg {
        int uid = 0;
        String flags = "";
        String internalDate = "";
        String rawHeaders = "";
        String rawBody = "";
    }

    private static final class Chunk {
        final boolean isLiteral;
        final String text;

        Chunk(boolean isLiteral, String text) {
            this.isLiteral = isLiteral;
            this.text = text;
        }
    }

    private static final class ImapReply {
        final List<String> lines = new ArrayList<>();
        final List<Chunk> chunks = new ArrayList<>();
    }

    private static final class ImapConn {
        final SSLSocket socket;
        final BufferedInputStream in;
        final OutputStream out;
        String banner = "";
        int seq = 0;

        ImapConn(SSLSocket socket) throws IOException {
            this.socket = socket;
            this.in = new BufferedInputStream(socket.getInputStream(), 16384);
            this.out = socket.getOutputStream();
        }

        String readLine() throws IOException {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            int prev = -1;
            while (true) {
                int b = in.read();
                if (b == -1) {
                    if (baos.size() == 0) return null;
                    break;
                }
                if (prev == '\r' && b == '\n') {
                    byte[] raw = baos.toByteArray();
                    return new String(raw, 0, Math.max(0, raw.length - 1), StandardCharsets.ISO_8859_1);
                }
                baos.write(b);
                prev = b;
            }
            return new String(baos.toByteArray(), StandardCharsets.ISO_8859_1);
        }

        String readExact(int len) throws IOException {
            byte[] buf = new byte[len];
            int offset = 0;
            while (offset < len) {
                int r = in.read(buf, offset, len - offset);
                if (r == -1) throw new IOException("Kết nối IMAP bị ngắt giữa chừng khi tải thư.");
                offset += r;
            }
            return new String(buf, StandardCharsets.UTF_8);
        }

        ImapReply command(String cmd) throws IOException {
            String tag = String.format(Locale.US, "A%03d", ++seq);
            byte[] payload = (tag + " " + cmd + "\r\n").getBytes(StandardCharsets.UTF_8);
            out.write(payload);
            out.flush();

            ImapReply reply = new ImapReply();
            while (true) {
                String line = readLine();
                if (line == null) throw new IOException("Máy chủ IMAP đóng kết nối đột ngột.");
                reply.chunks.add(new Chunk(false, line));

                Matcher lit = LITERAL_END.matcher(line);
                if (lit.find()) {
                    int size = Integer.parseInt(lit.group(1));
                    if (size >= 0 && size <= 1_048_576) {
                        String litText = readExact(size);
                        reply.chunks.add(new Chunk(true, litText));
                    }
                    reply.lines.add(line);
                    continue;
                }

                if (line.startsWith(tag + " ")) {
                    String status = line.substring(tag.length() + 1).trim();
                    if (!status.toUpperCase(Locale.US).startsWith("OK")) {
                        if (status.toUpperCase(Locale.US).contains("AUTH") || status.toUpperCase(Locale.US).startsWith("NO")) {
                            throw new IOException("Đăng nhập IMAP thất bại — kiểm tra lại mật khẩu email (" + status + ").");
                        }
                        throw new IOException("Lệnh IMAP lỗi: " + status);
                    }
                    return reply;
                }
                reply.lines.add(line);
            }
        }

        void close() {
            try {
                socket.close();
            } catch (Exception ignored) {
            }
        }
    }

    private static String resolveMailbox(String mailbox, String prefix) {
        String folder = (mailbox == null || mailbox.trim().isEmpty()) ? "INBOX" : mailbox.trim();
        if (prefix == null) return folder;
        String cleanPrefix = prefix.trim().replaceAll("[./]+$", "");
        if (cleanPrefix.isEmpty()) return folder;
        String lowerFolder = folder.toLowerCase(Locale.US);
        String lowerPrefix = cleanPrefix.toLowerCase(Locale.US);
        if (lowerFolder.equals(lowerPrefix) || lowerFolder.startsWith(lowerPrefix + ".")) {
            return folder;
        }
        return cleanPrefix + "." + folder;
    }
}
