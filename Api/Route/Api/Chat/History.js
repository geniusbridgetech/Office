const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const tenant = require("../../../Database/tenant");

/**
 * Chat history: how far back people can see chat messages. Admin sets it in Preferences → Chat history.
 * Everyone sees the last `days` days (10 by default); the people Admin picks see the last `long_days` (90).
 * The Admin and Sub Admins always see everything. The server applies it, so older messages never reach the app.
 * Your own chat (notes to yourself) is never limited: Chat.js skips it.
 *
 *   chat_history_settings  k/v: on, days, long_days
 *   chat_history_long      the people who see long_days
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const isAdmin = (u) => Number(u?.type) === 1;
const DEFAULTS = { on: true, days: 10, long_days: 90 };
const wsKey = () => String(parseInt(tenant.current()?.id, 10) || 1);

const ensure = once(async () => {
    await excuteQuery(`CREATE TABLE IF NOT EXISTS chat_history_settings (
        k VARCHAR(40) NOT NULL PRIMARY KEY, v VARCHAR(40) NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // a message marked "Keep permanently": the history limit never hides it and nobody can delete it
    const col = await excuteQuery("SHOW COLUMNS FROM chat_messages LIKE 'is_permanent'").catch(() => []);
    if (!col?.length) await excuteQuery("ALTER TABLE chat_messages ADD COLUMN is_permanent TINYINT(1) NOT NULL DEFAULT 0").catch(() => { });
    await excuteQuery(`CREATE TABLE IF NOT EXISTS chat_history_long (
        user_id INT NOT NULL PRIMARY KEY, added_by INT NULL, date_created DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const clampDays = (n, d) => Math.min(Math.max(parseInt(n, 10) || d, 1), 3650);

// kept for 30 seconds per workspace: every page of messages asks
const cache = new Map();
const readAll = async () => {
    const c = cache.get(wsKey());
    if (c && Date.now() - c.at < 30 * 1000) return c.v;
    await ensure();
    const rows = await excuteQuery("SELECT k, v FROM chat_history_settings").catch(() => []);
    const kv = Object.fromEntries((rows || []).map((r) => [r.k, r.v]));
    const users = ((await excuteQuery("SELECT user_id FROM chat_history_long").catch(() => [])) || []).map((r) => Number(r.user_id));
    const v = {
        on: kv.on == null ? DEFAULTS.on : kv.on === "1",
        days: clampDays(kv.days, DEFAULTS.days),
        long_days: clampDays(kv.long_days, DEFAULTS.long_days),
        users,
    };
    cache.set(wsKey(), { at: Date.now(), v });
    return v;
};

/** How many days back this person may see, or null for everything. */
const daysFor = async (user) => {
    if (!user?.id || isAdmin(user)) return null;
    const s = await readAll().catch(() => null);
    if (!s || !s.on) return null;
    return s.users.includes(Number(user.id)) ? s.long_days : s.days;
};

/** SQL piece and value to keep messages inside this person's window: ` AND m.date_created >= …`. */
const sqlFor = async (user, col = "m.date_created") => {
    const days = await daysFor(user);
    const keep = col.replace(/date_created$/, "is_permanent"); // permanent messages always show
    return days ? { sql: ` AND (${col} >= DATE_SUB(NOW(), INTERVAL ? DAY) OR ${keep} = 1)`, params: [days], days } : { sql: "", params: [], days: null };
};

const GetChatHistory = async (req, reply) => {
    try {
        const me = req.userdata;
        const s = await readAll();
        const mine = await daysFor(me);
        if (!isAdmin(me)) return ok(reply, { on: s.on, my_days: mine });
        const people = await excuteQuery(
            "SELECT id, name, username, type, team FROM user WHERE type IN (2, 3, 4) AND (status IS NULL OR status <> 0) ORDER BY name").catch(() => []);
        return ok(reply, { ...s, my_days: mine, people });
    } catch (e) {
        console.error("[ChatHistory] get", e.message);
        return fail(reply, "Could not load chat history settings");
    }
};

const SaveChatHistory = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!isAdmin(me)) return fail(reply, "Only Admin and Sub Admins can change this", 403);
        await ensure();
        const d = body(req);
        const set = (k, v) => excuteQuery("INSERT INTO chat_history_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, String(v)]);
        if (d.on != null) await set("on", d.on ? "1" : "0");
        if (d.days != null) await set("days", clampDays(d.days, DEFAULTS.days));
        if (d.long_days != null) await set("long_days", clampDays(d.long_days, DEFAULTS.long_days));
        if (Array.isArray(d.users)) {
            const ids = [...new Set(d.users.map((x) => parseInt(x, 10)).filter((x) => x > 0))].slice(0, 5000);
            await excuteQuery("DELETE FROM chat_history_long");
            for (const id of ids) await excuteQuery("INSERT IGNORE INTO chat_history_long (user_id, added_by) VALUES (?, ?)", [id, me.id]);
        }
        cache.delete(wsKey());
        return GetChatHistory(req, reply);
    } catch (e) {
        console.error("[ChatHistory] save", e.message);
        return fail(reply, "Could not save");
    }
};

module.exports = { GetChatHistory, SaveChatHistory, daysFor, sqlFor, ensure };
