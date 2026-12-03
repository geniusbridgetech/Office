/**
 * Suspicious activity.
 *
 * - The desktop app reports when someone forces its developer tools open; the device is signed out and the
 *   account is flagged.
 * - An Admin can also flag a person by hand ("Mark as suspicious") and clears flags after reviewing.
 * - A flagged person sees in their profile menu: "Suspicious activity detected. We're reviewing your information
 *   to protect your account."
 *
 * Table (per workspace): security_flags — one row per event; OPEN until an Admin clears it.
 */
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const isAdmin = (u) => Number(u?.type) === 1;
const who = (u) => u?.name || u?.username || String(u?.id || "");
const clip = (v, n) => String(v ?? "").trim().slice(0, n);

const KINDS = { DEVTOOLS: "Developer tools opened", DEBUG_LAUNCH: "App started in debug mode", MANUAL: "Marked by an Admin" };

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS security_flags (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            user_name VARCHAR(255) NULL,
            kind VARCHAR(20) NOT NULL,
            detail VARCHAR(500) NULL,
            device_name VARCHAR(150) NULL,
            ip VARCHAR(64) NULL,
            status VARCHAR(10) NOT NULL DEFAULT 'OPEN',
            created_by VARCHAR(255) NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            cleared_by VARCHAR(255) NULL,
            cleared_at DATETIME NULL,
            KEY idx_user_status (user_id, status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const deviceOf = async (u) => {
    if (!u?.sid) return null;
    return (await excuteQuery("SELECT device_name FROM user_sessions WHERE sid = ? LIMIT 1", [u.sid]).catch(() => []))?.[0]?.device_name || null;
};

/** The desktop app: developer tools were forced open → flag the account and sign this device out. */
const ReportSecurityEvent = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (me?.guest) return ok(reply, {});
        const kind = Object.keys(KINDS).includes(String(body(req).kind)) && body(req).kind !== "MANUAL" ? body(req).kind : "DEVTOOLS";
        const today = Number((await excuteQuery("SELECT COUNT(*) n FROM security_flags WHERE user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 DAY)", [me.id]))?.[0]?.n || 0);
        if (today < 20) {
            await excuteQuery("INSERT INTO security_flags (user_id, user_name, kind, detail, device_name, ip, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
                [me.id, who(me), kind, clip(body(req).detail, 500) || null, await deviceOf(me), clip(req.ip, 64), "App"]);
        }
        // sign this device out
        if (me.sid) await excuteQuery("UPDATE user_sessions SET revoked_at = NOW() WHERE sid = ?", [me.sid]).catch(() => { });
        else await excuteQuery("UPDATE user SET token = ? WHERE id = ?", [crypto.randomBytes(24).toString("hex"), me.id]);
        return reply.send({ error: "True", status: 0, logout: 1, message: "Suspicious activity detected. You have been signed out." });
    } catch (e) {
        console.error("ReportSecurityEvent:", e.message);
        return reply.send({ error: "True", status: 0, logout: 1, message: "Signed out" });
    }
};

/** Your own status, for the profile menu. */
const GetMySecurityStatus = async (req, reply) => {
    try {
        await ensureTables();
        const n = Number((await excuteQuery("SELECT COUNT(*) n FROM security_flags WHERE user_id = ? AND status = 'OPEN'", [req.userdata.id]))?.[0]?.n || 0);
        return ok(reply, { suspicious: n > 0 });
    } catch { return ok(reply, { suspicious: false }); }
};

// ---------- Admin ----------
const guard = async (req, reply) => {
    if (!isAdmin(req.userdata)) { fail(reply, "Only an Admin can see suspicious activity.", 403); return false; }
    await ensureTables();
    return true;
};

/** { status: 'OPEN' | 'ALL' } → events, newest first. */
const GetSecurityFlags = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const all = String(body(req).status || "OPEN").toUpperCase() === "ALL";
        const rows = await excuteQuery(
            `SELECT id, user_id, user_name, kind, detail, device_name, ip, status, created_by, cleared_by,
                    DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s') AS created_at, DATE_FORMAT(cleared_at, '%Y-%m-%dT%H:%i:%s') AS cleared_at
             FROM security_flags ${all ? "" : "WHERE status = 'OPEN'"} ORDER BY id DESC LIMIT 500`);
        const at = (s) => (s ? new Date(s).toISOString() : null);
        const open = Number((await excuteQuery("SELECT COUNT(DISTINCT user_id) n FROM security_flags WHERE status = 'OPEN'"))?.[0]?.n || 0);
        return ok(reply, {
            flags: rows.map((r) => ({ ...r, what: KINDS[r.kind] || r.kind, created_at: at(r.created_at), cleared_at: at(r.cleared_at) })),
            open_people: open,
        });
    } catch (e) {
        console.error("GetSecurityFlags:", e.message);
        return fail(reply, "Could not load suspicious activity.", 500);
    }
};

/** People an Admin can flag. */
const GetSecurityPeople = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const rows = await excuteQuery("SELECT id, name, username, type FROM user WHERE status = 1 ORDER BY name");
        return ok(reply, rows.map((u) => ({ id: u.id, name: u.name || u.username, type: u.type })));
    } catch { return ok(reply, []); }
};

/** Admin: mark a person as suspicious { user_id, note, sign_out }. */
const FlagUser = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const d = body(req);
        const u = (await excuteQuery("SELECT id, name, username FROM user WHERE id = ? AND status = 1", [parseInt(d.user_id, 10) || 0]))?.[0];
        if (!u) return fail(reply, "Pick a person");
        if (u.id === req.userdata.id) return fail(reply, "You cannot mark yourself");
        await excuteQuery("INSERT INTO security_flags (user_id, user_name, kind, detail, created_by) VALUES (?, ?, 'MANUAL', ?, ?)",
            [u.id, u.name || u.username, clip(d.note, 500) || null, who(req.userdata)]);
        if (d.sign_out) {
            await excuteQuery("UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL", [u.id]).catch(() => { });
            await excuteQuery("UPDATE user SET token = ? WHERE id = ?", [crypto.randomBytes(24).toString("hex"), u.id]);
        }
        return ok(reply, { user_id: u.id }, `${u.name || u.username} is marked as suspicious${d.sign_out ? " and signed out" : ""}`);
    } catch (e) {
        console.error("FlagUser:", e.message);
        return fail(reply, "Could not mark this person.", 500);
    }
};

/** Admin: clear after review { id } (one event) or { user_id } (all of a person's open events). */
const ClearSecurityFlag = async (req, reply) => {
    try {
        if (!(await guard(req, reply))) return;
        const d = body(req);
        const by = who(req.userdata);
        const r = d.user_id
            ? await excuteQuery("UPDATE security_flags SET status = 'CLEARED', cleared_by = ?, cleared_at = NOW() WHERE user_id = ? AND status = 'OPEN'", [by, parseInt(d.user_id, 10) || 0])
            : await excuteQuery("UPDATE security_flags SET status = 'CLEARED', cleared_by = ?, cleared_at = NOW() WHERE id = ? AND status = 'OPEN'", [by, parseInt(d.id, 10) || 0]);
        return ok(reply, { cleared: r.affectedRows || 0 }, r.affectedRows ? "Cleared" : "Already cleared");
    } catch (e) {
        console.error("ClearSecurityFlag:", e.message);
        return fail(reply, "Could not clear.", 500);
    }
};

module.exports = { ReportSecurityEvent, GetMySecurityStatus, GetSecurityFlags, GetSecurityPeople, FlagUser, ClearSecurityFlag, KINDS };
