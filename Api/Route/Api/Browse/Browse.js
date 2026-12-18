const fs = require("fs");
const CT = require("../../../Utils/CompanyTime");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const tenant = require("../../../Database/tenant");
const { ROLES, userTeam, isMainAdmin } = require("../../../Utils/Security");

/**
 * Work browser. The desktop app has its own browser; while someone uses it, the app reports which website
 * is open and for how long. Admin and HR see, per person and per day, the time on each website and the pages opened.
 * Each person can see their own.
 *
 * What is kept: the website (host), the page address without anything after "?" or "#", the page title, and seconds.
 * Nothing typed into a page and nothing shown on a page is kept. The browser tells the person this on its start page.
 *
 *   browse_time     seconds and page opens per person, day and website
 *   browse_visits   each page opened (time, address, title)
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const pad = (n) => String(n).padStart(2, "0");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(String(s || "")) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const serverToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// Only Admin and Managers see time spent (everyone's, and their own); HR and staff see a plain history of their own pages
const canSeeAll = (u) => [ROLES.ADMIN, ROLES.MANAGER].includes(Number(u?.type));
/** Whose browsing each role sees: Admin everyone, HR the Managers and staff, Managers the staff (recruiters, Sales) and HR. */
const seenTypes = (u) => ({ [ROLES.ADMIN]: [2, 3, 4], [ROLES.SUPER]: [3, 4], [ROLES.MANAGER]: [2, 4] }[Number(u?.type)] || []);
/** SQL for "the people `u` may see": their types, and for the main Admin also the Sub Admins (type 1 + sub_admin). */
const seenSql = (u) => {
    const t = seenTypes(u);
    const plain = t.length ? `(type IN (${t.join(",")}))` : "0";
    return isMainAdmin(u) ? `(${plain} OR (type = 1 AND COALESCE(sub_admin, 0) = 1))` : plain;
};
const subLabel = (u) => (Number(u?.type) === 1 ? "Sub Admin" : null);
const LIVE_SECONDS = 90; // the desktop app reports about every 30 seconds while a page is open and the app is in front
const TEAM_LABEL = { SALES: "Sales", MARKETING: "Marketing", RESUME: "Resume", COMPLIANCE: "Compliance" };

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS browse_time (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            day DATE NOT NULL,
            host VARCHAR(190) NOT NULL,
            seconds INT NOT NULL DEFAULT 0,
            visits INT NOT NULL DEFAULT 0,
            last_title VARCHAR(300) NULL,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_bt (user_id, day, host),
            INDEX idx_bt_day (day)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS browse_live (
            user_id INT NOT NULL PRIMARY KEY,
            host VARCHAR(255) NULL,
            url VARCHAR(1000) NULL,
            title VARCHAR(300) NULL,
            updated_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS browse_visits (
            id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            day DATE NOT NULL,
            host VARCHAR(190) NOT NULL,
            url VARCHAR(1000) NOT NULL,
            title VARCHAR(300) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_bv (user_id, day)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // GBT Browser profiles: each page remembers the profile it was opened in (empty = the Main profile)
    await excuteQuery("ALTER TABLE browse_visits ADD COLUMN IF NOT EXISTS profile VARCHAR(40) NULL").catch(() => { });
    await excuteQuery("ALTER TABLE user ADD COLUMN IF NOT EXISTS sub_admin TINYINT NOT NULL DEFAULT 0").catch(() => { }); // Sub Admins (Utils/Security.js)
    // Screen replay: a picture of the open work browser page about every 10 seconds (files on disk, kept 90 days)
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS browse_shots (
            id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            day DATE NOT NULL,
            at DATETIME NOT NULL,
            host VARCHAR(190) NULL,
            url VARCHAR(1000) NULL,
            title VARCHAR(300) NULL,
            file VARCHAR(120) NOT NULL,
            bytes INT NOT NULL DEFAULT 0,
            INDEX idx_bs (user_id, day),
            INDEX idx_bs_day (day)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** { host, url } for a web address, with the query string and fragment removed; null when it is not a web page. */
const cleanUrl = (raw) => {
    try {
        const u = new URL(String(raw || ""));
        if (!/^https?:$/.test(u.protocol)) return null;
        const host = u.hostname.toLowerCase().replace(/^www\./, "").slice(0, 190);
        if (!host) return null;
        return { host, url: `${u.protocol}//${u.host}${u.pathname}`.slice(0, 1000) };
    } catch { return null; }
};

/**
 * The desktop app reports use of its browser, about twice a minute.
 * items: [{ url, title, seconds, opened }]  — `opened` marks a page that was just loaded.
 */
const LogBrowsing = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const items = Array.isArray(body(req).items) ? body(req).items.slice(0, 60) : [];
        const day = serverToday();
        let budget = 150; // one report covers at most a couple of minutes, whatever it claims
        let saved = 0;
        let live = null;
        for (const it of items) {
            const u = cleanUrl(it?.url);
            if (!u) continue;
            const seconds = Math.max(0, Math.min(budget, Math.round(Number(it.seconds) || 0)));
            budget -= seconds;
            const opened = it.opened ? 1 : 0;
            const title = String(it.title || "").trim().slice(0, 300) || null;
            const profile = profileId(it.profile);
            if (!seconds && !opened) continue;
            await excuteQuery(
                `INSERT INTO browse_time (user_id, day, host, seconds, visits, last_title) VALUES (?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE seconds = seconds + VALUES(seconds), visits = visits + VALUES(visits), last_title = COALESCE(VALUES(last_title), last_title)`,
                [me.id, day, u.host, seconds, opened, title]);
            if (opened) await excuteQuery("INSERT INTO browse_visits (user_id, day, host, url, title, profile) VALUES (?, ?, ?, ?, ?, ?)", [me.id, day, u.host, u.url, title, profile === "main" ? null : profile]);
            saved++;
            if (seconds > 0) live = { ...u, title };
        }
        // What the person is looking at right now (the page that earned time in this report)
        if (live) await excuteQuery(
            `INSERT INTO browse_live (user_id, host, url, title, updated_at) VALUES (?, ?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE host = VALUES(host), url = VALUES(url), title = VALUES(title), updated_at = NOW()`,
            [me.id, live.host, live.url, live.title]).catch(() => { });
        const mode = modeFor(me.id);
        return ok(reply, { saved, watch: mode !== "off", mode });
    } catch (e) {
        console.error("[Browse] log", e.message);
        return fail(reply, "Could not save");
    }
};

const sitesOf = async (userId, day) => (await excuteQuery("SELECT host, seconds, visits, last_title FROM browse_time WHERE user_id = ? AND day = ? ORDER BY seconds DESC, visits DESC", [userId, day]))
    .map((r) => ({ host: r.host, seconds: r.seconds, visits: r.visits, title: r.last_title || "" }));
/** A GBT Browser profile id ("main", or the id the browser made for a new profile). */
const profileId = (v) => { const s = String(v || "").trim(); return /^[A-Za-z0-9_-]{1,40}$/.test(s) ? s : "main"; };
/** The pages opened on a day. With `profile`, only that profile's pages (pages from before profiles were kept count as Main). */
const visitsOf = async (userId, day, profile) => {
    const one = profile ? profileId(profile) : null;
    const rows = await excuteQuery(
        `SELECT id, host, url, title, date_created, profile FROM browse_visits WHERE user_id = ? AND day = ?${one ? " AND COALESCE(profile, 'main') = ?" : ""} ORDER BY id DESC LIMIT 500`,
        one ? [userId, day, one] : [userId, day]);
    return rows.map((r) => ({ id: r.id, host: r.host, url: r.url, title: r.title || "", time: r.date_created, profile: r.profile || "main" }));
};

/** My own day: websites with time, and the pages I opened. */
const GetMyBrowsing = async (req, reply) => {
    try {
        await ensureTables();
        const d = body(req);
        const day = validDate(d.date) ? d.date : serverToday();
        const visits = await visitsOf(req.userdata.id, day, d.profile);
        // HR and staff: only the pages they opened (no time spent)
        if (!canSeeAll(req.userdata)) return ok(reply, { date: day, today: serverToday(), plain: true, visits, can_see_all: false });
        const sites = await sitesOf(req.userdata.id, day);
        return ok(reply, { date: day, today: serverToday(), total_seconds: sites.reduce((n, s) => n + s.seconds, 0), sites, visits, can_see_all: true });
    } catch (e) {
        return fail(reply, "Could not load your browsing");
    }
};

/**
 * Everyone's day (Admin and HR).
 *   no user_id → each person with their total time and websites, and the most used websites overall
 *   user_id    → that person's websites and every page they opened
 * Filter: team.
 */
const GetBrowsingReport = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canSeeAll(me)) return fail(reply, "Only Admin and Managers can see the browsing report", 403);
        const types = seenTypes(me);
        const d = body(req);
        const day = validDate(d.date) ? d.date : serverToday();
        const team = TEAM_LABEL[String(d.team || "").toUpperCase()] ? String(d.team).toUpperCase() : null;
        const userId = parseInt(d.user_id, 10) || null;
        const teams = Object.entries(TEAM_LABEL).map(([key, label]) => ({ key, label }));

        if (userId) {
            const [u] = await excuteQuery(`SELECT id, name, username, team, department FROM user WHERE id = ? AND ${seenSql(req.userdata)}`, [userId]);
            if (!u) return fail(reply, "Person not found");
            const sites = await sitesOf(userId, day);
            const [lv] = day === serverToday()
                ? await excuteQuery(`SELECT host, url, title, TIMESTAMPDIFF(SECOND, updated_at, NOW()) AS ago FROM browse_live WHERE user_id = ? AND TIMESTAMPDIFF(SECOND, updated_at, NOW()) <= ${LIVE_SECONDS}`, [userId]).catch(() => [])
                : [];
            return ok(reply, { date: day, today: serverToday(), teams, live: lv ? { host: lv.host, url: lv.url, title: lv.title || "", ago: Number(lv.ago) || 0 } : null, person: { id: u.id, name: u.name || u.username, team: userTeam(u) || "", team_label: TEAM_LABEL[userTeam(u)] || u.department || "" },
                total_seconds: sites.reduce((n, s) => n + s.seconds, 0), sites, visits: await visitsOf(userId, day) });
        }

        const staff = await excuteQuery(`SELECT id, name, username, team, department, type, sub_admin FROM user WHERE status = 1 AND ${captureSql(me)} ORDER BY name`);
        // Live now: the page each person had open in the last minute and a half (today only)
        const liveRows = day === serverToday()
            ? await excuteQuery(`SELECT user_id, host, url, title, updated_at, TIMESTAMPDIFF(SECOND, updated_at, NOW()) AS ago FROM browse_live WHERE TIMESTAMPDIFF(SECOND, updated_at, NOW()) <= ${LIVE_SECONDS}`).catch(() => [])
            : [];
        const liveBy = new Map((liveRows || []).map((r) => [Number(r.user_id), { host: r.host, url: r.url, title: r.title || "", ago: Number(r.ago) || 0 }]));
        const rows = await excuteQuery("SELECT user_id, host, seconds, visits FROM browse_time WHERE day = ? ORDER BY seconds DESC", [day]);
        const people = (staff || []).map((u) => {
            const mine = (rows || []).filter((r) => Number(r.user_id) === Number(u.id));
            return { id: u.id, name: u.name || u.username, team: userTeam(u) || "", team_label: subLabel(u) || (Number(u.type) === 2 ? "HR" : Number(u.type) === 3 ? "Manager" : (TEAM_LABEL[userTeam(u)] || u.department || "")),
                live: liveBy.get(Number(u.id)) || null,
                total_seconds: mine.reduce((n, r) => n + r.seconds, 0), pages: mine.reduce((n, r) => n + r.visits, 0), sites: mine.slice(0, 6).map((r) => ({ host: r.host, seconds: r.seconds, visits: r.visits })) };
        }).filter((p) => !team || p.team === team).sort((a, b) => b.total_seconds - a.total_seconds || a.name.localeCompare(b.name));
        const ids = new Set(people.map((p) => Number(p.id)));
        const top = new Map();
        for (const r of rows || []) {
            if (!ids.has(Number(r.user_id))) continue;
            const t = top.get(r.host) || { host: r.host, seconds: 0, visits: 0, people: 0 };
            t.seconds += r.seconds; t.visits += r.visits; t.people += 1; top.set(r.host, t);
        }
        return ok(reply, { date: day, today: serverToday(), teams, people, live_count: people.filter((p) => p.live).length, used: people.filter((p) => p.total_seconds > 0 || p.pages > 0).length,
            total_seconds: people.reduce((n, p) => n + p.total_seconds, 0), top_sites: [...top.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 15) });
    } catch (e) {
        console.error("[Browse] report", e.message);
        return fail(reply, "Could not load the browsing report");
    }
};

