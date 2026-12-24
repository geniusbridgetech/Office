package com.gbtoffice;

import android.content.Context;
import android.graphics.Bitmap;
import android.net.Uri;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;

/** Pictures of chat notifications, kept in the app's cache (the notification shows them through the FileProvider). */
final class ImageCache {
    static Uri save(Context ctx, Bitmap pic, int id) {
        try {
            File dir = new File(ctx.getCacheDir(), "push");
            if (!dir.exists()) dir.mkdirs();
            File[] old = dir.listFiles();
            if (old != null && old.length > 40) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 86400000L) f.delete();
            File f = new File(dir, "p" + id + "_" + System.currentTimeMillis() + ".jpg");
            try (FileOutputStream out = new FileOutputStream(f)) { pic.compress(Bitmap.CompressFormat.JPEG, 85, out); }
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", f);
            // the system UI shows the picture
            ctx.grantUriPermission("com.android.systemui", uri, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            return uri;
        } catch (Exception e) { return null; }
    }
}
