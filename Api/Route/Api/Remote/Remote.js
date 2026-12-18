/**
 * Remote connect and activity (office PCs).
 *
 * Two things, both for the desktop app only:
 *  1. Remote connect (AnyDesk-style): an Admin opens a live view of a staff member's PC and can move the
 *     mouse and type on it. The staff PC always shows an "Admin is connected" banner, so it is never hidden.
 *     The screen picture goes browser-to-browser (WebRTC); this server only finds the PC, checks who is
 *     allowed, relays the connection set-up messages and keeps an audit log of who connected to whom.
 *  2. Activity: each desktop app tells the server how long the PC has been idle, so an Admin can see who is
 *     actively using their PC right now and who has stepped away. No mouse path is stored, only idle seconds.
 *
 * Only Admins may connect. An Admin can turn on "Managers can connect too"; a Manager may then connect to
 * staff PCs only (never to an Admin or another Manager). Candidates and the calling team are never targets.
 */
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const CompanyTime = require("../../../Utils/CompanyTime");
const { WorkspaceMap } = require("../../../Database/tenant");

const ACTIVE_WITHIN = 120; // idle under this many seconds counts as "actively using the PC"
const CONTROLLABLE_TYPES = [1, 2, 3, 4]; // Admin, HR, Manager, staff — not candidates (5) or calling (6)

