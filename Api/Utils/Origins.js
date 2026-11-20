/**
 * Browser origins allowed to call the API / connect sockets.
 * Extra origins can be added with CORS_ORIGINS in .env (comma-separated).
 */
const extra = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);

const PATTERNS = [
    /^https?:\/\/([a-z0-9-]+\.)*geniusbridgetech\.com(:\d+)?$/i, // website + subdomains
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i,             // local dev, Capacitor Android
    /^https?:\/\/[a-z0-9-]+\.localhost(:\d+)?$/i,                 // local test of one-app addresses (mail.localhost, meet.localhost…)
    /^capacitor:\/\/localhost$/i,                                 // Capacitor iOS
    /^https?:\/\/(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/, // office LAN
];

const isAllowedOrigin = (origin) => {
    // No Origin header (native apps, server-to-server) or "null" (Electron file://)
    if (!origin || origin === "null") return true;
    const o = origin.replace(/\/$/, "");
    return extra.includes(o) || PATTERNS.some((re) => re.test(o));
};

module.exports = { isAllowedOrigin };
