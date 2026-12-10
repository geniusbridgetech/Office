/**
 * Users → History (the clock icon on a person's row).
 *
 * Two lists, shown on separate tabs in the app:
 *   - "End my day" requests: every time the person asked to end the day early, and what was decided
 *     (table attendance_early_end, see Attendance/EarlyEnd.js)
 *   - Sign-ins: when and where they signed in and when they signed out (table user_sessions, see Utils/Sessions.js)
 *
 * Who can look: Admins see everyone; HR and Managers see the people they manage (Utils/Security.js manageableTypes).
 * Also here: POST /signOut, so pressing Sign out ends this device's session and its sign-out time is kept.
 */
const { excuteQuery } = require("../../../Database/db");
const Sessions = require("../../../Utils/Sessions");
const { canManageUserType } = require("../../../Utils/Security");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const at = (s) => (s ? new Date(s).toISOString() : null);
const ymd = (v) => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}` : String(v || "").slice(0, 10));
const hasTable = async (name) => ((await excuteQuery("SHOW TABLES LIKE ?", [name]).catch(() => [])) || []).length > 0;

/** POST /signOut: end the session of the device that sends it (its sign-out time shows in History). */
const SignOut = async (req, reply) => {
    try {
        const me = req.userdata;
        if (me?.sid) {
            await Sessions.ensureTable();
            await excuteQuery("UPDATE user_sessions SET revoked_at = NOW() WHERE sid = ? AND user_id = ? AND revoked_at IS NULL", [me.sid, me.id]);
        }
        return ok(reply, null, "Signed out");
    } catch (e) {
        console.error("SignOut:", e.message);
        return fail(reply, "Could not sign out on the server.", 500);
    }
};

/** POST /getUserHistory { user_id } → { user, early: { summary, rows }, sessions: { summary, rows } } */
const GetUserHistory = async (req, reply) => {
    try {
        const me = req.userdata;
        const id = parseInt(body(req).user_id, 10) || 0;
        const u = (await excuteQuery("SELECT id, name, username, type FROM user WHERE id = ? LIMIT 1", [id]))?.[0];
        if (!u) return fail(reply, "Person not found.");
        if (Number(me.type) !== 1 && !canManageUserType(me, u.type)) return fail(reply, "You can't see this person's history.", 403);

        // "End my day" early requests
        let early = [];
        if (await hasTable("attendance_early_end")) {
            early = (await excuteQuery(
                `SELECT * FROM attendance_early_end WHERE user_id = ? ORDER BY attendance_date DESC, id DESC LIMIT 300`, [u.id])) || [];
        }
        const count = (s) => early.filter((r) => r.status === s).length;
        const earlyRows = early.map((r) => ({
            id: r.id, date: ymd(r.attendance_date), reason: r.reason || "", pending_mins: r.pending_mins == null ? null : Number(r.pending_mins),
            status: r.status, decided_by: r.decided_by_name || null, note: r.decided_note || "", ended_at: r.ended_at || null,
            asked_at: at(r.created_at), decided_at: at(r.decided_at),
        }));

        // Sign-ins and sign-outs
        await Sessions.ensureTable();
        const sess = (await excuteQuery(
            `SELECT id, device_name, platform, ip, created_at, last_seen, revoked_at FROM user_sessions
             WHERE user_id = ? ORDER BY id DESC LIMIT 300`, [u.id])) || [];
        const sessionRows = sess.map((s) => ({
            id: s.id, device: s.device_name || "Device", platform: s.platform || "web", ip: s.ip || "",
            signed_in: at(s.created_at), last_active: at(s.last_seen), signed_out: at(s.revoked_at),
        }));

        // Mouse activity (day-wise active vs idle time) — Admins only. Managers/HR never see activity tracking.
        let activity = null;
        if (Number(me.type) === 1 && await hasTable("activity_daily")) {
            const days = (await excuteQuery(
                `SELECT day, active_seconds, idle_seconds, first_at, last_at FROM activity_daily
                 WHERE user_id = ? ORDER BY day DESC LIMIT 60`, [u.id])) || [];
            const rows = days.map((r) => ({
                day: ymd(r.day), active_mins: Math.round((Number(r.active_seconds) || 0) / 60),
                idle_mins: Math.round((Number(r.idle_seconds) || 0) / 60),
                first_at: at(r.first_at), last_at: at(r.last_at),
            }));
            const totActive = rows.reduce((a, r) => a + r.active_mins, 0);
            const totIdle = rows.reduce((a, r) => a + r.idle_mins, 0);
            activity = { summary: { days: rows.length, active_mins: totActive, idle_mins: totIdle }, rows };
        }

        return ok(reply, {
            user: { id: u.id, name: u.name || u.username, type: Number(u.type) },
            early: {
                summary: { total: early.length, approved: count("APPROVED"), declined: count("DECLINED"), pending: count("PENDING"), cancelled: count("CANCELLED") },
                rows: earlyRows,
            },
            sessions: {
                summary: { total: sess.length, signed_in_now: sess.filter((s) => !s.revoked_at).length },
                rows: sessionRows,
            },
            activity,
        });
    } catch (e) {
        console.error("GetUserHistory:", e.message);
        return fail(reply, "Could not load the history.", 500);
    }
};

module.exports = { SignOut, GetUserHistory };