/* ------------------------------------------------------------------ live screens */
/**
 * Live screens: Admin and Managers watch what each person has open in the work browser, in real time.
 * Only the work browser's page is pictured (never the rest of the computer), and only while the app is the window
 * in front. While someone watches the wall, each person's screen comes about every 1.5 seconds; while someone has one
 * person open large, that person's screen streams about 3 times a second. Live pictures are passed straight on over
 * the socket and kept in memory only (the newest one, for two minutes).
 *
 * Screen replay: about every 10 seconds the app also sends a smaller picture that is saved (private folder on the
 * server, one file per picture) so Admin and Managers can play a person's day back. Pictures older than 90 days are
 * deleted automatically. The same picture twice in a row (nothing changed on the page) is saved once.
 */
const FRAME_MAX = 600 * 1024;
const SHOT_MAX = 300 * 1024;
const FRAME_TTL = 120 * 1000;
const WATCH_TTL = 25 * 1000;   // the Live screens page says it is still open every 10 seconds
const SHOT_GAP = 8 * 1000;     // at most one saved picture per person every 8 seconds
const KEEP_DAYS = 90;
const WALL_ROOM = "live_screens_wall";
const focusRoom = (uid) => `live_screens_user_${uid}`;
const frames = new Map();   // "ws:userId" → { buf, at, url, title }
const watchers = new Map(); // ws → last time someone looked at the wall
const focused = new Map();  // "ws:userId" → last time someone had that person open large
const wallSent = new Map(); // "ws:userId" → when the wall last got this person's picture
const lastShot = new Map(); // "ws:userId" → { at, hash } of the last saved picture
const cleaned = new Map();  // ws → day the old pictures were last cleaned
const wsKey = () => String(parseInt(tenant.current()?.id, 10) || 1);
// Capture: only Admins watch (the main Admin and Sub Admins). They see HR, Managers, staff and the Sub Admins
// (a Sub Admin not themselves); nobody sees the main Admin.
const canWatch = (u) => Number(u?.type) === ROLES.ADMIN;
const captureSql = (u) => `(type IN (${[ROLES.SUPER, ROLES.MANAGER, ROLES.USER, ROLES.CALLING].join(",")}) OR (type = ${ROLES.ADMIN} AND COALESCE(sub_admin, 0) = 1 AND id <> ${parseInt(u?.id, 10) || 0}))`;
const isWatched = () => Date.now() - (watchers.get(wsKey()) || 0) < WATCH_TTL;
/** How fast this person's app should send: "focus" (open large), "wall", or "off" (only the replay pictures). */
const modeFor = (uid) => (Date.now() - (focused.get(`${wsKey()}:${uid}`) || 0) < WATCH_TTL && roomSize(focusRoom(uid)) > 0 ? "focus" : isWatched() ? "wall" : "off");
/** How many sockets (Live screens pages) are in a room of this workspace. */
const roomSize = (name) => io?.raw?.sockets?.adapter?.rooms?.get(tenant.room(name))?.size || 0;
setInterval(() => { const old = Date.now() - FRAME_TTL; for (const [k, f] of frames) if (f.at < old) frames.delete(k); }, 60 * 1000).unref?.();

