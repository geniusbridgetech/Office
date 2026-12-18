const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const tenant = require("../../../Database/tenant");
const { ROLES } = require("../../../Utils/Security");

/**
 * Capture → Watch websites. Admin lists websites (for example web.whatsapp.com). When someone whose screen is
 * captured opens one of them in a browser, their desktop app takes a picture of the screen and sends it here;
 * the picture is posted in the chat group "Website alerts", whose members are the Admin and the Sub Admins only.
 * The group is kept unencrypted, because the server posts into it.
 *
 *   capture_watch_sites     the websites (host, optional path, the name shown in a window title)
 *   capture_watch_settings  the group's id and whether watching is on
 *   chat_plain_conversations  chats that must stay unencrypted (read by Chat/E2E.js)
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const isAdmin = (u) => Number(u?.type) === ROLES.ADMIN; // the Admin and the Sub Admins (stored as Admin + sub_admin)
const wsKey = () => String(parseInt(tenant.current()?.id, 10) || 1);
const PIC_MAX = 900 * 1024;
const GROUP_TITLE = "Website alerts";

const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS capture_watch_sites (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            host VARCHAR(190) NOT NULL,
            path VARCHAR(300) NOT NULL DEFAULT '',
            keyword VARCHAR(80) NULL,
            created_by INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_site (host, path)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS capture_watch_settings (
            k VARCHAR(40) NOT NULL PRIMARY KEY,
            v VARCHAR(300) NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS capture_watch_hits (
            id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            site_id INT NOT NULL,
            url VARCHAR(1000) NULL,
            title VARCHAR(300) NULL,
            app VARCHAR(120) NULL,
            message_id INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_cwh (user_id, site_id, date_created)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // kind: "site" (host + path) or "app" (host holds a program name, like "whatsapp")
    await excuteQuery("ALTER TABLE capture_watch_sites ADD COLUMN IF NOT EXISTS kind VARCHAR(10) NOT NULL DEFAULT 'site'").catch(() => { });
    await excuteQuery("CREATE TABLE IF NOT EXISTS chat_plain_conversations (conversation_id INT NOT NULL PRIMARY KEY) ENGINE=InnoDB");
});

const getVal = async (k) => (await excuteQuery("SELECT v FROM capture_watch_settings WHERE k = ?", [k]).catch(() => []))?.[0]?.v ?? null;
const setVal = (k, v) => excuteQuery("INSERT INTO capture_watch_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, v == null ? null : String(v)]);

/** "https://web.whatsapp.com/abc?x" → { host: "web.whatsapp.com", path: "/abc" }; a bare "whatsapp.com" works too. */
const parseSite = (raw) => {
    let s = String(raw || "").trim();
    if (!s || s.length > 400) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
    try {
        const u = new URL(s);
        if (!/^https?:$/.test(u.protocol)) return null;
        const host = u.hostname.toLowerCase().replace(/^www\./, "");
        if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return null;
        const p = u.pathname.replace(/\/+$/, "");
        return { host, path: p.slice(0, 300) };
    } catch { return null; }
};
/** The name a browser window usually shows for a website: web.whatsapp.com → "whatsapp". */
const keywordOf = (host) => { const parts = host.split("."); return (parts.length >= 2 ? parts[parts.length - 2] : parts[0]).slice(0, 80); };

// the list, kept for a minute per workspace (the desktop apps ask every few seconds)
const cache = new Map();
const sitesNow = async () => {
    const k = wsKey();
    const c = cache.get(k);
    if (c && Date.now() - c.at < 60 * 1000) return c.sites;
    await ensure();
    const rows = await excuteQuery("SELECT id, host, path, keyword, kind FROM capture_watch_sites ORDER BY id").catch(() => []);
    const on = (await getVal("on")) !== "0";
    const sites = on ? rows.map((r) => ({ id: r.id, kind: r.kind || "site", host: r.host, path: r.path || "", keyword: r.keyword || keywordOf(r.host) })) : [];
    cache.set(k, { at: Date.now(), sites });
    return sites;
};
const forget = () => cache.delete(wsKey());

