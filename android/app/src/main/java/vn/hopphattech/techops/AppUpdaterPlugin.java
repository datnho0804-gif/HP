package vn.hopphattech.techops;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Capacitor plugin for in-app automatic update checking, APK download with live progress,
 * ZIP/APK header verification, and launching the Android Package Installer via FileProvider.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo info = pm.getPackageInfo(getContext().getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;

            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName != null ? info.versionName : "0.0.0");
            ret.put("versionCode", versionCode);
            ret.put("packageName", getContext().getPackageName());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Không thể đọc phiên bản ứng dụng: " + e.getMessage());
        }
    }

    /**
     * Fetches a JSON update manifest directly from native HTTP (bypasses WebView CORS restrictions).
     */
    @PluginMethod
    public void fetchManifest(PluginCall call) {
        String urlString = call.getString("url");
        String authHeader = call.getString("authorization");
        if (urlString == null || urlString.trim().isEmpty()) {
            call.reject("Thiếu URL kiểm tra cập nhật.");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openConnectionFollowingRedirects(urlString.trim(), authHeader, 0);
                int status = conn.getResponseCode();
                InputStream is = status >= 200 && status < 400
                    ? conn.getInputStream()
                    : conn.getErrorStream();

                String body = "";
                if (is != null) {
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    byte[] buf = new byte[4096];
                    int read;
                    int total = 0;
                    while ((read = is.read(buf)) != -1 && total < 512 * 1024) {
                        baos.write(buf, 0, read);
                        total += read;
                    }
                    is.close();
                    body = baos.toString(StandardCharsets.UTF_8.name());
                }

                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("body", body);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Lỗi kết nối máy chủ cập nhật: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    /**
     * Downloads an APK into app cache/updates/, emits `downloadProgress` events,
     * verifies the APK/ZIP signature, and triggers the Android Package Installer.
     */
    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String urlString = call.getString("url");
        String rawName = call.getString("fileName", "Hopphat-TechOps-Pro-update.apk");
        String authHeader = call.getString("authorization");

        if (urlString == null || urlString.trim().isEmpty()) {
            call.reject("Thiếu đường dẫn tải file APK.");
            return;
        }

        String safeFileName = rawName.replaceAll("[^A-Za-z0-9._-]", "_");
        if (!safeFileName.endsWith(".apk")) {
            safeFileName = safeFileName + ".apk";
        }
        final String finalFileName = safeFileName;

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                // Check Android 8+ install-unknown-apps permission before downloading
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && !getContext().getPackageManager().canRequestPackageInstalls()) {
                    Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName())
                    );
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(permIntent);

                    JSObject ret = new JSObject();
                    ret.put("status", "permission_required");
                    ret.put("message", "Vui lòng bật quyền 'Cho phép cài đặt ứng dụng từ nguồn này' cho Hopphat TechOps Pro rồi nhấn Cập nhật lại.");
                    call.resolve(ret);
                    return;
                }

                conn = openConnectionFollowingRedirects(urlString.trim(), authHeader, 0);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("Máy chủ trả về mã lỗi HTTP " + status + " khi tải bản cập nhật APK.");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                File updatesDir = new File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    call.reject("Không thể tạo thư mục tạm lưu bản cập nhật.");
                    return;
                }

                // Clean older cached APKs to save storage
                File[] existing = updatesDir.listFiles();
                if (existing != null) {
                    for (File oldFile : existing) {
                        //noinspection ResultOfMethodCallIgnored
                        oldFile.delete();
                    }
                }

                File apkFile = new File(updatesDir, finalFileName);
                byte[] headerBytes = new byte[4];
                int headerCollected = 0;
                long downloaded = 0;
                int lastReportedPct = -1;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(apkFile)) {
                    byte[] buffer = new byte[16 * 1024];
                    int count;
                    while ((count = in.read(buffer)) != -1) {
                        if (headerCollected < 4) {
                            int toCopy = Math.min(4 - headerCollected, count);
                            System.arraycopy(buffer, 0, headerBytes, headerCollected, toCopy);
                            headerCollected += toCopy;
                        }
                        out.write(buffer, 0, count);
                        downloaded += count;

                        int pct = totalBytes > 0
                            ? (int) Math.min(100, (downloaded * 100L) / totalBytes)
                            : -1;
                        if (pct != lastReportedPct || (pct == -1 && downloaded % (256 * 1024) < buffer.length)) {
                            lastReportedPct = pct;
                            JSObject progress = new JSObject();
                            progress.put("percent", pct);
                            progress.put("bytesDownloaded", downloaded);
                            progress.put("totalBytes", totalBytes);
                            notifyListeners("downloadProgress", progress);
                        }
                    }
                    out.flush();
                }

                // Verify ZIP/APK magic bytes ("PK\x03\x04") so HTML error pages never reach PackageInstaller
                boolean validApkMagic = headerCollected == 4
                    && headerBytes[0] == 0x50
                    && headerBytes[1] == 0x4B
                    && headerBytes[2] == 0x03
                    && headerBytes[3] == 0x04;
                if (!validApkMagic || downloaded < 100_000) {
                    //noinspection ResultOfMethodCallIgnored
                    apkFile.delete();
                    call.reject("File tải về không phải gói cài đặt APK hợp lệ (có thể liên kết yêu cầu đăng nhập trình duyệt).");
                    return;
                }

                Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apkFile
                );

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(installIntent);

                JSObject ret = new JSObject();
                ret.put("status", "installer_launched");
                ret.put("filePath", apkFile.getAbsolutePath());
                ret.put("bytesDownloaded", downloaded);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Tải hoặc mở trình cài đặt APK thất bại: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private HttpURLConnection openConnectionFollowingRedirects(String urlStr, String authHeader, int depth) throws Exception {
        if (depth > 5) {
            throw new IllegalStateException("Quá nhiều chuyển hướng HTTP khi tải cập nhật.");
        }
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setConnectTimeout(15_000);
        conn.setReadTimeout(60_000);
        conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("User-Agent", "Hopphat-TechOps-Pro-Android");
        conn.setRequestProperty("Accept", "application/json, application/vnd.android.package-archive, */*");
        if (authHeader != null && !authHeader.trim().isEmpty() && depth == 0) {
            conn.setRequestProperty("Authorization", authHeader.trim());
        }
        conn.connect();

        int code = conn.getResponseCode();
        if (code == HttpURLConnection.HTTP_MOVED_PERM
            || code == HttpURLConnection.HTTP_MOVED_TEMP
            || code == HttpURLConnection.HTTP_SEE_OTHER
            || code == 307
            || code == 308) {
            String location = conn.getHeaderField("Location");
            conn.disconnect();
            if (location == null || location.isEmpty()) {
                throw new IllegalStateException("Chuyển hướng không có địa chỉ đích.");
            }
            URL nextUrl = new URL(url, location);
            return openConnectionFollowingRedirects(nextUrl.toString(), null, depth + 1);
        }
        return conn;
    }
}
