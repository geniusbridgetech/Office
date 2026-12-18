/**
 * Users → Login History (Admin only): every sign-in, from which app (desktop app on Windows / Mac / Linux,
 * website, iPhone / Android app), the device and browser, the IP address, the place the device sent, and whether
 * that session is still signed in. "Outside office" compares the IP with the office IP list an Admin keeps here.
 *
 * Data: user_sessions (Utils/Sessions.js, one row per sign-in). Sign-ins from before the app type was kept get it
 * worked out from the saved browser details. Their place comes from login_logs (written at the same moment).
 * Nothing is looked up on outside services: the place is only what the person's own device sent when signing in.
 * Office IPs: office_settings, key office_ips (the same table as the desktop close password).
 */
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const Sessions = require("../../../Utils/Sessions");
const CompanyTime = require("../../../Utils/CompanyTime");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const isAdmin = (u) => Number(u?.type) === 1;
const at = (s) => (s ? new Date(s).toISOString() : null);
const pad = (n) => String(n).padStart(2, "0");
const sqlTime = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

const ensureSettings = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS office_settings (
            k VARCHAR(60) NOT NULL PRIMARY KEY,
            v TEXT NULL,
            updated_by VARCHAR(255) NULL,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** "203.0.113.7", "203.0.113." / "203.0.113.*" (a range) or "203.0.113.0/24". */
const cleanIp = (ip) => String(ip || "").trim().replace(/^::ffff:/i, "");
const parseOfficeIps = (text) => String(text || "").split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 50);
const v4 = (ip) => { const p = ip.split(".").map(Number); return p.length === 4 && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] : null; };
function ipMatches(ipRaw, rule) {
    const ip = cleanIp(ipRaw);
    if (!ip) return false;
    if (rule.includes("/")) {
        const [base, bits] = rule.split("/");
        const a = v4(ip); const b = v4(base); const n = Number(bits);
        if (a == null || b == null || !(n >= 0 && n <= 32)) return false;
        const mask = n === 0 ? 0 : (~0 << (32 - n)) >>> 0;
        return ((a & mask) >>> 0) === ((b & mask) >>> 0);
    }
    if (rule.endsWith("*") || rule.endsWith(".") || rule.endsWith(":")) return ip.startsWith(rule.replace(/\*$/, ""));
    return ip === cleanIp(rule);
}
const getOfficeIps = async () => {
    await ensureSettings();
    return parseOfficeIps((await excuteQuery("SELECT v FROM office_settings WHERE k = 'office_ips'"))?.[0]?.v);
};

const APP_LABEL = {
    "desktop-windows": "Desktop app · Windows", "desktop-mac": "Desktop app · Mac", "desktop-linux": "Desktop app · Linux", desktop: "Desktop app",
    ios: "iPhone app", android: "Android app", phone: "Phone app", web: "Website", "phone-web": "Website on a phone",
};
const APP_FILTER = { desktop: (a) => a.startsWith("desktop"), "desktop-windows": (a) => a === "desktop-windows", "desktop-mac": (a) => a === "desktop-mac", "desktop-linux": (a) => a === "desktop-linux", web: (a) => a === "web" || a === "phone-web", ios: (a) => a === "ios", android: (a) => a === "android" };

/** A short browser / device line from the saved browser details: "Chrome 152 on Mac". */
function deviceLine(ua, fallback) {
    const u = String(ua || "");
    if (!u) return fallback || "";
    const os = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android"
        : /Mac OS X|Macintosh/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : /Linux/.test(u) ? "Linux" : "";
    const m = u.match(/Edg\/(\d+)/) ? ["Edge", u.match(/Edg\/(\d+)/)[1]] : u.match(/OPR\/(\d+)/) ? ["Opera", u.match(/OPR\/(\d+)/)[1]]
        : u.match(/Firefox\/(\d+)/) ? ["Firefox", u.match(/Firefox\/(\d+)/)[1]] : u.match(/Chrome\/(\d+)/) ? ["Chrome", u.match(/Chrome\/(\d+)/)[1]]
            : u.match(/Version\/(\d+).*Safari/) ? ["Safari", u.match(/Version\/(\d+)/)[1]] : null;
    const app = u.match(/ web\/([\d.]+)/) ? `GBT Office ${u.match(/ web\/([\d.]+)/)[1]}` : m ? `${m[0]} ${m[1]}` : "";
    return [app, os && `on ${os}`].filter(Boolean).join(" ") || fallback || "";
}
const realPlace = (v) => { const s = String(v || "").trim(); return s && !/^detected$/i.test(s) ? s : ""; };

/**
 * POST /getLoginHistory { user_id?, app?, from?, to?, where?: all|outside|office, status?: all|active, limit?: 100–3000 (500) }
 * → { rows, people, office_ips, your_ip, summary, more }
 */
