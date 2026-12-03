const fs = require("fs");
const http2 = require("http2");
const jwt = require("jsonwebtoken");

/**
 * Sends iPhone push notifications straight to Apple (APNs, token-based auth) — no extra package needed.
 * Set in Api/.env:
 *   APNS_KEY_FILE=/path/to/AuthKey_XXXXXXXXXX.p8   (Apple Developer → Keys → "Apple Push Notifications service")
 *   APNS_KEY_ID=XXXXXXXXXX                         (the key's 10-character ID)
 *   APNS_TEAM_ID=56N8559267
 *   APNS_TOPIC=com.geniusbridgetech.office         (the app's bundle id)
 * Each device token is stored with its environment: apps built from Xcode use Apple's sandbox,
 * TestFlight / App Store builds use production.
 */
const HOSTS = { sandbox: "https://api.sandbox.push.apple.com", production: "https://api.push.apple.com" };
const cfg = () => ({
    keyFile: process.env.APNS_KEY_FILE || "",
    keyId: process.env.APNS_KEY_ID || "",
    teamId: process.env.APNS_TEAM_ID || "",
    topic: process.env.APNS_TOPIC || "com.geniusbridgetech.office",
});
const isConfigured = () => { const c = cfg(); return !!(c.keyFile && c.keyId && c.teamId && fs.existsSync(c.keyFile)); };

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
    sessions[env] = ns;
    return ns;
};

/** Sends one alert. Resolves { ok, status, reason } — reason "BadDeviceToken" / "Unregistered" means drop the token. */
const sendOne = (deviceToken, env, { title, body, threadId, data, badge }) => new Promise((resolve) => {
    try {
        const payload = JSON.stringify({
            aps: { alert: { title: String(title || "").slice(0, 120), body: String(body || "").slice(0, 300) }, sound: "default", ...(threadId ? { "thread-id": String(threadId) } : {}), ...(Number.isInteger(badge) ? { badge } : {}) },
            ...(data || {}),
        });
        const req = sessionFor(env).request({
            ":method": "POST",
            ":path": `/3/device/${deviceToken}`,
            authorization: `bearer ${authToken()}`,
            "apns-topic": cfg().topic,
            "apns-push-type": "alert",
            "apns-priority": "10",
            ...(threadId ? { "apns-collapse-id": String(threadId).slice(0, 64) } : {}),
        });
        let status = 0, raw = "";
        req.setTimeout(10000, () => { req.close(); resolve({ ok: false, status: 0, reason: "Timeout" }); });
        req.on("response", (h) => { status = h[":status"]; });
        req.on("data", (d) => { raw += d; });
        req.on("end", () => {
            let reason = "";
            try { reason = raw ? JSON.parse(raw).reason || "" : ""; } catch { /* ignore */ }
            resolve({ ok: status === 200, status, reason });
        });
        req.on("error", (e) => resolve({ ok: false, status: 0, reason: e.code || "Error" }));
        req.end(payload);
    } catch (e) {
        resolve({ ok: false, status: 0, reason: e.message });
    }
});

module.exports = { isConfigured, sendOne };
