package com.gbtoffice;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import java.util.Map;

/**
 * An incoming GBT Office call while the app is closed or in the background: rings like a phone call (the phone's
 * ringtone, full screen on a locked phone) with Answer and Decline. The server sends "call" to ring and
 * "call_end" when it was answered somewhere else or ended, so the ringing stops.
 */
final class CallAlert {
    static final String CHANNEL = "gbt_calls";
    static final int RING_MS = 45000;

    static int idFor(String callId) { return ("call-" + callId).hashCode() & 0x7fffffff; }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Calls", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Incoming voice and video calls");
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0, 800, 600, 800, 600});
        ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        Uri ring = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        ch.setSound(ring, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        nm.createNotificationChannel(ch);
    }

    /** Opens the app into the call (Capacitor's push plugin hands these extras to the page). */
    private static PendingIntent openApp(Context ctx, Map<String, String> d, boolean answer, int req) {
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra("google.message_id", "gbt-call-" + System.currentTimeMillis() + (answer ? "-a" : ""));
        open.putExtra("gbt_call", "1");
        for (String k : new String[]{"route", "call_id", "kind"}) if (d.get(k) != null) open.putExtra(k, d.get(k));
        if (d.get("caller") != null) open.putExtra("from", d.get("caller"));
        if (answer) open.putExtra("answer", "1");
        return PendingIntent.getActivity(ctx, req, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void show(Context ctx, Map<String, String> d) {
        String callId = d.get("call_id");
        if (callId == null) return;
        ensureChannel(ctx);
        int id = idFor(callId);
        boolean video = "video".equals(d.get("kind"));
        // "caller", not "from": Google refuses a push whose data has a "from" key
        String from = d.get("caller") == null || d.get("caller").isEmpty() ? "Someone" : d.get("caller");
        String group = d.get("grp") == null ? "" : d.get("grp");
        String text = (video ? "Incoming video call" : "Incoming voice call") + (group.isEmpty() ? "" : " · " + group);

        PendingIntent full = openApp(ctx, d, false, id);
        PendingIntent answer = openApp(ctx, d, true, id + 1);
        Intent di = new Intent(ctx, CallDeclineReceiver.class);
        for (Map.Entry<String, String> e : d.entrySet()) di.putExtra("d_" + e.getKey(), e.getValue());
        PendingIntent decline = PendingIntent.getBroadcast(ctx, id + 2, di, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Person caller = new Person.Builder().setName(from).setImportant(true).build();
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_gbt)
                .setColor(0xFF6D28D9)
                .setContentTitle(from)
                .setContentText(text)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(true)
                .setTimeoutAfter(RING_MS)
                .setContentIntent(full)
                .setFullScreenIntent(full, true)
                .setStyle(NotificationCompat.CallStyle.forIncomingCall(caller, decline, answer).setIsVideo(video));
        android.app.Notification n = b.build();
        n.flags |= android.app.Notification.FLAG_INSISTENT; // keeps ringing until answered, declined or timed out
        try { NotificationManagerCompat.from(ctx).notify(id, n); } catch (SecurityException e) { /* notifications turned off */ }
    }

    static void stop(Context ctx, String callId) {
        if (callId != null) NotificationManagerCompat.from(ctx).cancel(idFor(callId));
    }
}
