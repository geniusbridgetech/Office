const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const ApplePush = require("../../../Utils/ApplePush");
const AndroidPush = require("../../../Utils/AndroidPush");

/**
 * Phone push notifications: the phone app registers its device token after sign-in, and new chat messages
 * are pushed to the other people's phones (so they arrive even when the app is closed).
 */
const ensurePushTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS push_devices (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            token VARCHAR(255) NOT NULL,
            platform VARCHAR(20) NOT NULL DEFAULT 'ios',
            env VARCHAR(20) NOT NULL DEFAULT 'sandbox',
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_push_token (token),
            INDEX idx_push_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // what the app on this phone can do with a chat notification ("chat2": shows it itself, with the picture and Reply)
    const c = await excuteQuery("SHOW COLUMNS FROM push_devices LIKE 'caps'").catch(() => []);
    if (!c.length) await excuteQuery("ALTER TABLE push_devices ADD COLUMN caps VARCHAR(60) NULL").catch(() => {});
});

// iPhone: Apple's hex token. Android: Google's token (letters, digits, ":", "_", "-"; case matters, so kept as is).
const cleanToken = (t) => {
    const s = String(t || "");
    if (/^[0-9a-fA-F]{32,200}$/.test(s)) return s.toLowerCase();
    return /^[A-Za-z0-9:_-]{100,255}$/.test(s) ? s : null;
};
// said once when the server starts: without this a missing key means no iPhone gets anything and nothing says why
if (!ApplePush.isConfigured()) console.warn(`iPhone notifications are OFF: ${ApplePush.problem()}`);
const anyConfigured = () => ApplePush.isConfigured() || AndroidPush.isConfigured();
// only the kinds of phone the server can reach
const platforms = () => [ApplePush.isConfigured() && "'ios'", AndroidPush.isConfigured() && "'android'"].filter(Boolean).join(",");

/** POST /savePushToken { token, platform, env } — this phone now belongs to the signed-in person. */
const SavePushToken = async (req, reply) => {
    try {
        await ensurePushTable();
        const d = req.body?.data || req.body || {};
        const token = cleanToken(d.token);
        if (!token) return reply.send({ error: "True", message: "Bad device token" });
        // "voip": the iPhone app's PushKit token, for calls that ring full screen (CallKit)
        const platform = d.platform === "android" ? "android" : d.platform === "voip" ? "voip" : "ios";
        // The app does not know which Apple server it belongs to: a new phone starts as an App Store one, and a phone
        // already known keeps what sending to it found out (sendAll)
        const env = ["production", "sandbox"].includes(d.env) ? d.env : null;
        const caps = String(d.caps || "").replace(/[^a-z0-9,]/g, "").slice(0, 60) || null;
        await excuteQuery(
            `INSERT INTO push_devices (user_id, token, platform, env, caps) VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), platform = VALUES(platform), env = COALESCE(?, env), caps = VALUES(caps), date_updated = NOW()`,
            [req.userdata.id, token, platform, env || "production", caps, env]);
        return reply.send({ error: "False", data: { push: platform === "android" ? AndroidPush.isConfigured() : ApplePush.isConfigured() } });
    } catch (e) {
        console.error("SavePushToken:", e);
        return reply.code(500).send({ error: "True", message: "Could not save" });
    }
};

/** POST /removePushToken { token } — on sign-out, this phone stops getting the person's notifications. */
const RemovePushToken = async (req, reply) => {
    try {
        await ensurePushTable();
        const token = cleanToken((req.body?.data || req.body || {}).token);
        if (token) await excuteQuery("DELETE FROM push_devices WHERE token = ? AND user_id = ?", [token, req.userdata.id]);
        return reply.send({ error: "False" });
    } catch (e) {
        console.error("RemovePushToken:", e);
        return reply.code(500).send({ error: "True", message: "Could not remove" });
    }
};

/**
 * Push a new chat message to everyone in the chat except the sender — skipping people who muted it, and
 * recruiters / Sales / HR / Managers whose Admin has not turned on Chat in the phone app.
 */
