/**
 * Notifications: every alert a person gets is kept, so it shows in the bell (top bar) even if they were away.
 *
 *   notify(userIds, { title, message, link, kind, sender, type })
 *     saves one row per person and sends the live "office_notification" (pop sound + popup in the app).
 *   notifyEveryone({ ... }, exceptUserId) — all active people (announcements).
 *
 * Table (per workspace): user_notifications
 */
const { excuteQuery } = require("../Database/db");
const once = require("./once");

const ensureTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS user_notifications (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            title VARCHAR(255) NOT NULL,
            message VARCHAR(1000) NULL,
            link VARCHAR(255) NULL,
            kind VARCHAR(40) NULL,
            type VARCHAR(20) NULL,
            sender VARCHAR(255) NULL,
            read_at DATETIME NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_user (user_id, read_at),
            KEY idx_user_time (user_id, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const clip = (v, n) => (v == null ? null : String(v).slice(0, n));

/** Save and send a notification to each person in `userIds`. Never throws. */
async function notify(userIds, n = {}) {
    const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).map((x) => parseInt(x, 10)).filter((x) => x > 0))];
    if (!ids.length || !n.title) return;
    try {
        await ensureTable();
        const row = [clip(n.title, 255), clip(n.message, 1000), clip(n.link, 255), clip(n.kind, 40), clip(n.type || "info", 20), clip(n.sender, 255)];
        for (const id of ids) {
            const r = await excuteQuery(
                "INSERT INTO user_notifications (user_id, title, message, link, kind, type, sender) VALUES (?, ?, ?, ?, ?, ?, ?)", [id, ...row]);
            if (global.io) {
                global.io.to(`user_id_${id}`).emit("office_notification", {
                    id: r.insertId, title: row[0], message: row[1], link: row[2], kind: row[3], type: row[4], sender: row[5],
                    targetUserId: id, created_at: new Date().toISOString(),
                });
            }
        }
    } catch (e) {
        console.error("notify:", e.message);
    }
}

/** Everyone active in the workspace (announcements), except the sender. */
async function notifyEveryone(n, exceptUserId = 0) {
    try {
        const rows = await excuteQuery("SELECT id FROM user WHERE status = 1 AND type IN (1, 2, 3, 4) AND id <> ?", [parseInt(exceptUserId, 10) || 0]);
        await notify((rows || []).map((r) => r.id), n);
    } catch (e) {
        console.error("notifyEveryone:", e.message);
    }
}

// ---------- routes: the bell ----------
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const body = (req) => req.body?.data || req.body || {};

/** POST /getMyNotifications { limit } → { items, unread } (newest first, last 60 days). */
const GetMyNotifications = async (req, reply) => {
    try {
        await ensureTable();
        const limit = Math.min(200, Math.max(1, parseInt(body(req).limit, 10) || 50));
        const rows = await excuteQuery(
            `SELECT id, title, message, link, kind, type, sender, read_at IS NOT NULL AS is_read,
                    DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s') AS created_at
             FROM user_notifications WHERE user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 60 DAY)
             ORDER BY id DESC LIMIT ${limit}`, [req.userdata.id]);
        const [u] = await excuteQuery("SELECT COUNT(*) AS n FROM user_notifications WHERE user_id = ? AND read_at IS NULL AND created_at > DATE_SUB(NOW(), INTERVAL 60 DAY)", [req.userdata.id]);
        // the server's clock → a moment the app shows in the company time zone
        const items = rows.map((r) => ({ ...r, is_read: !!r.is_read, created_at: r.created_at ? new Date(r.created_at).toISOString() : null }));
        return ok(reply, { items, unread: Number(u?.n) || 0 });
    } catch (e) {
        console.error("GetMyNotifications:", e.message);
        return ok(reply, { items: [], unread: 0 });
    }
};

/** POST /markNotificationsRead { ids?: number[] } — no ids: all of mine. */
const MarkNotificationsRead = async (req, reply) => {
    try {
        await ensureTable();
        const ids = (body(req).ids || []).map((x) => parseInt(x, 10)).filter((x) => x > 0).slice(0, 500);
        if (ids.length) await excuteQuery(`UPDATE user_notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL AND id IN (${ids.map(() => "?").join(",")})`, [req.userdata.id, ...ids]);
        else await excuteQuery("UPDATE user_notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL", [req.userdata.id]);
        if (global.io) global.io.to(`user_id_${req.userdata.id}`).emit("notifications_read", { ids });
        return ok(reply, null);
    } catch (e) {
        console.error("MarkNotificationsRead:", e.message);
        return ok(reply, null);
    }
};

/** POST /clearNotifications — remove all of mine. */
const ClearNotifications = async (req, reply) => {
    try {
        await ensureTable();
        await excuteQuery("DELETE FROM user_notifications WHERE user_id = ?", [req.userdata.id]);
        if (global.io) global.io.to(`user_id_${req.userdata.id}`).emit("notifications_read", { cleared: true });
        return ok(reply, null, "Cleared");
    } catch (e) {
        console.error("ClearNotifications:", e.message);
        return ok(reply, null);
    }
};

module.exports = { notify, notifyEveryone, GetMyNotifications, MarkNotificationsRead, ClearNotifications };
