const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ROLES, isManagement } = require("../../../Utils/Security");

/**
 * Calendar: holidays and leave added by hand, and one person's month (worked days, holidays, leave).
 *
 *   calendar_entries       a holiday (for everyone or chosen people) or a leave (for chosen people), one day or a range
 *   calendar_entry_users   who an entry is for, when it is not for everyone
 *
 * Admin and HR add, change and remove entries. Managers can look at anyone's calendar.
 * Everyone else sees only their own.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });

const canEdit = (user) => [ROLES.ADMIN, ROLES.SUPER, ROLES.MANAGER].includes(Number(user?.type));
/**
 * Managers: their calendar lists the recruiters (Sales included), HR and themselves. They add holidays (for everyone
 * or chosen people) and leave for those people, and change or remove holidays and the entries they made.
 */
const isMgr = (user) => Number(user?.type) === ROLES.MANAGER;
const PEOPLE_TYPES = (user) => (isMgr(user) ? "2, 4" : "1, 2, 3, 4");
const inScope = async (user, ids) => {
    if (!ids.length) return [];
    const rows = await excuteQuery(`SELECT id FROM user WHERE status <> 2 AND (type IN (${PEOPLE_TYPES(user)}) OR id = ?) AND id IN (${ids.map(() => "?").join(",")})`, [user.id, ...ids]);
    return (rows || []).map((u) => u.id);
};
const LEAVE_TYPES = ["Casual", "Sick", "Paid", "Unpaid", "Half day", "Other"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(String(s || "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const pad = (n) => String(n).padStart(2, "0");

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS calendar_entries (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            kind ENUM('HOLIDAY','LEAVE') NOT NULL,
            date_from DATE NOT NULL,
            date_to DATE NOT NULL,
            title VARCHAR(150) NOT NULL,
            leave_type VARCHAR(30) NULL,
            note VARCHAR(500) NULL,
            applies_all TINYINT(1) NOT NULL DEFAULT 0,
            created_by INT NOT NULL,
            created_by_name VARCHAR(100) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_ce_dates (date_from, date_to)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS calendar_entry_users (
            entry_id INT NOT NULL,
            user_id INT NOT NULL,
            PRIMARY KEY (entry_id, user_id),
            INDEX idx_ceu_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** First and last day of a month as YYYY-MM-DD (defaults to the current month). */
const monthRange = (d) => {
    const now = new Date();
    const y = Math.min(2100, Math.max(2000, parseInt(d.year, 10) || now.getFullYear()));
    const m = Math.min(12, Math.max(1, parseInt(d.month, 10) || now.getMonth() + 1));
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { y, m, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}`, last };
};

const SELECT = `SELECT e.id, e.kind, DATE_FORMAT(e.date_from, '%Y-%m-%d') AS date_from, DATE_FORMAT(e.date_to, '%Y-%m-%d') AS date_to,
                       e.title, e.leave_type, e.note, e.applies_all, e.created_by_name FROM calendar_entries e`;

/** Entries that touch a date range; `userId` limits them to what applies to that person. */
const entriesBetween = async (from, to, userId = null) => {
    const rows = userId
        ? await excuteQuery(`${SELECT} WHERE e.date_from <= ? AND e.date_to >= ? AND (e.applies_all = 1 OR EXISTS (SELECT 1 FROM calendar_entry_users x WHERE x.entry_id = e.id AND x.user_id = ?)) ORDER BY e.date_from, e.id`, [to, from, userId])
        : await excuteQuery(`${SELECT} WHERE e.date_from <= ? AND e.date_to >= ? ORDER BY e.date_from, e.id`, [to, from]);
    return (rows || []).map((r) => ({ ...r, applies_all: !!r.applies_all }));
};
/** Adds who each entry is for (names), for the people who manage the calendar. */
const withPeople = async (entries) => {
    const ids = entries.filter((e) => !e.applies_all).map((e) => e.id);
    if (!ids.length) return entries.map((e) => ({ ...e, users: [] }));
    const rows = await excuteQuery(`SELECT x.entry_id, u.id, u.name, u.username FROM calendar_entry_users x JOIN user u ON u.id = x.user_id WHERE x.entry_id IN (${ids.map(() => "?").join(",")}) ORDER BY u.name`, ids);
    return entries.map((e) => ({ ...e, users: (rows || []).filter((r) => r.entry_id === e.id).map((r) => ({ id: r.id, name: r.name || r.username })) }));
};

/** People a calendar can be opened for (staff accounts, not candidates). */
const GetCalendarPeople = async (req, reply) => {
    try {
        if (!isManagement(req.userdata.type)) return ok(reply, { people: [{ id: req.userdata.id, name: req.userdata.name || req.userdata.username }], can_edit: false });
        const rows = await excuteQuery(`SELECT id, name, username, department, type FROM user WHERE status = 1 AND (type IN (${PEOPLE_TYPES(req.userdata)}) OR id = ?) ORDER BY name`, [req.userdata.id]);
        return ok(reply, { people: (rows || []).map((u) => ({ id: u.id, name: u.name || u.username, department: u.department || "" })), can_edit: canEdit(req.userdata), leave_types: LEAVE_TYPES });
    } catch (e) {
        console.error("[Calendar] people", e.message);
        return fail(reply, "Could not load the list of people");
    }
};

/**
 * One month.
 *   user_id given  → that person's days: attendance, plus the holidays and leave that apply to them
 *   no user_id     → every holiday and leave in the month (Admin, HR and Managers)
 */
const GetCalendar = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const d = body(req);
        const mgmt = isManagement(me.type);
        const { y, m, from, to, last } = monthRange(d);
        let userId = d.user_id === undefined || d.user_id === null || d.user_id === "" || d.user_id === "ALL" ? null : parseInt(d.user_id, 10);
        if (!mgmt) userId = Number(me.id); // staff only ever see their own calendar
        if (userId !== null && !Number.isInteger(userId)) return fail(reply, "Pick a person");

        if (userId === null) {
            const entries = await withPeople(await entriesBetween(from, to));
            return ok(reply, { year: y, month: m, user: null, entries, days: [], summary: null, can_edit: canEdit(me), leave_types: LEAVE_TYPES });
        }

        const [person] = await excuteQuery(`SELECT id, name, username, department FROM user WHERE id = ? AND status <> 2 AND (type IN (${PEOPLE_TYPES(me)}) OR id = ?)`, [userId, me.id]);
        if (!person) return fail(reply, "Person not found");
        const entries = await entriesBetween(from, to, userId);
        const att = await excuteQuery(
            `SELECT DATE_FORMAT(attendance_date, '%Y-%m-%d') AS d, status, punch_in, punch_out, total_hours, actual_work_mins
             FROM user_attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ?`, [userId, from, to]).catch(() => []);
        const byDate = new Map((att || []).map((a) => [a.d, a]));

        const days = [];
        const summary = { worked: 0, late: 0, half: 0, holiday: 0, leave: 0, absent: 0 };
        for (let day = 1; day <= last; day++) {
            const date = `${y}-${pad(m)}-${pad(day)}`;
            const a = byDate.get(date) || null;
            const holiday = entries.find((e) => e.kind === "HOLIDAY" && e.date_from <= date && e.date_to >= date) || null;
            const leave = entries.find((e) => e.kind === "LEAVE" && e.date_from <= date && e.date_to >= date) || null;
            const st = String(a?.status || "");
            const worked = !!a && (["Present", "Late", "Half Day"].includes(st) || (!!a.punch_in && !["Absent", "On Leave", "Holiday"].includes(st)));
            // What the day counts as: work done wins, then leave, then holiday, then what attendance says
            const kind = worked ? "WORKED" : leave || st === "On Leave" ? "LEAVE" : holiday || st === "Holiday" ? "HOLIDAY" : st === "Absent" ? "ABSENT" : "NONE";
            if (kind === "WORKED") { summary.worked++; if (st === "Late") summary.late++; if (st === "Half Day") summary.half++; }
            else if (kind === "LEAVE") summary.leave++;
            else if (kind === "HOLIDAY") summary.holiday++;
            else if (kind === "ABSENT") summary.absent++;
            days.push({
                date, kind,
                attendance: a ? { status: st, punch_in: a.punch_in || "", punch_out: a.punch_out || "", hours: a.total_hours || "", work_mins: a.actual_work_mins || 0 } : null,
                holiday: holiday ? { id: holiday.id, title: holiday.title } : (st === "Holiday" && !holiday ? { id: null, title: "Holiday" } : null),
                leave: leave ? { id: leave.id, title: leave.title, leave_type: leave.leave_type } : (st === "On Leave" && !leave ? { id: null, title: "Leave", leave_type: "" } : null),
            });
        }
        return ok(reply, {
            year: y, month: m, user: { id: person.id, name: person.name || person.username, department: person.department || "" },
            entries: canEdit(me) ? await withPeople(entries) : entries.map((e) => ({ ...e, users: [] })),
            days, summary, can_edit: canEdit(me), leave_types: LEAVE_TYPES,
        });
    } catch (e) {
        console.error("[Calendar] get", e.message);
        return fail(reply, "Could not load the calendar");
    }
};

/** Add or change a holiday or a leave (Admin and HR). */
const SaveCalendarEntry = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canEdit(me)) return fail(reply, "Only Admin, HR and Managers can add holidays and leave", 403);
        const d = body(req);
        const kind = String(d.kind || "").toUpperCase();
        if (!["HOLIDAY", "LEAVE"].includes(kind)) return fail(reply, "Choose Holiday or Leave");
        const from = String(d.date_from || d.date || "");
        const to = String(d.date_to || from);
        if (!validDate(from) || !validDate(to)) return fail(reply, "Pick a valid date");
        if (to < from) return fail(reply, "The last day can't be before the first day");
        if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 > 92) return fail(reply, "One entry can cover 3 months at most");
        const leaveType = kind === "LEAVE" ? (LEAVE_TYPES.includes(d.leave_type) ? d.leave_type : "Other") : null;
        const title = String(d.title || "").trim().slice(0, 150) || (kind === "LEAVE" ? `${leaveType} leave` : "");
        if (!title) return fail(reply, "Give the holiday a name, for example Diwali");
        const note = String(d.note || "").trim().slice(0, 500);
        const all = kind === "HOLIDAY" && (d.applies_all === true || d.applies_all === 1 || d.applies_all === "1");
        let userIds = [...new Set((Array.isArray(d.user_ids) ? d.user_ids : []).map((x) => parseInt(x, 10)).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 2000);
        if (!all) {
            if (!userIds.length) return fail(reply, kind === "LEAVE" ? "Choose who is on leave" : "Choose the people, or pick Everyone");
            const found = await excuteQuery(`SELECT id FROM user WHERE status <> 2 AND type IN (1, 2, 3, 4) AND id IN (${userIds.map(() => "?").join(",")})`, userIds);
            userIds = (found || []).map((u) => u.id);
            if (isMgr(me)) {
                const ok2 = new Set(await inScope(me, userIds));
                if (userIds.some((u) => !ok2.has(u))) return fail(reply, "A Manager can add leave and holidays for recruiters, Sales, HR and themselves only", 403);
            }
            if (!userIds.length) return fail(reply, "Those people were not found");
        } else userIds = [];

        let id = d.id ? parseInt(d.id, 10) : null;
        if (id) {
            const [old] = await excuteQuery("SELECT id, kind, created_by FROM calendar_entries WHERE id = ?", [id]);
            if (!old) return fail(reply, "This entry no longer exists");
            if (isMgr(me) && old.kind !== "HOLIDAY" && Number(old.created_by) !== Number(me.id)) return fail(reply, "A Manager can change holidays and the leave they added", 403);
            await excuteQuery("UPDATE calendar_entries SET kind = ?, date_from = ?, date_to = ?, title = ?, leave_type = ?, note = ?, applies_all = ? WHERE id = ?",
                [kind, from, to, title, leaveType, note, all ? 1 : 0, id]);
            await excuteQuery("DELETE FROM calendar_entry_users WHERE entry_id = ?", [id]);
        } else {
            const r = await excuteQuery("INSERT INTO calendar_entries (kind, date_from, date_to, title, leave_type, note, applies_all, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [kind, from, to, title, leaveType, note, all ? 1 : 0, me.id, me.name || me.username]);
            id = r.insertId;
        }
        for (const uid of userIds) await excuteQuery("INSERT IGNORE INTO calendar_entry_users (entry_id, user_id) VALUES (?, ?)", [id, uid]);
        return ok(reply, { id }, kind === "LEAVE" ? "Leave saved" : "Holiday saved");
    } catch (e) {
        console.error("[Calendar] save", e.message);
        return fail(reply, "Could not save");
    }
};

const DeleteCalendarEntry = async (req, reply) => {
    try {
        await ensureTables();
        if (!canEdit(req.userdata)) return fail(reply, "Only Admin, HR and Managers can remove holidays and leave", 403);
        const id = parseInt(body(req).id, 10);
        const [old] = await excuteQuery("SELECT id, kind, created_by FROM calendar_entries WHERE id = ?", [id]);
        if (!old) return fail(reply, "This entry no longer exists");
        if (isMgr(req.userdata) && old.kind !== "HOLIDAY" && Number(old.created_by) !== Number(req.userdata.id)) return fail(reply, "A Manager can remove holidays and the leave they added", 403);
        await excuteQuery("DELETE FROM calendar_entry_users WHERE entry_id = ?", [id]);
        await excuteQuery("DELETE FROM calendar_entries WHERE id = ?", [id]);
        return ok(reply, { id }, "Removed");
    } catch (e) {
        return fail(reply, "Could not remove it");
    }
};

module.exports = { ensureTables, GetCalendarPeople, GetCalendar, SaveCalendarEntry, DeleteCalendarEntry };
