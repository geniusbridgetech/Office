const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ROLES, canManageUserType } = require("../../../Utils/Security");
const CompanyTime = require("../../../Utils/CompanyTime");

/**
 * Shifts: a named day plan (start, end and any breaks) assigned to staff.
 *   Admin  → creates, edits and deletes any shift; assigns to HR, Managers and Users
 *   HR     → creates shifts, edits/deletes the ones they created; assigns to Managers and Users
 *   Manager / User → only see their own shift. Candidates never see shifts.
 * Users with no shift keep the default night plan (DEFAULT_SHIFT).
 */

// Most breaks a shift can have: attendance stores one out/in pair per break (break1 … break5)
const MAX_BREAKS = 5;
// Power hours: quiet, fast-work times inside a shift. The app fills the screen with a popup when one starts.
const MAX_POWER_HOURS = 6;
const POWER_TITLE = "Power hour has started";
const POWER_MESSAGE = "Stay quiet and work fast.";
// A second popup shows when the power hour ends
const POWER_END_TITLE = "Power hour is over";
const POWER_END_MESSAGE = "Good work. Back to normal pace.";
// Who sees the popup: Admin or Manager switch it per group (shift_settings, k = 'power_hour_audience')
const POWER_AUDIENCE = { hr: true, recruiter: true, sales: true };

const DEFAULT_SHIFT = {
    id: null,
    name: "Default night shift",
    start_time: "18:30",
    end_time: "03:30",
    grace_mins: 5,
    breaks: [
        { name: "Tea break", start: "20:30", end: "20:45" },
        { name: "Dinner break", start: "22:30", end: "23:15" },
        { name: "Night tea", start: "01:30", end: "01:45" },
    ],
    is_default: true,
};

// Who each role can give a shift to (never candidates, never themselves' peers above them)
const ASSIGNABLE = {
    [ROLES.ADMIN]: [ROLES.SUPER, ROLES.MANAGER, ROLES.USER],
    [ROLES.SUPER]: [ROLES.MANAGER, ROLES.USER],
};
const canEditShifts = (type) => [ROLES.ADMIN, ROLES.SUPER].includes(Number(type));

const ensureShiftTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS shifts (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(80) NOT NULL,
            start_time VARCHAR(5) NOT NULL,
            end_time VARCHAR(5) NOT NULL,
            grace_mins INT NOT NULL DEFAULT 5,
            breaks TEXT NULL,
            created_by INT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).catch((e) => console.warn("shifts table notice:", e.message));
    // Admin-edited default plan (for people with no shift) lives here under k = 'default_shift'
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS shift_settings (
            k VARCHAR(50) NOT NULL PRIMARY KEY,
            v TEXT NULL,
            updated_by INT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).catch((e) => console.warn("shift_settings table notice:", e.message));
    // The zone a shift's times were written in (empty = the office's first zone, CompanyTime.DEFAULT_TZ)
    await excuteQuery("SELECT time_zone FROM shifts LIMIT 1").catch(async () => {
        await excuteQuery("ALTER TABLE shifts ADD COLUMN time_zone VARCHAR(64) NULL").catch(() => { });
        // Once, when this column is added: a shift saved AFTER the company zone was last changed was typed in
        // that zone; older ones were typed in the office's first zone (left empty).
        try {
            const [z] = await excuteQuery("SELECT v, date_updated FROM office_settings WHERE k = 'company_time_zone' LIMIT 1");
            if (z && CompanyTime.isValidTz(z.v) && z.v !== CompanyTime.DEFAULT_TZ) {
                await excuteQuery("UPDATE shifts SET time_zone = ?, updated_at = updated_at WHERE updated_at > ?", [z.v, z.date_updated]);
                const [d] = await excuteQuery("SELECT v FROM shift_settings WHERE k = 'default_shift' AND updated_at > ? LIMIT 1", [z.date_updated]);
                const saved = d?.v ? JSON.parse(d.v) : null;
                if (saved && !saved.time_zone) {
                    await excuteQuery("UPDATE shift_settings SET v = ?, updated_at = updated_at WHERE k = 'default_shift'", [JSON.stringify({ ...saved, time_zone: z.v })]);
                }
            }
        } catch { /* no company zone saved yet: every shift is in the office's first zone */ }
    });
    // Auto close: a time after the shift ends when a day nobody ended is closed by the server (AutoClose.js)
    // (asks for the column list first, so a server that does not have the column yet logs no query error)
    const hasAutoClose = await excuteQuery("SHOW COLUMNS FROM shifts LIKE 'auto_close'").catch(() => []);
    if (!hasAutoClose.length) await excuteQuery("ALTER TABLE shifts ADD COLUMN auto_close VARCHAR(5) NULL").catch(() => { });
    const hasPowerHours = await excuteQuery("SHOW COLUMNS FROM shifts LIKE 'power_hours'").catch(() => []);
    if (!hasPowerHours.length) await excuteQuery("ALTER TABLE shifts ADD COLUMN power_hours TEXT NULL").catch(() => { });
    await excuteQuery("SELECT shift_id FROM user LIMIT 1").catch(async () => {
        await excuteQuery("ALTER TABLE user ADD COLUMN shift_id INT NULL").catch(() => { });
    });
});