const GetLoginHistory = async (req, reply) => {
    try {
        if (!isAdmin(req.userdata)) return fail(reply, "Only an Admin can see the login history.", 403);
        await Sessions.ensureTable();
        const d = body(req);
        const where = ["1 = 1"]; const args = [];
        const uid = parseInt(d.user_id, 10) || 0;
        if (uid) { where.push("s.user_id = ?"); args.push(uid); }
        const tz = await CompanyTime.companyTz();
        if (YMD.test(String(d.from || ""))) { where.push("s.created_at >= ?"); args.push(sqlTime(CompanyTime.dayStartIn(tz, d.from))); }
        if (YMD.test(String(d.to || ""))) { where.push("s.created_at < ?"); args.push(sqlTime(CompanyTime.dayStartIn(tz, CompanyTime.addDays(d.to, 1)))); }
        if (d.status === "active") where.push("s.revoked_at IS NULL");

        const hasLogs = ((await excuteQuery("SHOW TABLES LIKE 'login_logs'").catch(() => [])) || []).length > 0;
        // older sign-ins: the place the device sent is in login_logs, written in the same second
        const fromLog = (col) => (hasLogs
            ? `(SELECT l.${col} FROM login_logs l WHERE l.user_id = s.user_id AND l.login_date BETWEEN s.created_at - INTERVAL 5 SECOND AND s.created_at + INTERVAL 5 SECOND ORDER BY l.id DESC LIMIT 1)`
            : "NULL");
        const raw = (await excuteQuery(
            `SELECT s.id, s.user_id, s.device_name, s.platform, s.app, s.user_agent, s.ip, s.created_at, s.last_seen, s.revoked_at,
                    COALESCE(s.city, ${fromLog("city")}) AS city, COALESCE(s.country, ${fromLog("country")}) AS country,
                    COALESCE(s.latitude, ${fromLog("latitude")}) AS latitude, COALESCE(s.longitude, ${fromLog("longitude")}) AS longitude,
                    u.name, u.username, u.type, u.team
             FROM user_sessions s LEFT JOIN user u ON u.id = s.user_id
             WHERE ${where.join(" AND ")} ORDER BY s.id DESC LIMIT 3000`, args)) || [];

        const office = await getOfficeIps();
        const appFilter = APP_FILTER[d.app];
        const now = Date.now();
        let rows = raw.map((s) => {
            const app = s.app || Sessions.appType(s.user_agent, "", s.platform);
            const ip = cleanIp(s.ip);
            const inOffice = office.length ? office.some((r) => ipMatches(ip, r)) : null;
            const lastMs = s.last_seen ? new Date(s.last_seen).getTime() : 0;
            const signedIn = !s.revoked_at;
            return {
                id: s.id, user_id: s.user_id, name: s.name || s.username || `#${s.user_id}`, username: s.username || "", type: Number(s.type) || 0, team: s.team || "",
                app, app_label: APP_LABEL[app] || "Unknown", app_guessed: !s.app,
                device: deviceLine(s.user_agent, s.device_name), ip,
                city: realPlace(s.city), country: realPlace(s.country),
                latitude: s.latitude || "", longitude: s.longitude || "",
                in_office: inOffice,
                signed_in: at(s.created_at), last_active: at(s.last_seen), signed_out: at(s.revoked_at),
                status: !signedIn ? "signed_out" : now - lastMs < 10 * 60000 ? "online" : "signed_in",
            };
        });
        if (appFilter) rows = rows.filter((r) => appFilter(r.app));
        if (d.where === "outside") rows = rows.filter((r) => r.in_office === false);
        if (d.where === "office") rows = rows.filter((r) => r.in_office === true);
        // "Load more" on the page asks for a bigger limit; the newest 3000 are the most it can show
        const limit = Math.min(3000, Math.max(100, parseInt(d.limit, 10) || 500));
        const more = rows.length > limit;
        rows = rows.slice(0, limit);

        const people = (await excuteQuery(
            "SELECT DISTINCT u.id, u.name, u.username, u.type FROM user_sessions s JOIN user u ON u.id = s.user_id ORDER BY u.name, u.username LIMIT 2000")) || [];
        return ok(reply, {
            rows, more,
            people: people.map((p) => ({ id: p.id, name: p.name || p.username, username: p.username, type: Number(p.type) })),
            office_ips: office, your_ip: cleanIp(req.ip),
            summary: {
                total: rows.length, online: rows.filter((r) => r.status === "online").length,
                signed_in: rows.filter((r) => r.status !== "signed_out").length,
                outside: rows.filter((r) => r.in_office === false).length,
            },
        });
    } catch (e) {
        console.error("GetLoginHistory:", e.message);
        return fail(reply, "Could not load the login history.", 500);
    }
};

/** POST /saveOfficeIps { ips: "203.0.113.7, 198.51.100.0/24" }: the office's internet addresses (Admin). */
const SaveOfficeIps = async (req, reply) => {
    try {
        if (!isAdmin(req.userdata)) return fail(reply, "Only an Admin can change the office IP addresses.", 403);
        await ensureSettings();
        const list = parseOfficeIps(body(req).ips);
        const bad = list.find((r) => !/^[0-9a-fA-F:.*/]+$/.test(r));
        if (bad) return fail(reply, `"${bad}" is not an IP address.`);
        const by = req.userdata?.name || req.userdata?.username || String(req.userdata?.id || "");
        await excuteQuery("INSERT INTO office_settings (k, v, updated_by) VALUES ('office_ips', ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_by = VALUES(updated_by)",
            [list.join("\n"), by]);
        return ok(reply, { office_ips: list }, list.length ? "Office IP addresses saved" : "Office IP addresses cleared");
    } catch (e) {
        console.error("SaveOfficeIps:", e.message);
        return fail(reply, "Could not save the office IP addresses.", 500);
    }
};

module.exports = { GetLoginHistory, SaveOfficeIps, ipMatches };
