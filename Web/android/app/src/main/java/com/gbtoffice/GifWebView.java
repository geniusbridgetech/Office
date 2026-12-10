package com.gbtoffice;

import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.util.AttributeSet;
import android.util.Base64;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import androidx.core.view.inputmethod.EditorInfoCompat;
import androidx.core.view.inputmethod.InputConnectionCompat;
import androidx.core.view.inputmethod.InputContentInfoCompat;
import com.getcapacitor.CapacitorWebView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import org.json.JSONObject;

/**
 * The app's web view, with one addition: a GIF, sticker or picture picked on the keyboard (Gboard and others) is
 * taken in. The web page gets it as the window event "gbt-keyboard-image" ({ data: base64, mime }), and the chat
 * box attaches it like a pasted file. Chrome on Android cannot do this by itself.
 */
public class GifWebView extends CapacitorWebView {

    private static final String[] MIMES = { "image/gif", "image/png", "image/jpeg", "image/webp" };
    private static final int MAX_BYTES = 20 * 1024 * 1024;

    public GifWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    @Override
    public InputConnection onCreateInputConnection(EditorInfo outAttrs) {
        InputConnection ic = super.onCreateInputConnection(outAttrs);
        if (ic == null) return null;
        EditorInfoCompat.setContentMimeTypes(outAttrs, MIMES);
        return InputConnectionCompat.createWrapper(ic, outAttrs, (info, flags, opts) -> takeImage(info, flags));
    }

    private boolean takeImage(InputContentInfoCompat info, int flags) {
        if (Build.VERSION.SDK_INT >= 25 && (flags & InputConnectionCompat.INPUT_CONTENT_GRANT_READ_URI_PERMISSION) != 0) {
            try { info.requestPermission(); } catch (Exception e) { return false; }
        }
        final Uri uri = info.getContentUri();
        String type = info.getDescription().getMimeTypeCount() > 0 ? info.getDescription().getMimeType(0) : "image/gif";
        final String mime = type == null ? "image/gif" : type;
        new Thread(() -> {
            try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
                if (in == null) return;
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_BYTES) return;
                }
                String data = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                JSONObject detail = new JSONObject();
                detail.put("data", data);
                detail.put("mime", mime);
                final String js = "window.dispatchEvent(new CustomEvent('gbt-keyboard-image',{detail:" + detail + "}));";
                post(() -> evaluateJavascript(js, null));
            } catch (Exception ignored) {
                // nothing to attach
            } finally {
                try { info.releasePermission(); } catch (Exception ignored) { }
            }
        }).start();
        return true;
    }
}
