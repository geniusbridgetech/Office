package com.gbtoffice;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Decline pressed in a call notification: stop ringing and tell the server (a signed link for this call). */
public class CallDeclineReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        Bundle x = intent.getExtras();
        if (x == null) return;
        final String callId = x.getString("d_call_id"), dt = x.getString("d_dt"), du = x.getString("d_du");
        CallAlert.stop(ctx, callId);
        if (dt == null || du == null) return;
        final PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(du).openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(8000);
                c.setReadTimeout(10000);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                byte[] body = new JSONObject().put("data", new JSONObject().put("t", dt)).toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream o = c.getOutputStream()) { o.write(body); }
                c.getResponseCode();
                c.disconnect();
            } catch (Exception e) { /* the caller's ringing stops by itself after 45 seconds */ }
            pending.finish();
        }).start();
    }
}