let io = null; // the workspace-aware socket server (set from index.js)
const isJpeg = (b) => b && b.length > 100 && b[0] === 0xff && b[1] === 0xd8;
const jpegOf = (b64, max) => {
    const s = String(b64 || "").replace(/^data:image\/jpeg;base64,/, "");
    if (!s || s.length > max * 1.4) return null;
    const buf = Buffer.from(s, "base64");
    return isJpeg(buf) ? buf : null;
};

/* ---- saved pictures (screen replay) ---- */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
const shotDir = (uid, day) => path.join(PRIVATE_ROOT, "screens", `w${wsKey()}`, String(parseInt(uid, 10)), day);
const SHOT_FILE = /^\d{6}-[a-f0-9]{8}\.jpg$/;
const shotPath = (uid, day, file) => (SHOT_FILE.test(String(file || "")) && DATE_RE.test(day) ? path.join(shotDir(uid, day), file) : null);
const dayOf = (d) => (d instanceof Date ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : String(d || "").slice(0, 10));

/** Deletes pictures older than 90 days (once a day per workspace, a batch at a time). */
const cleanOld = async () => {
    const today = serverToday();
    if (cleaned.get(wsKey()) === today) return;
    cleaned.set(wsKey(), today);
    try {
        const old = await excuteQuery(`SELECT id, user_id, day, file FROM browse_shots WHERE day < DATE_SUB(${await CT.sqlToday()}, INTERVAL ? DAY) ORDER BY id LIMIT 20000`, [KEEP_DAYS]);
        if (!old.length) return;
        const dirs = new Set();
        for (const r of old) {
            const p = shotPath(r.user_id, dayOf(r.day), r.file);
            if (p) { fs.promises.unlink(p).catch(() => { }); dirs.add(path.dirname(p)); }
        }
        await excuteQuery("DELETE FROM browse_shots WHERE id IN (?)", [old.map((r) => r.id)]);
        setTimeout(() => dirs.forEach((d) => fs.promises.rmdir(d).catch(() => { })), 5000);
        if (old.length === 20000) cleaned.delete(wsKey()); // more next time
    } catch (e) {
        console.error("[Browse] clean", e.message);
    }
};

