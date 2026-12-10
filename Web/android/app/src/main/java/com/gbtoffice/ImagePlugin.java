package com.gbtoffice;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/**
 * Pictures from chat to other apps (the phone web view cannot put a picture on the clipboard or share a file):
 * copy({ data, mime, name }) puts the picture on the clipboard, so it pastes in WhatsApp, Gmail and others;
 * share({ data, mime, name }) opens the phone's share sheet with the picture itself.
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
}
