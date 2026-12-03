const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");
const once = require("../../../Utils/once");

/**
 * Pending tasks for a candidate: things the team needs from them, answered in the candidate portal.
 *   AVAILABILITY  the candidate gives dates and times they are free (for a new interview time)
 *   QUESTION      the candidate writes an answer
 *   CONFIRM       the candidate answers Yes or No
 * Managers and Admin send, change, cancel and remove tasks; the candidate sees and answers their own.
 * A task is PENDING until answered (DONE) or cancelled (CANCELLED).
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanLong = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\r/g, "").trim().slice(0, max);
const type = (u) => Number(u?.type) || 0;
const canManage = (u) => [1, 3].includes(type(u));
const isCandidate = (u) => type(u) === 5;
const KINDS = ["AVAILABILITY", "QUESTION", "CONFIRM"];
const TZS = ["ET", "CT", "MT", "PT", "IST", "GMT"];
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_tasks (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            pipeline_id INT NOT NULL,
            kind VARCHAR(15) NOT NULL,
            title VARCHAR(200) NOT NULL,
            details VARCHAR(2000) NULL,
            due_date DATE NULL,
            status VARCHAR(10) NOT NULL DEFAULT 'PENDING',
            response TEXT NULL,
            responded_at DATETIME NULL,
            created_by INT NULL,
            created_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_ct_pipe (pipeline_id, status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const pipelineFor = async (d, user) => {
    if (isCandidate(user)) return (await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ?", [user.id]).catch(() => []))?.[0]?.pipeline_id || null;
    const pid = parseInt(d.pipeline_id, 10) || null;
    if (pid) return pid;
    const uid = parseInt(d.candidate_user_id, 10) || null;
    return uid ? (await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ? LIMIT 1", [uid]).catch(() => []))?.[0]?.pipeline_id || null : null;
};
const out = (r) => ({
    id: r.id, kind: r.kind, title: r.title, details: r.details || "",
    due_date: r.due_date ? (r.due_date instanceof Date ? ymd(r.due_date) : String(r.due_date).slice(0, 10)) : "",
    status: r.status, response: parse(r.response), responded_at: r.responded_at, by: r.created_by_name || "", created_at: r.date_created,
});

/** Tasks: the candidate's own, or (Managers / Admin) a candidate's. Pending first. */
const GetCandidateTasks = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!isCandidate(me) && !canManage(me)) return fail(reply, "Only Managers and Admin can see a candidate's tasks", 403);
        const pid = await pipelineFor(body(req), me);
        if (!pid) return ok(reply, { tasks: [], pending: 0, linked: false }, isCandidate(me) ? "Your application is not set up yet" : "This candidate has no pipeline record yet");
        const rows = await excuteQuery(
            `SELECT * FROM candidate_tasks WHERE pipeline_id = ? ${isCandidate(me) ? "AND status <> 'CANCELLED'" : ""}
             ORDER BY (status = 'PENDING') DESC, COALESCE(due_date, '9999-12-31'), id DESC LIMIT 200`, [pid]);
        const tasks = (rows || []).map(out);
        return ok(reply, { tasks, pending: tasks.filter((t) => t.status === "PENDING").length, linked: true, today: await CT.companyToday(), can_edit: canManage(me) });
    } catch (e) {
        console.error("[Tasks] get", e.message);
        return fail(reply, "Could not load the tasks");
    }
};

/** The candidate's count of pending tasks (menu badge). */
const GetMyPendingTaskCount = async (req, reply) => {
    try {
        await ensureTables();
        const pid = await pipelineFor({}, req.userdata);
        if (!pid) return ok(reply, { pending: 0 });
        const [r] = await excuteQuery("SELECT COUNT(*) AS n FROM candidate_tasks WHERE pipeline_id = ? AND status = 'PENDING'", [pid]);
        return ok(reply, { pending: Number(r?.n) || 0 });
    } catch { return ok(reply, { pending: 0 }); }
};