const saveShot = async (me, buf, page) => {
    const k = `${wsKey()}:${me.id}`;
    const last = lastShot.get(k);
    const now = Date.now();
    if (last && now - last.at < SHOT_GAP) return false;
    const hash = crypto.createHash("sha1").update(buf).digest("hex");
    if (last && last.hash === hash) { lastShot.set(k, { at: now, hash }); return false; } // nothing changed on the page
    lastShot.set(k, { at: now, hash });
    const d = new Date();
    const day = serverToday();
    const file = `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${hash.slice(0, 8)}.jpg`;
    const dir = shotDir(me.id, day);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, file), buf, { mode: 0o600 });
    await excuteQuery("INSERT INTO browse_shots (user_id, day, at, host, url, title, file, bytes) VALUES (?, ?, NOW(), ?, ?, ?, ?, ?)",
        [me.id, day, page.host || null, page.url || null, page.title || null, file, buf.length]);
    cleanOld();
    return true;
};

/**
 * The desktop app sends the open page: { image?: live picture, shot?: picture to save, url, title } (base64 JPEGs).
 * The answer says how fast to send live pictures: { mode: "focus" | "wall" | "off" }.
 */
const PushLiveFrame = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const d = body(req);
        const u = cleanUrl(d.url);
        const page = { url: u?.url || "", host: u?.host || "", title: String(d.title || "").slice(0, 300) };
        let saved = false;
        if (d.shot && u && Number(me.type) !== 5) {
            const buf = jpegOf(d.shot, SHOT_MAX);
            if (buf) saved = await saveShot(me, buf, page).catch((e) => { console.error("[Browse] shot", e.message); return false; });
        }
        const mode = modeFor(me.id);
        if (d.image && mode !== "off") {
            const buf = jpegOf(d.image, FRAME_MAX);
            if (!buf) return fail(reply, "Not a JPEG picture");
            const k = `${wsKey()}:${me.id}`;
            const at = Date.now();
            frames.set(k, { buf, at, ...page });
            // straight to whoever is watching: every picture to someone who has this person open large,
            // and about one every 1.5 seconds to the wall
            if (io) {
                const msg = { user_id: me.id, at, ...page, image: buf };
                if (mode === "focus") io.to(focusRoom(me.id)).emit("live_frame", msg);
                if (at - (wallSent.get(k) || 0) >= 1400) { wallSent.set(k, at); io.to(WALL_ROOM).except(tenant.room(focusRoom(me.id))).emit("live_frame", msg); }
            }
        }
        const sites = await require("./Watch").watchedCount().catch(() => 0);
        return ok(reply, { watch: mode !== "off", mode, saved, sites });
    } catch (e) {
        return fail(reply, "Could not take the picture");
    }
};

