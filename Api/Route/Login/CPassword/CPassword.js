const axios = require('axios');
const Sessions = require("../../../Utils/Sessions");
const crypto = require('crypto');
const { excuteQuery } = require('../../../Database/db');
const tenant = require('../../../Database/tenant');
const workspaces = require('../../../Database/workspaces');
const { hashPassword, generateOtp } = require('../../../Utils/Security');
const { sendWhatsAppOTP } = require('../../../Utils/WhatsApp/WhatsAppService');

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

// In-memory reset sessions keyed by user id: { otp, username, mobile, attempts, verified, resetToken, expiresAt }
const resetSessions = {};

const cleanPhone = (v) => (v ? String(v).replace(/\D/g, '').slice(-10) : '');
const maskPhone = (m) => (m ? `******${m.slice(-4)}` : '');

/**
 * Resolve the account from username and/or phone.
 * If both are given, the phone must be the one registered on that account,
 * so an attacker cannot redirect a victim's OTP to their own number.
 */
const findAccount = async (username, phone) => {
    const userVal = String(username || '').trim();
    const mobile = cleanPhone(phone);

    let users = [];
    // Usernames are unique across workspaces; a phone number alone only finds GBT accounts
    const ws = userVal ? await workspaces.workspaceOfUsername(userVal) : tenant.main();
    if (!ws) return null;
    if (userVal) {
        users = await tenant.run(ws, () => excuteQuery("SELECT id, username, mobile, server, status FROM user WHERE username = ? LIMIT 1", [userVal]));
    } else if (mobile.length === 10) {
        users = await excuteQuery("SELECT id, username, mobile, server, status FROM user WHERE mobile = ? LIMIT 1", [mobile]);
    }
    const user = users?.[0];
    if (!user || Number(user.status) === 2) return null;

    const dbMobile = cleanPhone(user.mobile);
    if (userVal && mobile && mobile !== dbMobile) return null;
    return { ...user, dbMobile, ws, key: `${ws.id}:${user.id}` };
};

