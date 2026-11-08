const axios = require('axios');
const md5 = require('md5');
const crypto = require('crypto');
const { excuteQuery } = require('../../../Database/db');

const { sendWhatsAppOTP } = require('../../../Utils/WhatsApp/WhatsAppService');

// In-memory OTP storage for CPassword { mobile: { otp, userId, username, verified, resetToken, attempts, expiresAt } }
const cpasswordOtpCache = {};

/**
 * Send Password Reset OTP via SMS & WhatsApp
 */
const SendOTP = async (req, reply) => {
    try {
        const { username, phone, mobile, server, domain } = req.body?.data || {};

        const userVal = (username || '').trim();
        const mobileVal = (phone || mobile || '').trim();
        const serverInput = (server || '').trim();

        if (!userVal && !mobileVal) {
            return reply.send({
                error: "True",
                message: "Username / Client ID or Registered Phone Number is required",
            });
        }

        const cleanMobile = mobileVal ? String(mobileVal).replace(/\D/g, '').slice(-10) : '';

        // Find user by username or mobile
        let users = [];
        if (userVal && cleanMobile) {
            users = await excuteQuery(
                "SELECT * FROM user WHERE username = ? OR mobile = ? LIMIT 1",
                [userVal, cleanMobile]
            );
        } else if (userVal) {
            users = await excuteQuery(
                "SELECT * FROM user WHERE username = ? LIMIT 1",
                [userVal]
            );
        } else if (cleanMobile) {
            users = await excuteQuery(
                "SELECT * FROM user WHERE mobile = ? LIMIT 1",
                [cleanMobile]
            );
        }

        if (!users || !users.length) {
            return reply.send({
                error: "True",
                message: "Account not found with provided Client ID or Phone Number",
            });
        }

        const targetUser = users[0];
        const dbMobileClean = String(targetUser.mobile || '').replace(/\D/g, '').slice(-10);
        const targetCleanMobile = (cleanMobile && cleanMobile.length === 10) ? cleanMobile : dbMobileClean;

        if (!targetCleanMobile || targetCleanMobile.length < 10) {
            return reply.send({
                error: "True",
                message: "Please enter a valid 10-digit phone number to receive OTP",
            });
        }

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        cpasswordOtpCache[targetCleanMobile] = {
            otp,
            userId: targetUser.id,
            username: targetUser.username,
            verified: false,
            resetToken: null,
            attempts: 0,
            expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes expiry
        };

        const serverName = targetUser.server || serverInput || 'GeniusBridgeTech';
        
        // 1. Send OTP via WhatsApp API
        sendWhatsAppOTP({
            mobile: targetCleanMobile,
            otp,
            username: targetUser.username,
            type: 'cpassword',
            serverName
        }).catch(e => console.warn('[CPassword] WhatsApp send error:', e.message));

        // 2. Backup SMS Gateway
        const message = `Your OTP for ${serverName} password reset is ${otp}. Valid for 10 minutes.`;
        const smsUrl =
            `http://136.243.171.112/api/sendhttp.php` +
            `?authkey=${process.env.SMS_AUTHKEY}` +
            `&mobiles=91${targetCleanMobile}` +
            `&message=${encodeURIComponent(message)}` +
            `&sender=AUTHET` +
            `&route=2` +
            `&country=91` +
            `&DLT_TE_ID=1707176519519241645`;

        try {
            await axios.get(smsUrl);
            console.log(`[CPassword] OTP: ${otp} sent to +91${targetCleanMobile} for user ${targetUser.username}`);
        } catch (smsErr) {
            console.warn('[CPassword] SMS Gateway trigger notice (OTP cached):', smsErr.message);
        }

        return reply.send({
            error: "False",
            message: `Verification OTP sent to +91${targetCleanMobile} via WhatsApp / SMS`,
            mobile: targetCleanMobile,
            otp: otp
        });

    } catch (err) {
        console.error("CPassword SendOTP Error:", err);
        return reply.code(500).send({
            error: "True",
            message: err.message || "Failed to send password reset OTP",
        });
    }
};