/** The wall: everyone this person may watch, with their newest picture's time and page. Marks the wall as watched. */
const GetLiveScreens = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canWatch(me)) return fail(reply, "Only Admin and Sub Admins can watch Capture", 403);
        watchers.set(wsKey(), Date.now());
        const types = seenTypes(me);
        const staff = await excuteQuery(`SELECT id, name, username, team, department, type FROM user WHERE status = 1 AND ${seenSql(req.userdata)} ORDER BY name`);
        const live = await excuteQuery(`SELECT user_id, host, url, title, TIMESTAMPDIFF(SECOND, updated_at, NOW()) AS ago FROM browse_live WHERE TIMESTAMPDIFF(SECOND, updated_at, NOW()) <= ${LIVE_SECONDS}`).catch(() => []);
        const liveBy = new Map((live || []).map((r) => [Number(r.user_id), r]));
        const now = Date.now();
        const people = (staff || []).map((u) => {
            const f = frames.get(`${wsKey()}:${u.id}`);
            const fresh = f && now - f.at < FRAME_TTL ? f : null;
            const l = liveBy.get(Number(u.id));
            return {
                id: u.id, name: u.name || u.username,
                team_label: subLabel(u) || (Number(u.type) === 2 ? "HR" : Number(u.type) === 3 ? "Manager" : (TEAM_LABEL[userTeam(u)] || u.department || "")),
                live: !!l || (!!fresh && now - fresh.at < 30000), page: fresh ? { title: fresh.title, url: fresh.url, host: fresh.host } : l ? { title: l.title || "", url: l.url || "", host: l.host || "" } : null,
                frame_at: fresh ? fresh.at : null, frame_age: fresh ? Math.round((now - fresh.at) / 1000) : null,
            };
        }).sort((a, b) => (b.live - a.live) || ((b.frame_at || 0) - (a.frame_at || 0)) || a.name.localeCompare(b.name));
        return ok(reply, { people, live_count: people.filter((p) => p.live).length, now });
    } catch (e) {
        console.error("[Browse] live", e.message);
        return fail(reply, "Could not load the live screens");
    }
};

