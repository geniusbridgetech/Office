const fs = require("fs");
const path = require("path");
const https = require("https");
const jwt = require("jsonwebtoken");

/**
 * Sends Android push notifications through Google (Firebase Cloud Messaging, HTTP v1) — no extra package needed.
 * The Firebase service-account key (Firebase console → Project settings → Service accounts → Generate new private key)
 * goes in Api/private/firebase-admin.json (never committed), or set FCM_KEY_FILE=/path/to/key.json in Api/.env.
 */
const keyFile = () => process.env.FCM_KEY_FILE || path.join(__dirname, "..", "private", "firebase-admin.json");
let key = null;
const readKey = () => {
    if (key) return key;
    try {
        const k = JSON.parse(fs.readFileSync(keyFile(), "utf8"));
        if (k.client_email && k.private_key && k.project_id) key = k;
    } catch { /* not set up */ }
    return key;
};
const isConfigured = () => !!readKey();

const post = (url, headers, body) => new Promise((resolve) => {
    const u = new URL(url);
    const req = https.request({ method: "POST", hostname: u.hostname, path: u.pathname + u.search, headers: { ...headers, "Content-Length": Buffer.byteLength(body) }, timeout: 10000 }, (res) => {
        let raw = "";
        res.on("data", (d) => { raw += d; });
        res.on("end", () => { let json = null; try { json = JSON.parse(raw); } catch { /* not json */ } resolve({ status: res.statusCode, json }); });
    });
    req.on("timeout", () => req.destroy(new Error("Timeout")));
    req.on("error", (e) => resolve({ status: 0, json: { error: { status: e.message } } }));
    req.end(body);
});

// Google's access token lasts an hour; get a new one after 50 minutes
let access = null;
const accessToken = async () => {
    const now = Math.floor(Date.now() / 1000);
    if (access && now < access.until) return access.token;
    const k = readKey();
    const assertion = jwt.sign(
        { iss: k.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: k.token_uri || "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 },
        k.private_key, { algorithm: "RS256" });
    const r = await post(k.token_uri || "https://oauth2.googleapis.com/token", { "Content-Type": "application/x-www-form-urlencoded" },
        `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${assertion}`);
    if (!r.json?.access_token) throw new Error(`Google sign-in failed (${r.status} ${r.json?.error_description || r.json?.error || ""})`);
    access = { token: r.json.access_token, until: now + 50 * 60 };
    return access.token;
};

/**
 * Sends one alert to one Android phone. Resolves { ok, status, reason } — reason "UNREGISTERED" (or a bad token)
 * means the phone no longer has the app and the token should be dropped.
 * `channel` is the Android notification channel the app made ("gbt_messages" for chat, with the GBT chime, "alerts" for the rest).
 */
const sendOne = async (deviceToken, { title, body, threadId, data, channel = "gbt_messages" }) => {
    try {
        const k = readKey();
        if (!k) return { ok: false, status: 0, reason: "NotConfigured" };
        const strData = {};
        for (const [n, v] of Object.entries(data || {})) if (v !== undefined && v !== null) strData[n] = String(v);
        const message = {
            token: deviceToken,
            notification: { title: String(title || "").slice(0, 120), body: String(body || "").slice(0, 300) },
            data: strData,
            android: {
                priority: "high",
                ...(threadId ? { collapse_key: String(threadId).slice(0, 64) } : {}),
                notification: { channel_id: channel, sound: channel === "gbt_messages" ? "gbt_chime" : "default", default_vibrate_timings: true, ...(threadId ? { tag: String(threadId).slice(0, 64) } : {}) },
            },
        };
        const r = await post(`https://fcm.googleapis.com/v1/projects/${k.project_id}/messages:send`,
            { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" }, JSON.stringify({ message }));
        if (r.status === 200) return { ok: true, status: 200, reason: "" };
        const details = r.json?.error?.details || [];
        const code = details.map((d) => d.errorCode).find(Boolean) || r.json?.error?.status || "";
        if (r.status === 401) access = null; // sign in again next time
        return { ok: false, status: r.status, reason: code };
    } catch (e) {
        return { ok: false, status: 0, reason: e.message };
    }
};

/** True when Google says this token is dead (app removed, or never a real token). */
const isDeadToken = (res) => res.reason === "UNREGISTERED" || res.status === 404;

module.exports = { isConfigured, sendOne, isDeadToken };