/**
 * Verify Password Reset OTP
 */
const VerifyOTP = async (req, reply) => {
    try {
        const { phone, mobile, otp, username } = req.body?.data || {};

        const rawMobile = phone || mobile || '';
        const cleanMobile = String(rawMobile).replace(/\D/g, '').slice(-10);

        if (!cleanMobile && !username) {
            return reply.send({
                error: "True",
                message: "Mobile number or Username is required for OTP verification",
            });
        }

        const otpVal = String(otp || '').trim();
        if (otpVal.length !== 6) {
            return reply.send({
                error: "True",
                message: "Please enter a valid 6-digit OTP code",
            });
        }

        let matchedKey = null;
        let cachedOtpObj = cleanMobile ? cpasswordOtpCache[cleanMobile] : null;
        if (cachedOtpObj) {
            matchedKey = cleanMobile;
        }

        // Fallback search if cleanMobile not found directly
        if (!cachedOtpObj && username) {
            const targetUsername = String(username).trim().toUpperCase();
            for (const mob in cpasswordOtpCache) {
                if (cpasswordOtpCache[mob].username?.toUpperCase() === targetUsername) {
                    cachedOtpObj = cpasswordOtpCache[mob];
                    matchedKey = mob;
                    break;
                }
            }
        }

        if (!cachedOtpObj) {
            return reply.send({
                error: "True",
                message: "OTP expired or not requested. Please click resend OTP.",
            });
        }

        if (Date.now() > cachedOtpObj.expiresAt) {
            if (matchedKey) delete cpasswordOtpCache[matchedKey];
            return reply.send({
                error: "True",
                message: "OTP code has expired. Please request a new OTP.",
            });
        }

        // Brute-force protection: max 5 failed attempts per OTP session
        if (cachedOtpObj.attempts >= 5) {
            if (matchedKey) delete cpasswordOtpCache[matchedKey];
            return reply.send({
                error: "True",
                message: "Too many failed attempts. Please request a new OTP.",
            });
        }

        // Verify OTP code
        if (String(cachedOtpObj.otp) !== otpVal) {
            cachedOtpObj.attempts = (cachedOtpObj.attempts || 0) + 1;
            const remaining = 5 - cachedOtpObj.attempts;
            return reply.send({
                error: "True",
                message: remaining > 0
                    ? `Invalid OTP code. ${remaining} attempt(s) remaining.`
                    : "Too many failed attempts. Please request a new OTP.",
            });
        }

        // Generate cryptographic reset token
        const resetToken = crypto.randomBytes(32).toString('hex');
        cachedOtpObj.verified = true;
        cachedOtpObj.resetToken = resetToken;
        cachedOtpObj.verifiedAt = Date.now();
        // Extend validity for 10 minutes to allow password update
        cachedOtpObj.expiresAt = Date.now() + 10 * 60 * 1000;

        return reply.send({
            error: "False",
            message: "OTP verified successfully!",
            resetToken,
            mobile: matchedKey,
            username: cachedOtpObj.username
        });

    } catch (err) {
        console.error("CPassword VerifyOTP Error:", err);
        return reply.code(500).send({
            error: "True",
            message: err.message || "OTP verification failed",
        });
    }
};

/**
 * Update Password in DB after OTP Verification
 */
