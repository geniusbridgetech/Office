const { excuteQuery } = require('../../../Database/db'); // Note: double check spelling of 'excuteQuery' vs 'executeQuery'
const jwt = require('jsonwebtoken');
const md5 = require('md5');
require('dotenv').config();

// ---------------- LOGIN ----------------
const Login = async (req, reply) => {
    try {
        const { server, username, password } = req.body.data;
        const newPass = md5(password);
        let users = [];


        users = await excuteQuery(
            'SELECT * FROM user WHERE username = ? AND password = ? LIMIT 1',
            [username, newPass]
        );

        // Now 'users' is successfully in scope here
        if (!users || !users.length) {
            return reply.code(404).send({
                error: "True",
                message: "User not found"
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

        // ✅ Generate token
        let token = user.token ? user.token : jwt.sign(
            { userId: user.id, role: user.type, id: user.id, date_created: user.date_created },
            process.env.JWT_KEY
        );

        // 🔥 Reuse existing finalizeLogin
        return await finalizeLogin(req, reply, token, user);

    } catch (err) {
        console.error("Login Controller Error:", err);
        return reply.code(500).send({
            error: "True",
            message: "Server Error"
        });
    }
};

// ---------------- FINALIZE LOGIN ----------------
const finalizeLogin = async (req, reply, token, user) => {
    const { id } = user;
    const { fcm, deviceid } = req.body.data;
    const deviceip = req.ip;

    try {
        // 1. Update session/device data
        await excuteQuery(
            `UPDATE user 
             SET token = ?, fcm_token = ?, ip = ?, deviceid = ?, last_login_date = NOW() 
             WHERE id = ?`,
            [token, fcm, deviceip, deviceid, id],
        );

        // 2. Log Activity (Async/Non-blocking)
        logLoginActivity(req, user, deviceip);

        return reply.send({
            error: 'False',
            message: `Successfully Login, Welcome Back ${user.username}`,
            id: user.id,
            username: user.username,
            mobile: user.mobile,
            password: user.cpassword,
            token,
            type: user.type,
            deviceid: deviceid,
            userdata: user,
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

module.exports = { Login };