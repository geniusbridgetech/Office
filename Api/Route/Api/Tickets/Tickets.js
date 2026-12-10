const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { notify } = require("../../../Utils/Notify");
const { isManagement, userTeam } = require("../../../Utils/Security");

/**
 * Support tickets (help desk).
 *   Anyone on the staff opens a ticket. The Support department works it: takes it, answers, resolves, closes.
 *   Support can pass a ticket to the IT department (software update, server, database...) and IT can send it back.
 *   The person who opened it can answer, close it, or open it again.
 *
 *   tickets        one row per ticket; `dept` says who works it now (SUPPORT or IT)
 *   ticket_events  everything that happened: comments, status changes, passes, in order
 */
const STATUSES = ["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"];
const STATUS_LABEL = { OPEN: "Open", IN_PROGRESS: "In progress", WAITING: "Waiting for reply", RESOLVED: "Resolved", CLOSED: "Closed" };
const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"];
const CATEGORIES = ["LOGIN", "APP", "SOFTWARE_UPDATE", "HARDWARE", "NETWORK", "EMAIL", "OTHER"];
const DEPTS = ["SUPPORT", "IT"];
const DEPT_LABEL = { SUPPORT: "Support", IT: "IT" };

const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS tickets (
            id INT AUTO_INCREMENT PRIMARY KEY,
            subject VARCHAR(200) NOT NULL,
            description TEXT NOT NULL,
            category VARCHAR(30) NOT NULL DEFAULT 'OTHER',
            priority VARCHAR(10) NOT NULL DEFAULT 'NORMAL',
            status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
            dept VARCHAR(20) NOT NULL DEFAULT 'SUPPORT',
            created_by INT NOT NULL,
            assigned_to INT NULL,
            passed_by INT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            closed_at DATETIME NULL,
            KEY idx_dept (dept, status), KEY idx_by (created_by), KEY idx_to (assigned_to)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS ticket_events (
            id INT AUTO_INCREMENT PRIMARY KEY,
            ticket_id INT NOT NULL,
            user_id INT NOT NULL,
            kind VARCHAR(20) NOT NULL,
            text TEXT NULL,
            internal TINYINT NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_ticket (ticket_id, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message) => reply.send({ error: "True", status: 0, message });
const body = (req) => req.body?.data || req.body || {};
const clean = (v, n) => String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, n);
const pick = (v, list, d) => (list.includes(String(v || "").toUpperCase()) ? String(v).toUpperCase() : d);
const no = (id) => `T-${String(id).padStart(4, "0")}`;
const iso = (s) => (s ? new Date(s).toISOString() : null);
const LINK = "/Tickets";

/** Staff only (Admin, HR, Manager and every department). */
const isStaff = (u) => [1, 2, 3, 4].includes(Number(u?.type));
/** Works tickets of this department: management, or a person in that department. */
const worksDept = (u, dept) => isManagement(u?.type) || userTeam(u) === dept;
/** May open the ticket: who raised it, management, Support (every ticket), IT (tickets with IT now, or that IT worked). */
const canSee = (u, t) => Number(t.created_by) === Number(u.id) || isManagement(u.type) || userTeam(u) === "SUPPORT"
    || (userTeam(u) === "IT" && (t.dept === "IT" || Number(t.assigned_to) === Number(u.id) || Number(t.it_touched) > 0));
/** May work the ticket now (take, status, pass, internal notes). */
const canWork = (u, t) => worksDept(u, t.dept);

const SELECT = `
    SELECT t.id, t.subject, t.description, t.category, t.priority, t.status, t.dept, t.created_by, t.assigned_to, t.passed_by,
           DATE_FORMAT(t.created_at, '%Y-%m-%dT%H:%i:%s') AS created_at, DATE_FORMAT(t.updated_at, '%Y-%m-%dT%H:%i:%s') AS updated_at,
           DATE_FORMAT(t.closed_at, '%Y-%m-%dT%H:%i:%s') AS closed_at,
           COALESCE(c.name, c.username) AS created_name, COALESCE(a.name, a.username) AS assigned_name,
           (SELECT COUNT(*) FROM ticket_events e WHERE e.ticket_id = t.id AND e.kind = 'comment') AS comments,
           (SELECT COUNT(*) FROM ticket_events e WHERE e.ticket_id = t.id AND e.kind = 'pass_it') AS it_touched
    FROM tickets t LEFT JOIN user c ON c.id = t.created_by LEFT JOIN user a ON a.id = t.assigned_to`;

const view = (t, u) => ({
    id: t.id, no: no(t.id), subject: t.subject, description: t.description, category: t.category, priority: t.priority,
    status: t.status, status_label: STATUS_LABEL[t.status] || t.status, dept: t.dept, dept_label: DEPT_LABEL[t.dept] || t.dept,
    created_by: t.created_by, created_name: t.created_name || "Someone", assigned_to: t.assigned_to, assigned_name: t.assigned_name || "",
    created_at: iso(t.created_at), updated_at: iso(t.updated_at), closed_at: iso(t.closed_at), comments: Number(t.comments) || 0,
    passed_to_it: Number(t.it_touched) > 0, mine: Number(t.created_by) === Number(u.id), can_work: canWork(u, t),
});

const teamIds = async (dept) => ((await excuteQuery("SELECT id FROM user WHERE status = 1 AND type = 4 AND UPPER(COALESCE(team, '')) = ?", [dept])) || []).map((r) => r.id);
const event = (ticketId, userId, kind, text, internal = 0) =>
    excuteQuery("INSERT INTO ticket_events (ticket_id, user_id, kind, text, internal) VALUES (?, ?, ?, ?, ?)", [ticketId, userId, kind, text || null, internal ? 1 : 0]);
const tell = (ids, me, n) => notify([...new Set((ids || []).map(Number))].filter((id) => id && id !== Number(me.id)), { link: LINK, kind: "ticket", sender: me.name || me.username, ...n });
const load = async (id) => ((await excuteQuery(`${SELECT} WHERE t.id = ? LIMIT 1`, [parseInt(id, 10) || 0])) || [])[0] || null;

/** POST /getTickets { view: mine | support | it | all, status: OPEN_ONES | ALL | one status, q } */
const GetTickets = async (req, reply) => {
    try {
        const me = req.userdata || {};
        if (!isStaff(me)) return fail(reply, "Tickets are for staff");
        await ensure();
        const d = body(req);
        const team = userTeam(me);
        const mgmt = isManagement(me.type);
        // the lists this person may open
        const views = ["mine", ...(mgmt || team === "SUPPORT" ? ["support"] : []), ...(mgmt || team === "IT" || team === "SUPPORT" ? ["it"] : []), ...(mgmt || team === "SUPPORT" ? ["all"] : [])];
        const v = views.includes(d.view) ? d.view : (team === "SUPPORT" ? "support" : team === "IT" ? "it" : "mine");
        const where = []; const params = [];
        if (v === "mine") { where.push("t.created_by = ?"); params.push(me.id); }
        if (v === "support") where.push("t.dept = 'SUPPORT'");
        if (v === "it") where.push("t.dept = 'IT'");
        const st = String(d.status || "OPEN_ONES").toUpperCase();
        if (st === "OPEN_ONES") where.push("t.status NOT IN ('RESOLVED', 'CLOSED')");
        else if (STATUSES.includes(st)) { where.push("t.status = ?"); params.push(st); }
        const q = clean(d.q, 80);
        if (q) { where.push("(t.subject LIKE ? OR t.description LIKE ? OR t.id = ?)"); params.push(`%${q}%`, `%${q}%`, parseInt(q.replace(/\D/g, ""), 10) || 0); }
        const rows = await excuteQuery(`${SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
            ORDER BY FIELD(t.status, 'OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED'), FIELD(t.priority, 'URGENT', 'HIGH', 'NORMAL', 'LOW'), t.updated_at DESC LIMIT 300`, params);
        const [c] = await excuteQuery(
            `SELECT COALESCE(SUM(created_by = ? AND status NOT IN ('RESOLVED', 'CLOSED')), 0) AS mine,
                    COALESCE(SUM(dept = 'SUPPORT' AND status NOT IN ('RESOLVED', 'CLOSED')), 0) AS support,
                    COALESCE(SUM(dept = 'IT' AND status NOT IN ('RESOLVED', 'CLOSED')), 0) AS it,
                    COALESCE(SUM(status NOT IN ('RESOLVED', 'CLOSED')), 0) AS \`all\` FROM tickets`, [me.id]);
        return ok(reply, {
            view: v, views, team: team || "", items: (rows || []).map((t) => view(t, me)),
            counts: Object.fromEntries(views.map((k) => [k, Number(c?.[k]) || 0])),
        });
    } catch (e) {
        console.error("GetTickets:", e.message);
        return fail(reply, "Could not load the tickets");
    }
};

/** POST /getTicket { id } → the ticket and its history. */
const GetTicket = async (req, reply) => {
    try {
        const me = req.userdata || {};
        if (!isStaff(me)) return fail(reply, "Tickets are for staff");
        await ensure();
        const t = await load(body(req).id);
        if (!t || !canSee(me, t)) return fail(reply, "Ticket not found");
        const agent = isManagement(me.type) || ["SUPPORT", "IT"].includes(userTeam(me));
        const ev = await excuteQuery(
            `SELECT e.id, e.user_id, e.kind, e.text, e.internal, DATE_FORMAT(e.created_at, '%Y-%m-%dT%H:%i:%s') AS created_at, COALESCE(u.name, u.username) AS name
             FROM ticket_events e LEFT JOIN user u ON u.id = e.user_id WHERE e.ticket_id = ? ${agent ? "" : "AND e.internal = 0"} ORDER BY e.id`, [t.id]);
        const people = canWork(me, t)
            ? await excuteQuery("SELECT id, COALESCE(name, username) AS name FROM user WHERE status = 1 AND type = 4 AND UPPER(COALESCE(team, '')) = ? ORDER BY name", [t.dept]) : [];
        return ok(reply, {
            ticket: view(t, me), agent,
            events: (ev || []).map((e) => ({ id: e.id, user_id: e.user_id, name: e.name || "Someone", kind: e.kind, text: e.text || "", internal: !!e.internal, created_at: iso(e.created_at), mine: Number(e.user_id) === Number(me.id) })),
            people: people || [],
        });
    } catch (e) {
        console.error("GetTicket:", e.message);
        return fail(reply, "Could not load the ticket");
    }
};

/** POST /createTicket { subject, description, category, priority } → goes to Support. */
const CreateTicket = async (req, reply) => {
    try {
        const me = req.userdata || {};
        if (!isStaff(me)) return fail(reply, "Tickets are for staff");
        await ensure();
        const d = body(req);
        const subject = clean(d.subject, 200);
        const description = clean(d.description, 5000);
        if (subject.length < 4) return fail(reply, "Write a short subject (4 letters or more)");
        if (description.length < 10) return fail(reply, "Describe the problem in a few words (10 letters or more)");
        const r = await excuteQuery("INSERT INTO tickets (subject, description, category, priority, created_by) VALUES (?, ?, ?, ?, ?)",
            [subject, description, pick(d.category, CATEGORIES, "OTHER"), pick(d.priority, PRIORITIES, "NORMAL"), me.id]);
        await event(r.insertId, me.id, "created", null);
        const urgent = ["HIGH", "URGENT"].includes(pick(d.priority, PRIORITIES, "NORMAL"));
        await tell(await teamIds("SUPPORT"), me, { title: `New ticket ${no(r.insertId)}: ${subject}`, message: description.slice(0, 200), type: urgent ? "urgent" : "info" });
        return ok(reply, { id: r.insertId, no: no(r.insertId) }, `Ticket ${no(r.insertId)} opened`);
    } catch (e) {
        console.error("CreateTicket:", e.message);
        return fail(reply, "Could not open the ticket");
    }
};

/**
 * POST /updateTicket { id, action, note, status, user_id, priority }
 *   comment (note, internal)   anyone who can see the ticket; internal notes only by the people working it
 *   take                       I work on it now
 *   assign (user_id)           give it to a person of the department that has it
 *   status (status)            IN_PROGRESS | WAITING | RESOLVED
 *   priority (priority)
 *   pass_it (note)             Support hands it to IT           pass_support (note)  IT hands it back
 *   close / reopen             the person who opened it, or the people working it
 */
const UpdateTicket = async (req, reply) => {
    try {
        const me = req.userdata || {};
        if (!isStaff(me)) return fail(reply, "Tickets are for staff");
        await ensure();
        const d = body(req);
        const t = await load(d.id);
        if (!t || !canSee(me, t)) return fail(reply, "Ticket not found");
        const work = canWork(me, t);
        const owner = Number(t.created_by) === Number(me.id);
        const note = clean(d.note, 5000);
        const action = String(d.action || "");
        const tag = `${no(t.id)}: ${t.subject}`.slice(0, 200);
        const watchers = [t.created_by, t.assigned_to];
        const set = (sql, params) => excuteQuery(`UPDATE tickets SET ${sql} WHERE id = ?`, [...params, t.id]);

        if (action === "comment") {
            if (!note) return fail(reply, "Write something first");
            const internal = !!d.internal && (isManagement(me.type) || ["SUPPORT", "IT"].includes(userTeam(me)));
            await event(t.id, me.id, "comment", note, internal);
            await set("updated_at = NOW()", []);
            // the person who opened it answered while Support waited for them: back to work
            if (owner && t.status === "WAITING") { await set("status = 'IN_PROGRESS'", []); await event(t.id, me.id, "status", "IN_PROGRESS"); }
            const to = internal ? [t.assigned_to, ...(await teamIds(t.dept))] : (t.assigned_to ? watchers : [t.created_by, ...(await teamIds(t.dept))]);
            await tell(to, me, { title: `${internal ? "Internal note" : "New reply"} on ${tag}`, message: note.slice(0, 200) });
        } else if (action === "take") {
            if (!work) return fail(reply, "Only the department that has this ticket can take it");
            await set("assigned_to = ?, status = IF(status = 'OPEN', 'IN_PROGRESS', status)", [me.id]);
            await event(t.id, me.id, "take", null);
            await tell([t.created_by], me, { title: `${me.name || me.username} is working on ${tag}` });
        } else if (action === "assign") {
            if (!work) return fail(reply, "Only the department that has this ticket can assign it");
            const [u] = await excuteQuery("SELECT id, COALESCE(name, username) AS name FROM user WHERE id = ? AND status = 1 AND type = 4 AND UPPER(COALESCE(team, '')) = ? LIMIT 1", [parseInt(d.user_id, 10) || 0, t.dept]);
            if (!u) return fail(reply, `Pick a person from the ${DEPT_LABEL[t.dept]} department`);
            await set("assigned_to = ?, status = IF(status = 'OPEN', 'IN_PROGRESS', status)", [u.id]);
            await event(t.id, me.id, "assign", u.name);
            await tell([u.id], me, { title: `Ticket given to you: ${tag}`, type: "urgent" });
        } else if (action === "status") {
            if (!work) return fail(reply, "Only the department that has this ticket can change its status");
            const st = pick(d.status, ["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED"], "");
            if (!st) return fail(reply, "Unknown status");
            await set("status = ?, closed_at = NULL", [st]);
            await event(t.id, me.id, "status", st);
            if (note) await event(t.id, me.id, "comment", note);
            if (st === "RESOLVED") await tell([t.created_by], me, { title: `Resolved: ${tag}`, message: note.slice(0, 200) || "Check it and close the ticket, or open it again if it is not fixed.", type: "success" });
            if (st === "WAITING") await tell([t.created_by], me, { title: `Your reply is needed on ${tag}`, message: note.slice(0, 200), type: "urgent" });
        } else if (action === "priority") {
            if (!work) return fail(reply, "Only the department that has this ticket can change the priority");
            const p = pick(d.priority, PRIORITIES, "");
            if (!p) return fail(reply, "Unknown priority");
            await set("priority = ?", [p]);
            await event(t.id, me.id, "priority", p);
        } else if (action === "pass_it" || action === "pass_support") {
            const to = action === "pass_it" ? "IT" : "SUPPORT";
            if (t.dept === to) return fail(reply, `This ticket is already with ${DEPT_LABEL[to]}`);
            if (!work) return fail(reply, `Only ${DEPT_LABEL[t.dept]} or a Manager can pass this ticket`);
            if (["RESOLVED", "CLOSED"].includes(t.status)) return fail(reply, "Open the ticket again before passing it");
            if (note.length < 5) return fail(reply, `Write what ${DEPT_LABEL[to]} should do`);
            await set("dept = ?, assigned_to = NULL, passed_by = ?, status = 'OPEN'", [to, me.id]);
            await event(t.id, me.id, action, note);
            await tell(await teamIds(to), me, { title: `${DEPT_LABEL[t.dept]} passed a ticket to ${DEPT_LABEL[to]}: ${tag}`, message: note.slice(0, 200), type: "urgent" });
            await tell([t.created_by], me, { title: `${tag} is now with ${DEPT_LABEL[to]}` });
        } else if (action === "close") {
            if (!work && !owner) return fail(reply, "You cannot close this ticket");
            if (t.status === "CLOSED") return fail(reply, "This ticket is already closed");
            await set("status = 'CLOSED', closed_at = NOW()", []);
            await event(t.id, me.id, "status", "CLOSED");
            if (note) await event(t.id, me.id, "comment", note);
            await tell(watchers, me, { title: `Closed: ${tag}`, message: note.slice(0, 200) });
        } else if (action === "reopen") {
            if (!work && !owner) return fail(reply, "You cannot open this ticket again");
            if (!["RESOLVED", "CLOSED"].includes(t.status)) return fail(reply, "This ticket is still open");
            await set("status = 'OPEN', closed_at = NULL", []);
            await event(t.id, me.id, "status", "REOPENED");
            if (note) await event(t.id, me.id, "comment", note);
            await tell(t.assigned_to ? [t.assigned_to, t.created_by] : [t.created_by, ...(await teamIds(t.dept))], me, { title: `Opened again: ${tag}`, message: note.slice(0, 200), type: "urgent" });
        } else return fail(reply, "Unknown action");

        if (global.io) global.io.emit("tickets_changed", { id: t.id });
        return ok(reply, { id: t.id }, "Saved");
    } catch (e) {
        console.error("UpdateTicket:", e.message);
        return fail(reply, "Could not save the change");
    }
};

module.exports = { GetTickets, GetTicket, CreateTicket, UpdateTicket };