const pushChatMessage = async ({ conversation, senderId, senderName, preview, messageId }) => {
    try {
        if (!anyConfigured() || !conversation || conversation.type === "broadcast") return;
        await ensurePushTable();
        let rows = await excuteQuery(
            `SELECT d.token, d.env, d.user_id, d.platform, d.caps
               FROM chat_participants p
               JOIN user u ON u.id = p.user_id
               JOIN push_devices d ON d.user_id = p.user_id AND d.platform IN (${platforms()})
              WHERE p.conversation_id = ? AND p.user_id <> ? AND COALESCE(p.is_muted, 0) = 0
                AND (u.type NOT IN (2, 3, 4) OR COALESCE(u.phone_chat, 0) = 1)`,
            [conversation.id, senderId]).catch(() => []);
        if (!rows?.length) return;
        // Phone pushes off, paused, or outside working hours (profile menu / Preferences): no push, unless the sender is their VIP
        const quiet = await require("./NotifyQuiet").quietUserIds(rows.map((r) => r.user_id), senderId).catch(() => new Set());
        rows = rows.filter((r) => !quiet.has(Number(r.user_id)));
        // nobody is alerted about a message from someone they blocked
        const blockers = await require("../Chat/Safety").whoBlocked(rows.map((r) => r.user_id), senderId).catch(() => new Set());
        rows = rows.filter((r) => !blockers.has(Number(r.user_id)));
        if (!rows.length) return;
        const direct = conversation.type === "direct";
        const title = direct ? (senderName || "New message") : (conversation.title || conversation.name || "New message");
        // the message itself (an encrypted one is opened on the server for this) and its picture
        const PushChat = require("../Chat/PushChat");
        const content = messageId ? await PushChat.contentFor(conversation.id, messageId, preview).catch(() => ({ body: preview, image: "" })) : { body: preview, image: "" };
        const body = direct ? content.body : `${senderName || "Someone"}: ${content.body}`;
        // each phone gets its own Reply link (it sends as that person)
        await Promise.all(rows.map((r) => sendAll([r], {
            title, body, image: content.image, threadId: `conv-${conversation.id}`, chat: true, caps: r.caps || "",
            data: { route: `/GBTConnect?c=${conversation.id}`, rt: PushChat.replyToken(r.user_id, conversation.id), ru: PushChat.replyUrl(), cid: String(conversation.id), grp: direct ? "0" : "1" },
        })));
    } catch (e) {
        console.error("pushChatMessage:", e.message);
    }
};

/** Send one message to each phone in `rows` ({ token, env, platform }); tokens Apple or Google no longer know are forgotten. */
const sendAll = async (rows, base) => {
        await Promise.all(rows.map(async (r) => {
            let msg = base;
            if (r.platform === "android") {
                const res = await AndroidPush.sendOne(r.token, msg);
                if (AndroidPush.isDeadToken(res)) await excuteQuery("DELETE FROM push_devices WHERE token = ?", [r.token]).catch(() => {});
                else if (!res.ok) console.warn("android push failed:", res.status, res.reason);
                return;
            }
            if (r.platform === "voip") msg = { ...msg, voip: true };
            let res = await ApplePush.sendOne(r.token, r.env, msg);
            if (!res.ok && ["BadDeviceToken", "BadEnvironmentKeyInToken"].includes(res.reason)) {
                // Xcode builds use Apple's sandbox, TestFlight / App Store builds production (and a key can be made for
                // only one of them): try the other one once
                const other = r.env === "production" ? "sandbox" : "production";
                res = await ApplePush.sendOne(r.token, other, msg);
                if (res.ok) await excuteQuery("UPDATE push_devices SET env = ? WHERE token = ?", [other, r.token]).catch(() => {});
            }
            if (!res.ok && (res.reason === "BadDeviceToken" || res.reason === "Unregistered" || res.status === 410)) {
                await excuteQuery("DELETE FROM push_devices WHERE token = ?", [r.token]).catch(() => {});
            } else if (!res.ok) console.warn("iPhone push failed:", res.status, res.reason, "(check with: node tools/check-apple-push.js)");
        }));
};

