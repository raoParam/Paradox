package com.raoparam.paradox;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Minimal Capacitor Android plugin for in-app signed APK updates.
 * Streams downloads with progress & cancellation, strictly verifies HTTPS origin,
 * SHA-256 digest, package identity, signing certificate fingerprint, and versionCode,
 * and launches Android's package installer via FileProvider only after user confirmation.
 */
@CapacitorPlugin(name = "NativeUpdater")
public class NativeUpdaterPlugin extends Plugin {
    private static final String UPDATES_DIR_NAME = "updates";
    private static final String ALLOWED_INITIAL_PREFIX = "https://github.com/raoParam/Paradox/releases/";
    private static final Set<String> ALLOWED_REDIRECT_HOSTS = new HashSet<>(Arrays.asList(
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com"
    ));
    private static final int MAX_REDIRECTS = 5;
    private static final int CONNECT_TIMEOUT_MS = 12000;
    private static final int READ_TIMEOUT_MS = 20000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicReference<HttpURLConnection> activeConnection = new AtomicReference<>(null);

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            String pkgName = getContext().getPackageName();
            PackageInfo info = getInstalledPackageInfo(pm, pkgName);
            long versionCode = extractVersionCode(info);
            String versionName = info.versionName != null ? info.versionName : "0.0.0";
            String signerSha256 = extractFirstSignerSha256(info);