const safeEqual = (a, b) => {
    const x = Buffer.from(String(a || ''));
    const y = Buffer.from(String(b || ''));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Send Password Reset OTP — always to the phone number stored on the account.
 */
const SendOTP = async (req, reply) => {
    try {
        const { username, phone, mobile, server } = req.body?.data || {};

        if (!String(username || '').trim() && !String(phone || mobile || '').trim()) {
            return reply.send({
                error: "True",
                message: "Username / Client ID or Registered Phone Number is required",
            });
        }

        const user = await findAccount(username, phone || mobile);
        if (!user) {
            return reply.send({
                error: "True",
                message: "Account not found with provided Client ID or Phone Number",
            });
        }

        if (user.dbMobile.length !== 10) {
            return reply.send({
                error: "True",
                message: "No valid phone number is registered on this account. Please contact Admin.",
            });
        }

        const otp = generateOtp();
        resetSessions[user.key] = {
            otp,
            username: user.username,
            mobile: user.dbMobile,
            attempts: 0,
            verified: false,
            resetToken: null,
            expiresAt: Date.now() + OTP_TTL_MS,
        };

        const serverName = user.server || String(server || '').trim() || 'GeniusBridgeTech';

        // 1. WhatsApp
        sendWhatsAppOTP({
            mobile: user.dbMobile,
            otp,
            username: user.username,
            type: 'cpassword',
            serverName
        }).catch(e => console.warn('[CPassword] WhatsApp send error:', e.message));

        // 2. Backup SMS Gateway
        const message = `Your OTP for ${serverName} password reset is ${otp}. Valid for 10 minutes.`;
        const smsUrl =
            `http://136.243.171.112/api/sendhttp.php` +
            `?authkey=${process.env.SMS_AUTHKEY}` +
            `&mobiles=91${user.dbMobile}` +
            `&message=${encodeURIComponent(message)}` +
            `&sender=AUTHET` +
            `&route=2` +
            `&country=91` +
            `&DLT_TE_ID=1707176519519241645`;

        try {
            await axios.get(smsUrl);
            console.log(`[CPassword] Reset OTP sent for user ${user.username}`);
        } catch (smsErr) {
            console.warn('[CPassword] SMS Gateway notice:', smsErr.message);
        }

        return reply.send({
            error: "False",
            message: `Verification OTP sent to your registered number ${maskPhone(user.dbMobile)} via WhatsApp / SMS`,
            mobile: maskPhone(user.dbMobile),
        });

    } catch (err) {
        console.error("CPassword SendOTP Error:", err);
        return reply.code(500).send({
            error: "True",
            message: "Failed to send password reset OTP",
        });
    }
};

/**
 * Verify Password Reset OTP — returns a one-time reset token.
 */
const VerifyOTP = async (req, reply) => {
    try {
        const { phone, mobile, otp, username } = req.body?.data || {};

        const otpVal = String(otp || '').trim();
        if (otpVal.length !== 6) {
            return reply.send({
                error: "True",
                message: "Please enter a valid 6-digit OTP code",
            });
        }

        const user = await findAccount(username, phone || mobile);
        const session = user ? resetSessions[user.key] : null;

        if (!session) {
            return reply.send({
                error: "True",
                message: "OTP expired or not requested. Please click resend OTP.",
            });
        }

        if (Date.now() > session.expiresAt || session.attempts >= MAX_ATTEMPTS) {
            delete resetSessions[user.key];
            return reply.send({
                error: "True",
                message: "OTP has expired or too many failed attempts. Please request a new OTP.",
            });
        }

        if (!safeEqual(session.otp, otpVal)) {
            session.attempts += 1;
            const remaining = MAX_ATTEMPTS - session.attempts;
            return reply.send({
                error: "True",
                message: remaining > 0
                    ? `Invalid OTP code. ${remaining} attempt(s) remaining.`
                    : "Too many failed attempts. Please request a new OTP.",
            });
        }

        session.verified = true;
        session.resetToken = crypto.randomBytes(32).toString('hex');
        session.expiresAt = Date.now() + OTP_TTL_MS;

        return reply.send({
            error: "False",
            message: "OTP verified successfully!",
            resetToken: session.resetToken,
            username: session.username
        });

    } catch (err) {
        console.error("CPassword VerifyOTP Error:", err);
        return reply.code(500).send({
            error: "True",
            message: "OTP verification failed",
        });
    }
};

/**
 * Update password — requires the reset token issued by VerifyOTP.
 */
const UpdatePassword = async (req, reply) => {
    try {
        const { username, phone, mobile, password, resetToken } = req.body?.data || {};
        const newPass = String(password || '').trim();

        if (newPass.length < 6) {
            return reply.send({
                error: "True",
                message: "New password must be at least 6 characters long",
            });
        }

        if (!resetToken) {
            return reply.send({
                error: "True",
                message: "Password reset requires OTP verification. Please request an OTP first.",
            });
        }

        const user = await findAccount(username, phone || mobile);
        const session = user ? resetSessions[user.key] : null;

        if (!session || !session.verified || !safeEqual(session.resetToken, resetToken)) {
            return reply.send({
                error: "True",
                message: "Invalid or expired verification. Please request a new OTP.",
            });
        }

        if (Date.now() > session.expiresAt) {
            delete resetSessions[user.key];
            return reply.send({
                error: "True",
                message: "Verification session expired. Please request a new OTP.",
            });
        }

        // One-time use
        delete resetSessions[user.key];

        const hashed = await hashPassword(newPass);
        // Clearing the token logs out every existing session for this account
        await tenant.run(user.ws, () => excuteQuery(
            "UPDATE user SET password = ?, cpassword = '', token = '' WHERE id = ?",
            [hashed, user.id]
        ));
        await tenant.run(user.ws, () => Sessions.revokeAll(user.id)).catch(() => { }); // and every signed-in device

        return reply.send({
            error: "False",
            message: "Password updated successfully! Please login with your new password.",
            username: user.username
        });

    } catch (err) {
        console.error("CPassword UpdatePassword Error:", err);
        return reply.code(500).send({
            error: "True",
            message: "Failed to update password. Please try again.",
        });
    }
};

// Drop expired sessions periodically so memory doesn't grow
setInterval(() => {
    const now = Date.now();
    for (const id in resetSessions) {
        if (resetSessions[id].expiresAt < now) delete resetSessions[id];
    }
}, 5 * 60 * 1000).unref();

module.exports = { SendOTP, VerifyOTP, UpdatePassword };
