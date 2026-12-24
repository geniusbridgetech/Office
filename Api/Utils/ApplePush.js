const fs = require("fs");
const path = require("path");
const http2 = require("http2");
const jwt = require("jsonwebtoken");

/**
 * Sends iPhone push notifications straight to Apple (APNs, token-based auth) — no extra package needed.
 *
 * Set-up: put Apple's key file, with the name Apple gave it (AuthKey_XXXXXXXXXX.p8), in Api/private/ and restart.
 * It must be made in the same Apple team as the app: developer.apple.com → Keys → "Apple Push Notifications service".
 * Only if something differs, set in Api/.env (these win over the defaults):
 *   APNS_KEY_FILE=/path/to/AuthKey_XXXXXXXXXX.p8
 *   APNS_KEY_ID=XXXXXXXXXX            (the key's 10-character ID; read from the file name when left out)
 *   APNS_TEAM_ID, APNS_TOPIC          (default: the App Store app below)
 * Check it with:  node tools/check-apple-push.js
 *
 * Each device token is stored with its environment: apps built from Xcode use Apple's sandbox,
 * TestFlight / App Store builds use production.
 */
// The App Store app (Web/ios: DEVELOPMENT_TEAM and PRODUCT_BUNDLE_IDENTIFIER). Apple refuses any other pair.
const APP = { teamId: "8826Q4WV9S", topic: "com.gbtoffice" };
const HOSTS = { sandbox: "https://api.sandbox.push.apple.com", production: "https://api.push.apple.com" };
const PRIVATE_DIR = path.join(__dirname, "..", "private");
const KEY_NAME = /^AuthKey_([A-Z0-9]{10})\.p8$/;
const foundKeyFile = () => {
    try {
        const f = fs.readdirSync(PRIVATE_DIR).filter((n) => KEY_NAME.test(n)).sort()[0];
        return f ? path.join(PRIVATE_DIR, f) : "";
    } catch { return ""; }
};
const readCfg = () => {
    const keyFile = process.env.APNS_KEY_FILE || foundKeyFile();
    return {
        keyFile,
        keyId: process.env.APNS_KEY_ID || KEY_NAME.exec(path.basename(keyFile))?.[1] || "",
        teamId: process.env.APNS_TEAM_ID || APP.teamId,
        topic: process.env.APNS_TOPIC || APP.topic,
    };
};
/** Why iPhone pushes cannot be sent, in plain words ("" = the settings are complete). */
const problemWith = (c) => {
    if (!c.keyFile) return "no Apple key: put AuthKey_XXXXXXXXXX.p8 in Api/private";
    if (!fs.existsSync(c.keyFile)) return "the file in APNS_KEY_FILE does not exist";
    if (!c.keyId) return "APNS_KEY_ID is missing";
    return "";
};
// Read again at most once a minute: this is asked for on every chat message
let cached = null;
const cfg = () => {
    if (!cached || Date.now() - cached.at > 60 * 1000) { const c = readCfg(); cached = { at: Date.now(), c, problem: problemWith(c) }; }
    return cached.c;
};
const problem = () => { cfg(); return cached.problem; };
const isConfigured = () => !problem();

let cachedJwt = null; // Apple wants the same token reused for up to an hour (and refreshed at least every hour)
const authToken = () => {
    const now = Math.floor(Date.now() / 1000);
    if (cachedJwt && now - cachedJwt.at < 45 * 60) return cachedJwt.token;
    const c = cfg();
    const token = jwt.sign({ iss: c.teamId, iat: now }, fs.readFileSync(c.keyFile, "utf8"), { algorithm: "ES256", header: { alg: "ES256", kid: c.keyId } });
    cachedJwt = { token, at: now };
    return token;
};

const sessions = {};
const sessionFor = (env) => {
    const s = sessions[env];
    if (s && !s.closed && !s.destroyed) return s;
    const ns = http2.connect(HOSTS[env] || HOSTS.sandbox);
    ns.on("error", () => { /* reconnect on next send */ });
    ns.on("goaway", () => ns.close());
    ns.setTimeout(10 * 60 * 1000, () => ns.close()); // idle
    // every few minutes: is the link still alive? (a dead one is closed, and the next push opens a new one)
    const ping = setInterval(() => { if (ns.closed || ns.destroyed) return clearInterval(ping); ns.ping((err) => { if (err) ns.destroy(); }); }, 4 * 60 * 1000);
    ping.unref?.();
    ns.on("close", () => clearInterval(ping));
    sessions[env] = ns;
    return ns;
};

