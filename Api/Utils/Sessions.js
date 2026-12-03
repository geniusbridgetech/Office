/**
 * Signed-in devices. Every sign-in gets its own session (one row per device) and its own token that carries the
 * session id (`sid`). People see their devices in Profile menu → Devices and can sign any of them out.
 *
 * Tokens made before this existed have no `sid`; they keep working through the old check (user.token) until the
 * app swaps them for a device token (POST /upgradeSession) or the person signs out "all other devices".
 *
 * Table (per workspace): user_sessions
 */
const crypto = require("crypto");
const { excuteQuery } = require("../Database/db");
const once = require("./once");
const tenant = require("../Database/tenant");

const ensureTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS user_sessions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            sid CHAR(32) NOT NULL,
            user_id INT NOT NULL,
            device_name VARCHAR(150) NULL,
            platform VARCHAR(20) NULL,
            user_agent VARCHAR(400) NULL,
            ip VARCHAR(64) NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
            revoked_at DATETIME NULL,
            UNIQUE KEY uq_sid (sid),
            KEY idx_user (user_id, revoked_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** A friendly device name from the browser / app details. */
function describe(ua = "", platformHint = "") {
    const u = String(ua);
    const os = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android"
        : /Mac OS X|Macintosh/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : /Linux/.test(u) ? "Linux" : "";
    const hint = String(platformHint || "").toLowerCase();
    let platform, app;
    if (/Electron/i.test(u) || hint === "desktop") { platform = "desktop"; app = "Desktop app"; }
    else if (hint === "ios" || hint === "android" || /; wv\)|Capacitor/i.test(u)) { platform = "phone"; app = "Phone app"; }
    else {
        platform = /Mobi|iPhone|Android/.test(u) ? "phone-web" : "web";
        app = /Edg\//.test(u) ? "Edge" : /OPR\//.test(u) ? "Opera" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "Browser";
    }
    return { platform, name: os ? `${app} on ${os}` : app };
}

/** Start a session for a sign-in; returns its sid. Runs inside the person's workspace. */
async function create(req, userId) {
    await ensureTable();
    const sid = crypto.randomBytes(16).toString("hex");
    const ua = String(req.headers?.["user-agent"] || "").slice(0, 400);
    const d = describe(ua, req.body?.data?.platform);
    await excuteQuery("INSERT INTO user_sessions (sid, user_id, device_name, platform, user_agent, ip) VALUES (?, ?, ?, ?, ?, ?)",
        [sid, userId, d.name, d.platform, ua, String(req.ip || "").slice(0, 64)]);
    return sid;
}

const lastTouch = new Map(); // `${ws}:${sid}` -> time last_seen was written
/** Is this device still signed in? Also notes when it was last used (at most once a minute). */
async function valid(sid, userId, ip) {
    if (!/^[0-9a-f]{32}$/.test(String(sid || ""))) return false;
    await ensureTable();
    const row = (await excuteQuery("SELECT id FROM user_sessions WHERE sid = ? AND user_id = ? AND revoked_at IS NULL LIMIT 1", [sid, userId]))?.[0];
    if (!row) return false;
    const k = `${tenant.current().id}:${sid}`;
    if (Date.now() - (lastTouch.get(k) || 0) > 60000) {
        lastTouch.set(k, Date.now());
        excuteQuery("UPDATE user_sessions SET last_seen = NOW(), ip = COALESCE(?, ip) WHERE id = ?", [ip ? String(ip).slice(0, 64) : null, row.id]).catch(() => { });
    }
    return true;
}

/** Sign out every device of a person (password reset, role change); keep one sid when given. */
async function revokeAll(userId, exceptSid = null) {
    await ensureTable();
    await excuteQuery("UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL AND sid <> ?", [userId, exceptSid || ""]);
}

module.exports = { ensureTable, create, valid, revokeAll, describe };