/** Is this person someone `me` may watch? */
const mayWatch = async (me, uid) => {
    if (!canWatch(me) || !uid) return false;
    const [u] = await excuteQuery(`SELECT id FROM user WHERE id = ? AND ${captureSql(me)}`, [uid]);
    return !!u;
};

/** One person's newest picture (JPEG). */
const LiveFrame = async (req, reply) => {
    try {
        const me = req.userdata;
        const uid = parseInt(body(req).user_id, 10) || 0;
        const f = (await mayWatch(me, uid)) && frames.get(`${wsKey()}:${uid}`);
        if (!f || Date.now() - f.at > FRAME_TTL) return fail(reply, "Not found", 404);
        watchers.set(wsKey(), Date.now());
        return reply.header("Content-Type", "image/jpeg").header("Cache-Control", "private, no-store").header("X-Content-Type-Options", "nosniff").send(f.buf);
    } catch (e) {
        return fail(reply, "Not found", 404);
    }
};

/** Screen replay: one person's saved pictures for a day (time, page). Admin and Managers. */
const GetScreenShots = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const d = body(req);
        const uid = parseInt(d.user_id, 10) || 0;
        if (!(await mayWatch(me, uid))) return fail(reply, "Only Admin and Managers can replay screens", 403);
        const day = validDate(d.date) ? d.date : serverToday();
        const rows = await excuteQuery("SELECT id, at, host, url, title FROM browse_shots WHERE user_id = ? AND day = ? ORDER BY at, id LIMIT 6000", [uid, day]);
        return ok(reply, { date: day, keep_days: KEEP_DAYS, shots: rows.map((r) => ({ id: r.id, at: r.at, host: r.host || "", url: r.url || "", title: r.title || "" })) });
    } catch (e) {
        return fail(reply, "Could not load the screen replay");
    }
};