/**
 * Push any alert (an office notification, an incoming call) to every phone of each person in `userIds`,
 * so it arrives on the phone as well as on the computer. Skips people who turned phone pushes off or are in a
 * quiet time. Never throws.
 */
const pushToUsers = async (userIds, { title, body, route, threadId, senderId = null, call = null } = {}) => {
    try {
        const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).map(Number).filter((n) => n > 0))];
        if (!anyConfigured() || !ids.length || !title) return;
        await ensurePushTable();
        let rows = await excuteQuery(
            `SELECT token, env, user_id, platform, caps FROM push_devices WHERE platform IN (${platforms()}${call && ApplePush.isConfigured() ? ",'voip'" : ""}) AND user_id IN (${ids.map(() => "?").join(",")})`, ids).catch(() => []);
        if (!rows?.length) return;
        // A call rings only like a phone call, never as a plain "Incoming call" notification (like WhatsApp):
        // the iPhone's own call screen (VoIP push, CallKit) and Android's full-screen ringing call.
        // A phone that is off or out of signal is not rung later: the "Missed call" chat message reaches it instead.
        if (call) rows = rows.filter((r) => r.platform === "voip" || (r.platform === "android" && String(r.caps || "").split(",").includes("call")));
        const quiet = await require("./NotifyQuiet").quietUserIds(rows.map((r) => r.user_id), senderId).catch(() => new Set());
        rows = rows.filter((r) => !quiet.has(Number(r.user_id)));
        if (!rows.length) return;
        const data = route ? { route: String(route).slice(0, 255) } : {};
        if (!call) return await sendAll(rows, { title, body: body || "", channel: "alerts", ...(threadId ? { threadId } : {}), data });
        // An incoming call: the phone rings like a phone call (Answer / Decline), even when the app is closed.
        // Each phone gets its own Decline link (it declines as that person).
        const PushChat = require("../Chat/PushChat");
        await Promise.all(rows.map((r) => sendAll([r], {
            title, body: body || "", channel: "alerts", threadId, call: true, caps: r.caps || "",
            data: { ...data, call_id: String(call.id), kind: call.kind === "video" ? "video" : "audio", from: String(call.from || "").slice(0, 80), grp: String(call.group || "").slice(0, 80),
                dt: PushChat.callToken(r.user_id, call.id), du: PushChat.callDeclineUrl() },
        })));
    } catch (e) {
        console.error("pushToUsers:", e.message);
    }
};

/**
 * The call was answered or ended: Android phones ringing for it stop. iPhones get no push for this: Apple stops
 * delivering call pushes to an app that gets one without a new incoming call. A ringing iPhone asks /pushCallStatus instead.
 */
const stopCallRinging = async (userIds, callId) => {
    try {
        const ids = [...new Set(userIds.map(Number).filter((n) => n > 0))];
        if (!ids.length || (!AndroidPush.isConfigured() && !ApplePush.isConfigured())) return;
        await ensurePushTable();
        const rows = await excuteQuery(`SELECT token, env, user_id, platform, caps FROM push_devices
            WHERE platform = 'android' AND FIND_IN_SET('call', COALESCE(caps, '')) AND user_id IN (${ids.map(() => "?").join(",")})`, ids).catch(() => []);
        await Promise.all((rows || []).map((r) => (r.platform === "voip"
            ? (ApplePush.isConfigured() ? sendAll([r], { data: { gbt: "call_end", call_id: String(callId) } }) : null)
            : (AndroidPush.isConfigured() ? AndroidPush.sendOne(r.token, { callEnd: true, data: { call_id: String(callId) } }) : null))?.catch?.(() => {})));
    } catch (e) { console.error("stopCallRinging:", e.message); }
};

module.exports = { ensurePushTable, SavePushToken, RemovePushToken, pushChatMessage, pushToUsers, stopCallRinging };
