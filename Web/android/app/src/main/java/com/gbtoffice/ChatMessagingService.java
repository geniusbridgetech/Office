package com.gbtoffice;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/**
 * Chat notifications, made by the app itself (the server sends only data for these, "gbt" = "chat"), so they work the
 * same when the app is closed: the message, the picture, the GBT sound, and a Reply box that sends without opening the app.
 * Everything else goes on to Capacitor's push plugin as before.
 */
public class ChatMessagingService extends MessagingService {
    // "gbt_chat" was made with the lock screen hiding the message ("Contents hidden"). Android never changes a channel
    // once it is made, so the messages now go to a new channel that shows them, and the old one is removed.
    static final String CHANNEL = "gbt_chat_open";
    static final String OLD_CHANNEL = "gbt_chat";
    static final String KEY_REPLY = "reply_text";

    @Override
    public void onMessageReceived(@NonNull RemoteMessage msg) {
        super.onMessageReceived(msg); // the app (when open) still hears about it
        Map<String, String> d = msg.getData();
        // a call: ring like a phone call, unless the app is on screen (it rings itself then)
        if ("call".equals(d.get("gbt"))) { if (!MainActivity.visible) CallAlert.show(this, d); return; }
        if ("call_end".equals(d.get("gbt"))) { CallAlert.stop(this, d.get("call_id")); return; }
        if (!"chat".equals(d.get("gbt"))) return;
        if (MainActivity.visible) return; // the app is open: it shows its own pop-up and plays its own sound
        showChat(this, d, null);
    }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(OLD_CHANNEL) != null) nm.deleteNotificationChannel(OLD_CHANNEL);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Chat messages", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("New chat messages");
        ch.enableVibration(true);
        ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC); // the message shows on the lock screen too
        Uri sound = Uri.parse("android.resource://" + ctx.getPackageName() + "/" + R.raw.gbt_chime);
        ch.setSound(sound, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        nm.createNotificationChannel(ch);
    }

    static int idFor(String tag) { return tag == null ? 4242 : (tag.hashCode() & 0x7fffffff); }

    static Bitmap download(String url) {
        if (url == null || url.isEmpty()) return null;
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(6000);
            c.setReadTimeout(8000);
            try (InputStream in = c.getInputStream()) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inPreferredConfig = Bitmap.Config.RGB_565;
                return BitmapFactory.decodeStream(in, null, o);
            } finally { c.disconnect(); }
        } catch (Exception e) { return null; }
    }

    /**
     * Shows (or adds to) the notification of one chat. `mine` is a reply this phone just sent: it is added to the
     * conversation as "You" and the notification stays quiet.
     */
    static void showChat(Context ctx, Map<String, String> d, String mine) {
        ensureChannel(ctx);
        String tag = d.get("tag");
        int id = idFor(tag);
        String title = d.get("title") == null ? "GBT Office" : d.get("title");
        String body = d.get("body") == null ? "New message" : d.get("body");
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);

        // tap: open the app in this chat (Capacitor's push plugin passes these extras to the app)
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra("google.message_id", "gbt-" + System.currentTimeMillis());
        if (d.get("route") != null) open.putExtra("route", d.get("route"));
        PendingIntent tap = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        // the conversation so far in this notification (keeps earlier messages), then this one
        Person me = new Person.Builder().setName("You").build();
        NotificationCompat.MessagingStyle style = null;
        for (android.service.notification.StatusBarNotification s : ((NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE)).getActiveNotifications()) {
            if (s.getId() == id) { style = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(s.getNotification()); break; }
        }
        if (style == null) style = new NotificationCompat.MessagingStyle(me);
        boolean group = "1".equals(d.get("grp")); // a group: the body is "Name: text"
        style.setConversationTitle(null);
        long now = System.currentTimeMillis();
        if (mine != null) style.addMessage(mine, now, (Person) null);
        else {
            String who = title, text = body;
            int cut = body.indexOf(": ");
            if (group && cut > 0 && cut < 60) { who = body.substring(0, cut); text = body.substring(cut + 2); style.setConversationTitle(title); style.setGroupConversation(true); }
            Person sender = new Person.Builder().setName(who).build();
            NotificationCompat.MessagingStyle.Message m = new NotificationCompat.MessagingStyle.Message(text, now, sender);
            Bitmap pic = download(d.get("img"));
            Uri uri = pic == null ? null : ImageCache.save(ctx, pic, id);
            if (uri != null) {
                // the picture in the conversation (Android shows it in the expanded notification); a picture hides its
                // message's text, so a caption goes just before it
                int dot = text.indexOf(" · ");
                if (dot > 0) style.addMessage(new NotificationCompat.MessagingStyle.Message(text.substring(dot + 3), now, sender));
                m.setData("image/jpeg", uri);
            }
            style.addMessage(m);
        }

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_gbt)
                .setColor(0xFF6D28D9)
                .setStyle(style)
                .setContentTitle(title)
                .setContentText(mine != null ? "You: " + mine : body)
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setOnlyAlertOnce(mine != null);

        // Reply, typed in the notification (sent by ReplyReceiver; the server checks the signed link)
        if (d.get("rt") != null && d.get("ru") != null) {
            Intent ri = new Intent(ctx, ReplyReceiver.class);
            for (Map.Entry<String, String> e : d.entrySet()) ri.putExtra("d_" + e.getKey(), e.getValue());
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent rp = PendingIntent.getBroadcast(ctx, id, ri, flags);
            RemoteInput input = new RemoteInput.Builder(KEY_REPLY).setLabel("Reply").build();
            b.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_stat_gbt, "Reply", rp)
                    .addRemoteInput(input).setAllowGeneratedReplies(true)
                    .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setShowsUserInterface(false).build());
        }
        try { nm.notify(id, b.build()); } catch (SecurityException e) { /* notifications not allowed */ }
    }
}