/** One saved picture (JPEG). */
const ScreenShot = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const id = parseInt(body(req).id, 10) || 0;
        const [r] = await excuteQuery("SELECT user_id, day, file FROM browse_shots WHERE id = ?", [id]);
        if (!r || !(await mayWatch(me, r.user_id))) return fail(reply, "Not found", 404);
        const p = shotPath(r.user_id, dayOf(r.day), r.file);
        const buf = p && (await fs.promises.readFile(p).catch(() => null));
        if (!buf) return fail(reply, "Not found", 404);
        return reply.header("Content-Type", "image/jpeg").header("Cache-Control", "private, max-age=3600").header("X-Content-Type-Options", "nosniff").send(buf);
    } catch (e) {
        return fail(reply, "Not found", 404);
    }
};

/**
 * Socket: the Live screens page says what it is watching. { } = the wall; { user_id } = that person open large.
 * Repeated about every 10 seconds while the page is open; "live_unwatch" when it closes.
 */
const registerLive = (tio, socket) => {
    io = tio;
    socket.on("live_watch", async (d) => {
        try {
            const me = socket.data.user;
            if (!canWatch(me)) return;
            await ensureTables();
            const uid = parseInt(d?.user_id, 10) || 0;
            watchers.set(wsKey(), Date.now());
            socket.join(WALL_ROOM);
            if (socket.data.liveFocus && socket.data.liveFocus !== uid) socket.leave(focusRoom(socket.data.liveFocus));
            socket.data.liveFocus = 0;
            if (uid && (await mayWatch(me, uid))) {
                socket.join(focusRoom(uid));
                socket.data.liveFocus = uid;
                focused.set(`${wsKey()}:${uid}`, Date.now());
            }
        } catch { /* ignore */ }
    });
    socket.on("live_unwatch", () => {
        socket.leave(WALL_ROOM);
        if (socket.data.liveFocus) socket.leave(focusRoom(socket.data.liveFocus));
        socket.data.liveFocus = 0;
    });
};

module.exports = { ensureTables, cleanUrl, LogBrowsing, GetMyBrowsing, GetBrowsingReport, PushLiveFrame, GetLiveScreens, LiveFrame, GetScreenShots, ScreenShot, registerLive };
