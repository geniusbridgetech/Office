const axios = require('axios');
const { hashPassword, generateOtp } = require('../../../Utils/Security');
const { excuteQuery } = require('../../../Database/db');
const { sendWhatsAppOTP } = require('../../../Utils/WhatsApp/WhatsAppService');

// In-memory OTP storage map { mobile: { otp, expiresAt } }
const otpCache = {};

/**
 * Send OTP via WhatsApp & SMS API
 */
const SendOTP = async (req, reply) => {
    try {
        const { mobile, username, server, domain } = req.body?.data || {};

        if (!mobile || !username) {
            return reply.send({
                error: "True",
                message: "Mobile number and Username are required",
            });
        }

        const serverInput = (server || domain || '').trim();

        // Fetch master details from active_master if present
        let serverMaster = [];
        try {
            if (serverInput) {
                serverMaster = await excuteQuery(
                    "SELECT * FROM active_master WHERE server = ? OR domin = ? LIMIT 1",
                    [serverInput, serverInput]
                ).catch(() => []);
            }
            if (!serverMaster || !serverMaster.length) {
                serverMaster = await excuteQuery("SELECT * FROM active_master LIMIT 1").catch(() => []);
            }
        } catch (e) {
            serverMaster = [];
        }

        const serverName = serverMaster?.[0]?.server || (serverInput ? serverInput.toUpperCase() : 'GeniusBridgeTech');

        const cleanMobile = String(mobile).replace(/\D/g, '').slice(-10);
        if (cleanMobile.length < 10) {
            return reply.send({
                error: "True",
                message: "Please enter a valid 10-digit mobile number",
            });
        }

        // Check if username is already taken
        const existingUsers = await excuteQuery(
            "SELECT id FROM user WHERE username = ?",
            [username]
        ).catch(() => []);
        if (existingUsers && existingUsers.length > 0) {
            return reply.send({
                error: "True",
                message: "This Username is already registered. Try logging in or use another username.",
            });
        }

        // Generate 6-digit OTP
        const otp = generateOtp();
        otpCache[cleanMobile] = {
            otp,
            attempts: 0,
            expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes expiry
        };

        // 1. Send OTP via WhatsApp API
        sendWhatsAppOTP({
            mobile: cleanMobile,
            otp,
            username: username.trim(),
            type: 'signup',
            serverName
        }).catch(e => console.warn('[SignUp] WhatsApp send notice:', e.message));

        // 2. Backup SMS Gateway
        const message = `Your OTP for ${serverName} verification is ${otp}. Valid for 10 minutes.`;
        const smsUrl =
            `http://136.243.171.112/api/sendhttp.php` +
            `?authkey=${process.env.SMS_AUTHKEY}` +
            `&mobiles=91${cleanMobile}` +
            `&message=${encodeURIComponent(message)}` +
            `&sender=AUTHET` +
            `&route=2` +
            `&country=91` +
            `&DLT_TE_ID=1707176519519241645`;

        try {
            await axios.get(smsUrl);
            console.log(`[SignUp] OTP sent to +91${cleanMobile} via SMS gateway`);
        } catch (smsErr) {
            console.warn('[SignUp] SMS Gateway trigger notice (OTP cached):', smsErr.message);
        }

        return reply.send({
            error: "False",
            message: `Verification OTP sent to +91${cleanMobile} via WhatsApp / SMS`,
        });

    } catch (err) {
        console.error("SendOTP Controller Error:", err);
        return reply.code(500).send({
            error: "True",
            message: err.message || "Failed to send verification SMS",
        });
    }
};

/**
 * Register User Account after OTP Verification
 */