const BROWSER_APPS = /chrome|msedge|edge|brave|firefox|opera|vivaldi|arc|safari|chromium|iexplore/i;
/** Which watched website (if any) this front window is: by address on a Mac, by window title on Windows. */
const appKey = (name) => String(name || "").toLowerCase().replace(/\.exe$/, "").replace(/[^a-z0-9]+/g, "");
const matchSite = (sites, site) => {
    // a program in front (the WhatsApp or Telegram desktop app): by its name
    const app = appKey(site?.app);
    const prog = app && !BROWSER_APPS.test(app) ? sites.find((s) => s.kind === "app" && app.includes(appKey(s.host))) : null;
    if (prog) return prog;
    sites = sites.filter((s) => s.kind !== "app");
    const url = String(site?.url || "");
    const title = String(site?.title || "").toLowerCase();
    if (url) {
        let u;
        try { u = new URL(url); } catch { return null; }
        const host = u.hostname.toLowerCase().replace(/^www\./, "");
        return sites.find((s) => (host === s.host || host.endsWith(`.${s.host}`)) && (!s.path || u.pathname.startsWith(s.path))) || null;
    }
    if (!title || !BROWSER_APPS.test(String(site?.app || ""))) return null;
    return sites.find((s) => s.keyword && title.includes(s.keyword.toLowerCase())) || null;
};

/** The group, made the first time and kept to exactly the active Admin and Sub Admins. */
const alertsGroup = async () => {
    await ensure();
    let id = parseInt(await getVal("group"), 10) || 0;
    if (id && !(await excuteQuery("SELECT id FROM chat_conversations WHERE id = ? AND type = 'group'", [id]).catch(() => [])).length) id = 0;
    const admins = await excuteQuery("SELECT id, username, name FROM user WHERE type = ? AND COALESCE(status, 1) <> 0", [ROLES.ADMIN]).catch(() => []);
    if (!id) {
        const made = await excuteQuery(
            `INSERT INTO chat_conversations (type, title, description, created_by, created_by_name, last_message, last_message_time, last_message_sender)
             VALUES ('group', ?, ?, 0, 'Capture', ?, NOW(), 'Capture')`,
            [GROUP_TITLE, "Pictures from Capture when someone opens a watched website. Only Admin and Sub Admins are in this group.", "Website alerts start here"]);
        id = made.insertId;
        await setVal("group", id);
    }
    await excuteQuery("INSERT IGNORE INTO chat_plain_conversations (conversation_id) VALUES (?)", [id]);
    const have = new Set((await excuteQuery("SELECT user_id FROM chat_participants WHERE conversation_id = ?", [id]).catch(() => [])).map((r) => Number(r.user_id)));
    const want = new Set(admins.map((a) => Number(a.id)));
    for (const a of admins) {
        if (!have.has(Number(a.id))) {
            await excuteQuery("INSERT INTO chat_participants (conversation_id, user_id, username, name, role) VALUES (?, ?, ?, ?, 'admin')",
                [id, a.id, a.username, a.name || a.username]).catch(() => { });
        }
    }
    const gone = [...have].filter((u) => !want.has(u));
    if (gone.length) await excuteQuery(`DELETE FROM chat_participants WHERE conversation_id = ? AND user_id IN (${gone.map(() => "?").join(",")})`, [id, ...gone]).catch(() => { });
    return id;
};

/** Admin: the list, the settings and the latest pictures sent. */
const GetCaptureWatch = async (req, reply) => {
    try {
        if (!isAdmin(req.userdata)) return fail(reply, "Only Admin and Sub Admins can change this", 403);
        await ensure();
        const sites = await excuteQuery("SELECT id, kind, host, path, keyword, date_created FROM capture_watch_sites ORDER BY id").catch(() => []);
        const recent = await excuteQuery(
            `SELECT h.id, h.user_id, u.name, u.username, s.host, s.kind, h.title, h.app, h.date_created
             FROM capture_watch_hits h LEFT JOIN user u ON u.id = h.user_id LEFT JOIN capture_watch_sites s ON s.id = h.site_id
             ORDER BY h.id DESC LIMIT 20`).catch(() => []);
        return ok(reply, {
            on: (await getVal("on")) !== "0",
            group: parseInt(await getVal("group"), 10) || null,
            sites: sites.map((s) => ({ ...s, keyword: s.keyword || keywordOf(s.host) })),
            recent,
        });
    } catch (e) {
        console.error("[CaptureWatch] get", e.message);
        return fail(reply, "Could not load the watched websites");
    }
};

