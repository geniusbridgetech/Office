const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

/**
 * Quiet times for phone pushes, set in the web app's profile menu and Preferences:
 * "Pause notifications for…" (until a time) and working hours (days + from/to in the person's time zone).
 * Outside working hours, or while paused, new chat messages are not pushed to that person's phone.
 */
const ensureQuietTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS notify_quiet (
            user_id INT NOT NULL PRIMARY KEY,
            pause_until DATETIME NULL,
            hours_on TINYINT(1) NOT NULL DEFAULT 0,
            days VARCHAR(20) NOT NULL DEFAULT '1,2,3,4,5',
            from_min SMALLINT NOT NULL DEFAULT 540,
            to_min SMALLINT NOT NULL DEFAULT 1080,
            tz VARCHAR(64) NOT NULL DEFAULT 'UTC',
            push_off TINYINT(1) NOT NULL DEFAULT 0,
            vip_ids VARCHAR(1000) NOT NULL DEFAULT '',
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // tables made before phone pushes could be turned off / VIPs existed
    for (const col of ["push_off TINYINT(1) NOT NULL DEFAULT 0", "vip_ids VARCHAR(1000) NOT NULL DEFAULT ''"]) {
        await excuteQuery(`ALTER TABLE notify_quiet ADD COLUMN ${col}`).catch(() => { /* already there */ });
    }
});

const validTz = (tz) => {
    try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; }
};
const minute = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 && n <= 1440 ? n : d; };

/**
 * POST /setNotifyQuiet { pause_until (ms or null), hours: { on, days: [0-6], from: min, to: min, tz },
 *   push_off (no phone pushes at all), vip_ids (people whose messages are pushed even in a quiet time) }
 */
const SetNotifyQuiet = async (req, reply) => {
    try {
        await ensureQuietTable();
        const d = req.body?.data || req.body || {};
        const until = Number(d.pause_until);
        const pause = Number.isFinite(until) && until > Date.now() && until < Date.now() + 366 * 86400000 ? new Date(until) : null;
        const h = d.hours || {};
        const days = (Array.isArray(h.days) ? h.days : []).map((x) => parseInt(x, 10)).filter((x) => x >= 0 && x <= 6);
        const tz = validTz(String(h.tz || "")) ? String(h.tz).slice(0, 64) : "UTC";
        const vips = [...new Set((Array.isArray(d.vip_ids) ? d.vip_ids : []).map((x) => parseInt(x, 10)).filter((x) => x > 0))].slice(0, 100).join(",");
        await excuteQuery(
            `INSERT INTO notify_quiet (user_id, pause_until, hours_on, days, from_min, to_min, tz, push_off, vip_ids) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE pause_until = VALUES(pause_until), hours_on = VALUES(hours_on), days = VALUES(days),
               from_min = VALUES(from_min), to_min = VALUES(to_min), tz = VALUES(tz), push_off = VALUES(push_off), vip_ids = VALUES(vip_ids)`,
            [req.userdata.id, pause, h.on ? 1 : 0, [...new Set(days)].join(","), minute(h.from, 540), minute(h.to, 1080), tz, d.push_off ? 1 : 0, vips]);
        return reply.send({ error: "False" });
    } catch (e) {
        console.error("SetNotifyQuiet:", e);
        return reply.code(500).send({ error: "True", message: "Could not save" });
    }
};

/** Is this row's person in a quiet time right now? */
const isQuiet = (r, now = new Date()) => {
    if (r.pause_until && new Date(r.pause_until) > now) return true;
    if (!Number(r.hours_on)) return false;
    let wd = now.getUTCDay(), mins = now.getUTCHours() * 60 + now.getUTCMinutes();
    try {
        const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: r.tz || "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
            .formatToParts(now).map((p) => [p.type, p.value]));
        wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
        mins = Number(parts.hour) * 60 + Number(parts.minute);
    } catch (e) { /* bad zone: UTC */ }
    const days = String(r.days || "").split(",").filter(Boolean).map(Number);
    if (!days.includes(wd)) return true;
    const from = Number(r.from_min), to = Number(r.to_min);
    const inside = from <= to ? mins >= from && mins < to : mins >= from || mins < to; // to < from: overnight hours
    return !inside;
};

/** The ids among userIds who should not get a phone push now (phone pushes off, or a quiet time unless the sender is their VIP). */
const quietUserIds = async (userIds, senderId = null) => {
    const ids = [...new Set(userIds.map(Number).filter(Boolean))];
    if (!ids.length) return new Set();
    await ensureQuietTable();
    const rows = await excuteQuery(`SELECT * FROM notify_quiet WHERE user_id IN (${ids.map(() => "?").join(",")})`, ids).catch(() => []);
    const now = new Date();
    const vipOf = (r) => senderId != null && String(r.vip_ids || "").split(",").includes(String(Number(senderId)));
    return new Set((rows || []).filter((r) => Number(r.push_off) || (isQuiet(r, now) && !vipOf(r))).map((r) => Number(r.user_id)));
};

module.exports = { SetNotifyQuiet, quietUserIds, isQuiet };
