package com.preciziei.ecart;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Native helpers the web layer cannot do itself: the Material You accent and self-updating via PackageInstaller.
 *
 * JS API (see src/app/native/bridge.ts):
 *  - getSystemAccent() -> { color?: "#rrggbb" }   (API 31+)
 *  - downloadApk({ url }) -> { bytes }            emits "downloadProgress" { percent }
 *  - installApk({ url? }) -> { status }           installs the downloaded file (downloads first when url is given)
 *  - requestTripPermission() -> { granted }
 *  - startTrip / updateTrip / endTrip            ongoing notification via TripService
 *  - openAppSettings()
 */
@CapacitorPlugin(
    name = "EcartNative",
    permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications") }
)
public class EcartNativePlugin extends Plugin {

    static final String ACTION_INSTALL_RESULT = "com.preciziei.ecart.INSTALL_RESULT";
    private static final String APK_NAME = "ecart-update.apk";

    @PluginMethod
    public void getSystemAccent(PluginCall call) {
        JSObject res = new JSObject();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            int c = getContext().getResources().getColor(android.R.color.system_accent1_500, getContext().getTheme());
            res.put("color", String.format("#%06x", c & 0xFFFFFF));
        }
        call.resolve(res);
    }

    @PluginMethod
    public void requestTripPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }
        requestPermissionForAlias("notifications", call, "tripPermissionCallback");
    }

    @PermissionCallback
    private void tripPermissionCallback(PluginCall call) {
        JSObject res = new JSObject();
        res.put("granted", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(res);
    }

    @PluginMethod
    public void startTrip(PluginCall call) {
        launchTrip(call, false);
    }

    @PluginMethod
    public void updateTrip(PluginCall call) {
        launchTrip(call, true);
    }

    @PluginMethod
    public void endTrip(PluginCall call) {
        Intent i = new Intent(getContext(), TripService.class);
        i.setAction(TripService.ACTION_END);
        getContext().startService(i);
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    private void launchTrip(PluginCall call, boolean update) {
        Intent i = new Intent(getContext(), TripService.class);
        i.setAction(TripService.ACTION_UPDATE);
        i.putExtra("title", call.getString("title", "Ecart"));
        i.putExtra("text", call.getString("text", ""));
        i.putExtra("color", call.getString("color"));
        i.putExtra("alert", Boolean.TRUE.equals(call.getBoolean("alert", Boolean.FALSE)));
        // The first call promotes the service. Later calls only deliver a new intent, so a background
        // update does not have to start a foreground service from the background.
        if (!update && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) getContext().startForegroundService(i);
        else getContext().startService(i);
        call.resolve();
    }

    @PluginMethod
    public void downloadApk(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null) {
            call.reject("url required");
            return;
        }
        new Thread(() -> {
            try {
                long bytes = download(url);
                JSObject res = new JSObject();
                res.put("bytes", bytes);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("download failed: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void installApk(final PluginCall call) {
        final Context ctx = getContext();
        if (!ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            call.reject("needs_permission");
            return;
        }
        final String url = call.getString("url");
        new Thread(() -> {
            try {
                if (url != null) download(url);
                File apk = new File(ctx.getCacheDir(), APK_NAME);
                if (!apk.exists()) {
                    call.reject("no downloaded apk");
                    return;
                }
                commit(ctx, apk);
                JSObject res = new JSObject();
                res.put("status", "committed");
                call.resolve(res);
            } catch (Exception e) {
                call.reject("install failed: " + e.getMessage());
            }
        }).start();
    }

    private long download(String url) throws Exception {
        File out = new File(getContext().getCacheDir(), APK_NAME);
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        conn.setInstanceFollowRedirects(true);
        try {
            if (conn.getResponseCode() != 200) throw new Exception("HTTP " + conn.getResponseCode());
            long total = conn.getContentLengthLong();
            long done = 0;
            int lastPct = -1;
            try (InputStream in = conn.getInputStream(); OutputStream os = new FileOutputStream(out)) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    os.write(buf, 0, n);
                    done += n;
                    if (total > 0) {
                        int pct = (int) (done * 100 / total);
                        if (pct != lastPct) {
                            lastPct = pct;
                            JSObject ev = new JSObject();
                            ev.put("percent", pct);
                            notifyListeners("downloadProgress", ev);
                        }
                    }
                }
            }
            return done;
        } finally {
            conn.disconnect();
        }
    }

    private void commit(Context ctx, File apk) throws Exception {
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream in = new FileInputStream(apk); OutputStream os = session.openWrite("ecart.apk", 0, apk.length())) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                session.fsync(os);
            }
            Intent intent = new Intent(ctx, InstallResultReceiver.class).setAction(ACTION_INSTALL_RESULT);
            // Mutable: the system fills in the status extras.
            android.app.PendingIntent pi = android.app.PendingIntent.getBroadcast(
                ctx, id, intent, android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_MUTABLE);
            IntentSender sender = pi.getIntentSender();
            session.commit(sender);
        }
    }
}