/**
 * Sends one alert. Resolves { ok, status, reason } — reason "BadDeviceToken" / "Unregistered" means drop the token.
 * After a quiet hour or two the open connection to Apple may be dead without anyone knowing: then (and when the
 * sign-in token has run out) it is sent once more on a new connection, so the push is not lost.
 */
const RETRY = new Set(["Timeout", "ConnectionClosed", "ExpiredProviderToken", "ERR_HTTP2_INVALID_SESSION", "ERR_HTTP2_GOAWAY_SESSION", "ERR_HTTP2_STREAM_CANCEL", "ECONNRESET", "EPIPE", "Error"]);
const sendOne = async (deviceToken, env, msg) => {
    let res = await sendOnce(deviceToken, env, msg);
    if (!res.ok && (RETRY.has(res.reason) || res.status === 0 || res.status >= 500)) {
        try { sessions[env]?.destroy(); } catch { /* already gone */ }
        delete sessions[env];
        res = await sendOnce(deviceToken, env, msg);
    }
    return res;
};
const sendOnce = (deviceToken, env, { title, body, threadId, data, badge, chat, call, voip, image }) => new Promise((resolve) => {
    try {
        // a VoIP push (PushKit): wakes the app, which rings full screen with Apple's call screen (CallKit)
        const payload = voip ? JSON.stringify({ aps: {}, ...(data || {}) }) : JSON.stringify({
            aps: {
                alert: { title: String(title || "").slice(0, 120), body: String(body || "").slice(0, 300) }, sound: "default",
                ...(threadId ? { "thread-id": String(threadId) } : {}), ...(Number.isInteger(badge) ? { badge } : {}),
                // a chat message: the Reply button (the app's GBT_CHAT category); a picture is added on the phone
                // by the app's notification extension, which mutable-content lets run
                ...(chat ? { category: "GBT_CHAT", "mutable-content": 1 } : {}),
                // a call: shows even in Focus / Do Not Disturb settings that allow time-sensitive alerts, with Answer / Decline
                ...(call ? { category: "GBT_CALL", "interruption-level": "time-sensitive", "relevance-score": 1 } : {}),
            },
            ...(image ? { img: String(image) } : {}),
            ...(data || {}),
        });
        const ns = sessionFor(env);
        const req = ns.request({
            ":method": "POST",
            ":path": `/3/device/${deviceToken}`,
            authorization: `bearer ${authToken()}`,
            "apns-topic": voip ? `${cfg().topic}.voip` : cfg().topic,
            "apns-push-type": voip ? "voip" : "alert",
            "apns-priority": "10",
            // phone switched off or out of signal: Apple keeps it and delivers it when the phone is back
            // (a call only while it can still be answered; a message or alert for a day)
            "apns-expiration": String(Math.floor(Date.now() / 1000) + (voip || call ? 45 : 86400)),
            ...(threadId ? { "apns-collapse-id": String(threadId).slice(0, 64) } : {}),
        });
        let status = 0, raw = "";
        // no answer: the connection is dead, so the next push opens a new one instead of waiting on it too
        req.setTimeout(10000, () => { resolve({ ok: false, status: 0, reason: "Timeout" }); ns.destroy(); });
        req.on("response", (h) => { status = h[":status"]; });
        req.on("data", (d) => { raw += d; });
        req.on("end", () => {
            let reason = "";
            try { reason = raw ? JSON.parse(raw).reason || "" : ""; } catch { /* ignore */ }
            if (reason === "ExpiredProviderToken") cachedJwt = null; // sign again next time
            resolve({ ok: status === 200, status, reason });
        });
        req.on("error", (e) => resolve({ ok: false, status: 0, reason: e.code || "Error" }));
        req.on("close", () => resolve({ ok: false, status, reason: "ConnectionClosed" })); // nothing if already answered
        req.end(payload);
    } catch (e) {
        resolve({ ok: false, status: 0, reason: e.message });
    }
});

module.exports = { APP, isConfigured, problem, settings: cfg, sendOne };
