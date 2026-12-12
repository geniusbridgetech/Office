const { excuteQuery } = require('../../../Database/db'); // Note: double check spelling of 'excuteQuery' vs 'executeQuery'
const Sessions = require("../../../Utils/Sessions");
const jwt = require('jsonwebtoken');
const { verifyPassword, hashPassword, publicUser } = require('../../../Utils/Security');
const tenant = require('../../../Database/tenant');
const workspaces = require('../../../Database/workspaces');
require('dotenv').config();

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '30d';

/** Reuse the stored token only if it is still a valid, expiring JWT (keeps other devices logged in). */

// ---------------- LOGIN ----------------
const Login = async (req, reply) => {
    try {
        const { username, password, workspace_id } = req.body?.data || {};
        if (!username || !password) {
            return reply.code(400).send({ error: "True", message: "Username and password are required" });
        }

        // Username or email; the directory says which workspace (database) the account is in
        const matches = await workspaces.findAccounts(username);
        const picked = workspace_id ? matches.filter((m) => m.workspace.id === Number(workspace_id)) : matches;
        if (picked.length > 1) {
            return reply.code(409).send({ error: "True", code: "choose_workspace", message: "This email is used in more than one workspace. Choose one." });
        }
        const ws = picked[0]?.workspace || tenant.main();
        return tenant.run(ws, () => passwordLogin(req, reply, ws, picked[0]?.user?.username || username, password));
    } catch (err) {
        console.error("Login Controller Error:", err);
        return reply.code(500).send({ error: "True", message: "Server Error" });
    }
};

const passwordLogin = async (req, reply, ws, username, password) => {
    try {
        const users = await excuteQuery(
            'SELECT * FROM user WHERE username = ? LIMIT 1',
            [username]
        );

        const check = users?.length ? await verifyPassword(password, users[0].password) : { ok: false };
        if (!check.ok) {
            return reply.code(401).send({
                error: "True",
                message: "Invalid username or password"
            });
        }

        const user = users[0];

        if (user.status == 2) {
            return reply.code(404).send({
                error: "True",
                message: "User account has been deleted"
            });
        }

        if (user.status == 0) {
            return reply.code(404).send({
                error: "True",
                message: "User inactive"
            });
        }

        // Upgrade legacy MD5 hash to bcrypt and wipe any stored plain-text copy
        if (check.needsRehash || user.cpassword) {
            const newHash = check.needsRehash ? await hashPassword(password) : user.password;
            await excuteQuery("UPDATE user SET password = ?, cpassword = '' WHERE id = ?", [newHash, user.id]);
        }

        return await issueSession(req, reply, ws, user);

    } catch (err) {
        console.error("Login Controller Error:", err);
        return reply.code(500).send({
            error: "True",
            message: "Server Error"
        });
    }
};

/** Signs the person in (must run inside their workspace). Tokens name the workspace they belong to. */
const issueSession = async (req, reply, ws, user, extra = {}) => {
    // One session per device (Profile menu → Devices); the token names it, so each device can be signed out alone
    const sid = await Sessions.create(req, user.id);
    const token = deviceToken(user, ws, sid);
    return finalizeLogin(req, reply, token, user, { workspace: { id: ws.id, name: ws.name, kind: ws.kind, categories: ws.categories || [] }, ...extra }, { deviceToken: true });
};

/** A sign-in token for one device (session). */
const deviceToken = (user, ws, sid) => jwt.sign(
    { userId: user.id, role: user.type, id: user.id, ws: ws.id, sid },
    process.env.JWT_KEY,
    { expiresIn: JWT_EXPIRES_IN }
);

// ---------------- FINALIZE LOGIN ----------------
const finalizeLogin = async (req, reply, token, user, extra = {}, opts = {}) => {
    const { id } = user;
    const { fcm = null, deviceid = null } = req.body?.data || {};
    const deviceip = req.ip;

    try {
        // 1. Update session/device data
        // Device tokens live in user_sessions; the shared user.token is kept for older sign-ins only
        if (opts.deviceToken) {
            await excuteQuery("UPDATE user SET fcm_token = ?, ip = ?, deviceid = ?, last_login_date = NOW() WHERE id = ?", [fcm, deviceip, deviceid, id]);
        } else {
            await excuteQuery(
                `UPDATE user 
             SET token = ?, fcm_token = ?, ip = ?, deviceid = ?, last_login_date = NOW() 
             WHERE id = ?`,
                [token, fcm, deviceip, deviceid, id],
            );
        }

        // 2. Log Activity (Async/Non-blocking)
        logLoginActivity(req, user, deviceip);

        return reply.send({
            error: 'False',
            message: `Successfully Login, Welcome Back ${user.username}`,
            id: user.id,
            username: user.username,
            mobile: user.mobile,
            token,
            type: user.type,
            deviceid: deviceid,
            userdata: publicUser(user),
            ...extra,
        });

    } catch (err) {
        console.error("Finalize Login Error:", err);
        return reply.code(500).send({ error: 'True', message: 'Login Data Sync Error' });
    }
};

// ---------------- LOGIN LOG ----------------
const logLoginActivity = async (req, user, ip) => {
    const data = req.body?.data || {};
    const {
        latitude = null,
        longitude = null,
        city = null,
        country = null,
        device = null,
        devicename = null,
        devicetype = null,
        deviceid = null,
    } = data;

    try {
        await excuteQuery(
            `INSERT INTO login_logs 
            (user_id, username, device, devicename, devicetype, deviceid, ip, latitude, longitude, city, country, login_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [
                user.id ?? null,
                user.username ?? null,
                device ?? null,
                devicename ?? null,
                devicetype ?? null,
                deviceid ?? null,
                ip ?? null,
                latitude ? String(latitude) : null,
                longitude ? String(longitude) : null,
                city ?? null,
                country ?? null
            ],
        );
    } catch (err) {
        console.error('Login Log Insertion Error:', err);
    }
};

module.exports = { Login, issueSession, deviceToken };