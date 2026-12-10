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
});

// iPhone: Apple's hex token. Android: Google's token (letters, digits, ":", "_", "-"; case matters, so kept as is).
const cleanToken = (t) => {
    const s = String(t || "");
    if (/^[0-9a-fA-F]{32,200}$/.test(s)) return s.toLowerCase();
    return /^[A-Za-z0-9:_-]{100,255}$/.test(s) ? s : null;
};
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
        const platform = d.platform === "android" ? "android" : "ios";
        const env = d.env === "production" ? "production" : "sandbox";
        await excuteQuery(
            `INSERT INTO push_devices (user_id, token, platform, env) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), platform = VALUES(platform), env = VALUES(env), date_updated = NOW()`,
            [req.userdata.id, token, platform, env]);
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
const pushChatMessage = async ({ conversation, senderId, senderName, preview }) => {
    try {
        if (!anyConfigured() || !conversation || conversation.type === "broadcast") return;
        await ensurePushTable();
        let rows = await excuteQuery(
            `SELECT d.token, d.env, d.user_id, d.platform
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
        if (!rows.length) return;
        const direct = conversation.type === "direct";
        const title = direct ? (senderName || "New message") : (conversation.title || conversation.name || "New message");
        const body = direct ? preview : `${senderName || "Someone"}: ${preview}`;
        await sendAll(rows, { title, body, threadId: `conv-${conversation.id}`, data: { route: `/GBTConnect?c=${conversation.id}` } });
    } catch (e) {
        console.error("pushChatMessage:", e.message);
    }
};

/** Send one message to each phone in `rows` ({ token, env, platform }); tokens Apple or Google no longer know are forgotten. */
const sendAll = async (rows, msg) => {
        await Promise.all(rows.map(async (r) => {
            if (r.platform === "android") {
                const res = await AndroidPush.sendOne(r.token, msg);
                if (AndroidPush.isDeadToken(res)) await excuteQuery("DELETE FROM push_devices WHERE token = ?", [r.token]).catch(() => {});
                else if (!res.ok) console.warn("android push failed:", res.status, res.reason);
                return;
            }
            let res = await ApplePush.sendOne(r.token, r.env, msg);
            if (!res.ok && res.reason === "BadDeviceToken") {
                // Xcode builds use Apple's sandbox, TestFlight / App Store builds production: try the other one once
                const other = r.env === "production" ? "sandbox" : "production";
                res = await ApplePush.sendOne(r.token, other, msg);
                if (res.ok) await excuteQuery("UPDATE push_devices SET env = ? WHERE token = ?", [other, r.token]).catch(() => {});
            }
            if (!res.ok && (res.reason === "BadDeviceToken" || res.reason === "Unregistered" || res.status === 410)) {
                await excuteQuery("DELETE FROM push_devices WHERE token = ?", [r.token]).catch(() => {});
            } else if (!res.ok) console.warn("push failed:", res.status, res.reason);
        }));
};

/**
 * Push any alert (an office notification, an incoming call) to every phone of each person in `userIds`,
 * so it arrives on the phone as well as on the computer. Skips people who turned phone pushes off or are in a
 * quiet time. Never throws.
 */
const pushToUsers = async (userIds, { title, body, route, threadId, senderId = null } = {}) => {
    try {
        const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).map(Number).filter((n) => n > 0))];
        if (!anyConfigured() || !ids.length || !title) return;
        await ensurePushTable();
        let rows = await excuteQuery(
            `SELECT token, env, user_id, platform FROM push_devices WHERE platform IN (${platforms()}) AND user_id IN (${ids.map(() => "?").join(",")})`, ids).catch(() => []);
        if (!rows?.length) return;
        const quiet = await require("./NotifyQuiet").quietUserIds(rows.map((r) => r.user_id), senderId).catch(() => new Set());
        rows = rows.filter((r) => !quiet.has(Number(r.user_id)));
        if (!rows.length) return;
        await sendAll(rows, { title, body: body || "", channel: "alerts", ...(threadId ? { threadId } : {}), data: route ? { route: String(route).slice(0, 255) } : {} });
    } catch (e) {
        console.error("pushToUsers:", e.message);
    }
};

module.exports = { ensurePushTable, SavePushToken, RemovePushToken, pushChatMessage, pushToUsers };
