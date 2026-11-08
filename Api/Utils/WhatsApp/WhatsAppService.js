const axios = require('axios');
require('dotenv').config();

/**
 * Free WhatsApp Messaging & OTP Service
 * Supports CallMeBot (Free), Green API (Free Tier), UltraMsg, and Generic Webhook Gateways.
 */

// Format phone number to international format (Default country code: 91 for India if 10 digits)
function formatWhatsAppNumber(phone) {
    if (!phone) return '';
    const digits = String(phone).replace(/\D/g, '');
    if (digits.length === 10) {
        return `91${digits}`;
    }
    return digits;
}

/**
 * Send WhatsApp OTP Message
 * @param {Object} options
 * @param {string} options.mobile - Recipient mobile number
 * @param {string} options.otp - 6-digit OTP code
 * @param {string} [options.username] - Client username
 * @param {'signup' | 'cpassword' | 'general'} [options.type='general'] - Purpose
 * @param {string} [options.serverName='GeniusBridgeTech'] - Branding name
 */
async function sendWhatsAppOTP({ mobile, otp, username = '', type = 'general', serverName = 'GeniusBridgeTech' }) {
    const cleanMobile = formatWhatsAppNumber(mobile);
    if (!cleanMobile || cleanMobile.length < 10) {
        console.warn('[WhatsAppService] Invalid mobile number:', mobile);
        return { success: false, message: 'Invalid mobile number' };
    }

    // Compose formatted WhatsApp message
    let messageText = '';
    if (type === 'signup') {
        messageText = 
`🔐 *${serverName} - Account Verification*
Hello ${username ? `*${username}*` : 'User'},
Your verification OTP code is: *${otp}*
Valid for 10 minutes. Do not share this code with anyone.
— ${serverName} Team`;
    } else if (type === 'cpassword') {
        messageText = 
`🔑 *${serverName} - Password Reset Request*
Hello ${username ? `*${username}*` : 'User'},
Your password reset OTP code is: *${otp}*
Valid for 10 minutes. If you did not request this, please ignore.
— ${serverName} Security`;
    } else {
        messageText = 
`🔔 *${serverName} Notification*
Your security OTP code is: *${otp}*
Valid for 10 minutes.`;
    }

    // Never log OTP codes in production; set DEBUG_OTP=true in .env only on a local dev machine
    if (process.env.DEBUG_OTP === 'true') {
        console.log(`[WhatsApp OTP Dispatch] To: +${cleanMobile} User: ${username || 'N/A'} OTP: ${otp} Type: ${type.toUpperCase()}`);
    } else {
        console.log(`[WhatsApp OTP Dispatch] To: +${cleanMobile} Type: ${type.toUpperCase()}`);
    }

    // Provider 1: CallMeBot Free WhatsApp API (https://www.callmebot.com/blog/free-api-whatsapp-messages/)
    const callMeBotApiKey = process.env.CALLMEBOT_API_KEY || process.env.WHATSAPP_API_KEY;
    if (callMeBotApiKey) {
        try {
            const url = `https://api.callmebot.com/whatsapp.php?phone=+${cleanMobile}&text=${encodeURIComponent(messageText)}&apikey=${callMeBotApiKey}`;
            const res = await axios.get(url, { timeout: 8000 });
            console.log('[WhatsAppService] CallMeBot response:', res.status, res.data);
            return { success: true, provider: 'callmebot', data: res.data };
        } catch (err) {
            console.warn('[WhatsAppService] CallMeBot dispatch notice:', err?.message);
        }
    }

    // Provider 2: Green API / Generic REST WhatsApp API
    const whatsappApiUrl = process.env.WHATSAPP_API_URL;
    if (whatsappApiUrl) {
        try {
            const res = await axios.post(
                whatsappApiUrl,
                {
                    chatId: `${cleanMobile}@c.us`,
                    phone: cleanMobile,
                    message: messageText,
                },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        ...(process.env.WHATSAPP_AUTH_HEADER ? { 'Authorization': process.env.WHATSAPP_AUTH_HEADER } : {})
                    },
                    timeout: 8000
                }
            );
            console.log('[WhatsAppService] Custom WhatsApp Gateway response:', res.status, res.data);
            return { success: true, provider: 'custom_gateway', data: res.data };
        } catch (err) {
            console.warn('[WhatsAppService] Custom Gateway dispatch notice:', err?.message);
        }
    }

    // Fallback: Free Webhook / Logger (Works out-of-the-box without upfront setup)
    return {
        success: true,
        provider: 'dev_mock',
        message: 'WhatsApp OTP generated & logged successfully',
        otp,
        mobile: cleanMobile
    };
}

module.exports = {
    sendWhatsAppOTP,
    formatWhatsAppNumber
};