/** Admin: { add: "web.whatsapp.com" } | { addApp: "WhatsApp" } | { remove: id } | { on: bool } */
const SaveCaptureWatch = async (req, reply) => {
    try {
        if (!isAdmin(req.userdata)) return fail(reply, "Only Admin and Sub Admins can change this", 403);
        await ensure();
        const d = body(req);
        if (d.add != null) {
            const s = parseSite(d.add);
            if (!s) return fail(reply, "Type a website address, like web.whatsapp.com");
            const count = (await excuteQuery("SELECT COUNT(*) AS n FROM capture_watch_sites"))?.[0]?.n || 0;
            if (count >= 50) return fail(reply, "Up to 50 websites");
            await excuteQuery("INSERT IGNORE INTO capture_watch_sites (host, path, keyword, created_by) VALUES (?, ?, ?, ?)", [s.host, s.path, keywordOf(s.host), req.userdata.id]);
            await alertsGroup(); // the group is ready before the first picture
        }
        if (d.addApp != null) {
            const name = String(d.addApp).trim().replace(/\.exe$/i, "");
            if (!/^[\p{L}\p{N} .+_-]{2,60}$/u.test(name) || !appKey(name)) return fail(reply, "Type the app's name, like WhatsApp or Telegram");
            const count = (await excuteQuery("SELECT COUNT(*) AS n FROM capture_watch_sites"))?.[0]?.n || 0;
            if (count >= 50) return fail(reply, "Up to 50 websites and apps");
            await excuteQuery("INSERT IGNORE INTO capture_watch_sites (kind, host, path, keyword, created_by) VALUES ('app', ?, '', ?, ?)", [appKey(name), name.slice(0, 80), req.userdata.id]);
            await alertsGroup();
        }
        if (d.remove != null) await excuteQuery("DELETE FROM capture_watch_sites WHERE id = ?", [parseInt(d.remove, 10) || 0]);
        if (d.on != null) await setVal("on", d.on ? "1" : "0");
        forget();
        return GetCaptureWatch(req, reply);
    } catch (e) {
        console.error("[CaptureWatch] save", e.message);
        return fail(reply, "Could not save");
    }
};

// person + website → when the last picture went, so one opening reported twice is posted once (per server)
const lastSent = new Map();
const isJpeg = (b) => b && b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;

/**
 * The desktop app of someone being captured: a watched website is in front.
 * { site: { app, url, title } } first (no picture) → { send: true } when a picture is wanted;
 * then { site, image } with the screen as a JPEG (base64).
 */
const PushWatchHit = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!me?.id || Number(me.type) === 5) return ok(reply, { send: false });
        const sites = await sitesNow();
        const d = body(req);
        const hit = sites.length ? matchSite(sites, d.site) : null;
        if (!hit) return ok(reply, { send: false });
        const gapMs = 30 * 1000; // each time it is opened; only a double report of the same opening is skipped
        const k = `${wsKey()}:${me.id}:${hit.id}`;
        if (Date.now() - (lastSent.get(k) || 0) < gapMs) return ok(reply, { send: false });
        if (!d.image) return ok(reply, { send: true });

        const s = String(d.image).replace(/^data:image\/jpeg;base64,/, "");
        if (s.length > PIC_MAX * 1.4) return fail(reply, "Picture too large");
        const buf = Buffer.from(s, "base64");
        if (!isJpeg(buf)) return fail(reply, "Not a JPEG picture");
        lastSent.set(k, Date.now());

        const dir = path.join(__dirname, "../../../public/chat_uploads");
        fs.mkdirSync(dir, { recursive: true });
        const file = `capture_${Date.now()}_${crypto.randomBytes(12).toString("hex")}.jpg`;
        fs.writeFileSync(path.join(dir, file), buf);

        const who = me.name || me.username || `User ${me.id}`;
        const url = String(d.site?.url || "").slice(0, 1000);
        const title = String(d.site?.title || "").slice(0, 300);
        const app = String(d.site?.app || "").slice(0, 120);
        const when = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: process.env.TZ || "Asia/Kolkata" });
        const what = hit.kind === "app" ? `the ${hit.keyword || app} app` : `${hit.host}${hit.path || ""}`;
        const text = [`📸 ${who} opened ${what}`, [title, app, when].filter(Boolean).join(" · ")].join("\n");

        const convId = await alertsGroup();
        const { postPicture } = require("../Chat/Chat");
        const msg = await postPicture({ convId, text, pic: { url: `/public/chat_uploads/${file}`, name: `${hit.host}-${who}.jpg`.replace(/[^\w.@-]+/g, "_"), size: `${Math.round(buf.length / 1024)} KB` }, preview: `📸 ${who} opened ${what}` });
        await excuteQuery("INSERT INTO capture_watch_hits (user_id, site_id, url, title, app, message_id) VALUES (?, ?, ?, ?, ?, ?)",
            [me.id, hit.id, url || null, title || null, app || null, msg?.id || null]).catch(() => { });
        return ok(reply, { send: false, sent: true });
    } catch (e) {
        console.error("[CaptureWatch] hit", e.message);
        return fail(reply, "Could not send the picture");
    }
};

/** For the desktop apps' regular check-in: are any websites watched (so the app only looks when it matters). */
const watchedCount = async () => (await sitesNow().catch(() => [])).length;

module.exports = { GetCaptureWatch, SaveCaptureWatch, PushWatchHit, watchedCount, parseSite, matchSite, keywordOf };
