package com.gbtoffice;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Pictures from chat to other apps (the phone web view cannot put a picture on the clipboard or share a file):
 * copy({ data, mime, name }) puts the picture on the clipboard, so it pastes in WhatsApp, Gmail and others;
 * share({ data, mime, name }) opens the phone's share sheet with the picture itself.
 * download({ data, mime, name }) saves any file (PDF, picture, sheet) in the phone's Downloads folder;
 * open({ data, mime, name }) opens a file in the phone's own viewer (a PDF in its PDF app).
 */
@CapacitorPlugin(name = "GbtImage")
public class ImagePlugin extends Plugin {

    private Uri save(PluginCall call) throws Exception {
        String data = call.getString("data", "");
        String name = call.getString("name", "image").replaceAll("[^A-Za-z0-9._-]", "_");
        if (name.isEmpty()) name = "image";
        byte[] bytes = Base64.decode(data, Base64.DEFAULT);
        File dir = new File(getContext().getCacheDir(), "shared");
        if (!dir.exists()) dir.mkdirs();
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 3600_000L) f.delete();
        File file = new File(dir, System.currentTimeMillis() + "_" + name);
        try (FileOutputStream out = new FileOutputStream(file)) { out.write(bytes); }
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
    }

    @PluginMethod
    public void copy(PluginCall call) {
        try {
            Uri uri = save(call);
            ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newUri(getContext().getContentResolver(), "Image", uri));
            call.resolve(new JSObject());
        } catch (Exception e) {
            call.reject("Could not copy the image.");
        }
    }

    @PluginMethod
    public void share(PluginCall call) {
        try {
            Uri uri = save(call);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(call.getString("mime", "image/*"));
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Send to");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve(new JSObject());
        } catch (Exception e) {
            call.reject("Could not share the image.");
        }
    }

    private static String cleanName(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        return n.isEmpty() ? "file" : n;
    }

    @PluginMethod
    public void download(PluginCall call) {
        try {
            byte[] bytes = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            String name = cleanName(call.getString("name", "file"));
            String mime = call.getString("mime", "application/octet-stream");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                // Android 10+: the Downloads folder through MediaStore, no storage permission needed
                ContentResolver cr = getContext().getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new Exception("no uri");
                try (OutputStream out = cr.openOutputStream(uri)) { out.write(bytes); }
            } else {
                // Android 8-9: the public Downloads folder (WRITE_EXTERNAL_STORAGE, maxSdkVersion 28)
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File file = new File(dir, name);
                int i = 1;
                String base = name.contains(".") ? name.substring(0, name.lastIndexOf('.')) : name;
                String ext = name.contains(".") ? name.substring(name.lastIndexOf('.')) : "";
                while (file.exists()) file = new File(dir, base + " (" + (i++) + ")" + ext);
                try (FileOutputStream out = new FileOutputStream(file)) { out.write(bytes); }
                MediaScannerConnection.scanFile(getContext(), new String[] { file.getAbsolutePath() }, new String[] { mime }, null);
            }
            JSObject r = new JSObject();
            r.put("name", name);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Could not save the file.");
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        try {
            Uri uri = save(call);
            Intent view = new Intent(Intent.ACTION_VIEW);
            view.setDataAndType(uri, call.getString("mime", "application/octet-stream"));
            view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(Intent.createChooser(view, "Open with").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION));
            call.resolve(new JSObject());
        } catch (Exception e) {
            call.reject("No app on this phone can open this file.");
        }
    }

    /** Is battery saver leaving this app alone (calls and messages arrive while the phone sleeps)? → { free } */
    @PluginMethod
    public void batteryFree(PluginCall call) {
        android.os.PowerManager pm = (android.os.PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
        boolean free = android.os.Build.VERSION.SDK_INT < 23 || (pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        // Android 14+: calls may ring full screen on a locked phone only when this is allowed
        boolean fullScreen = true;
        if (android.os.Build.VERSION.SDK_INT >= 34) {
            android.app.NotificationManager nm = (android.app.NotificationManager) getContext().getSystemService(android.content.Context.NOTIFICATION_SERVICE);
            fullScreen = nm == null || nm.canUseFullScreenIntent();
        }
        com.getcapacitor.JSObject r = new com.getcapacitor.JSObject();
        r.put("free", free && fullScreen);
        r.put("battery", free);
        r.put("fullScreen", fullScreen);
        call.resolve(r);
    }

    /** Asks Android (its own Allow / Deny box) to let this app run while the phone sleeps; the settings list if that is not possible. */
    @PluginMethod
    public void askBatteryFree(PluginCall call) {
        android.content.Context ctx = getContext();
        // battery is fine but full-screen calls are off (Android 14+): open that switch
        if ("fullScreen".equals(call.getString("what")) && android.os.Build.VERSION.SDK_INT >= 34) {
            try {
                Intent i = new Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, android.net.Uri.parse("package:" + ctx.getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i);
            } catch (Exception ignored) { /* no such screen */ }
            call.resolve();
            return;
        }
        try {
            Intent i = new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, android.net.Uri.parse("package:" + ctx.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i);
            } catch (Exception ignored) { /* no such screen on this phone */ }
        }
        call.resolve();
    }
}