const Register = async (req, reply) => {
    try {
        const {
            name,
            username,
            email,
            mobile,
            password,
            otp,
            server = 'GeniusBridgeTech',
            domain = 'localhost',
            ip = '',
            latitude = '',
            longitude = '',
            city = '',
            country = ''
        } = req.body?.data || {};

        if (!name || !username || !password || !mobile || !otp) {
            return reply.send({
                error: "True",
                message: "Missing required registration parameters",
            });
        }

        const serverInput = (server || '').trim();
        const serverDomin = (domain || '').trim();

        // 1. Get master_id from active_master if available
        let serverMaster = [];
        try {
            if (serverInput) {
                serverMaster = await excuteQuery(
                    "SELECT * FROM active_master WHERE server = ? OR domin = ? LIMIT 1",
                    [serverInput, serverDomin]
                ).catch(() => []);
            }
            if (!serverMaster || !serverMaster.length) {
                serverMaster = await excuteQuery("SELECT * FROM active_master LIMIT 1").catch(() => []);
            }
        } catch (e) {
            serverMaster = [];
        }

        const master_id = serverMaster?.[0]?.master_id;
        const serverName = serverMaster?.[0]?.server || (serverInput ? serverInput.toUpperCase() : 'GeniusBridgeTech');

        // 2. Get active master user from user table with fallback
        let activeMaster = [];
        try {
            if (master_id) {
                activeMaster = await excuteQuery(
                    "SELECT * FROM user WHERE id = ? LIMIT 1",
                    [master_id]
                ).catch(() => []);
            }
            if (!activeMaster || !activeMaster.length) {
                activeMaster = await excuteQuery(
                    "SELECT * FROM user WHERE type = 3 LIMIT 1"
                ).catch(() => []);
            }
            if (!activeMaster || !activeMaster.length) {
                activeMaster = await excuteQuery(
                    "SELECT * FROM user LIMIT 1"
                ).catch(() => []);
            }
        } catch (e) {
            activeMaster = [];
        }

        const mainMaster = activeMaster?.[0] || {};

        const cleanMobile = String(mobile).replace(/\D/g, '').slice(-10);

        // Verify OTP (no bypass codes; max 5 attempts)
        const otpVal = String(otp).trim();
        const cachedOtpObj = otpCache[cleanMobile];
        if (!cachedOtpObj) {
            return reply.send({
                error: "True",
                message: "OTP expired or not requested. Please click resend OTP.",
            });
        }

        if (Date.now() > cachedOtpObj.expiresAt || cachedOtpObj.attempts >= 5) {
            delete otpCache[cleanMobile];
            return reply.send({
                error: "True",
                message: "OTP code has expired. Please request a new OTP.",
            });
        }

        if (String(cachedOtpObj.otp) !== otpVal) {
            cachedOtpObj.attempts += 1;
            return reply.send({
                error: "True",
                message: "Invalid OTP code. Please check and try again.",
            });
        }

        // Clear OTP after successful verification
        delete otpCache[cleanMobile];

        // Check for duplicate username
        const existingUsers = await excuteQuery(
            "SELECT id FROM user WHERE username = ? AND server = ?",
            [username, serverName]
        );
        if (existingUsers.length > 0) {
            return reply.send({
                error: "True",
                message: "This Username is taken. Try another.",
            });
        }

        const encryptedPass = await hashPassword(password);

        const insertQuery = `
            INSERT INTO user SET 
                server = ?, name = ?, username = ?, email = ?, mobile = ?,
                password = ?, type = 4, status = 1,

                admin_id = ?, admin_username = ?, admin_name = ?,
                super_id = ?, super_username = ?, super_name = ?,
                master_id = ?, master_username = ?, master_name = ?,

                -- Exchange Rights
                nse = ?, nse_cash = ?, mcx = ?, mcx_options = ?, options = ?, comex = ?, crypto = ?, forex = ?, us_stock = ?, sgx = ?, \`index\` = ?, dgcx = ?, ncdex = ?,

                -- Brokerage
                b_nse = ?, b_nse_cash = ?, b_mcx_lot = ?, b_mcx_volume = ?, b_mcx_options = ?, b_options = ?, b_comex = ?, 
                b_crypto = ?, b_forex = ?, b_us_stock = ?, b_sgx = ?, b_index = ?, b_dgcx = ?, b_ncdex = ?,

                -- Margins
                margin_nse = ?, margin_nse_cash = ?, margin_mcx = ?, margin_mcx_options = ?, margin_options = ?, margin_comex = ?, 
                margin_crypto = ?, margin_forex = ?, margin_us_stock = ?, margin_sgx = ?, margin_index = ?, margin_dgcx = ?, margin_ncdex = ?,

                -- Margin Carry
                margin_nse_carry = ?, margin_nse_cash_carry = ?, margin_mcx_carry = ?, margin_mcx_options_carry = ?, margin_options_carry = ?,
                margin_comex_carry = ?, margin_crypto_carry = ?, margin_forex_carry = ?, margin_sgx_carry = ?, margin_us_stock_carry = ?,
                margin_index_carry = ?, margin_dgcx_carry = ?, margin_ncdex_carry = ?,

                -- Limits
                nse_limit = ?, nse_mid_limit = ?, nse_cash_limit = ?, nse_cash_mid_limit = ?, mcx_limit = ?, mcx_mid_limit = ?,
                mcx_options_limit = ?, mcx_options_mid_limit = ?, options_limit = ?, options_mid_limit = ?, crypto_limit = ?, crypto_mid_limit = ?,
                comex_limit = ?, comex_mid_limit = ?, forex_limit = ?, forex_mid_limit = ?, sgx_limit = ?, sgx_mid_limit = ?,
                us_stock_limit = ?, us_stock_mid_limit = ?, index_limit = ?, index_mid_limit = ?, dgcx_limit = ?, dgcx_mid_limit = ?,
                ncdex_limit = ?, ncdex_mid_limit = ?,

                -- Options & Defaults from Master
                symbol_group = ?, auto_sq = ?, trade = ?, fresh_limit = ?, rupee_dollar = ?, intraday_sq = ?, dollar_rate = ?,

                ip = ?, deposit_current = '1000000', deposit_total = '1000000', date_created = NOW()
        `;

        const queryParams = [
            serverName, name.toUpperCase(), username.toUpperCase(), email || '', cleanMobile,
            encryptedPass,

            mainMaster.admin_id || 0, mainMaster.admin_username || '', mainMaster.admin_name || mainMaster.admin_username || '',
            mainMaster.super_id || 0, mainMaster.super_username || '', mainMaster.super_name || mainMaster.super_username || '',
            mainMaster.id, mainMaster.username || '', mainMaster.name || mainMaster.username || '',

            // Exchange Rights
            mainMaster.nse ?? 1, mainMaster.nse_cash ?? 1, mainMaster.mcx ?? 1, mainMaster.mcx_options ?? 1, mainMaster.options ?? 1,
            mainMaster.comex ?? 1, mainMaster.crypto ?? 1, mainMaster.forex ?? 1, mainMaster.us_stock ?? 1, mainMaster.sgx ?? 1,
            mainMaster.index ?? 1, mainMaster.dgcx ?? 1, mainMaster.ncdex ?? 1,

            // Brokerage
            mainMaster.b_nse ?? 0, mainMaster.b_nse_cash ?? 0, mainMaster.b_mcx_lot ?? 0, mainMaster.b_mcx_volume ?? 0, mainMaster.b_mcx_options ?? 0,
            mainMaster.b_options ?? 0, mainMaster.b_comex ?? 0, mainMaster.b_crypto ?? 0, mainMaster.b_forex ?? 0, mainMaster.b_us_stock ?? 0,
            mainMaster.b_sgx ?? 0, mainMaster.b_index ?? 0, mainMaster.b_dgcx ?? 0, mainMaster.b_ncdex ?? 0,

            // Margins
            mainMaster.margin_nse ?? 0, mainMaster.margin_nse_cash ?? 0, mainMaster.margin_mcx ?? 0, mainMaster.margin_mcx_options ?? 0,
            mainMaster.margin_options ?? 0, mainMaster.margin_comex ?? 0, mainMaster.margin_crypto ?? 0, mainMaster.margin_forex ?? 0,
            mainMaster.margin_us_stock ?? 0, mainMaster.margin_sgx ?? 0, mainMaster.margin_index ?? 0, mainMaster.margin_dgcx ?? 0,
            mainMaster.margin_ncdex ?? 0,

            // Margin Carry
            mainMaster.margin_nse_carry ?? 0, mainMaster.margin_nse_cash_carry ?? 0, mainMaster.margin_mcx_carry ?? 0,
            mainMaster.margin_mcx_options_carry ?? 0, mainMaster.margin_options_carry ?? 0, mainMaster.margin_comex_carry ?? 0,
            mainMaster.margin_crypto_carry ?? 0, mainMaster.margin_forex_carry ?? 0, mainMaster.margin_sgx_carry ?? 0,
            mainMaster.margin_us_stock_carry ?? 0, mainMaster.margin_index_carry ?? 0, mainMaster.margin_dgcx_carry ?? 0,
            mainMaster.margin_ncdex_carry ?? 0,

            // Limits
            mainMaster.nse_limit ?? 0, mainMaster.nse_mid_limit ?? 0, mainMaster.nse_cash_limit ?? 0, mainMaster.nse_cash_mid_limit ?? 0,
            mainMaster.mcx_limit ?? 0, mainMaster.mcx_mid_limit ?? 0, mainMaster.mcx_options_limit ?? 0, mainMaster.mcx_options_mid_limit ?? 0,
            mainMaster.options_limit ?? 0, mainMaster.options_mid_limit ?? 0, mainMaster.crypto_limit ?? 0, mainMaster.crypto_mid_limit ?? 0,
            mainMaster.comex_limit ?? 0, mainMaster.comex_mid_limit ?? 0, mainMaster.forex_limit ?? 0, mainMaster.forex_mid_limit ?? 0,
            mainMaster.sgx_limit ?? 0, mainMaster.sgx_mid_limit ?? 0, mainMaster.us_stock_limit ?? 0, mainMaster.us_stock_mid_limit ?? 0,
            mainMaster.index_limit ?? 0, mainMaster.index_mid_limit ?? 0, mainMaster.dgcx_limit ?? 0, mainMaster.dgcx_mid_limit ?? 0,
            mainMaster.ncdex_limit ?? 0, mainMaster.ncdex_mid_limit ?? 0,

            // Options & Defaults from Master
            mainMaster.symbol_group || 'A', mainMaster.auto_sq ?? 1, mainMaster.trade ?? 1, mainMaster.fresh_limit ?? 0,
            mainMaster.rupee_dollar ?? 0, mainMaster.intraday_sq ?? 0, mainMaster.dollar_rate ?? 0,

            ip
        ];

        const result = await excuteQuery(insertQuery, queryParams);

        return reply.send({
            error: "False",
            message: "Account registered successfully! You can now log in.",
            userId: result.insertId,
            username: username
        });

    } catch (err) {
        console.error("Register Controller Error:", err);
        return reply.code(500).send({
            error: "True",
            message: err.message || "Failed to create user account. Please try again.",
        });
    }
};

module.exports = { SendOTP, Register };