/** Send or change a task (Managers, Admin): { id?, candidate_user_id, kind, title, details, due_date, status? }. */
const SaveCandidateTask = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canManage(me)) return fail(reply, "Only Managers and Admin can send tasks", 403);
        const d = body(req);
        const pid = await pipelineFor(d, me);
        if (!pid) return fail(reply, "This candidate has no pipeline record yet");
        const kind = KINDS.includes(d.kind) ? d.kind : null;
        if (!kind) return fail(reply, "Choose the kind of task");
        const title = clean(d.title, 200);
        if (title.length < 3) return fail(reply, "Write what you need from the candidate");
        const due = /^\d{4}-\d{2}-\d{2}$/.test(String(d.due_date || "")) ? d.due_date : null;
        const details = cleanLong(d.details, 2000) || null;
        let id = parseInt(d.id, 10) || null;
        if (id) {
            const [old] = await excuteQuery("SELECT id, status FROM candidate_tasks WHERE id = ? AND pipeline_id = ?", [id, pid]);
            if (!old) return fail(reply, "This task no longer exists");
            // Changing the status: cancel, or ask again (back to pending, the old answer is cleared)
            const status = ["PENDING", "CANCELLED"].includes(d.status) ? d.status : old.status;
            const reopen = status === "PENDING" && old.status !== "PENDING";
            await excuteQuery(`UPDATE candidate_tasks SET kind = ?, title = ?, details = ?, due_date = ?, status = ?${reopen ? ", response = NULL, responded_at = NULL" : ""} WHERE id = ?`,
                [kind, title, details, due, status, id]);
        } else {
            const r = await excuteQuery("INSERT INTO candidate_tasks (pipeline_id, kind, title, details, due_date, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?)",
                [pid, kind, title, details, due, me.id, me.name || me.username || null]);
            id = r.insertId;
        }
        await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, ?, ?)",
            [pid, `Task ${d.id ? "updated" : "sent to the candidate"}: ${title}`, me.id, me.name || me.username || "Staff"]).catch(() => { });
        return ok(reply, { id }, d.id ? "Task saved" : "Task sent to the candidate");
    } catch (e) {
        console.error("[Tasks] save", e.message);
        return fail(reply, "Could not save the task");
    }
};

const DeleteCandidateTask = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Managers and Admin can remove tasks", 403);
        const r = await excuteQuery("DELETE FROM candidate_tasks WHERE id = ?", [parseInt(body(req).id, 10) || 0]);
        return r?.affectedRows ? ok(reply, {}, "Task removed") : fail(reply, "This task no longer exists");
    } catch { return fail(reply, "Could not remove the task"); }
};

/**
 * The candidate answers a task:
 *   AVAILABILITY { slots: [{ date, from, to }], tz, note }   (1–10 slots, today or later)
 *   QUESTION     { text }
 *   CONFIRM      { answer: 'YES' | 'NO', note }
 * The answer can be changed while the task is still open to the team (it stays DONE).
 */
const RespondCandidateTask = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!isCandidate(me)) return fail(reply, "Only the candidate answers their tasks", 403);
        const d = body(req);
        const pid = await pipelineFor({}, me);
        const [t] = await excuteQuery("SELECT * FROM candidate_tasks WHERE id = ? AND pipeline_id = ?", [parseInt(d.id, 10) || 0, pid || 0]);
        if (!t) return fail(reply, "This task was not found", 404);
        if (t.status === "CANCELLED") return fail(reply, "This task was cancelled by the team");
        let response;
        if (t.kind === "AVAILABILITY") {
            const today = await CT.companyToday();
            const slots = (Array.isArray(d.slots) ? d.slots : []).slice(0, 10).map((s) => ({
                date: /^\d{4}-\d{2}-\d{2}$/.test(String(s?.date || "")) ? s.date : null,
                from: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s?.from || "")) ? s.from : null,
                to: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s?.to || "")) ? s.to : null,
            }));
            if (!slots.length) return fail(reply, "Add at least one day and time you are free");
            for (const s of slots) {
                if (!s.date || !s.from || !s.to) return fail(reply, "Fill in the day, the start time and the end time for each slot");
                if (s.date < today) return fail(reply, "Pick today or a later day");
                if (s.to <= s.from) return fail(reply, "The end time must be after the start time");
            }
            response = { slots, tz: TZS.includes(d.tz) ? d.tz : "ET", note: cleanLong(d.note, 1000) };
        } else if (t.kind === "QUESTION") {
            const text = cleanLong(d.text, 3000);
            if (!text) return fail(reply, "Write your answer");
            response = { text };
        } else {
            const answer = d.answer === "YES" ? "YES" : d.answer === "NO" ? "NO" : null;
            if (!answer) return fail(reply, "Choose Yes or No");
            response = { answer, note: cleanLong(d.note, 1000) };
        }
        await excuteQuery("UPDATE candidate_tasks SET status = 'DONE', response = ?, responded_at = NOW() WHERE id = ?", [JSON.stringify(response), t.id]);
        await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, ?, ?)",
            [pid, `Candidate answered the task: ${t.title}`, me.id, me.name || me.username || "Candidate"]).catch(() => { });
        return ok(reply, { id: t.id }, "Thank you, your answer was sent to the team");
    } catch (e) {
        console.error("[Tasks] respond", e.message);
        return fail(reply, "Could not send your answer");
    }
};

module.exports = { ensureTables, GetCandidateTasks, GetMyPendingTaskCount, SaveCandidateTask, DeleteCandidateTask, RespondCandidateTask };