// ---------- time helpers (HH:MM, 24h, shifts may cross midnight) ----------
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const toMins = (t) => {
    const m = HHMM.exec(String(t || ""));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const span = (a, b) => ((toMins(b) - toMins(a)) % 1440 + 1440) % 1440;
// Minutes from the shift start, wrapping past midnight
const offset = (start, t) => span(start, t);

/** Gross minutes (start → end), planned break minutes and net target minutes for a shift. */
const shiftTargets = (shift) => {
    const gross = span(shift.start_time, shift.end_time);
    const breakMins = (shift.breaks || []).reduce((s, b) => s + span(b.start, b.end), 0);
    return { gross, breakMins, net: Math.max(0, gross - breakMins) };
};

// ---------- time zone ----------
// Every shift remembers the zone its times were typed in. When the company zone is another one (the Admin
// switched the CRM to US time, say), the times are moved to the company zone, so a shift is always read in the
// same zone as the clock and the punches: 7:30 PM in India is shown and used as 9:00 AM in New York.
const zoneOffsetMins = (tz, d) => {
    const p = CompanyTime.partsIn(tz, d);
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - d.getTime()) / 60000);
};
const moveTime = (t, delta) => {
    const v = toMins(t);
    if (v == null || !delta) return t;
    const n = ((v + delta) % 1440 + 1440) % 1440;
    return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
};
/** A shift with its times moved from the zone they were written in to another zone. */
const shiftInZone = (shift, toTz) => {
    if (!shift) return shift;
    const fromTz = CompanyTime.isValidTz(shift.time_zone) ? shift.time_zone : CompanyTime.DEFAULT_TZ;
    const now = new Date();
    const delta = fromTz === toTz ? 0 : zoneOffsetMins(toTz, now) - zoneOffsetMins(fromTz, now);
    return {
        ...shift,
        start_time: moveTime(shift.start_time, delta),
        end_time: moveTime(shift.end_time, delta),
        breaks: (shift.breaks || []).map((b) => ({ ...b, start: moveTime(b.start, delta), end: moveTime(b.end, delta) })),
        power_hours: (shift.power_hours || []).map((p) => ({ ...p, start: moveTime(p.start, delta), end: moveTime(p.end, delta) })),
        auto_close: shift.auto_close ? moveTime(shift.auto_close, delta) : null,
        time_zone: toTz,
    };
};

