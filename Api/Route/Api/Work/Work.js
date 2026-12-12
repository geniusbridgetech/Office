const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { notify } = require("../../../Utils/Notify");
const { companyToday } = require("../../../Utils/CompanyTime");

/**
 * Everyday office tools.
 *
 *   Call someone   pick people and a short message ("Please come here"); it pops up on their screen with a chime
 *                  and is read out. They answer Coming / In 5 minutes / Busy, and the caller is told.
 *   My checklist   the daily list for each role. Admin, HR and Managers set the items; each person ticks their own;
 *                  the desk sees who finished what.
 *   Projects       a project is a list of tasks, each given to one person with a due date.
 *   Morning brief  a short spoken summary of the person's day, worked out from what the app already knows.
 *
 *   office_calls, checklist_items, checklist_done, projects, project_tasks
 */
const ADMIN = 1, HR = 2, MANAGER = 3;
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const oops = (reply, e, where) => { console.error(`Work.${where}:`, e.message); return fail(reply, "Something went wrong. Please try again.", 500); };
const text = (s, max) => String(s ?? "").replace(/[<>]/g, "").trim().slice(0, max);
const int = (v) => parseInt(v, 10) || 0;
const nameOf = (u) => u?.name || u?.username || "Someone";
const ymd = (v) => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}` : String(v || "").slice(0, 10));
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
const isDesk = (u) => [ADMIN, HR, MANAGER].includes(Number(u?.type));
const isStaff = (u) => [ADMIN, HR, MANAGER, 4].includes(Number(u?.type));
const roleOf = (u) => (Number(u.type) === ADMIN ? "Admin" : Number(u.type) === HR ? "HR" : Number(u.type) === MANAGER ? "Manager" : String(u.team || "").toUpperCase() === "SALES" ? "Sales" : "Recruiter");
const ROLES = ["Everyone", "Recruiter", "Sales", "HR", "Manager"];
const staffList = async () => (await excuteQuery("SELECT id, username, name, type, team FROM user WHERE type IN (1, 2, 3, 4) AND status = 1 ORDER BY name, username")) || [];
const meRow = async (req) => (await excuteQuery("SELECT id, username, name, type, team FROM user WHERE id = ? LIMIT 1", [req.userdata.id]))?.[0] || req.userdata;

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS office_calls (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            from_id INT NOT NULL,
            from_name VARCHAR(100) NULL,
            to_id INT NOT NULL,
            to_name VARCHAR(100) NULL,
            message VARCHAR(200) NOT NULL,
            answer VARCHAR(10) NULL,
            answered_at DATETIME NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_to (to_id, answer), KEY idx_from (from_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS checklist_items (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            title VARCHAR(200) NOT NULL,
            for_role VARCHAR(12) NOT NULL DEFAULT 'Everyone',
            sort INT NOT NULL DEFAULT 0,
            active TINYINT(1) NOT NULL DEFAULT 1,
            created_by INT NOT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS checklist_done (
            item_id INT NOT NULL,
            user_id INT NOT NULL,
            day DATE NOT NULL,
            done_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (item_id, user_id, day), KEY idx_day (day, user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS projects (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(150) NOT NULL,
            details VARCHAR(1000) NULL,
            due_date DATE NULL,
            status VARCHAR(10) NOT NULL DEFAULT 'OPEN',
            created_by INT NOT NULL,
            created_by_name VARCHAR(100) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS project_tasks (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            project_id INT NOT NULL,
            title VARCHAR(300) NOT NULL,
            assignee_id INT NULL,
            assignee_name VARCHAR(100) NULL,
            due_date DATE NULL,
            status VARCHAR(10) NOT NULL DEFAULT 'TODO',
            created_by INT NOT NULL,
            done_at DATETIME NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_project (project_id), KEY idx_assignee (assignee_id, status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
});

/* ------------------------------------------------------------------ call someone */
const CALL_MESSAGES = ["Please come here", "Please call me", "Come to the meeting room", "Meeting in 5 minutes", "Please check your chat"];
const ANSWERS = { COMING: "Coming", LATER: "In 5 minutes", BUSY: "Busy right now" };
const callRow = (c) => ({ id: c.id, from_id: c.from_id, from_name: c.from_name, to_id: c.to_id, to_name: c.to_name, message: c.message, answer: c.answer || "", answer_text: ANSWERS[c.answer] || "", at: c.date_created });

/** Who I can call, the ready messages, calls waiting for my answer, and the calls I made today. */
const GetCalls = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!isStaff(me)) return fail(reply, "This is for staff only", 403);
        const people = (await staffList()).filter((u) => u.id !== me.id).map((u) => ({ id: u.id, name: nameOf(u), role: roleOf(u) }));
        const waiting = await excuteQuery("SELECT * FROM office_calls WHERE to_id = ? AND answer IS NULL AND date_created > DATE_SUB(NOW(), INTERVAL 15 MINUTE) ORDER BY id DESC LIMIT 5", [me.id]);
        const sent = await excuteQuery("SELECT * FROM office_calls WHERE from_id = ? AND date_created > DATE_SUB(NOW(), INTERVAL 12 HOUR) ORDER BY id DESC LIMIT 30", [me.id]);
        return ok(reply, { people, messages: CALL_MESSAGES, answers: ANSWERS, waiting: (waiting || []).map(callRow), sent: (sent || []).map(callRow) });
    } catch (e) { return oops(reply, e, "GetCalls"); }
};

/** Call one person or a few: a pop-up with a chime on their screen, and a line in their notifications. */
const CallSomeone = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        if (!isStaff(me)) return fail(reply, "This is for staff only", 403);
        const staff = await staffList();
        const ids = [...new Set((Array.isArray(d.user_ids) ? d.user_ids : []).map(int))].filter((id) => id !== Number(me.id) && staff.some((u) => u.id === id));
        if (!ids.length) return fail(reply, "Choose who to call");
        if (ids.length > 30) return fail(reply, "Call 30 people at most at one time");
        const message = text(d.message, 200) || CALL_MESSAGES[0];
        const recent = await excuteQuery("SELECT COUNT(*) n FROM office_calls WHERE from_id = ? AND date_created > DATE_SUB(NOW(), INTERVAL 1 MINUTE)", [me.id]);
        if (Number(recent?.[0]?.n) >= 40) return fail(reply, "You are calling too often. Wait a minute.");
        const made = [];
        for (const id of ids) {
            const to = staff.find((u) => u.id === id);
            const r = await excuteQuery("INSERT INTO office_calls (from_id, from_name, to_id, to_name, message) VALUES (?, ?, ?, ?, ?)", [me.id, nameOf(me), id, nameOf(to), message]);
            const call = { id: r.insertId, from_id: me.id, from_name: nameOf(me), to_id: id, to_name: nameOf(to), message, at: new Date().toISOString() };
            made.push(call);
            if (global.io) global.io.to(`user_id_${id}`).emit("office_call", call);
            // the 3D Workspace shows the call over that person's desk for everyone watching; only a ready message
            // travels to everyone (a message typed by hand stays between the two people)
            if (global.io) global.io.emit("office_call_live", { id: call.id, from_id: me.id, from_name: call.from_name, to_id: id, to_name: call.to_name, message: CALL_MESSAGES.includes(message) ? message : "" });
        }
        // also kept in the bell, for people who were away from the screen
        await notify(ids, { title: `${nameOf(me)} is calling you`, message, link: "/HR/call", kind: "office_call", sender: nameOf(me), type: "warning" });
        return ok(reply, { calls: made }, ids.length === 1 ? `Calling ${made[0].to_name}` : `Calling ${ids.length} people`);
    } catch (e) { return oops(reply, e, "CallSomeone"); }
};

/** Coming / In 5 minutes / Busy. The caller sees it at once. */
const AnswerCall = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        const answer = ANSWERS[d.answer] ? d.answer : "";
        if (!answer) return fail(reply, "Choose an answer");
        const call = (await excuteQuery("SELECT * FROM office_calls WHERE id = ? AND to_id = ? LIMIT 1", [int(d.id), me.id]))?.[0];
        if (!call) return fail(reply, "This call is no longer there");
        if (call.answer) return ok(reply, {}, "Already answered");
        await excuteQuery("UPDATE office_calls SET answer = ?, answered_at = NOW() WHERE id = ?", [answer, call.id]);
        if (global.io) global.io.to(`user_id_${call.from_id}`).emit("office_call_answer", { id: call.id, to_name: nameOf(me), answer, answer_text: ANSWERS[answer] });
        if (global.io) global.io.emit("office_call_answer_live", { id: call.id, from_id: call.from_id, to_id: me.id, to_name: nameOf(me), answer_text: ANSWERS[answer] });
        await notify(call.from_id, { title: `${nameOf(me)}: ${ANSWERS[answer]}`, message: `Answer to “${call.message}”`, link: "/HR/call", kind: "office_call", sender: nameOf(me) });
        return ok(reply, {}, "Answer sent");
    } catch (e) { return oops(reply, e, "AnswerCall"); }
};

/* ------------------------------------------------------------------ my checklist */
const itemsFor = async (role) => (await excuteQuery("SELECT id, title, for_role FROM checklist_items WHERE active = 1 AND for_role IN ('Everyone', ?) ORDER BY sort, id", [role])) || [];

/** Today's list for me, with what I ticked. */
const GetMyChecklist = async (req, reply) => {
    try {
        await ensureTables();
        const me = await meRow(req);
        const day = await companyToday();
        const items = await itemsFor(roleOf(me));
        const done = new Set(((await excuteQuery("SELECT item_id FROM checklist_done WHERE user_id = ? AND day = ?", [me.id, day])) || []).map((r) => r.item_id));
        const list = items.map((i) => ({ id: i.id, title: i.title, done: done.has(i.id) }));
        return ok(reply, { day, role: roleOf(me), items: list, done: list.filter((i) => i.done).length, total: list.length, can_setup: isDesk(me) });
    } catch (e) { return oops(reply, e, "GetMyChecklist"); }
};

const TickChecklist = async (req, reply) => {
    try {
        await ensureTables();
        const me = await meRow(req), d = body(req);
        const day = await companyToday();
        const items = await itemsFor(roleOf(me));
        if (!items.some((i) => i.id === int(d.id))) return fail(reply, "This item is not on your list");
        if (d.done) await excuteQuery("INSERT IGNORE INTO checklist_done (item_id, user_id, day) VALUES (?, ?, ?)", [int(d.id), me.id, day]);
        else await excuteQuery("DELETE FROM checklist_done WHERE item_id = ? AND user_id = ? AND day = ?", [int(d.id), me.id, day]);
        return ok(reply, {});
    } catch (e) { return oops(reply, e, "TickChecklist"); }
};

/** The items themselves (Admin, HR and Managers). */
const GetChecklistSetup = async (req, reply) => {
    try {
        await ensureTables();
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can set up the checklist", 403);
        const rows = await excuteQuery("SELECT id, title, for_role, sort FROM checklist_items WHERE active = 1 ORDER BY for_role, sort, id");
        return ok(reply, { items: rows || [], roles: ROLES });
    } catch (e) { return oops(reply, e, "GetChecklistSetup"); }
};

const SaveChecklistItem = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        if (!isDesk(me)) return fail(reply, "Only Admin, HR and Managers can set up the checklist", 403);
        const title = text(d.title, 200);
        if (title.length < 3) return fail(reply, "Write what has to be done");
        const role = ROLES.includes(d.for_role) ? d.for_role : "Everyone";
        if (int(d.id)) {
            await excuteQuery("UPDATE checklist_items SET title = ?, for_role = ? WHERE id = ?", [title, role, int(d.id)]);
            return ok(reply, { id: int(d.id) }, "Saved");
        }
        const n = Number((await excuteQuery("SELECT COALESCE(MAX(sort), 0) + 1 n FROM checklist_items"))?.[0]?.n) || 1;
        const r = await excuteQuery("INSERT INTO checklist_items (title, for_role, sort, created_by) VALUES (?, ?, ?, ?)", [title, role, n, me.id]);
        return ok(reply, { id: r.insertId }, "Added to the checklist");
    } catch (e) { return oops(reply, e, "SaveChecklistItem"); }
};

/** Removing keeps the past ticks; the item just stops showing. */
const DeleteChecklistItem = async (req, reply) => {
    try {
        await ensureTables();
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can set up the checklist", 403);
        await excuteQuery("UPDATE checklist_items SET active = 0 WHERE id = ?", [int(body(req).id)]);
        return ok(reply, {}, "Removed");
    } catch (e) { return oops(reply, e, "DeleteChecklistItem"); }
};

/** Who finished what on one day (Admin, HR and Managers). */
const GetChecklistTeam = async (req, reply) => {
    try {
        await ensureTables();
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can open this", 403);
        const today = await companyToday();
        const day = validDate(body(req).date) ? body(req).date : today;
        const items = (await excuteQuery("SELECT id, title, for_role FROM checklist_items WHERE active = 1 ORDER BY sort, id")) || [];
        const done = (await excuteQuery("SELECT item_id, user_id FROM checklist_done WHERE day = ?", [day])) || [];
        const people = (await staffList()).filter((u) => Number(u.type) !== ADMIN).map((u) => {
            const mine = items.filter((i) => i.for_role === "Everyone" || i.for_role === roleOf(u));
            const ticked = new Set(done.filter((x) => x.user_id === u.id).map((x) => x.item_id));
            return { id: u.id, name: nameOf(u), role: roleOf(u), total: mine.length, done: mine.filter((i) => ticked.has(i.id)).length, left: mine.filter((i) => !ticked.has(i.id)).map((i) => i.title) };
        }).filter((p) => p.total > 0).sort((a, b) => a.done / a.total - b.done / b.total);
        return ok(reply, { day, today, people, finished: people.filter((p) => p.done === p.total).length });
    } catch (e) { return oops(reply, e, "GetChecklistTeam"); }
};

/* ------------------------------------------------------------------ projects and tasks */
const taskRow = (t) => ({ id: t.id, project_id: t.project_id, project: t.project_name || "", title: t.title, assignee_id: t.assignee_id, assignee_name: t.assignee_name || "", due_date: t.due_date ? ymd(t.due_date) : "", status: t.status });

/** Admin, HR and Managers see every project; everyone else the projects that have a task for them. Plus my open tasks. */
const GetProjects = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!isStaff(me)) return fail(reply, "This is for staff only", 403);
        const where = isDesk(me) ? "" : "WHERE p.id IN (SELECT project_id FROM project_tasks WHERE assignee_id = ?)";
        const rows = await excuteQuery(`SELECT p.*, COUNT(t.id) tasks, SUM(t.status = 'DONE') done FROM projects p LEFT JOIN project_tasks t ON t.project_id = p.id ${where} GROUP BY p.id ORDER BY (p.status = 'OPEN') DESC, p.id DESC LIMIT 200`, isDesk(me) ? [] : [me.id]);
        const mine = await excuteQuery("SELECT t.*, p.name project_name FROM project_tasks t JOIN projects p ON p.id = t.project_id WHERE t.assignee_id = ? AND t.status <> 'DONE' ORDER BY t.due_date IS NULL, t.due_date, t.id LIMIT 100", [me.id]);
        return ok(reply, {
            projects: (rows || []).map((p) => ({ id: p.id, name: p.name, details: p.details || "", due_date: p.due_date ? ymd(p.due_date) : "", status: p.status, by: p.created_by_name || "", tasks: Number(p.tasks) || 0, done: Number(p.done) || 0 })),
            my_tasks: (mine || []).map(taskRow), can_manage: isDesk(me), today: await companyToday(),
        });
    } catch (e) { return oops(reply, e, "GetProjects"); }
};

const canSee = async (me, projectId) => isDesk(me) || !!(await excuteQuery("SELECT 1 FROM project_tasks WHERE project_id = ? AND assignee_id = ? LIMIT 1", [projectId, me.id]))?.length;

const GetProject = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, id = int(body(req).id);
        const p = (await excuteQuery("SELECT * FROM projects WHERE id = ? LIMIT 1", [id]))?.[0];
        if (!p || !(await canSee(me, id))) return fail(reply, "This project is not available", 404);
        const tasks = await excuteQuery("SELECT * FROM project_tasks WHERE project_id = ? ORDER BY (status = 'DONE'), due_date IS NULL, due_date, id", [id]);
        const people = isDesk(me) ? (await staffList()).map((u) => ({ id: u.id, name: nameOf(u), role: roleOf(u) })) : [];
        return ok(reply, { project: { id: p.id, name: p.name, details: p.details || "", due_date: p.due_date ? ymd(p.due_date) : "", status: p.status, by: p.created_by_name || "" }, tasks: (tasks || []).map(taskRow), people, can_manage: isDesk(me), me: me.id, today: await companyToday() });
    } catch (e) { return oops(reply, e, "GetProject"); }
};

const SaveProject = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        if (!isDesk(me)) return fail(reply, "Only Admin, HR and Managers can make projects", 403);
        const name = text(d.name, 150);
        if (name.length < 3) return fail(reply, "Write the project name");
        const due = validDate(d.due_date) ? d.due_date : null;
        const status = d.status === "CLOSED" ? "CLOSED" : "OPEN";
        if (int(d.id)) {
            await excuteQuery("UPDATE projects SET name = ?, details = ?, due_date = ?, status = ? WHERE id = ?", [name, text(d.details, 1000), due, status, int(d.id)]);
            return ok(reply, { id: int(d.id) }, "Project saved");
        }
        const r = await excuteQuery("INSERT INTO projects (name, details, due_date, created_by, created_by_name) VALUES (?, ?, ?, ?, ?)", [name, text(d.details, 1000), due, me.id, nameOf(me)]);
        return ok(reply, { id: r.insertId }, "Project made");
    } catch (e) { return oops(reply, e, "SaveProject"); }
};

const DeleteProject = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, id = int(body(req).id);
        const p = (await excuteQuery("SELECT created_by FROM projects WHERE id = ? LIMIT 1", [id]))?.[0];
        if (!p) return fail(reply, "This project is no longer there");
        if (!isDesk(me) || (Number(p.created_by) !== Number(me.id) && Number(me.type) !== ADMIN)) return fail(reply, "Only the person who made it, or an Admin, can delete it", 403);
        await excuteQuery("DELETE FROM project_tasks WHERE project_id = ?", [id]);
        await excuteQuery("DELETE FROM projects WHERE id = ?", [id]);
        return ok(reply, {}, "Project deleted");
    } catch (e) { return oops(reply, e, "DeleteProject"); }
};

/** Add a task to a project and give it to someone (Admin, HR and Managers). */
const SaveProjectTask = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        if (!isDesk(me)) return fail(reply, "Only Admin, HR and Managers can add tasks", 403);
        const p = (await excuteQuery("SELECT id, name FROM projects WHERE id = ? LIMIT 1", [int(d.project_id)]))?.[0];
        if (!p) return fail(reply, "This project is no longer there");
        const title = text(d.title, 300);
        if (title.length < 3) return fail(reply, "Write the task");
        const to = int(d.assignee_id) ? (await staffList()).find((u) => u.id === int(d.assignee_id)) : null;
        if (int(d.assignee_id) && !to) return fail(reply, "Choose a person on the staff");
        const due = validDate(d.due_date) ? d.due_date : null;
        const r = await excuteQuery("INSERT INTO project_tasks (project_id, title, assignee_id, assignee_name, due_date, created_by) VALUES (?, ?, ?, ?, ?, ?)", [p.id, title, to?.id || null, to ? nameOf(to) : null, due, me.id]);
        if (to && to.id !== Number(me.id)) await notify(to.id, { title: `New task: ${title.slice(0, 80)}`, message: `${p.name}${due ? ` · due ${due}` : ""}`, link: `/HR/projects`, kind: "project_task", sender: nameOf(me) });
        return ok(reply, { id: r.insertId }, "Task added");
    } catch (e) { return oops(reply, e, "SaveProjectTask"); }
};

/** To do → Doing → Done: the person the task is for, or the desk. */
const SetTaskStatus = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata, d = body(req);
        const status = ["TODO", "DOING", "DONE"].includes(d.status) ? d.status : "";
        if (!status) return fail(reply, "Choose a status");
        const t = (await excuteQuery("SELECT * FROM project_tasks WHERE id = ? LIMIT 1", [int(d.id)]))?.[0];
        if (!t) return fail(reply, "This task is no longer there");
        if (!isDesk(me) && Number(t.assignee_id) !== Number(me.id)) return fail(reply, "This task is not yours", 403);
        await excuteQuery("UPDATE project_tasks SET status = ?, done_at = ? WHERE id = ?", [status, status === "DONE" ? new Date() : null, t.id]);
        if (status === "DONE" && Number(t.created_by) !== Number(me.id)) await notify(t.created_by, { title: `${nameOf(me)} finished a task`, message: t.title.slice(0, 200), link: "/HR/projects", kind: "project_task", sender: nameOf(me), type: "success" });
        return ok(reply, {});
    } catch (e) { return oops(reply, e, "SetTaskStatus"); }
};

const DeleteProjectTask = async (req, reply) => {
    try {
        await ensureTables();
        if (!isDesk(req.userdata)) return fail(reply, "Only Admin, HR and Managers can delete tasks", 403);
        await excuteQuery("DELETE FROM project_tasks WHERE id = ?", [int(body(req).id)]);
        return ok(reply, {}, "Task deleted");
    } catch (e) { return oops(reply, e, "DeleteProjectTask"); }
};

/* ------------------------------------------------------------------ morning briefing */
/** A few short sentences about my day, in English and in Hindi, for the voice assistant to read out. */
const GetBriefing = async (req, reply) => {
    try {
        await ensureTables();
        const me = await meRow(req);
        const day = await companyToday();
        const one = async (sql, p = []) => Number((await excuteQuery(sql, p).catch(() => []))?.[0]?.n) || 0;
        const first = nameOf(me).split(" ")[0];
        const att = (await excuteQuery("SELECT punch_in, punch_out FROM user_attendance WHERE user_id = ? AND (attendance_date = ? OR (attendance_date = DATE_SUB(?, INTERVAL 1 DAY) AND (punch_out IS NULL OR punch_out = ''))) ORDER BY attendance_date DESC LIMIT 1", [me.id, day, day]))?.[0]; // a night shift is saved under the date it began, so a day still running from yesterday counts
        const items = await itemsFor(roleOf(me));
        const ticked = await one("SELECT COUNT(*) n FROM checklist_done WHERE user_id = ? AND day = ?", [me.id, day]);
        const tasks = await one("SELECT COUNT(*) n FROM project_tasks WHERE assignee_id = ? AND status <> 'DONE'", [me.id]);
        const dueTasks = await one("SELECT COUNT(*) n FROM project_tasks WHERE assignee_id = ? AND status <> 'DONE' AND due_date IS NOT NULL AND due_date <= ?", [me.id, day]);
        const todos = await one("SELECT COUNT(*) n FROM ai_bot_reminders WHERE user_id = ? AND done = 0", [me.id]);
        const notices = await one("SELECT COUNT(*) n FROM hr_notice_users WHERE user_id = ? AND read_at IS NULL", [me.id]);
        const leaveWait = isDesk(me) ? await one("SELECT COUNT(*) n FROM hr_leave_requests WHERE status = 'PENDING'") : 0;
        const left = Math.max(0, items.length - ticked);
        const en = [
            `Hello ${first}.`,
            att?.punch_in ? `You started your day at ${att.punch_in}.` : "You have not started your day yet.",
            items.length ? (left ? `${left} of ${items.length} checklist items are left.` : "Your checklist is complete.") : "",
            tasks ? `You have ${tasks} open ${tasks === 1 ? "task" : "tasks"}${dueTasks ? `, ${dueTasks} due today or late` : ""}.` : "You have no open tasks.",
            todos ? `${todos} ${todos === 1 ? "to-do is" : "to-dos are"} on your list.` : "",
            notices ? `${notices} ${notices === 1 ? "notice is" : "notices are"} waiting for you to read.` : "",
            leaveWait ? `${leaveWait} leave ${leaveWait === 1 ? "request is" : "requests are"} waiting for a decision.` : "",
        ].filter(Boolean).join(" ");
        const hi = [
            `नमस्ते ${first}.`,
            att?.punch_in ? `आपने आज ${att.punch_in} बजे काम शुरू किया.` : "आपने आज अभी तक काम शुरू नहीं किया है.",
            items.length ? (left ? `चेकलिस्ट के ${items.length} में से ${left} काम बाकी हैं.` : "आपकी चेकलिस्ट पूरी हो गई है.") : "",
            tasks ? `आपके ${tasks} टास्क खुले हैं${dueTasks ? `, जिनमें ${dueTasks} आज तक पूरे करने हैं` : ""}.` : "आपका कोई टास्क बाकी नहीं है.",
            todos ? `आपकी लिस्ट में ${todos} काम याद रखने के लिए हैं.` : "",
            notices ? `${notices} नोटिस पढ़ने बाकी हैं.` : "",
            leaveWait ? `${leaveWait} छुट्टी की अर्ज़ियाँ फ़ैसले का इंतज़ार कर रही हैं.` : "",
        ].filter(Boolean).join(" ");
        return ok(reply, { day, en, hi });
    } catch (e) { return oops(reply, e, "GetBriefing"); }
};

module.exports = {
    GetCalls, CallSomeone, AnswerCall,
    GetMyChecklist, TickChecklist, GetChecklistSetup, SaveChecklistItem, DeleteChecklistItem, GetChecklistTeam,
    GetProjects, GetProject, SaveProject, DeleteProject, SaveProjectTask, SetTaskStatus, DeleteProjectTask,
    GetBriefing,
};
