package com.gbtoffice;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import androidx.core.app.RemoteInput;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/** Sends a reply typed in a chat notification, then shows it in the notification ("You: …"). */
public class ReplyReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        Bundle in = RemoteInput.getResultsFromIntent(intent);
        CharSequence typed = in == null ? null : in.getCharSequence(ChatMessagingService.KEY_REPLY);
        if (typed == null || typed.toString().trim().isEmpty()) return;
        final String text = typed.toString().trim();
        final Map<String, String> d = new HashMap<>();
        Bundle x = intent.getExtras();
        if (x != null) for (String k : x.keySet()) if (k.startsWith("d_") && x.get(k) != null) d.put(k.substring(2), String.valueOf(x.get(k)));
        final PendingResult pending = goAsync();
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            String error = null;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(d.get("ru")).openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(8000);
                c.setReadTimeout(10000);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                JSONObject body = new JSONObject().put("data", new JSONObject().put("t", d.get("rt")).put("text", text));
                try (OutputStream o = c.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
                int code = c.getResponseCode();
                java.io.InputStream s = code < 400 ? c.getInputStream() : c.getErrorStream();
                String raw = s == null ? "" : new String(readAll(s), StandardCharsets.UTF_8);
                JSONObject res = raw.isEmpty() ? new JSONObject() : new JSONObject(raw);
                if (code >= 400 || "True".equals(res.optString("error"))) error = res.optString("message", "Could not send. Open the app.");
                c.disconnect();
            } catch (Exception e) { error = "No connection. Open the app to send it."; }
            if (error == null) ChatMessagingService.showChat(app, d, text);
            else { d.put("body", error); ChatMessagingService.showChat(app, d, null); }
            pending.finish();
        }).start();
    }

    private static byte[] readAll(java.io.InputStream s) throws java.io.IOException {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = s.read(buf)) > 0) b.write(buf, 0, n);
        return b.toByteArray();
    }
}