const parseBreaks = (raw) => {
    if (Array.isArray(raw)) return raw;
    try { const v = JSON.parse(raw || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
};
const rowToShift = (r) => r && ({
    id: r.id,
    name: r.name,
    start_time: r.start_time,
    end_time: r.end_time,
    grace_mins: Number(r.grace_mins) || 0,
    breaks: parseBreaks(r.breaks),
    power_hours: parseBreaks(r.power_hours),
    auto_close: toMins(r.auto_close) == null ? null : r.auto_close,
    time_zone: r.time_zone || null,
    created_by: r.created_by,
    ...(r.created_by_name !== undefined ? { created_by_name: r.created_by_name } : {}),
});

/** Checks and cleans a shift from the client. Returns { shift } or { error }. */
const validateShift = (d = {}) => {
    const name = String(d.name || "").trim().replace(/\s+/g, " ");
    if (!name || name.length > 80) return { error: "Give the shift a name (up to 80 characters)." };
    const start_time = String(d.start_time || "").trim();
    const end_time = String(d.end_time || "").trim();
    if (toMins(start_time) == null || toMins(end_time) == null) return { error: "Start and end times must be in HH:MM (24-hour) format." };
    if (start_time === end_time) return { error: "Start and end times cannot be the same." };
    const grace = d.grace_mins === undefined || d.grace_mins === "" ? 5 : Number(d.grace_mins);
    if (!Number.isInteger(grace) || grace < 0 || grace > 120) return { error: "Grace minutes must be a whole number from 0 to 120." };
    if (d.breaks !== undefined && !Array.isArray(d.breaks)) return { error: "Breaks must be a list." };
    const rawBreaks = d.breaks || [];
    if (rawBreaks.length > MAX_BREAKS) return { error: `A shift can have at most ${MAX_BREAKS} breaks.` };

    const length = span(start_time, end_time);
    const breaks = [];
    for (const [i, b] of rawBreaks.entries()) {
        const bn = String(b?.name || "").trim().replace(/\s+/g, " ") || `Break ${i + 1}`;
        if (bn.length > 40) return { error: `Break ${i + 1}: name is too long (40 characters max).` };
        const bs = String(b?.start || "").trim();
        const be = String(b?.end || "").trim();
        if (toMins(bs) == null || toMins(be) == null) return { error: `${bn}: times must be in HH:MM (24-hour) format.` };
        const os = offset(start_time, bs);
        const oe = offset(start_time, be);
        if (os >= oe || oe > length) return { error: `${bn} must start and end inside the shift (${start_time} – ${end_time}).` };
        breaks.push({ name: bn, start: bs, end: be, _o: os, _e: oe });
    }
    // In shift order, no overlaps
    breaks.sort((a, b) => a._o - b._o);
    for (let i = 1; i < breaks.length; i++) {
        if (breaks[i]._o < breaks[i - 1]._e) return { error: `${breaks[i - 1].name} and ${breaks[i].name} overlap.` };
    }
    // Power hours: inside the shift, in shift order, no overlaps; each has its own popup title and message
    if (d.power_hours !== undefined && d.power_hours !== null && !Array.isArray(d.power_hours)) return { error: "Power hours must be a list." };
    const rawPower = d.power_hours || [];
    if (rawPower.length > MAX_POWER_HOURS) return { error: `A shift can have at most ${MAX_POWER_HOURS} power hours.` };
    const power = [];
    for (const [i, p] of rawPower.entries()) {
        const label = `Power hour ${i + 1}`;
        const title = String(p?.title || "").trim().replace(/\s+/g, " ") || POWER_TITLE;
        const message = String(p?.message || "").trim().replace(/\s+/g, " ") || POWER_MESSAGE;
        if (title.length > 60) return { error: `${label}: the title is too long (60 characters max).` };
        if (message.length > 200) return { error: `${label}: the message is too long (200 characters max).` };
        const end_title = String(p?.end_title || "").trim().replace(/\s+/g, " ") || POWER_END_TITLE;
        const end_message = String(p?.end_message || "").trim().replace(/\s+/g, " ") || POWER_END_MESSAGE;
        if (end_title.length > 60) return { error: `${label}: the end title is too long (60 characters max).` };
        if (end_message.length > 200) return { error: `${label}: the end message is too long (200 characters max).` };
        const ps = String(p?.start || "").trim();
        const pe = String(p?.end || "").trim();
        if (toMins(ps) == null || toMins(pe) == null) return { error: `${label}: set a start and an end time.` };
        const os = offset(start_time, ps);
        const oe = offset(start_time, pe);
        if (os >= oe || oe > length) return { error: `${label} must start and end inside the shift (${start_time} – ${end_time}).` };
        power.push({ start: ps, end: pe, title, message, end_title, end_message, _o: os, _e: oe });
    }
    power.sort((a, b) => a._o - b._o);
    for (let i = 1; i < power.length; i++) {
        if (power[i]._o < power[i - 1]._e) return { error: `Two power hours overlap (${power[i - 1].start} – ${power[i - 1].end} and ${power[i].start} – ${power[i].end}).` };
    }
    const power_hours = power.map(({ start, end, title, message, end_title, end_message }) => ({ start, end, title, message, end_title, end_message }));
    // Auto close (optional): after the shift ends and before it starts again
    const auto_close = String(d.auto_close || "").trim() || null;
    if (auto_close) {
        if (toMins(auto_close) == null) return { error: "Auto close time must be in HH:MM (24-hour) format." };
        if (offset(start_time, auto_close) < length) return { error: `Auto close time must be after the shift ends (${end_time}) and before it starts again (${start_time}).` };
    }
    return {
        shift: { name, start_time, end_time, grace_mins: grace, breaks: breaks.map(({ name: n, start, end }) => ({ name: n, start, end })), power_hours, auto_close },
    };
};

/**
 * The admin-edited default plan, or null when it was never changed (then the built-in
 * DEFAULT_SHIFT and the original attendance rules apply).
 */
const getCustomDefaultShift = async () => {
    await ensureShiftTables();
    const [row] = await excuteQuery("SELECT v FROM shift_settings WHERE k = 'default_shift' LIMIT 1").catch(() => []);
    const tz = await CompanyTime.companyTz();
    // Never edited: the built-in plan, moved to the company zone when that is not the office's first zone
    const builtIn = () => (tz === CompanyTime.DEFAULT_TZ ? null : { ...shiftInZone(DEFAULT_SHIFT, tz), customized: false });
    if (!row?.v) return builtIn();
    try {
        const saved = JSON.parse(row.v);
        const { shift } = validateShift(saved);
        return shift ? { ...shiftInZone({ ...shift, time_zone: saved.time_zone }, tz), id: null, is_default: true, customized: true } : builtIn();
    } catch { return builtIn(); }
};
/** The default plan people with no shift follow (edited or built-in), in the company zone. */
const getDefaultShift = async () => (await getCustomDefaultShift()) || { ...DEFAULT_SHIFT, customized: false, time_zone: CompanyTime.DEFAULT_TZ };

/** The shift assigned to a user, or null (callers fall back to the default plan). */
const getShiftForUser = async (userId) => {
    if (!userId) return null;
    await ensureShiftTables();
    const rows = await excuteQuery(
        "SELECT s.* FROM user u JOIN shifts s ON s.id = u.shift_id WHERE u.id = ? LIMIT 1", [userId]
    ).catch(() => []);
    return rows?.[0] ? shiftInZone(rowToShift(rows[0]), await CompanyTime.companyTz()) : null;
};

/** Map of user id → shift for many users (one query). */
const getShiftsForUsers = async (userIds) => {
    const ids = [...new Set((userIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    const map = new Map();
    if (!ids.length) return map;
    await ensureShiftTables();
    const rows = await excuteQuery(
        `SELECT u.id AS uid, s.* FROM user u JOIN shifts s ON s.id = u.shift_id WHERE u.id IN (${ids.map(() => "?").join(",")})`, ids
    ).catch(() => []);
    const tz = await CompanyTime.companyTz();
    for (const r of rows || []) map.set(Number(r.uid), shiftInZone(rowToShift(r), tz));
    return map;
};

// ---------- power hour popup: who sees it ----------
/** The saved switches ({ hr, recruiter, sales }); every group sees the popup until one is switched off. */
const getPowerAudience = async () => {
    await ensureShiftTables();
    const [row] = await excuteQuery("SELECT v FROM shift_settings WHERE k = 'power_hour_audience' LIMIT 1").catch(() => []);
    let saved = {};
    try { saved = JSON.parse(row?.v || "{}") || {}; } catch { saved = {}; }
    const out = {};
    for (const k of Object.keys(POWER_AUDIENCE)) out[k] = saved[k] === undefined ? POWER_AUDIENCE[k] : !!saved[k];
    return out;
};
const canEditPowerAudience = (type) => [ROLES.ADMIN, ROLES.MANAGER].includes(Number(type));
/**
 * Does this person get the power hour popup? Admin and Managers always do (when their own shift has a power hour).
 * HR, Sales (Users in the Sales department) and Recruiters (every other User) follow the switches.
 */
const seesPowerPopup = async (userdata) => {
    const type = Number(userdata?.type) || 0;
    if (type === ROLES.ADMIN || type === ROLES.MANAGER) return true;
    if (type !== ROLES.SUPER && type !== ROLES.USER) return false;
    const audience = await getPowerAudience();
    if (type === ROLES.SUPER) return audience.hr;
    const [u] = await excuteQuery("SELECT team FROM user WHERE id = ? LIMIT 1", [userdata.id]).catch(() => []);
    return String(u?.team || "").toUpperCase() === "SALES" ? audience.sales : audience.recruiter;
};

const deny = (reply, message = "You do not have permission to manage shifts.") =>
    reply.code(403).send({ error: "True", message });
const bad = (reply, message) => reply.send({ error: "True", message });
const actorType = (req) => Number(req.userdata?.type) || 0;

/** List shifts. Admin/HR: every shift with its people. Manager/User: only their own. */
const GetShifts = async (req, reply) => {
    try {
        const type = actorType(req);
        if (type === ROLES.CANDIDATE || !type) return deny(reply, "Shifts are not available for this account.");
        await ensureShiftTables();

        if (!canEditShifts(type)) {
            const mine = await getShiftForUser(req.userdata.id);
            const sees = await seesPowerPopup(req.userdata);
            const hide = (s) => (s && !sees ? { ...s, power_hours: [] } : s);
            return reply.send({ error: "False", data: { shifts: mine ? [hide(mine)] : [], can_edit: false, can_edit_default: false, default_shift: hide(await getDefaultShift()), max_breaks: MAX_BREAKS, max_power_hours: MAX_POWER_HOURS, power_audience: await getPowerAudience(), can_edit_power_audience: canEditPowerAudience(type), time_zone: await CompanyTime.companyTz() } });
        }

        const rows = await excuteQuery(
            `SELECT s.*, c.name AS created_by_name FROM shifts s LEFT JOIN user c ON c.id = s.created_by ORDER BY s.name ASC`
        );
        const visible = ASSIGNABLE[type];
        const people = await excuteQuery(
            `SELECT id, name, username, type, team, shift_id FROM user
             WHERE shift_id IS NOT NULL AND (status != 2 OR status IS NULL) AND type IN (${visible.map(() => "?").join(",")})`,
            visible
        );
        const tz = await CompanyTime.companyTz();
        const shifts = (rows || []).map((r) => {
            const s = shiftInZone(rowToShift(r), tz);
            const users = (people || []).filter((p) => Number(p.shift_id) === Number(s.id))
                .map(({ id, name, username, type: t, team }) => ({ id, name, username, type: t, team }));
            return { ...s, users, user_count: users.length, can_modify: type === ROLES.ADMIN || Number(s.created_by) === Number(req.userdata.id) };
        });
        return reply.send({ error: "False", data: { shifts, can_edit: true, can_edit_default: type === ROLES.ADMIN, default_shift: await getDefaultShift(), max_breaks: MAX_BREAKS, max_power_hours: MAX_POWER_HOURS, power_audience: await getPowerAudience(), can_edit_power_audience: canEditPowerAudience(type), assignable_types: visible, time_zone: tz } });
    } catch (err) {
        console.error("GetShifts error:", err);
        return reply.code(500).send({ error: "True", message: "Failed to load shifts" });
    }
};

/** The signed-in person's own shift (or the default plan). */
const GetMyShift = async (req, reply) => {
    try {
        const type = actorType(req);
        if (type === ROLES.CANDIDATE || !type) return deny(reply, "Shifts are not available for this account.");
        const mine = await getShiftForUser(req.userdata.id);
        const shift = mine || await getDefaultShift();
        // The popup follows the Admin / Manager switches: a group that is switched off gets no power hours at all
        const sees = await seesPowerPopup(req.userdata);
        return reply.send({ error: "False", data: { ...shift, power_hours: sees ? (shift.power_hours || []) : [], is_default: !mine, targets: shiftTargets(shift) } });
    } catch (err) {
        console.error("GetMyShift error:", err);
        return reply.code(500).send({ error: "True", message: "Failed to load your shift" });
    }
};

/** Create (no id) or edit (id) a shift. Admin: any. HR: create, and edit their own. */
const SaveShift = async (req, reply) => {
    try {
        const type = actorType(req);
        if (!canEditShifts(type)) return deny(reply);
        await ensureShiftTables();
        const d = req.body?.data || req.body || {};
        const { shift, error } = validateShift(d);
        if (error) return bad(reply, error);
        const tz = await CompanyTime.companyTz(); // the times were typed in the company zone

        if (d.id !== undefined && d.id !== null && d.id !== "") {
            const id = Number(d.id);
            if (!Number.isInteger(id) || id <= 0) return bad(reply, "Invalid shift.");
            const [existing] = await excuteQuery("SELECT id, created_by FROM shifts WHERE id = ? LIMIT 1", [id]);
            if (!existing) return bad(reply, "Shift not found.");
            if (type !== ROLES.ADMIN && Number(existing.created_by) !== Number(req.userdata.id)) {
                return deny(reply, "HR can only edit shifts they created.");
            }
            await excuteQuery(
                "UPDATE shifts SET name = ?, start_time = ?, end_time = ?, grace_mins = ?, breaks = ?, power_hours = ?, auto_close = ?, time_zone = ? WHERE id = ?",
                [shift.name, shift.start_time, shift.end_time, shift.grace_mins, JSON.stringify(shift.breaks), JSON.stringify(shift.power_hours), shift.auto_close, tz, id]
            );
            return reply.send({ error: "False", message: "Shift updated", data: { id, ...shift, targets: shiftTargets(shift) } });
        }

        const res = await excuteQuery(
            "INSERT INTO shifts (name, start_time, end_time, grace_mins, breaks, power_hours, auto_close, time_zone, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [shift.name, shift.start_time, shift.end_time, shift.grace_mins, JSON.stringify(shift.breaks), JSON.stringify(shift.power_hours), shift.auto_close, tz, req.userdata.id]
        );
        return reply.send({ error: "False", message: "Shift created", data: { id: res.insertId, ...shift, targets: shiftTargets(shift) } });
    } catch (err) {
        console.error("SaveShift error:", err);
        return reply.code(500).send({ error: "True", message: "Failed to save the shift" });
    }
};

/**
 * Admin only: change the default plan used by everyone with no shift ({ name, start_time, end_time,
 * grace_mins, breaks }), or { reset: true } to go back to the built-in 6:30 PM – 3:30 AM plan.
 */
const SaveDefaultShift = async (req, reply) => {
    try {
        if (actorType(req) !== ROLES.ADMIN) return deny(reply, "Only Admin can change the default shift.");
        await ensureShiftTables();
        const d = req.body?.data || req.body || {};
        if (d.reset === true) {
            await excuteQuery("DELETE FROM shift_settings WHERE k = 'default_shift'");
            const back = await getDefaultShift();
            return reply.send({ error: "False", message: "Default shift reset", data: { ...back, customized: false, targets: shiftTargets(back) } });
        }
        const { shift, error } = validateShift({ ...d, name: d.name || DEFAULT_SHIFT.name });
        if (error) return bad(reply, error);
        await excuteQuery(
            `INSERT INTO shift_settings (k, v, updated_by) VALUES ('default_shift', ?, ?)
             ON DUPLICATE KEY UPDATE v = VALUES(v), updated_by = VALUES(updated_by)`,
            [JSON.stringify({ ...shift, time_zone: await CompanyTime.companyTz() }), req.userdata.id]
        );
        return reply.send({ error: "False", message: "Default shift updated", data: { ...shift, id: null, is_default: true, customized: true, targets: shiftTargets(shift) } });
    } catch (err) {
        console.error("SaveDefaultShift error:", err);
        return reply.code(500).send({ error: "True", message: "Failed to save the default shift" });
    }
};

/** Admin or Manager: switch the power hour popup on or off for HR, Recruiters and Sales ({ hr, recruiter, sales }). */
const SavePowerHourAudience = async (req, reply) => {
    try {
        if (!canEditPowerAudience(actorType(req))) return deny(reply, "Only Admin or a Manager can choose who sees the power hour popup.");
        const d = req.body?.data || req.body || {};
        const next = await getPowerAudience();
        for (const k of Object.keys(POWER_AUDIENCE)) {
            if (d[k] === undefined) continue;
            if (typeof d[k] !== "boolean") return bad(reply, "Each switch must be on or off.");
            next[k] = d[k];
        }
        await excuteQuery(
            `INSERT INTO shift_settings (k, v, updated_by) VALUES ('power_hour_audience', ?, ?)
             ON DUPLICATE KEY UPDATE v = VALUES(v), updated_by = VALUES(updated_by)`,
            [JSON.stringify(next), req.userdata.id]
        );
        return reply.send({ error: "False", message: "Saved", data: next });
    } catch (err) {
        console.error("SavePowerHourAudience error:", err);
        return reply.code(500).send({ error: "True", message: "Failed to save who sees the power hour popup" });
    }
};

/** Delete a shift; its people go back to the default plan. Admin: any. HR: their own. */
const DeleteShift = async (req, reply) => {
    try {
        const type = actorType(req);
        if (!canEditShifts(type)) return deny(reply);
        await ensureShiftTables();
        const id = Number((req.body?.data || req.body || {}).id);
        if (!Number.isInteger(id) || id <= 0) return bad(reply, "Invalid shift.");
        const [existing] = await excuteQuery("SELECT id, created_by FROM shifts WHERE id = ? LIMIT 1", [id]);
        if (!existing) return bad(reply, "Shift not found.");
        if (type !== ROLES.ADMIN && Number(existing.created_by) !== Number(req.userdata.id)) {
            return deny(reply, "HR can only delete shifts they created.");
        }
        const freed = await excuteQuery("UPDATE user SET shift_id = NULL WHERE shift_id = ?", [id]);
        await excuteQuery("DELETE FROM shifts WHERE id = ?", [id]);
        return reply.send({ error: "False", message: "Shift deleted", data: { id, unassigned: freed?.affectedRows || 0 } });
    } catch (err) {
        console.error("DeleteShift error:", err);
        return reply.code(500).send({ error: "True", message: "Failed to delete the shift" });
    }
};

/**
 * Assign a shift to one or many people ({ shift_id, user_ids }). shift_id null/0 clears it
 * (they go back to the default plan). Admin → HR, Managers, Users. HR → Managers, Users.
 */
const AssignShift = async (req, reply) => {
    try {
        const type = actorType(req);
        if (!canEditShifts(type)) return deny(reply, "You do not have permission to assign shifts.");
        await ensureShiftTables();
        const d = req.body?.data || req.body || {};
        const rawIds = Array.isArray(d.user_ids) ? d.user_ids : d.user_id !== undefined ? [d.user_id] : [];
        const ids = [...new Set(rawIds.map(Number))];
        if (!ids.length || ids.length > 500 || ids.some((n) => !Number.isInteger(n) || n <= 0)) {
            return bad(reply, "Choose at least one valid person.");
        }

        let shiftId = null;
        if (d.shift_id !== null && d.shift_id !== undefined && d.shift_id !== "" && Number(d.shift_id) !== 0) {
            shiftId = Number(d.shift_id);
            if (!Number.isInteger(shiftId) || shiftId <= 0) return bad(reply, "Invalid shift.");
            const [s] = await excuteQuery("SELECT id FROM shifts WHERE id = ? LIMIT 1", [shiftId]);
            if (!s) return bad(reply, "Shift not found.");
        }

        const targets = await excuteQuery(
            `SELECT id, type FROM user WHERE id IN (${ids.map(() => "?").join(",")}) AND (status != 2 OR status IS NULL)`, ids
        );
        if ((targets || []).length !== ids.length) return bad(reply, "One or more people were not found.");
        const allowed = ASSIGNABLE[type];
        const blocked = targets.filter((t) => !allowed.includes(Number(t.type)) || !canManageUserType(req.userdata, t.type));
        if (blocked.length) {
            return deny(reply, type === ROLES.ADMIN
                ? "Shifts can only be assigned to HR, Managers and Users."
                : "HR can only assign shifts to Managers and Users.");
        }

        const res = await excuteQuery(
            `UPDATE user SET shift_id = ? WHERE id IN (${ids.map(() => "?").join(",")})`, [shiftId, ...ids]
        );
        return reply.send({
            error: "False",
            message: shiftId ? `Shift assigned to ${ids.length} ${ids.length === 1 ? "person" : "people"}` : "Shift removed",
            data: { shift_id: shiftId, changed: res?.affectedRows ?? ids.length },
        });
    } catch (err) {
        console.error("AssignShift error:", err);
        return reply.code(500).send({ error: "True", message: "Failed to assign the shift" });
    }
};

module.exports = {
    MAX_BREAKS,
    DEFAULT_SHIFT,
    ensureShiftTables,
    shiftTargets,
    validateShift,
    getShiftForUser,
    getShiftsForUsers,
    getCustomDefaultShift,
    getDefaultShift,
    GetShifts,
    SaveDefaultShift,
    SavePowerHourAudience,
    GetMyShift,
    SaveShift,
    DeleteShift,
    AssignShift,
};
