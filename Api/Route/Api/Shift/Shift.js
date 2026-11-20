const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ROLES, canManageUserType } = require("../../../Utils/Security");

/**
 * Shifts: a named day plan (start, end and any breaks) assigned to staff.
 *   Admin  → creates, edits and deletes any shift; assigns to HR, Managers and Users
 *   HR     → creates shifts, edits/deletes the ones they created; assigns to Managers and Users
 *   Manager / User → only see their own shift. Candidates never see shifts.
 * Users with no shift keep the default night plan (DEFAULT_SHIFT).
 */

// Most breaks a shift can have: attendance stores one out/in pair per break (break1 … break5)
const MAX_BREAKS = 5;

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
    return {
        shift: { name, start_time, end_time, grace_mins: grace, breaks: breaks.map(({ name: n, start, end }) => ({ name: n, start, end })) },
    };
};

/**
 * The admin-edited default plan, or null when it was never changed (then the built-in
 * DEFAULT_SHIFT and the original attendance rules apply).
 */
const getCustomDefaultShift = async () => {
    await ensureShiftTables();
    const [row] = await excuteQuery("SELECT v FROM shift_settings WHERE k = 'default_shift' LIMIT 1").catch(() => []);
    if (!row?.v) return null;
    try {
        const { shift } = validateShift(JSON.parse(row.v));
        return shift ? { ...shift, id: null, is_default: true, customized: true } : null;
    } catch { return null; }
};
/** The default plan people with no shift follow (edited or built-in). */
const getDefaultShift = async () => (await getCustomDefaultShift()) || { ...DEFAULT_SHIFT, customized: false };

/** The shift assigned to a user, or null (callers fall back to the default plan). */
const getShiftForUser = async (userId) => {
    if (!userId) return null;
    await ensureShiftTables();
    const rows = await excuteQuery(
        "SELECT s.* FROM user u JOIN shifts s ON s.id = u.shift_id WHERE u.id = ? LIMIT 1", [userId]
    ).catch(() => []);
    return rowToShift(rows?.[0]) || null;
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
    for (const r of rows || []) map.set(Number(r.uid), rowToShift(r));
    return map;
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
            return reply.send({ error: "False", data: { shifts: mine ? [mine] : [], can_edit: false, can_edit_default: false, default_shift: await getDefaultShift(), max_breaks: MAX_BREAKS } });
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
        const shifts = (rows || []).map((r) => {
            const s = rowToShift(r);
            const users = (people || []).filter((p) => Number(p.shift_id) === Number(s.id))
                .map(({ id, name, username, type: t, team }) => ({ id, name, username, type: t, team }));
            return { ...s, users, user_count: users.length, can_modify: type === ROLES.ADMIN || Number(s.created_by) === Number(req.userdata.id) };
        });
        return reply.send({ error: "False", data: { shifts, can_edit: true, can_edit_default: type === ROLES.ADMIN, default_shift: await getDefaultShift(), max_breaks: MAX_BREAKS, assignable_types: visible } });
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
        return reply.send({ error: "False", data: { ...shift, is_default: !mine, targets: shiftTargets(shift) } });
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

        if (d.id !== undefined && d.id !== null && d.id !== "") {
            const id = Number(d.id);
            if (!Number.isInteger(id) || id <= 0) return bad(reply, "Invalid shift.");
            const [existing] = await excuteQuery("SELECT id, created_by FROM shifts WHERE id = ? LIMIT 1", [id]);
            if (!existing) return bad(reply, "Shift not found.");
            if (type !== ROLES.ADMIN && Number(existing.created_by) !== Number(req.userdata.id)) {
                return deny(reply, "HR can only edit shifts they created.");
            }
            await excuteQuery(
                "UPDATE shifts SET name = ?, start_time = ?, end_time = ?, grace_mins = ?, breaks = ? WHERE id = ?",
                [shift.name, shift.start_time, shift.end_time, shift.grace_mins, JSON.stringify(shift.breaks), id]
            );
            return reply.send({ error: "False", message: "Shift updated", data: { id, ...shift, targets: shiftTargets(shift) } });
        }

        const res = await excuteQuery(
            "INSERT INTO shifts (name, start_time, end_time, grace_mins, breaks, created_by) VALUES (?, ?, ?, ?, ?, ?)",
            [shift.name, shift.start_time, shift.end_time, shift.grace_mins, JSON.stringify(shift.breaks), req.userdata.id]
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
            return reply.send({ error: "False", message: "Default shift reset", data: { ...DEFAULT_SHIFT, customized: false, targets: shiftTargets(DEFAULT_SHIFT) } });
        }
        const { shift, error } = validateShift({ ...d, name: d.name || DEFAULT_SHIFT.name });
        if (error) return bad(reply, error);
        await excuteQuery(
            `INSERT INTO shift_settings (k, v, updated_by) VALUES ('default_shift', ?, ?)
             ON DUPLICATE KEY UPDATE v = VALUES(v), updated_by = VALUES(updated_by)`,
            [JSON.stringify(shift), req.userdata.id]
        );
        return reply.send({ error: "False", message: "Default shift updated", data: { ...shift, id: null, is_default: true, customized: true, targets: shiftTargets(shift) } });
    } catch (err) {
        console.error("SaveDefaultShift error:", err);
        return reply.code(500).send({ error: "True", message: "Failed to save the default shift" });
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
    GetMyShift,
    SaveShift,
    DeleteShift,
    AssignShift,
};