            JSObject ret = new JSObject();
            ret.put("packageName", pkgName);
            ret.put("versionName", versionName);
            ret.put("versionCode", versionCode);
            ret.put("signerSha256", signerSha256 != null ? signerSha256 : "");
            ret.put("canInstallPackages", canInstallPackagesInternal());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to read installed app info: " + e.getMessage(), "APP_INFO_ERROR");
        }
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canInstallPackagesInternal());
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Unable to open install permission settings.", "PERMISSION_SETTINGS_ERROR");
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelled.set(true);
        HttpURLConnection conn = activeConnection.getAndSet(null);
        if (conn != null) {
            executor.execute(conn::disconnect);
        }
        call.resolve();
    }

    @PluginMethod
    public void cleanupUpdates(PluginCall call) {
        try {
            File dir = getUpdatesDir();
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }
            call.resolve();
        } catch (Exception e) {
            call.resolve();
        }
    }

    /**
     * Fetches the native release manifest via HttpURLConnection inside Android native code
     * to avoid WebView CORS blocks on GitHub Releases redirects (https://localhost -> github.com).
     */
    @PluginMethod
    public void fetchManifest(PluginCall call) {
        final String urlStr = call.getString("url", "");
        if (urlStr == null || !urlStr.startsWith(ALLOWED_INITIAL_PREFIX)) {
            call.reject("Untrusted manifest URL.", "INVALID_URL");
            return;
        }
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openVerifiedConnection(urlStr);
                conn.setRequestProperty("Accept", "application/json");
                conn.setRequestProperty("Cache-Control", "no-store");
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    call.reject("Manifest request failed with HTTP " + code + ".", "HTTP_ERROR");
                    return;
                }
                StringBuilder sb = new StringBuilder();
                try (InputStream in = new BufferedInputStream(conn.getInputStream())) {
                    byte[] buf = new byte[4096];
                    int read;
                    int total = 0;
                    while ((read = in.read(buf)) != -1) {
                        total += read;
                        if (total > 64 * 1024) {
                            call.reject("Manifest exceeds maximum allowed size.", "MANIFEST_TOO_LARGE");
                            return;
                        }
                        sb.append(new String(buf, 0, read, StandardCharsets.UTF_8));
                    }
                }
                JSObject ret = new JSObject();
                ret.put("rawJson", sb.toString());
                ret.put("statusCode", code);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Failed to fetch native manifest: " + e.getMessage(), "NETWORK_ERROR");
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void saveBackupFile(PluginCall call) {
        String rawName = call.getString("fileName", "paradox-backup.json");
        String content = call.getString("content", "");
        if (content == null || content.isEmpty()) {
            call.reject("Backup content is empty.", "EMPTY_BACKUP");
            return;
        }
        String safeName = (rawName == null ? "" : rawName).replaceAll("[^a-zA-Z0-9._-]", "_");
        if (safeName.isEmpty() || safeName.contains("..")) {
            safeName = "paradox-backup.json";
        }
        if (!safeName.toLowerCase(Locale.ROOT).endsWith(".json")) {
            safeName += ".json";
        }

        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);

        // Prefer public Downloads via MediaStore on Android 10+ so backups survive uninstall
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            throw new IOException("Could not open Downloads stream.");
                        }
                        out.write(bytes);
                        out.flush();
                    }
                    JSObject ret = new JSObject();
                    ret.put("fileName", safeName);
                    ret.put("location", "Downloads/" + safeName);
                    ret.put("uri", uri.toString());
                    ret.put("sizeBytes", bytes.length);
                    ret.put("method", "downloads");
                    call.resolve(ret);
                    return;
                }
            } catch (Exception ignored) {
                // Fall back to app-specific external Downloads directory
            }
        }

        try {
            File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null || (!dir.exists() && !dir.mkdirs())) {
                call.reject("Could not access persistent storage.", "STORAGE_UNAVAILABLE");
                return;
            }
            File outFile = new File(dir, safeName);
            try (FileOutputStream out = new FileOutputStream(outFile)) {
                out.write(bytes);
                out.flush();
                out.getFD().sync();
            }
            if (!outFile.exists() || outFile.length() != bytes.length) {
                call.reject("Backup write could not be verified.", "WRITE_VERIFY_FAILED");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("fileName", safeName);
            ret.put("location", outFile.getAbsolutePath());
            ret.put("sizeBytes", outFile.length());
            ret.put("method", "app_downloads");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to save backup file: " + e.getMessage(), "WRITE_ERROR");
        }
    }

    @PluginMethod
    public void downloadAndVerifyApk(PluginCall call) {
        final String urlStr = call.getString("url", "");
        final String expectedSha256 = normalizeHex(call.getString("expectedSha256", ""));
        final String expectedSignerSha256 = normalizeHex(call.getString("expectedSignerSha256", ""));
        final long expectedVersionCode = call.getLong("expectedVersionCode", -1L);
        final String requestedFileName = call.getString("fileName", "paradox-update.apk");

        if (urlStr == null || !urlStr.startsWith(ALLOWED_INITIAL_PREFIX)) {
            call.reject("Untrusted update download URL.", "INVALID_URL");
            return;
        }
        if (expectedSha256.length() != 64) {
            call.reject("Missing or invalid expected SHA-256 checksum.", "INVALID_CHECKSUM");
            return;
        }

        cancelled.set(false);
        executor.execute(() -> {
            File partFile = null;
            File finalFile = null;
            HttpURLConnection conn = null;
            try {
                File dir = getUpdatesDir();
                if (!dir.exists() && !dir.mkdirs()) {
                    call.reject("Unable to create update cache directory.", "IO_ERROR");
                    return;
                }

                String safeName = sanitizeApkFileName(requestedFileName);
                partFile = new File(dir, safeName + ".part");
                finalFile = new File(dir, safeName);
                deleteQuietly(partFile);
                deleteQuietly(finalFile);

                conn = openVerifiedConnection(urlStr);
                activeConnection.set(conn);

                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    call.reject("Download failed with HTTP " + code + ".", "HTTP_ERROR");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                long receivedBytes = 0;
                long lastEmitMs = 0;

                MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(partFile)) {
                    byte[] buffer = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancelled.get()) {
                            deleteQuietly(partFile);
                            call.reject("Download cancelled.", "CANCELLED");
                            return;
                        }
                        out.write(buffer, 0, read);
                        sha256.update(buffer, 0, read);
                        receivedBytes += read;

                        long now = System.currentTimeMillis();
                        if (now - lastEmitMs >= 120 || (totalBytes > 0 && receivedBytes >= totalBytes)) {
                            lastEmitMs = now;
                            JSObject progress = new JSObject();
                            progress.put("receivedBytes", receivedBytes);
                            progress.put("totalBytes", totalBytes > 0 ? totalBytes : 0);
                            int pct = totalBytes > 0 ? (int) Math.min(100, (receivedBytes * 100L) / totalBytes) : -1;
                            progress.put("percent", pct);
                            notifyListeners("downloadProgress", progress);
                        }
                    }
                    out.flush();
                }

                String actualSha256 = bytesToHex(sha256.digest());
                if (!actualSha256.equals(expectedSha256)) {
                    deleteQuietly(partFile);
                    call.reject("Downloaded file failed integrity verification.", "SHA256_MISMATCH");
                    return;
                }

                if (!partFile.renameTo(finalFile)) {
                    deleteQuietly(partFile);
                    call.reject("Unable to finalize downloaded update file.", "IO_ERROR");
                    return;
                }

                // Verify APK package identity, versionCode, and signing certificate
                PackageManager pm = getContext().getPackageManager();
                String expectedPkg = getContext().getPackageName();
                PackageInfo installedInfo = getInstalledPackageInfo(pm, expectedPkg);
                long installedVersionCode = extractVersionCode(installedInfo);
                String installedSigner = extractFirstSignerSha256(installedInfo);

                PackageInfo archiveInfo = getArchivePackageInfo(pm, finalFile.getAbsolutePath());
                if (archiveInfo == null) {
                    deleteQuietly(finalFile);
                    call.reject("Downloaded file is not a valid Android package.", "INVALID_APK");
                    return;
                }

                if (!expectedPkg.equals(archiveInfo.packageName)) {
                    deleteQuietly(finalFile);
                    call.reject("Update package identity does not match PARADOX.", "PACKAGE_MISMATCH");
                    return;
                }

                long archiveVersionCode = extractVersionCode(archiveInfo);
                if (archiveVersionCode <= installedVersionCode ||
                    (expectedVersionCode > 0 && archiveVersionCode != expectedVersionCode)) {
                    deleteQuietly(finalFile);
                    call.reject("Update version is not newer than the installed app.", "VERSION_INVALID");
                    return;
                }

                String archiveSigner = extractFirstSignerSha256(archiveInfo);
                if (archiveSigner == null || archiveSigner.isEmpty()) {
                    deleteQuietly(finalFile);
                    call.reject("Update package is missing a valid signing certificate.", "SIGNER_MISSING");
                    return;
                }

                if (!expectedSignerSha256.isEmpty() && !archiveSigner.equals(expectedSignerSha256)) {
                    deleteQuietly(finalFile);
                    call.reject("Update signing certificate does not match expected key.", "SIGNER_MISMATCH");
                    return;
                }

                if (installedSigner != null && !installedSigner.isEmpty() && !archiveSigner.equals(installedSigner)) {
                    deleteQuietly(finalFile);
                    call.reject("Update is signed with a different key than the installed app.", "SIGNER_MISMATCH");
                    return;
                }

                JSObject ret = new JSObject();
                ret.put("filePath", finalFile.getAbsolutePath());
                ret.put("sha256", actualSha256);
                ret.put("sizeBytes", finalFile.length());
                ret.put("versionName", archiveInfo.versionName != null ? archiveInfo.versionName : "");
                ret.put("versionCode", archiveVersionCode);
                ret.put("canInstallPackages", canInstallPackagesInternal());
                call.resolve(ret);
            } catch (IOException ioe) {
                deleteQuietly(partFile);
                deleteQuietly(finalFile);
                if (cancelled.get()) {
                    call.reject("Download cancelled.", "CANCELLED");
                } else {
                    call.reject("Download interrupted. Check your connection and try again.", "INTERRUPTED");
                }
            } catch (Exception e) {
                deleteQuietly(partFile);
                deleteQuietly(finalFile);
                call.reject("Update verification failed: " + e.getMessage(), "VERIFY_ERROR");
            } finally {
                activeConnection.set(null);
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String filePath = call.getString("filePath", "");
        if (filePath == null || filePath.isEmpty()) {
            call.reject("No verified update file specified.", "INVALID_FILE");
            return;
        }

        try {
            if (!canInstallPackagesInternal()) {
                call.reject("Install permission is required before updating.", "PERMISSION_REQUIRED");
                return;
            }

            File updatesDir = getUpdatesDir().getCanonicalFile();
            File apkFile = new File(filePath).getCanonicalFile();
            if (!apkFile.getPath().startsWith(updatesDir.getPath() + File.separator) || !apkFile.exists()) {
                call.reject("Update file is invalid or missing.", "INVALID_FILE");
                return;
            }

            String authority = getContext().getPackageName() + ".fileprovider";
            Uri contentUri = FileProvider.getUriForFile(getContext(), authority, apkFile);

            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not launch Android installer: " + e.getMessage(), "INSTALL_ERROR");
        }
    }

    private HttpURLConnection openVerifiedConnection(String initialUrl) throws IOException {
        String current = initialUrl;
        for (int i = 0; i <= MAX_REDIRECTS; i++) {
            URL url = new URL(current);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                throw new IOException("Non-HTTPS redirect blocked.");
            }
            String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.ROOT) : "";
            if (!ALLOWED_REDIRECT_HOSTS.contains(host)) {
                throw new IOException("Redirect to untrusted host blocked.");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream");
            int status = conn.getResponseCode();
            if (status == HttpURLConnection.HTTP_MOVED_PERM ||
                status == HttpURLConnection.HTTP_MOVED_TEMP ||
                status == HttpURLConnection.HTTP_SEE_OTHER ||
                status == 307 ||
                status == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new IOException("Empty redirect location.");
                }
                current = new URL(url, loc).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects.");
    }

    private boolean canInstallPackagesInternal() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private File getUpdatesDir() {
        return new File(getContext().getCacheDir(), UPDATES_DIR_NAME);
    }

    private static void deleteQuietly(File file) {
        if (file != null && file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }

    private static String sanitizeApkFileName(String raw) {
        String clean = (raw == null ? "" : raw).replaceAll("[^a-zA-Z0-9._-]", "_");
        if (clean.isEmpty() || clean.contains("..")) {
            clean = "paradox-update.apk";
        }
        if (!clean.toLowerCase(Locale.ROOT).endsWith(".apk")) {
            clean += ".apk";
        }
        return clean;
    }

    private static String normalizeHex(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("[^0-9a-fA-F]", "").toLowerCase(Locale.ROOT);
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.ROOT, "%02x", b));
        }
        return sb.toString();
    }

    private static long extractVersionCode(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.getLongVersionCode();
        }
        //noinspection deprecation
        return info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private static PackageInfo getInstalledPackageInfo(PackageManager pm, String pkgName)
        throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return pm.getPackageInfo(pkgName, PackageManager.GET_SIGNING_CERTIFICATES);
        }
        return pm.getPackageInfo(pkgName, PackageManager.GET_SIGNATURES);
    }

    @SuppressWarnings("deprecation")
    private static PackageInfo getArchivePackageInfo(PackageManager pm, String apkPath) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return pm.getPackageArchiveInfo(apkPath, PackageManager.GET_SIGNING_CERTIFICATES);
        }
        return pm.getPackageArchiveInfo(apkPath, PackageManager.GET_SIGNATURES);
    }

    @SuppressWarnings("deprecation")
    private static String extractFirstSignerSha256(PackageInfo info) throws Exception {
        Signature[] sigs = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo signingInfo = info.signingInfo;
            if (signingInfo != null) {
                sigs = signingInfo.hasMultipleSigners()
                    ? signingInfo.getApkContentsSigners()
                    : signingInfo.getSigningCertificateHistory();
            }
        } else {
            sigs = info.signatures;
        }
        if (sigs == null || sigs.length == 0) {
            return null;
        }
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        return bytesToHex(md.digest(sigs[0].toByteArray()));
    }
}