const ensureTables = once(async () => {
    await excuteQuery(`CREATE TABLE IF NOT EXISTS remote_settings (
        id TINYINT PRIMARY KEY DEFAULT 1, allow_managers TINYINT DEFAULT 0,
        updated_at DATETIME NULL, updated_by INT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery("INSERT IGNORE INTO remote_settings (id, allow_managers) VALUES (1, 0)");
    // Admin switch: let Managers & HR also see the day-wise mouse activity (off by default — Admins only)
    await excuteQuery("ALTER TABLE remote_settings ADD COLUMN show_activity TINYINT DEFAULT 0").catch(() => { });
    await excuteQuery(`CREATE TABLE IF NOT EXISTS remote_sessions (
        id VARCHAR(40) PRIMARY KEY, admin_id INT NOT NULL, admin_name VARCHAR(255) NULL,
        target_id INT NOT NULL, target_name VARCHAR(255) NULL, had_control TINYINT DEFAULT 1,
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP, ended_at DATETIME NULL, end_reason VARCHAR(30) NULL,
        INDEX idx_rs_admin (admin_id), INDEX idx_rs_target (target_id), INDEX idx_rs_started (started_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS device_activity (
        user_id INT PRIMARY KEY, name VARCHAR(255) NULL, device VARCHAR(255) NULL,
        idle_seconds INT DEFAULT 0, active TINYINT DEFAULT 1, updated_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // GBTDesk ID: a fixed number for each person's PC, like an AnyDesk address, so you can connect by typing it
    await excuteQuery(`CREATE TABLE IF NOT EXISTS remote_codes (
        user_id INT PRIMARY KEY, code VARCHAR(12) NOT NULL UNIQUE, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // Day-wise activity: how many seconds each person was active (moving mouse / typing) vs idle, per day.
    // Built up from the activity heartbeat. Admins read it in Users → History → Mouse activity. No mouse path is stored.
    await excuteQuery(`CREATE TABLE IF NOT EXISTS activity_daily (
        user_id INT NOT NULL, day DATE NOT NULL, active_seconds INT DEFAULT 0, idle_seconds INT DEFAULT 0,
        first_at DATETIME NULL, last_at DATETIME NULL,
        PRIMARY KEY (user_id, day), INDEX idx_ad_day (day)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // Each stretch of work or of no mouse/keyboard (from–to), for the full day report. Only times are kept, no mouse path.
    await excuteQuery(`CREATE TABLE IF NOT EXISTS activity_spans (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, day DATE NOT NULL,
        kind VARCHAR(8) NOT NULL, start_at DATETIME NOT NULL, end_at DATETIME NOT NULL,
        INDEX idx_as_user_day (user_id, day)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** This person's fixed 9-digit GBTDesk ID (made once, then kept). */
const codeFor = async (userId) => {
    const have = (await excuteQuery("SELECT code FROM remote_codes WHERE user_id = ?", [userId]).catch(() => []))?.[0];
    if (have?.code) return have.code;
    for (let i = 0; i < 8; i++) {
        const code = String(100000000 + Math.floor(Math.random() * 899999999)); // 9 digits, no leading zero
        // IGNORE: a second request at the same moment (or a code already taken) is a normal answer, not a database error
        const made = await excuteQuery("INSERT IGNORE INTO remote_codes (user_id, code) VALUES (?, ?)", [userId, code]).catch(() => null);
        if (made?.affectedRows) return code;
        const again = (await excuteQuery("SELECT code FROM remote_codes WHERE user_id = ?", [userId]).catch(() => []))?.[0]; if (again?.code) return again.code;
    }
    return String(userId).padStart(9, "0");
};

const iceServers = () => {
    const list = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
    if (process.env.TURN_URL) {
        list.push({ urls: process.env.TURN_URL.split(",").map((u) => u.trim()), username: process.env.TURN_USERNAME || "", credential: process.env.TURN_PASSWORD || "" });
    }
    return list;
};

// ---------- live state (in memory, per workspace) ----------
const devices = new WorkspaceMap(); // userId -> { id, name, type, device, can_control, socketId, idle_seconds, active, since, last_activity_at }
const sessions = new WorkspaceMap(); // sessionId -> { id, admin_id, admin_name, admin_socket, target_id, target_name, target_socket, control }
let io = null;

const ADMIN_WALL = "remote_wall_admin"; // Admins only — they are the only ones who see activity (mouse/idle) tracking
const MANAGER_WALL = "remote_wall_mgr"; // Allowed Managers watching GBTDesk — they get the PC list WITHOUT any activity tracking
// Managers (and anyone who is not an Admin) must not know a PC's activity is tracked: hide idle/active for them.
const stripActivity = (d) => ({ ...publicDevice(d), active: null, idle_seconds: 0, last_activity_at: null });

const publicDevice = (d) => ({
    id: d.id, name: d.name, type: d.type, device: d.device || "Desktop", code: d.code || "",
    can_control: !!d.can_control, online: true, idle_seconds: d.idle_seconds || 0,
    active: d.active !== false, last_activity_at: d.last_activity_at || null, since: d.since || null,
});

let allowManagersCache = null;
const allowManagers = async () => {
    if (allowManagersCache !== null) return allowManagersCache;
    const row = (await excuteQuery("SELECT allow_managers FROM remote_settings WHERE id = 1").catch(() => []))?.[0];
    allowManagersCache = !!(row && Number(row.allow_managers));
    return allowManagersCache;
};
let showActivityCache = null;
// Is the "let Managers & HR see mouse activity" switch on? (Admins always see it; this is only for types 2 and 3.)
const showActivity = async () => {
    if (showActivityCache !== null) return showActivityCache;
    const row = (await excuteQuery("SELECT show_activity FROM remote_settings WHERE id = 1").catch(() => []))?.[0];
    showActivityCache = !!(row && Number(row.show_activity));
    return showActivityCache;
};
// May this user see mouse activity at all? Admin: always. Manager/HR: only when the Admin switch is on.
const canSeeActivity = async (user) => {
    const t = Number(user?.type);
    if (t === 1) return true;
    if (t === 2 || t === 3) return await showActivity();
    return false;
};
const clearSettingsCache = () => { allowManagersCache = null; showActivityCache = null; };

/** May `user` (the connector) open a remote session to the device `target`? */
const mayConnect = async (user, target) => {
    if (!target || !target.can_control) return false;
    if (Number(user.type) === 1) return true; // Admin: any office PC
    if (Number(user.type) === 3 && (await allowManagers())) return Number(target.type) === 4; // Manager: staff only, if allowed
    return false;
};

const sessionsOf = (userId) => [...sessions.values()].filter((s) => s.admin_id === userId || s.target_id === userId);

const endSession = async (s, reason = "ended") => {
    if (!sessions.has(s.id)) return;
    sessions.delete(s.id);
    io?.to(s.admin_socket).emit("remote_ended", { session_id: s.id, reason });
    io?.to(s.target_socket).emit("remote_ended", { session_id: s.id, reason });
    await excuteQuery("UPDATE remote_sessions SET ended_at = NOW(), end_reason = ? WHERE id = ? AND ended_at IS NULL", [String(reason).slice(0, 30), s.id]).catch(() => { });
};

/** Push the whole office-PC list to the watchers room (Admins / allowed Managers). */
const pushWall = () => {
    const list = [...devices.values()];
    io?.to(ADMIN_WALL).emit("remote_devices", { devices: list.map(publicDevice) }); // Admins: full, with activity
    io?.to(MANAGER_WALL).emit("remote_devices", { devices: list.map(stripActivity) }); // Managers: no activity
};

/**
 * Keep the from–to stretches: extend the current one while nothing changes, start a new one when the PC turns
 * active ↔ idle or after a gap (PC off or asleep). An idle stretch starts when input really stopped (now − idle time),
 * so the active stretch before it is cut back to that moment.
 */
const SPAN_GAP = 150 * 1000;
const sqlTime = (ms) => Math.floor(ms / 1000);
// Days follow the company time zone (Settings → Company time zone), not the server's clock: work at 11 pm New York
// time counts on that New York day. Moments themselves are stored as always and shown in the company zone.
const companyDay = async (ms) => CompanyTime.ymdIn(await CompanyTime.companyTz(), new Date(ms));
const logSpan = async (dev, now, idle) => {
    const kind = dev.active ? "active" : "idle";
    const cur = dev.span;
    const sameDay = cur && (cur.day || await companyDay(cur.startMs)) === await companyDay(now);
    if (cur && cur.kind === kind && sameDay && now - cur.endMs <= SPAN_GAP) {
        cur.endMs = now;
        await excuteQuery("UPDATE activity_spans SET end_at = FROM_UNIXTIME(?) WHERE id = ?", [sqlTime(now), cur.id]);
        return;
    }
    let start = cur && sameDay && now - cur.endMs <= SPAN_GAP ? cur.endMs : now;
    if (kind === "idle" && cur && cur.kind === "active" && sameDay && now - cur.endMs <= SPAN_GAP) {
        start = Math.max(cur.startMs, now - idle * 1000);
        await excuteQuery("UPDATE activity_spans SET end_at = FROM_UNIXTIME(?) WHERE id = ?", [sqlTime(start), cur.id]);
    }
    const day = await companyDay(start);
    const r = await excuteQuery("INSERT INTO activity_spans (user_id, day, kind, start_at, end_at) VALUES (?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?))",
        [dev.id, day, kind, sqlTime(start), sqlTime(now)]);
    dev.span = { id: r.insertId, kind, startMs: start, endMs: now, day };
};

// ---------- socket events (called once per connection) ----------
const register = (ioServer, socket) => {
    io = ioServer;
    const me = () => socket.data.user;
    const reply = (ack, data) => typeof ack === "function" && ack(data);
    const guard = (fn) => async (data, ack) => {
        try {
            const user = me();
            if (!user || user.guest) return reply(ack, { ok: false, message: "Please sign in again" });
            await ensureTables();
            await fn(data || {}, ack, user);
        } catch (e) {
            reply(ack, { ok: false, message: e.message || "Remote error" });
        }
    };

    // The desktop app says "this PC is here and can be controlled" right after sign-in.
    socket.on("remote_here", guard(async (d, ack, user) => {
        if (!CONTROLLABLE_TYPES.includes(Number(user.type))) return reply(ack, { ok: false });
        const existing = devices.get(user.id);
        const code = await codeFor(user.id);
        const dev = {
            id: user.id, name: user.name || user.username, type: Number(user.type), code,
            device: String(d.device || existing?.device || "Desktop").slice(0, 120),
            can_control: !!d.can_control, socketId: socket.id,
            idle_seconds: existing?.idle_seconds || 0, active: true, last_tick: Date.now(), span: existing?.span,
            since: existing?.since || new Date().toISOString(), last_activity_at: new Date().toISOString(),
        };
        devices.set(user.id, dev);
        socket.data.remoteHere = true;
        await excuteQuery(
            `INSERT INTO device_activity (user_id, name, device, idle_seconds, active, updated_at)
             VALUES (?, ?, ?, 0, 1, NOW()) ON DUPLICATE KEY UPDATE name = VALUES(name), device = VALUES(device), active = 1, updated_at = NOW()`,
            [user.id, dev.name, dev.device]).catch(() => { });
        pushWall();
        reply(ack, { ok: true, code }); // the device shows this as "Your GBTDesk ID"
    }));

    // Every ~20s the desktop app reports how long the PC has been idle (feature 2: who is actually working).
    socket.on("remote_activity", guard(async (d, ack, user) => {
        const dev = devices.get(user.id);
        if (!dev || dev.socketId !== socket.id) return;
        const idle = Math.max(0, Math.min(86400, parseInt(d.idle_seconds, 10) || 0));
        dev.idle_seconds = idle;
        dev.active = idle < ACTIVE_WITHIN;
        if (dev.active) dev.last_activity_at = new Date().toISOString();
        io?.to(ADMIN_WALL).emit("remote_activity_update", { user_id: user.id, idle_seconds: idle, active: dev.active, last_activity_at: dev.last_activity_at }); // Admins only — activity tracking is not shown to anyone else
        await excuteQuery("UPDATE device_activity SET idle_seconds = ?, active = ?, updated_at = NOW() WHERE user_id = ?", [idle, dev.active ? 1 : 0, user.id]).catch(() => { });
        // Add the time since the last heartbeat to today's active or idle tally (for the day-wise Mouse activity report).
        // Cap the gap so a closed laptop or a long sleep does not count as hours of work.
        const now = Date.now();
        const delta = Math.min(Math.max(0, Math.round((now - (dev.last_tick || now)) / 1000)), 150);
        dev.last_tick = now;
        if (delta > 0) {
            const col = dev.active ? "active_seconds" : "idle_seconds";
            await excuteQuery(
                `INSERT INTO activity_daily (user_id, day, ${col}, first_at, last_at) VALUES (?, ?, ?, NOW(), NOW())
                 ON DUPLICATE KEY UPDATE ${col} = ${col} + VALUES(${col}), last_at = NOW()`,
                [user.id, await companyDay(now), delta]).catch(() => { });
        }
        await logSpan(dev, now, idle).catch(() => { });
    }));

    // Admin opens / closes the office-PCs screen: start / stop getting live updates.
    socket.on("remote_watch", guard(async (d, ack, user) => {
        if (Number(user.type) !== 1 && !(Number(user.type) === 3 && await allowManagers())) return reply(ack, { ok: false, message: "Not allowed" });
        const isAdmin = Number(user.type) === 1;
        socket.join(isAdmin ? ADMIN_WALL : MANAGER_WALL); // only Admins get the activity-tracking feed
        reply(ack, { ok: true, devices: [...devices.values()].map(isAdmin ? publicDevice : stripActivity), can_control_managers: await allowManagers(), i_am_admin: isAdmin });
    }));
    socket.on("remote_unwatch", () => { socket.leave(ADMIN_WALL); socket.leave(MANAGER_WALL); });

    // Admin asks to connect to a staff PC.
    socket.on("remote_connect", guard(async (d, ack, user) => {
        // Connect by the PC's GBTDesk ID (AnyDesk-style), or by its user id from the address book
        let target;
        if (d.code) {
            const want = String(d.code).replace(/\D/g, "");
            target = want ? [...devices.values()].find((x) => String(x.code || "").replace(/\D/g, "") === want) : null;
            if (!target) return reply(ack, { ok: false, message: "No online PC has that ID" });
        } else {
            target = devices.get(parseInt(d.target_user_id, 10) || 0);
            if (!target) return reply(ack, { ok: false, message: "That PC is offline" });
        }
        if (target.id === user.id) return reply(ack, { ok: false, message: "That is your own PC" });
        if (!(await mayConnect(user, target))) return reply(ack, { ok: false, message: "You are not allowed to connect to this PC" });
        // One live session per target at a time
        for (const s of sessionsOf(target.id)) await endSession(s, "replaced");
        const id = require("crypto").randomUUID();
        const s = {
            id, admin_id: user.id, admin_name: user.name || user.username, admin_socket: socket.id,
            target_id: target.id, target_name: target.name, target_socket: target.socketId, control: true,
        };
        sessions.set(id, s);
        await excuteQuery("INSERT INTO remote_sessions (id, admin_id, admin_name, target_id, target_name, had_control) VALUES (?, ?, ?, ?, ?, 1)",
            [id, s.admin_id, s.admin_name, s.target_id, s.target_name]).catch(() => { });
        // Tell the staff PC to show the banner and start sharing its screen
        io?.to(target.socketId).emit("remote_session_start", { session_id: id, by: { id: user.id, name: s.admin_name }, control: true });
        reply(ack, { ok: true, session_id: id, iceServers: iceServers(), target: publicDevice(target) });
    }));

    // Connection set-up messages (offer / answer / ICE), relayed to the other side of this session only.
    socket.on("remote_signal", ({ session_id, data } = {}) => {
        const user = me();
        if (!user || !session_id) return;
        const s = sessions.get(session_id);
        if (!s || (s.admin_id !== user.id && s.target_id !== user.id)) return;
        const to = s.admin_id === user.id ? s.target_socket : s.admin_socket;
        io?.to(to).emit("remote_signal", { session_id, data });
    });

    // Either side ends the session (Admin closes the view, or the staff PC stops it).
    socket.on("remote_disconnect", guard(async (d) => {
        const s = sessions.get(d.session_id);
        if (!s) return;
        const user = me();
        if (s.admin_id !== user.id && s.target_id !== user.id) return;
        const fromTarget = user.id === s.target_id;
        const reason = fromTarget ? (["no_screen", "stopped_by_user"].includes(d.reason) ? d.reason : "stopped_by_user") : "ended";
        await endSession(s, reason);
    }));

    socket.on("disconnect", async () => {
        const user = socket.data.user;
        if (!user || user.guest) return;
        // End any sessions this socket was part of
        for (const s of sessionsOf(user.id)) {
            if (s.admin_socket === socket.id || s.target_socket === socket.id) await endSession(s, "disconnected");
        }
        const dev = devices.get(user.id);
        if (dev && dev.socketId === socket.id) {
            devices.delete(user.id);
            await excuteQuery("UPDATE device_activity SET active = 0, updated_at = NOW() WHERE user_id = ?", [user.id]).catch(() => { });
            io?.to(ADMIN_WALL).emit("remote_device_gone", { user_id: user.id });
            io?.to(MANAGER_WALL).emit("remote_device_gone", { user_id: user.id });
        }
    });
};

// ---------- HTTP endpoints ----------
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const adminOnly = (req, reply) => { if (Number(req.userdata?.type) !== 1) { fail(reply, "Admins only"); return false; } return true; };

/** Admin screen: settings + the office PCs that are currently online, with their activity. */
async function GetRemoteSettings(req, reply) {
    if (Number(req.userdata?.type) !== 1 && Number(req.userdata?.type) !== 3) return fail(reply, "Not allowed");
    await ensureTables();
    return ok(reply, { allow_managers: await allowManagers(), i_am_admin: Number(req.userdata?.type) === 1 });
}

async function SaveRemoteSettings(req, reply) {
    if (!adminOnly(req, reply)) return;
    await ensureTables();
    const b = body(req);
    // Update only the switches that were sent (so saving one does not reset the other).
    if (b.allow_managers !== undefined) await excuteQuery("UPDATE remote_settings SET allow_managers = ?, updated_at = NOW(), updated_by = ? WHERE id = 1", [b.allow_managers ? 1 : 0, req.userdata.id]);
    if (b.show_activity !== undefined) await excuteQuery("UPDATE remote_settings SET show_activity = ?, updated_at = NOW(), updated_by = ? WHERE id = 1", [b.show_activity ? 1 : 0, req.userdata.id]);
    clearSettingsCache();
    return ok(reply, { allow_managers: await allowManagers(), show_activity: await showActivity() });
}

/** Does the signed-in person get to see mouse activity, and (for the Admin toggle) is it on for Managers & HR? */
async function GetActivityAccess(req, reply) {
    await ensureTables();
    return ok(reply, {
        can_see: await canSeeActivity(req.userdata),
        i_am_admin: Number(req.userdata?.type) === 1,
        show_activity: await showActivity(),
    });
}

/** One person's active vs idle minutes for one day (Attendance sheet mouse icon). Admins always; Managers/HR only when the Admin switch is on. */
async function GetDayActivity(req, reply) {
    await ensureTables();
    if (!(await canSeeActivity(req.userdata))) return fail(reply, "Not allowed");
    const uid = parseInt(body(req).user_id, 10) || 0;
    const date = String(body(req).date || "").slice(0, 10);
    if (!uid || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(reply, "Need a user and a date");
    const row = (await excuteQuery("SELECT active_seconds, idle_seconds, first_at, last_at FROM activity_daily WHERE user_id = ? AND day = ?", [uid, date]).catch(() => []))?.[0];
    const spans = (await excuteQuery("SELECT kind, start_at, end_at FROM activity_spans WHERE user_id = ? AND day = ? ORDER BY start_at", [uid, date]).catch(() => [])) || [];
    const iso = (v) => new Date(v).toISOString();
    return ok(reply, row
        ? { has: true, spans: spans.filter((x) => +new Date(x.end_at) > +new Date(x.start_at)).map((x) => ({ kind: x.kind, from: iso(x.start_at), to: iso(x.end_at) })), active_mins: Math.round((Number(row.active_seconds) || 0) / 60), idle_mins: Math.round((Number(row.idle_seconds) || 0) / 60), first_at: row.first_at ? new Date(row.first_at).toISOString() : null, last_at: row.last_at ? new Date(row.last_at).toISOString() : null }
        : { has: false });
}

/** Activity of everyone's PC (last known) — Admins only. No other role may see mouse/idle tracking. */
async function GetDeviceActivity(req, reply) {
    if (!adminOnly(req, reply)) return;
    await ensureTables();
    const rows = await excuteQuery(
        `SELECT a.user_id, a.name, a.device, a.idle_seconds, a.active, a.updated_at, u.type
         FROM device_activity a JOIN user u ON u.id = a.user_id
         WHERE u.status = 1 ORDER BY a.active DESC, a.updated_at DESC`).catch(() => []);
    return ok(reply, { rows: rows || [] });
}

/** Audit log: who remote-connected to whom (Admins only). */
async function GetRemoteLog(req, reply) {
    if (!adminOnly(req, reply)) return;
    await ensureTables();
    const rows = await excuteQuery(
        `SELECT id, admin_id, admin_name, target_id, target_name, had_control, started_at, ended_at, end_reason
         FROM remote_sessions ORDER BY started_at DESC LIMIT 300`).catch(() => []);
    return ok(reply, { rows: rows || [] });
}

module.exports = { ensureTables, register, GetRemoteSettings, SaveRemoteSettings, GetDeviceActivity, GetRemoteLog, GetActivityAccess, GetDayActivity };