const UpdatePassword = async (req, reply) => {
    try {
        const { username, phone, mobile, password, otp, resetToken } = req.body?.data || {};

        const userVal = (username || '').trim().toUpperCase();
        const mobileVal = (phone || mobile || '').trim();
        const newPass = (password || '').trim();
        const cleanMobile = mobileVal ? String(mobileVal).replace(/\D/g, '').slice(-10) : '';

        if (!newPass || newPass.length < 6) {
            return reply.send({
                error: "True",
                message: "New password must be at least 6 characters long",
            });
        }

        if (!userVal && !cleanMobile) {
            return reply.send({
                error: "True",
                message: "Username or Phone number required to update password",
            });
        }

        // Check user existence
        let users = [];
        if (userVal) {
            users = await excuteQuery("SELECT * FROM user WHERE username = ? LIMIT 1", [userVal]);
        }
        if ((!users || !users.length) && cleanMobile) {
            users = await excuteQuery("SELECT * FROM user WHERE mobile = ? LIMIT 1", [cleanMobile]);
        }

        if (!users || !users.length) {
            return reply.send({
                error: "True",
                message: "User account not found",
            });
        }

        const targetUser = users[0];
        const targetCleanMobile = String(targetUser.mobile || '').replace(/\D/g, '').slice(-10);

        // 🔐 Security Verification Check: Locate verified OTP session for targetUser
        let cachedOtpKey = null;
        let cachedOtpObj = null;

        if (cleanMobile && cpasswordOtpCache[cleanMobile]) {
            cachedOtpKey = cleanMobile;
            cachedOtpObj = cpasswordOtpCache[cleanMobile];
        } else if (targetCleanMobile && cpasswordOtpCache[targetCleanMobile]) {
            cachedOtpKey = targetCleanMobile;
            cachedOtpObj = cpasswordOtpCache[targetCleanMobile];
        } else {
            for (const mobKey in cpasswordOtpCache) {
                const entry = cpasswordOtpCache[mobKey];
                if (
                    (resetToken && entry.resetToken === resetToken) ||
                    entry.userId === targetUser.id ||
                    entry.username?.toUpperCase() === targetUser.username?.toUpperCase()
                ) {
                    cachedOtpKey = mobKey;
                    cachedOtpObj = entry;
                    break;
                }
            }
        }

        // Must have an active OTP cache session
        if (!cachedOtpObj) {
            return reply.send({
                error: "True",
                message: "Unauthorized. Password reset requires OTP verification. Please request an OTP first.",
            });
        }

        // Check if verification session has expired
        if (Date.now() > cachedOtpObj.expiresAt) {
            if (cachedOtpKey) delete cpasswordOtpCache[cachedOtpKey];
            return reply.send({
                error: "True",
                message: "Verification session expired. Please request a new OTP.",
            });
        }

        // Must have been verified
        if (!cachedOtpObj.verified) {
            return reply.send({
                error: "True",
                message: "OTP has not been verified. Please complete OTP verification first.",
            });
        }

        // Ensure the verified session matches the target user
        if (
            cachedOtpObj.userId !== targetUser.id &&
            cachedOtpObj.username?.toUpperCase() !== targetUser.username?.toUpperCase()
        ) {
            return reply.send({
                error: "True",
                message: "Verification session does not match the target user account.",
            });
        }

        // If client provided resetToken, verify match
        if (resetToken && cachedOtpObj.resetToken !== resetToken) {
            return reply.send({
                error: "True",
                message: "Invalid verification token provided.",
            });
        }

        // If client provided otp, verify match
        if (otp && String(otp).trim() !== String(cachedOtpObj.otp).trim()) {
            return reply.send({
                error: "True",
                message: "Provided OTP does not match the verified session.",
            });
        }

        const encryptedPass = md5(newPass);

        // Update password in MySQL user table
        await excuteQuery(
            "UPDATE user SET password = ? WHERE id = ?",
            [encryptedPass, targetUser.id]
        );

        // 🧹 Invalidate OTP session immediately (one-time use) to prevent replay
        if (cachedOtpKey && cpasswordOtpCache[cachedOtpKey]) {
            delete cpasswordOtpCache[cachedOtpKey];
        }
        if (targetCleanMobile && cpasswordOtpCache[targetCleanMobile]) {
            delete cpasswordOtpCache[targetCleanMobile];
        }

        return reply.send({
            error: "False",
            message: "Password updated successfully! Please login with your new password.",
            username: targetUser.username
        });

    } catch (err) {
        console.error("CPassword UpdatePassword Error:", err);
        return reply.code(500).send({
            error: "True",
            message: err.message || "Failed to update password. Please try again.",
        });
    }
};

module.exports = { SendOTP, VerifyOTP, UpdatePassword };

