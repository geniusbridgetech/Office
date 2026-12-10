const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { notify, notifyEveryone } = require("../../../Utils/Notify");
const { companyToday, addDays } = require("../../../Utils/CompanyTime");
const Calendar = require("../Calendar/Calendar");
const E2E = require("../Chat/E2E");   // reasons and notes may arrive locked by the app ("e2c1:…"): kept whole, never put in a notification

/**
 * HR desk: the day-to-day HR work that had no screen before.
 *
 *   Leave        a person asks for leave; Admin, HR or a Manager approves or rejects it.
 *                An approved request is written to the Calendar as a leave, so attendance and pay follow it.
 *   Resignation  a person resigns; HR accepts (and sets the last working day) or rejects; then HR ticks the
 *                exit checklist and closes the exit. Closing does NOT switch the login off: an Admin does that in Users.
 *   Notices      a warning or a notice for chosen people, or an announcement for everyone. People confirm they read it.
 *   HR lists     today's attendance, the month's performance, salary, documents and the daily HR report.
 *                Read only; they use the data the other screens already save.
 *
 *   hr_leave_requests, hr_resignations, hr_notices, hr_notice_users
 */
const ADMIN = 1, HR = 2, MANAGER = 3;
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const oops = (reply, e, where) => { console.error(`Hr.${where}:`, e.message); return fail(reply, "Something went wrong. Please try again.", 500); };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(String(s || "")) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime()) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const text = (s, max) => String(s ?? "").replace(/[<>]/g, "").trim().slice(0, max);
const ymd = (v) => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}` : String(v || "").slice(0, 10));
const int = (v) => parseInt(v, 10) || 0;
const nameOf = (u) => u?.name || u?.username || "Someone";
/** Live reload: every open HR screen in this workspace loads its list again (no data is sent). */
const changed = (what) => { try { if (global.io) global.io.to("broadcast_channel").emit("hr_changed", { what }); } catch { /* the change is saved either way */ } };

const isDesk = (u) => [ADMIN, HR, MANAGER].includes(Number(u?.type));          // may run the HR desk
const seesPay = (u) => [ADMIN, HR].includes(Number(u?.type));                   // salary is for Admin and HR only
const STAFF_SQL = "type IN (2, 3, 4) AND status = 1";

const LEAVE_TYPES = ["Casual", "Sick", "Paid", "Unpaid", "Half day", "Other"];
const NOTICE_KINDS = { WARNING: "Warning", NOTICE: "Notice", ANNOUNCEMENT: "Announcement" };
const EXIT_STEPS = [
    { id: "handover", label: "Work handed over" },
    { id: "assets", label: "Laptop and other company things returned" },
    { id: "idcard", label: "ID card returned" },
    { id: "accounts", label: "Mail and app access to be closed" },
    { id: "dues", label: "Final pay settled" },
    { id: "letter", label: "Experience letter given" },
];

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hr_leave_requests (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            user_name VARCHAR(100) NULL,
            leave_type VARCHAR(30) NOT NULL DEFAULT 'Casual',
            date_from DATE NOT NULL,
            date_to DATE NOT NULL,
            reason VARCHAR(500) NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
            decided_by INT NULL,
            decided_by_name VARCHAR(100) NULL,
            decided_note VARCHAR(300) NULL,
            decided_at DATETIME NULL,
            calendar_entry_id INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_user (user_id), KEY idx_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hr_resignations (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            user_name VARCHAR(100) NULL,
            reason VARCHAR(1000) NULL,
            last_day_asked DATE NOT NULL,
            last_day DATE NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
            hr_note VARCHAR(500) NULL,
            decided_by INT NULL,
            decided_by_name VARCHAR(100) NULL,
            decided_at DATETIME NULL,
            checklist TEXT NULL,
            closed_at DATETIME NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_user (user_id), KEY idx_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hr_notices (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            kind VARCHAR(14) NOT NULL DEFAULT 'NOTICE',
            title VARCHAR(150) NOT NULL,
            body TEXT NULL,
            for_all TINYINT(1) NOT NULL DEFAULT 0,
            created_by INT NOT NULL,
            created_by_name VARCHAR(100) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_kind (kind)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hr_notice_users (
            notice_id INT NOT NULL,
            user_id INT NOT NULL,
            read_at DATETIME NULL,
            PRIMARY KEY (notice_id, user_id), KEY idx_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await E2E.widenToText("hr_leave_requests", ["reason", "decided_note"]);
    await E2E.widenToText("hr_resignations", ["reason", "hr_note"]);
});

const staffList = async () => (await excuteQuery(`SELECT id, username, name, type, team, department FROM user WHERE ${STAFF_SQL} ORDER BY name, username`)) || [];
const deskIds = async (except = 0) => ((await excuteQuery("SELECT id FROM user WHERE status = 1 AND type IN (1, 2) AND id <> ?", [int(except)])) || []).map((r) => r.id);
const roleOf = (u) => (Number(u.type) === HR ? "HR" : Number(u.type) === MANAGER ? "Manager" : String(u.team || "").toUpperCase() === "SALES" ? "Sales" : "Recruiter");
const days = (from, to) => Math.round((new Date(`${ymd(to)}T00:00:00Z`) - new Date(`${ymd(from)}T00:00:00Z`)) / 86400000) + 1;
const leaveRow = (r) => ({
    id: r.id, user_id: r.user_id, user_name: r.user_name, leave_type: r.leave_type, date_from: ymd(r.date_from), date_to: ymd(r.date_to),
    days: r.leave_type === "Half day" ? 0.5 : days(r.date_from, r.date_to), reason: r.reason || "", status: r.status,
    decided_by_name: r.decided_by_name || "", decided_note: r.decided_note || "", date_created: r.date_created,
});
const parseList = (s) => { try { const v = JSON.parse(s || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
const resignRow = (r) => ({
    id: r.id, user_id: r.user_id, user_name: r.user_name, reason: r.reason || "", last_day_asked: ymd(r.last_day_asked), last_day: r.last_day ? ymd(r.last_day) : "",
    status: r.status, hr_note: r.hr_note || "", decided_by_name: r.decided_by_name || "", checklist: parseList(r.checklist), date_created: r.date_created, closed_at: r.closed_at,
});

/* ------------------------------------------------------------------ home */
/** The numbers on the HR desk's first screen. Staff get only their own. */
const GetHrHome = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const today = await companyToday();
        const one = async (sql, p = []) => Number((await excuteQuery(sql, p))?.[0]?.n) || 0;
        const mine = {
            leave_pending: await one("SELECT COUNT(*) n FROM hr_leave_requests WHERE user_id = ? AND status = 'PENDING'", [me.id]),
            leave_coming: await one("SELECT COUNT(*) n FROM hr_leave_requests WHERE user_id = ? AND status = 'APPROVED' AND date_to >= ?", [me.id, today]),
            notices_unread: await one("SELECT COUNT(*) n FROM hr_notice_users WHERE user_id = ? AND read_at IS NULL", [me.id]),
            resignation: ((await excuteQuery("SELECT status FROM hr_resignations WHERE user_id = ? AND status IN ('PENDING','ACCEPTED') ORDER BY id DESC LIMIT 1", [me.id]))?.[0]?.status) || "",
        };
        if (!isDesk(me)) return ok(reply, { desk: false, today, mine, leave_types: LEAVE_TYPES });
        const staff = await one(`SELECT COUNT(*) n FROM user WHERE ${STAFF_SQL}`);
        const att = (await excuteQuery(`SELECT a.status, COUNT(*) n FROM user_attendance a JOIN user u ON u.id = a.user_id AND u.type IN (2,3,4) AND u.status = 1 WHERE a.attendance_date = ? GROUP BY a.status`, [today])) || [];
        const count = (...names) => att.filter((r) => names.includes(String(r.status))).reduce((s, r) => s + Number(r.n), 0);
        const desk = {
            staff, present: count("Present", "Late", "Half Day"), late: count("Late"),
            on_leave: await one("SELECT COUNT(DISTINCT user_id) n FROM hr_leave_requests WHERE status = 'APPROVED' AND date_from <= ? AND date_to >= ?", [today, today]),
            leave_pending: await one("SELECT COUNT(*) n FROM hr_leave_requests WHERE status = 'PENDING'"),
            resign_pending: await one("SELECT COUNT(*) n FROM hr_resignations WHERE status = 'PENDING'"),
            exits_open: await one("SELECT COUNT(*) n FROM hr_resignations WHERE status = 'ACCEPTED'"),
            notices_month: await one("SELECT COUNT(*) n FROM hr_notices WHERE date_created >= DATE_FORMAT(?, '%Y-%m-01')", [today]),
        };
        return ok(reply, { desk: true, sees_pay: seesPay(me), today, mine, summary: desk, leave_types: LEAVE_TYPES });
    } catch (e) { return oops(reply, e, "GetHrHome"); }
};

/** Active staff, for the "who is it for" pickers (HR desk only). */
const GetHrPeople = async (req, reply) => {
    try {
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can open this", 403);
        return ok(reply, { people: (await staffList()).map((u) => ({ id: u.id, name: nameOf(u), role: roleOf(u) })) });
    } catch (e) { return oops(reply, e, "GetHrPeople"); }
};

/* ------------------------------------------------------------------ leave */
/** scope "all" (HR desk): everyone's requests, waiting first. Otherwise my own. */
const GetLeaveRequests = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const all = body(req).scope === "all" && isDesk(me);
        const rows = all
            ? await excuteQuery("SELECT * FROM hr_leave_requests ORDER BY (status = 'PENDING') DESC, id DESC LIMIT 300")
            : await excuteQuery("SELECT * FROM hr_leave_requests WHERE user_id = ? ORDER BY id DESC LIMIT 100", [me.id]);
        return ok(reply, { requests: (rows || []).map(leaveRow), can_decide: isDesk(me), leave_types: LEAVE_TYPES, today: await companyToday() });
    } catch (e) { return oops(reply, e, "GetLeaveRequests"); }
};

/** Ask for leave (anyone, for themselves). */
const SaveLeaveRequest = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        const type = LEAVE_TYPES.includes(d.leave_type) ? d.leave_type : "";
        if (!type) return fail(reply, "Choose the kind of leave");
        const from = String(d.date_from || ""), to = type === "Half day" ? from : String(d.date_to || d.date_from || "");
        if (!validDate(from) || !validDate(to)) return fail(reply, "Choose the dates");
        if (to < from) return fail(reply, "The last day is before the first day");
        if (days(from, to) > 60) return fail(reply, "One request can cover 60 days at most");
        if (from < await companyToday(-30)) return fail(reply, "That date is too far back. Ask HR to add it in the Calendar.");
        const reason = E2E.field(d.reason, (v) => text(v, 500));
        if (reason.length < 3) return fail(reply, "Write the reason");
        const clash = await excuteQuery("SELECT id FROM hr_leave_requests WHERE user_id = ? AND status IN ('PENDING','APPROVED') AND date_from <= ? AND date_to >= ? LIMIT 1", [me.id, to, from]);
        if (clash?.length) return fail(reply, "You already asked for leave on these days");
        const r = await excuteQuery("INSERT INTO hr_leave_requests (user_id, user_name, leave_type, date_from, date_to, reason) VALUES (?, ?, ?, ?, ?, ?)", [me.id, nameOf(me), type, from, to, reason]);
        await notify(await deskIds(me.id), { title: `${nameOf(me)} asked for leave`, message: `${type}: ${from}${to !== from ? ` to ${to}` : ""}`, link: "/HR/leave", kind: "hr_leave", sender: nameOf(me) });
        changed("leave");
        return ok(reply, { id: r.insertId }, "Leave request sent");
    } catch (e) { return oops(reply, e, "SaveLeaveRequest"); }
};

/** Approve or reject (HR desk). Approving writes the leave to the Calendar. */
const DecideLeaveRequest = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        if (!isDesk(me)) return fail(reply, "Only Admin, HR and Managers can decide leave", 403);
        const approve = d.action === "APPROVE";
        if (!approve && d.action !== "REJECT") return fail(reply, "Choose approve or reject");
        const row = (await excuteQuery("SELECT * FROM hr_leave_requests WHERE id = ? LIMIT 1", [int(d.id)]))?.[0];
        if (!row) return fail(reply, "This request is no longer there");
        if (row.status !== "PENDING") return fail(reply, "This request is already decided");
        if (Number(row.user_id) === Number(me.id) && Number(me.type) !== ADMIN) return fail(reply, "Someone else must decide your own leave", 403);
        const note = E2E.field(d.note, (v) => text(v, 300));
        if (!approve && note.length < 3) return fail(reply, "Write why it is rejected");
        let entryId = null;
        if (approve) {
            await Calendar.ensureTables();
            const e = await excuteQuery("INSERT INTO calendar_entries (kind, date_from, date_to, title, leave_type, note, applies_all, created_by, created_by_name) VALUES ('LEAVE', ?, ?, ?, ?, ?, 0, ?, ?)",
                [ymd(row.date_from), ymd(row.date_to), `${row.leave_type} leave`, row.leave_type, text(E2E.say(row.reason), 500), me.id, nameOf(me)]);
            entryId = e.insertId;
            await excuteQuery("INSERT INTO calendar_entry_users (entry_id, user_id) VALUES (?, ?)", [entryId, row.user_id]);
        }
        await excuteQuery("UPDATE hr_leave_requests SET status = ?, decided_by = ?, decided_by_name = ?, decided_note = ?, decided_at = NOW(), calendar_entry_id = ? WHERE id = ?",
            [approve ? "APPROVED" : "REJECTED", me.id, nameOf(me), note, entryId, row.id]);
        await notify(row.user_id, { title: approve ? "Your leave is approved" : "Your leave is rejected", message: `${ymd(row.date_from)}${ymd(row.date_to) !== ymd(row.date_from) ? ` to ${ymd(row.date_to)}` : ""}${E2E.say(note) ? `. ${note}` : ""}`, link: "/HR/leave", kind: "hr_leave", sender: nameOf(me), type: approve ? "success" : "warning" });
        changed("leave");
        return ok(reply, {}, approve ? "Leave approved" : "Leave rejected");
    } catch (e) { return oops(reply, e, "DecideLeaveRequest"); }
};

/** Take my request back: while it waits, or an approved one that has not started. */
const CancelLeaveRequest = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const row = (await excuteQuery("SELECT * FROM hr_leave_requests WHERE id = ? AND user_id = ? LIMIT 1", [int(body(req).id), me.id]))?.[0];
        if (!row) return fail(reply, "This request is no longer there");
        const today = await companyToday();
        if (row.status === "APPROVED" && ymd(row.date_from) <= today) return fail(reply, "This leave has already started. Ask HR to change it.");
        if (!["PENDING", "APPROVED"].includes(row.status)) return fail(reply, "This request is already closed");
        if (row.calendar_entry_id) {
            await excuteQuery("DELETE FROM calendar_entry_users WHERE entry_id = ?", [row.calendar_entry_id]);
            await excuteQuery("DELETE FROM calendar_entries WHERE id = ? AND kind = 'LEAVE'", [row.calendar_entry_id]);
        }
        await excuteQuery("UPDATE hr_leave_requests SET status = 'CANCELLED', calendar_entry_id = NULL WHERE id = ?", [row.id]);
        changed("leave");
        return ok(reply, {}, "Leave request cancelled");
    } catch (e) { return oops(reply, e, "CancelLeaveRequest"); }
};

/* ------------------------------------------------------------------ resignation and exit */
const GetResignations = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const all = body(req).scope === "all" && isDesk(me);
        const rows = all
            ? await excuteQuery("SELECT * FROM hr_resignations ORDER BY FIELD(status, 'PENDING', 'ACCEPTED') DESC, id DESC LIMIT 200")
            : await excuteQuery("SELECT * FROM hr_resignations WHERE user_id = ? ORDER BY id DESC LIMIT 20", [me.id]);
        return ok(reply, { resignations: (rows || []).map(resignRow), can_decide: isDesk(me), exit_steps: EXIT_STEPS, today: await companyToday() });
    } catch (e) { return oops(reply, e, "GetResignations"); }
};

/** Resign (anyone, for themselves). One open resignation at a time. */
const SaveResignation = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        const last = String(d.last_day || "");
        const today = await companyToday();
        if (!validDate(last) || last < today) return fail(reply, "Choose your last working day (today or later)");
        if (last > addDays(today, 180)) return fail(reply, "The last working day is too far away");
        const reason = E2E.field(d.reason, (v) => text(v, 1000));
        if (reason.length < 10) return fail(reply, "Write the reason in a sentence or two");
        const open = await excuteQuery("SELECT id FROM hr_resignations WHERE user_id = ? AND status IN ('PENDING','ACCEPTED') LIMIT 1", [me.id]);
        if (open?.length) return fail(reply, "You already have a resignation open");
        const r = await excuteQuery("INSERT INTO hr_resignations (user_id, user_name, reason, last_day_asked) VALUES (?, ?, ?, ?)", [me.id, nameOf(me), reason, last]);
        await notify(await deskIds(me.id), { title: `${nameOf(me)} has resigned`, message: `Last working day asked: ${last}`, link: "/HR/exit", kind: "hr_exit", sender: nameOf(me), type: "warning" });
        changed("resignation");
        return ok(reply, { id: r.insertId }, "Resignation sent to HR");
    } catch (e) { return oops(reply, e, "SaveResignation"); }
};

/** Take my resignation back, while HR has not closed the exit. */
const WithdrawResignation = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const row = (await excuteQuery("SELECT * FROM hr_resignations WHERE id = ? AND user_id = ? LIMIT 1", [int(body(req).id), me.id]))?.[0];
        if (!row || !["PENDING", "ACCEPTED"].includes(row.status)) return fail(reply, "This resignation can no longer be taken back");
        await excuteQuery("UPDATE hr_resignations SET status = 'WITHDRAWN' WHERE id = ?", [row.id]);
        await notify(await deskIds(me.id), { title: `${nameOf(me)} took the resignation back`, link: "/HR/exit", kind: "hr_exit", sender: nameOf(me) });
        changed("resignation");
        return ok(reply, {}, "Resignation taken back");
    } catch (e) { return oops(reply, e, "WithdrawResignation"); }
};

/** Accept (with the last working day) or reject a resignation (Admin and HR). */
const DecideResignation = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        if (!seesPay(me)) return fail(reply, "Only Admin and HR can decide a resignation", 403);
        const accept = d.action === "ACCEPT";
        if (!accept && d.action !== "REJECT") return fail(reply, "Choose accept or reject");
        const row = (await excuteQuery("SELECT * FROM hr_resignations WHERE id = ? LIMIT 1", [int(d.id)]))?.[0];
        if (!row || row.status !== "PENDING") return fail(reply, "This resignation is already decided");
        if (Number(row.user_id) === Number(me.id) && Number(me.type) !== ADMIN) return fail(reply, "Someone else must decide your own resignation", 403);
        const last = accept ? String(d.last_day || ymd(row.last_day_asked)) : null;
        if (accept && !validDate(last)) return fail(reply, "Choose the last working day");
        const note = E2E.field(d.note, (v) => text(v, 500));
        if (!accept && note.length < 3) return fail(reply, "Write why it is rejected");
        await excuteQuery("UPDATE hr_resignations SET status = ?, last_day = ?, hr_note = ?, decided_by = ?, decided_by_name = ?, decided_at = NOW() WHERE id = ?",
            [accept ? "ACCEPTED" : "REJECTED", last, note, me.id, nameOf(me), row.id]);
        await notify(row.user_id, { title: accept ? "Your resignation is accepted" : "Your resignation is not accepted", message: accept ? `Last working day: ${last}${E2E.say(note) ? `. ${note}` : ""}` : E2E.say(note, "Open HR to read why."), link: "/HR/exit", kind: "hr_exit", sender: nameOf(me) });
        changed("resignation");
        return ok(reply, {}, accept ? "Resignation accepted" : "Resignation rejected");
    } catch (e) { return oops(reply, e, "DecideResignation"); }
};

/** Tick the exit checklist; with close = true (every step done) the exit is closed. */
const SaveExitChecklist = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        if (!seesPay(me)) return fail(reply, "Only Admin and HR can run the exit", 403);
        const row = (await excuteQuery("SELECT * FROM hr_resignations WHERE id = ? LIMIT 1", [int(d.id)]))?.[0];
        if (!row || row.status !== "ACCEPTED") return fail(reply, "This exit is not open");
        const list = {};
        EXIT_STEPS.forEach((s) => { list[s.id] = !!d.checklist?.[s.id]; });
        const allDone = EXIT_STEPS.every((s) => list[s.id]);
        if (d.close && !allDone) return fail(reply, "Tick every step before closing the exit");
        await excuteQuery("UPDATE hr_resignations SET checklist = ?, status = ?, closed_at = ? WHERE id = ?", [JSON.stringify(list), d.close ? "COMPLETED" : "ACCEPTED", d.close ? new Date() : null, row.id]);
        if (d.close) await notify(row.user_id, { title: "Your exit is complete", message: "HR has closed your exit. Thank you for your work.", link: "/HR/exit", kind: "hr_exit", sender: nameOf(me) });
        changed("resignation");
        return ok(reply, {}, d.close ? "Exit closed" : "Saved");
    } catch (e) { return oops(reply, e, "SaveExitChecklist"); }
};

/* ------------------------------------------------------------------ warnings, notices, announcements */
/** scope "all" (HR desk): every notice with how many read it. Otherwise the ones sent to me. */
const GetNotices = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (body(req).scope === "all" && isDesk(me)) {
            const rows = await excuteQuery(`SELECT n.*, COUNT(nu.user_id) people, SUM(nu.read_at IS NOT NULL) seen,
                    SUBSTRING_INDEX(GROUP_CONCAT(COALESCE(u.name, u.username) ORDER BY u.name SEPARATOR ', '), ', ', 4) names
                FROM hr_notices n LEFT JOIN hr_notice_users nu ON nu.notice_id = n.id LEFT JOIN user u ON u.id = nu.user_id
                GROUP BY n.id ORDER BY n.id DESC LIMIT 200`);
            return ok(reply, { notices: (rows || []).map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body || "", for_all: !!n.for_all, people: Number(n.people) || 0, seen: Number(n.seen) || 0, names: n.for_all ? "Everyone" : n.names || "", by: n.created_by_name || "", date_created: n.date_created })), can_send: true, kinds: NOTICE_KINDS });
        }
        const rows = await excuteQuery("SELECT n.*, nu.read_at FROM hr_notice_users nu JOIN hr_notices n ON n.id = nu.notice_id WHERE nu.user_id = ? ORDER BY n.id DESC LIMIT 100", [me.id]);
        return ok(reply, { notices: (rows || []).map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body || "", by: n.created_by_name || "", date_created: n.date_created, read_at: n.read_at })), can_send: isDesk(me), kinds: NOTICE_KINDS });
    } catch (e) { return oops(reply, e, "GetNotices"); }
};

/** Send a warning or notice to chosen people, or an announcement to everyone (HR desk). */
const SaveNotice = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        if (!isDesk(me)) return fail(reply, "Only Admin, HR and Managers can send this", 403);
        const kind = NOTICE_KINDS[d.kind] ? d.kind : "";
        if (!kind) return fail(reply, "Choose warning, notice or announcement");
        const title = text(d.title, 150), msg = text(d.body, 4000);
        if (title.length < 3) return fail(reply, "Write a title");
        if (msg.length < 5) return fail(reply, "Write the message");
        const staff = await staffList();
        const all = kind === "ANNOUNCEMENT" || !!d.for_all;
        const ids = all ? staff.map((u) => u.id).filter((id) => id !== me.id) : [...new Set((Array.isArray(d.user_ids) ? d.user_ids : []).map(int))].filter((id) => staff.some((u) => u.id === id));
        if (!ids.length) return fail(reply, "Choose who it is for");
        if (kind === "WARNING" && Number(me.type) === MANAGER && ids.some((id) => Number(staff.find((u) => u.id === id)?.type) !== 4)) return fail(reply, "A Manager can warn recruiters and Sales only", 403);
        const r = await excuteQuery("INSERT INTO hr_notices (kind, title, body, for_all, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?)", [kind, title, msg, all ? 1 : 0, me.id, nameOf(me)]);
        for (const id of ids) await excuteQuery("INSERT IGNORE INTO hr_notice_users (notice_id, user_id) VALUES (?, ?)", [r.insertId, id]);
        await notify(ids, { title: `${NOTICE_KINDS[kind]}: ${title}`, message: msg.slice(0, 200), link: "/HR/notices", kind: "hr_notice", sender: nameOf(me), type: kind === "WARNING" ? "warning" : "info" });
        changed("notice");
        return ok(reply, { id: r.insertId, people: ids.length }, `${NOTICE_KINDS[kind]} sent to ${ids.length} ${ids.length === 1 ? "person" : "people"}`);
    } catch (e) { return oops(reply, e, "SaveNotice"); }
};

/** "I have read this" (the person it was sent to). */
const ReadNotice = async (req, reply) => {
    try {
        await ensureTables();
        await excuteQuery("UPDATE hr_notice_users SET read_at = NOW() WHERE notice_id = ? AND user_id = ? AND read_at IS NULL", [int(body(req).id), req.userdata.id]);
        return ok(reply, {});
    } catch (e) { return oops(reply, e, "ReadNotice"); }
};

/** Remove a notice (who sent it, or an Admin). */
const DeleteNotice = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const row = (await excuteQuery("SELECT created_by FROM hr_notices WHERE id = ? LIMIT 1", [int(body(req).id)]))?.[0];
        if (!row) return fail(reply, "This notice is no longer there");
        if (!isDesk(me) || (Number(row.created_by) !== Number(me.id) && Number(me.type) !== ADMIN)) return fail(reply, "Only the person who sent it, or an Admin, can remove it", 403);
        await excuteQuery("DELETE FROM hr_notice_users WHERE notice_id = ?", [int(body(req).id)]);
        await excuteQuery("DELETE FROM hr_notices WHERE id = ?", [int(body(req).id)]);
        changed("notice");
        return ok(reply, {}, "Removed");
    } catch (e) { return oops(reply, e, "DeleteNotice"); }
};

/* ------------------------------------------------------------------ HR lists (read only) */
const leaveToday = async (date) => new Map(((await excuteQuery("SELECT user_id, leave_type FROM hr_leave_requests WHERE status = 'APPROVED' AND date_from <= ? AND date_to >= ?", [date, date])) || []).map((r) => [r.user_id, r.leave_type]));
const pickDate = async (v) => (validDate(v) ? v : companyToday());

/** Everyone's attendance for one day. */
const GetHrAttendance = async (req, reply) => {
    try {
        await ensureTables();
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can open this", 403);
        const date = await pickDate(body(req).date);
        const staff = await staffList();
        const att = new Map(((await excuteQuery("SELECT user_id, punch_in, punch_out, status, total_hours, actual_work_mins FROM user_attendance WHERE attendance_date = ?", [date])) || []).map((r) => [r.user_id, r]));
        const leave = await leaveToday(date);
        const people = staff.map((u) => {
            const a = att.get(u.id);
            const status = a?.punch_in ? (a.status || "Present") : leave.has(u.id) ? "On leave" : a?.status && a.status !== "Present" ? a.status : "Not in";
            return { id: u.id, name: nameOf(u), role: roleOf(u), status, punch_in: a?.punch_in || "", punch_out: a?.punch_out || "", work_mins: Math.round(Number(a?.actual_work_mins) || 0), leave_type: leave.get(u.id) || "" };
        });
        const n = (s) => people.filter((p) => s.includes(p.status)).length;
        return ok(reply, { date, today: await companyToday(), people, summary: { staff: people.length, present: n(["Present", "Late", "Half Day"]), late: n(["Late"]), on_leave: n(["On leave", "On Leave"]), not_in: n(["Not in", "Absent"]) } });
    } catch (e) { return oops(reply, e, "GetHrAttendance"); }
};

const monthOf = async (d) => {
    const today = await companyToday();
    const y = int(d.year) || Number(today.slice(0, 4)), m = Math.min(12, Math.max(1, int(d.month) || Number(today.slice(5, 7))));
    const from = `${y}-${String(m).padStart(2, "0")}-01`;
    const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    return { y, m, from, to, today };
};

/** One month per person: days present, late days, leave, hours worked, work reports sent, warnings. */
const GetHrPerformance = async (req, reply) => {
    try {
        await ensureTables();
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can open this", 403);
        const { y, m, from, to } = await monthOf(body(req));
        const staff = await staffList();
        const by = (rows) => new Map((rows || []).map((r) => [r.user_id, r]));
        const att = by(await excuteQuery("SELECT user_id, SUM(punch_in IS NOT NULL AND punch_in <> '') present, SUM(status = 'Late') late, SUM(actual_work_mins) mins FROM user_attendance WHERE attendance_date BETWEEN ? AND ? GROUP BY user_id", [from, to]));
        const rep = by(await excuteQuery("SELECT user_id, COUNT(*) n FROM work_reports WHERE report_date BETWEEN ? AND ? GROUP BY user_id", [from, to]).catch(() => []));
        const lv = by(await excuteQuery("SELECT user_id, SUM(IF(leave_type = 'Half day', 0.5, DATEDIFF(LEAST(date_to, ?), GREATEST(date_from, ?)) + 1)) n FROM hr_leave_requests WHERE status = 'APPROVED' AND date_from <= ? AND date_to >= ? GROUP BY user_id", [to, from, to, from]));
        const warn = by(await excuteQuery("SELECT nu.user_id, COUNT(*) n FROM hr_notice_users nu JOIN hr_notices n ON n.id = nu.notice_id AND n.kind = 'WARNING' WHERE n.date_created BETWEEN ? AND DATE_ADD(?, INTERVAL 1 DAY) GROUP BY nu.user_id", [from, to]));
        const people = staff.map((u) => {
            const a = att.get(u.id) || {};
            const present = Number(a.present) || 0, late = Number(a.late) || 0, reports = Number(rep.get(u.id)?.n) || 0, warnings = Number(warn.get(u.id)?.n) || 0;
            // A simple score out of 100: on time (50), reports sent on the days worked (40), no warnings (10)
            const score = present ? Math.max(0, Math.round(50 * (1 - late / present) + 40 * Math.min(1, reports / present) + (warnings ? 0 : 10))) : null;
            return { id: u.id, name: nameOf(u), role: roleOf(u), present, late, leave: Number(lv.get(u.id)?.n) || 0, hours: Math.round((Number(a.mins) || 0) / 6) / 10, reports, warnings, score };
        }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
        return ok(reply, { year: y, month: m, people });
    } catch (e) { return oops(reply, e, "GetHrPerformance"); }
};

/** Salary on file and this month's pay slip, per person (Admin and HR; HR does not see Managers' or HR's pay). */
const GetHrSalaries = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!seesPay(me)) return fail(reply, "Only Admin and HR can see salaries", 403);
        const { y, m } = await monthOf(body(req));
        const staff = (await staffList()).filter((u) => Number(me.type) === ADMIN || Number(u.type) === 4);
        const sal = new Map(((await excuteQuery("SELECT s.* FROM user_salary s JOIN (SELECT user_id, MAX(id) id FROM user_salary GROUP BY user_id) x ON x.id = s.id").catch(() => [])) || []).map((r) => [r.user_id, r]));
        const slips = new Map(((await excuteQuery("SELECT user_id, status, net_pay, paid_on FROM payslips WHERE pay_year = ? AND pay_month = ?", [y, m]).catch(() => [])) || []).map((r) => [r.user_id, r]));
        const num = (v) => Number(v) || 0;
        const people = staff.map((u) => {
            const s = sal.get(u.id), p = slips.get(u.id);
            const gross = s ? num(s.base_salary) + num(s.hra) + num(s.da) + num(s.special_allowance) + num(s.bonus) : 0;
            const cut = s ? num(s.pf_deduction) + num(s.tax_deduction) + num(s.other_deductions) : 0;
            return { id: u.id, name: nameOf(u), role: roleOf(u), has_salary: !!s, base: s ? num(s.base_salary) : 0, gross, deductions: cut, net: s ? (num(s.net_salary) || gross - cut) : 0, cycle: s?.payment_cycle || "", slip_status: p?.status || "", slip_net: p ? num(p.net_pay) : 0, paid_on: p?.paid_on ? ymd(p.paid_on) : "" };
        });
        return ok(reply, { year: y, month: m, people, total_net: people.reduce((t, p) => t + p.net, 0), missing: people.filter((p) => !p.has_salary).length });
    } catch (e) { return oops(reply, e, "GetHrSalaries"); }
};

/** Which papers each person has added (never the pictures themselves). */
const GetHrDocuments = async (req, reply) => {
    try {
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can open this", 403);
        const staff = await staffList();
        const has = (c) => `(${c} IS NOT NULL AND ${c} <> '')`;
        const rows = await excuteQuery(`SELECT d.user_id, ${has("d.aadhar_image")} aadhar, ${has("d.pan_image")} pan, ${has("d.offer_letter")} offer, ${has("d.leaving_certificate")} leaving, ${has("d.experience_letter")} experience, d.is_verified
            FROM user_document_records d JOIN (SELECT user_id, MAX(id) id FROM user_document_records GROUP BY user_id) x ON x.id = d.id`).catch(() => []);
        const docs = new Map((rows || []).map((r) => [r.user_id, r]));
        const KEYS = [["aadhar", "Aadhaar"], ["pan", "PAN"], ["offer", "Offer letter"], ["leaving", "Leaving certificate"], ["experience", "Experience letter"]];
        const people = staff.map((u) => {
            const d = docs.get(u.id) || {};
            const list = KEYS.map(([k, label]) => ({ label, added: !!Number(d[k]) }));
            return { id: u.id, name: nameOf(u), role: roleOf(u), added: list.filter((x) => x.added).length, total: KEYS.length, verified: Number(d.is_verified) === 1, list };
        }).sort((a, b) => a.added - b.added);
        return ok(reply, { people, complete: people.filter((p) => p.added === p.total).length });
    } catch (e) { return oops(reply, e, "GetHrDocuments"); }
};

/** One day of HR work on one page. */
const GetHrDailyReport = async (req, reply) => {
    try {
        await ensureTables();
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can open this", 403);
        const date = await pickDate(body(req).date);
        const staff = await staffList();
        const att = new Map(((await excuteQuery("SELECT user_id, punch_in, status FROM user_attendance WHERE attendance_date = ?", [date])) || []).map((r) => [r.user_id, r]));
        const leave = await leaveToday(date);
        const names = (f) => staff.filter(f).map(nameOf);
        const inToday = (u) => !!att.get(u.id)?.punch_in;
        const reported = new Set(((await excuteQuery("SELECT user_id FROM work_reports WHERE report_date = ?", [date]).catch(() => [])) || []).map((r) => r.user_id));
        const dayRows = (table, col = "date_created") => excuteQuery(`SELECT * FROM ${table} WHERE DATE(${col}) = ? ORDER BY id DESC`, [date]);
        const leaveAsked = (await dayRows("hr_leave_requests")) || [];
        const leaveDecided = (await dayRows("hr_leave_requests", "decided_at")) || [];
        const resigned = (await dayRows("hr_resignations")) || [];
        const notices = (await dayRows("hr_notices")) || [];
        const hiring = (await excuteQuery("SELECT status, COUNT(*) n FROM hiring_cards GROUP BY status").catch(() => [])) || [];
        const hired = (await excuteQuery("SELECT COUNT(*) n FROM user WHERE DATE(date_created) = ? AND type IN (2,3,4)", [date]).catch(() => []))?.[0]?.n || 0;
        return ok(reply, {
            date, today: await companyToday(), staff: staff.length,
            present: names((u) => inToday(u) && att.get(u.id).status !== "Late"), late: names((u) => inToday(u) && att.get(u.id).status === "Late"),
            on_leave: names((u) => !inToday(u) && leave.has(u.id)), not_in: names((u) => !inToday(u) && !leave.has(u.id)),
            no_report: names((u) => inToday(u) && Number(u.type) === 4 && !reported.has(u.id)), reports_sent: reported.size,
            leave_asked: leaveAsked.map(leaveRow), leave_decided: leaveDecided.filter((r) => r.status !== "PENDING").map(leaveRow),
            resigned: resigned.map(resignRow), notices: notices.map((n) => ({ id: n.id, kind: n.kind, title: n.title, by: n.created_by_name || "" })),
            hiring: Object.fromEntries(hiring.map((h) => [h.status, Number(h.n)])), joined: Number(hired),
            leave_waiting: Number((await excuteQuery("SELECT COUNT(*) n FROM hr_leave_requests WHERE status = 'PENDING'"))?.[0]?.n) || 0,
            exits_open: Number((await excuteQuery("SELECT COUNT(*) n FROM hr_resignations WHERE status IN ('PENDING','ACCEPTED')"))?.[0]?.n) || 0,
        });
    } catch (e) { return oops(reply, e, "GetHrDailyReport"); }
};

module.exports = {
    GetHrHome, GetHrPeople, GetLeaveRequests, SaveLeaveRequest, DecideLeaveRequest, CancelLeaveRequest,
    GetResignations, SaveResignation, WithdrawResignation, DecideResignation, SaveExitChecklist,
    GetNotices, SaveNotice, ReadNotice, DeleteNotice,
    GetHrAttendance, GetHrPerformance, GetHrSalaries, GetHrDocuments, GetHrDailyReport,
};
