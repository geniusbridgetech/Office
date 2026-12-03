/**
 * Profile menu → Devices: where you are signed in, and signing devices out.
 * Each sign-in is a session (Utils/Sessions.js); the token of a device names its session.
 */
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { excuteQuery } = require("../../../Database/db");
const Sessions = require("../../../Utils/Sessions");
const { deviceToken } = require("../../Login/Login/Login");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });

/** Is the old shared token (sign-ins from before Devices existed) still usable? */
const legacyActive = (token) => {
    if (!token) return false;
    try { const d = jwt.verify(String(token), process.env.JWT_KEY); return !!d?.exp && !d.sid; } catch { return false; }
};

/** Your signed-in devices: { devices: [...], older_sign_ins: bool, current_sid_known: bool }. */
const GetMyDevices = async (req, reply) => {
    try {
        await Sessions.ensureTable();
        const me = req.userdata;
        const rows = await excuteQuery(
            `SELECT id, sid, device_name, platform, ip, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s') AS created_at,
                    DATE_FORMAT(last_seen, '%Y-%m-%dT%H:%i:%s') AS last_seen
             FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL AND last_seen > DATE_SUB(NOW(), INTERVAL 60 DAY)
             ORDER BY last_seen DESC LIMIT 100`, [me.id]);
        // times are the server's clock: send them as moments the app can show in the company time zone
        const at = (s) => (s ? new Date(s).toISOString() : null);
        const devices = rows.map((r) => ({
            id: r.id, name: r.device_name || "Device", platform: r.platform || "web", ip: r.ip || "",
            signed_in: at(r.created_at), last_active: at(r.last_seen), current: !!me.sid && r.sid === me.sid,
        }));
        devices.sort((a, b) => Number(b.current) - Number(a.current));
        return ok(reply, { devices, older_sign_ins: legacyActive(me.token) && !!me.sid, current_sid_known: !!me.sid });
    } catch (e) {
        console.error("GetMyDevices:", e.message);
        return fail(reply, "Could not load your devices.", 500);
    }
};

/** Sign out one of your devices: { id }. Signing out this device is the normal Sign out. */
const SignOutDevice = async (req, reply) => {
    try {
        await Sessions.ensureTable();
        const me = req.userdata;
        const id = parseInt(body(req).id, 10) || 0;
        const row = (await excuteQuery("SELECT id, sid, device_name FROM user_sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL", [id, me.id]))?.[0];
        if (!row) return fail(reply, "This device is already signed out");
        await excuteQuery("UPDATE user_sessions SET revoked_at = NOW() WHERE id = ?", [row.id]);
        return ok(reply, { id: row.id, current: row.sid === me.sid }, `Signed out of ${row.device_name || "the device"}`);
    } catch (e) {
        console.error("SignOutDevice:", e.message);
        return fail(reply, "Could not sign out the device.", 500);
    }
};

/** Give this device its own session (older sign-ins); returns the new token, or none when it already has one. */
const upgrade = async (req) => {
    const me = req.userdata;
    if (me.sid) return { token: null, sid: me.sid };
    const sid = await Sessions.create(req, me.id);
    return { token: deviceToken(me, me.workspace, sid), sid };
};

const UpgradeSession = async (req, reply) => {
    try {
        if (req.userdata?.guest) return ok(reply, { token: null });
        const r = await upgrade(req);
        return ok(reply, { token: r.token });
    } catch (e) {
        console.error("UpgradeSession:", e.message);
        return ok(reply, { token: null });
    }
};

/** Sign out every other device (and every older sign-in). Returns a new token for this device when it needed one. */
const SignOutOtherDevices = async (req, reply) => {
    try {
        const me = req.userdata;
        const r = await upgrade(req);
        await Sessions.revokeAll(me.id, r.sid);
        // older sign-ins share the token stored on the user: a new random value ends them
        await excuteQuery("UPDATE user SET token = ? WHERE id = ?", [crypto.randomBytes(24).toString("hex"), me.id]);
        return ok(reply, { token: r.token }, "Signed out of all other devices");
    } catch (e) {
        console.error("SignOutOtherDevices:", e.message);
        return fail(reply, "Could not sign out the other devices.", 500);
    }
};

module.exports = { GetMyDevices, SignOutDevice, SignOutOtherDevices, UpgradeSession };
