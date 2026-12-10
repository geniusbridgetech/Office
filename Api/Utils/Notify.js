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
        // the same alert on their phones too (the computer got it live above)
        require("../Route/Api/User/PushTokens").pushToUsers(ids, { title: row[0], body: row[1] || "", route: row[2] || undefined }).catch(() => { });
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

/**
 * POST /getStaffNotifications — Admin only. Reads, never changes (nothing is marked as read).
 *   {}                  → { people: [{ id, name, username, role, total, unread, last_at }] } (HR, Managers, Sales, Recruiters, Admins)
 *   { user_id, limit }  → { person, items, unread } that person's alerts, newest first (last 60 days)
 */
const GetStaffNotifications = async (req, reply) => {
    try {
        if (Number(req.userdata?.type) !== 1) return reply.send({ error: "True", status: 0, message: "Only an Admin can see other people's notifications" });
        await ensureTable();
        const roleOf = (u) => (Number(u.type) === 1 ? "Admin" : Number(u.type) === 2 ? "HR" : Number(u.type) === 3 ? "Manager"
            : String(u.team || "").toUpperCase() === "SALES" ? "Sales" : ({ IT: "IT", SUPPORT: "Support", SOCIAL: "Social Media", BGC: "BGC" })[String(u.team || "").toUpperCase()] || "Recruiter");
        const userId = parseInt(body(req).user_id, 10) || 0;
        if (!userId) {
            const rows = await excuteQuery(
                `SELECT u.id, u.name, u.username, u.type, u.team, COUNT(n.id) AS total, COALESCE(SUM(n.id IS NOT NULL AND n.read_at IS NULL), 0) AS unread,
                        DATE_FORMAT(MAX(n.created_at), '%Y-%m-%dT%H:%i:%s') AS last_at
                 FROM user u LEFT JOIN user_notifications n ON n.user_id = u.id AND n.created_at > DATE_SUB(NOW(), INTERVAL 60 DAY)
                 WHERE u.status = 1 AND u.type IN (1, 2, 3, 4) GROUP BY u.id, u.name, u.username, u.type, u.team ORDER BY u.name`);
            return ok(reply, { people: (rows || []).map((u) => ({ id: u.id, name: u.name || u.username, username: u.username, role: roleOf(u),
                total: Number(u.total) || 0, unread: Number(u.unread) || 0, last_at: u.last_at ? new Date(u.last_at).toISOString() : null })) });
        }
        const [u] = await excuteQuery("SELECT id, name, username, type, team FROM user WHERE id = ? AND type IN (1, 2, 3, 4) LIMIT 1", [userId]);
        if (!u) return reply.send({ error: "True", status: 0, message: "Person not found" });
        const limit = Math.min(300, Math.max(1, parseInt(body(req).limit, 10) || 100));
        const rows = await excuteQuery(
            `SELECT id, title, message, link, kind, type, sender, read_at IS NOT NULL AS is_read,
                    DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s') AS created_at
             FROM user_notifications WHERE user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 60 DAY)
             ORDER BY id DESC LIMIT ${limit}`, [userId]);
        const items = (rows || []).map((r) => ({ ...r, is_read: !!r.is_read, created_at: r.created_at ? new Date(r.created_at).toISOString() : null }));
        return ok(reply, { person: { id: u.id, name: u.name || u.username, role: roleOf(u) }, items, unread: items.filter((x) => !x.is_read).length });
    } catch (e) {
        console.error("GetStaffNotifications:", e.message);
        return reply.send({ error: "True", status: 0, message: "Could not load the notifications" });
    }
};

module.exports = { notify, notifyEveryone, GetMyNotifications, MarkNotificationsRead, ClearNotifications, GetStaffNotifications };
