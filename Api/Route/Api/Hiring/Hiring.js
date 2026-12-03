const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const once = require("../../../Utils/once");
const { hashPassword } = require("../../../Utils/Security");

/**
 * Hiring new staff (HR's job cards).
 *   1. HR adds a job card: name, email, phone and the person's CV.
 *   2. HR schedules one or more interviews (date and time, how, who interviews).
 *   3. After an interview is done, HR submits the assessment (scores, result, the job it is for, salary, joining date).
 *   4. A Manager or an Admin approves or rejects it. Hiring a Manager or HR needs an Admin.
 *   5. HR creates the person's login in the approved job: Sales, Recruiter, Manager or HR.
 * Admin can do every step. Managers can see the cards and decide; they do not run the HR steps.
 *
 * Status: NEW → INTERVIEW → WAITING (approval) → APPROVED → HIRED, or REJECTED / CLOSED (not selected).
 */
const ADMIN = 1, HR = 2, MANAGER = 3;
const MAX_CV = 10 * 1024 * 1024;
const TYPES = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword" };
/** The jobs a person can be hired into: the account that is created for each. */
const JOBS = {
    SALES: { label: "Sales", type: 4, team: "SALES", department: "Recruiter" },
    RECRUITER: { label: "Recruiter", type: 4, team: "MARKETING", department: "Recruiter" },
    MANAGER: { label: "Manager", type: MANAGER, team: null, department: "Management" },
    HR: { label: "HR", type: HR, team: null, department: "Human Resources" },
};
const SENIOR = ["MANAGER", "HR"];   // only an Admin may approve these
const MODES = ["IN_PERSON", "PHONE", "VIDEO"];
const RESULTS = ["STRONG_YES", "YES", "MAYBE", "NO"];
const SCORES = ["communication", "experience", "attitude", "english", "fit"];

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanLong = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\r/g, "").trim().slice(0, max);
const type = (u) => Number(u?.type) || 0;
const canSee = (u) => [ADMIN, HR, MANAGER].includes(type(u));
const canRun = (u) => [ADMIN, HR].includes(type(u));          // the HR steps
const canDecide = (u) => [ADMIN, MANAGER].includes(type(u));  // approval
const who = (u) => u?.name || u?.username || "Someone";
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const digits = (p) => String(p || "").replace(/\D/g, "");
/** "2026-12-03T14:30" or "2026-12-03 14:30" → "2026-12-03 14:30:00" (the office's local time, as typed). */
const cleanWhen = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(v || ""));
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    if (isNaN(d) || d.getMonth() !== +m[2] - 1) return null;
    return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:00`;
};
const cleanDate = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || "").slice(0, 10));
    return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hiring_cards (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(150) NOT NULL,
            email VARCHAR(190) NOT NULL,
            phone VARCHAR(30) NOT NULL,
            position VARCHAR(150) NULL,
            cv_file VARCHAR(100) NULL,
            cv_name VARCHAR(255) NULL,
            cv_size INT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'NEW',
            assessment TEXT NULL,
            proposed_job VARCHAR(20) NULL,
            approved_job VARCHAR(20) NULL,
            decision_note VARCHAR(1000) NULL,
            decided_by INT NULL,
            decided_by_name VARCHAR(255) NULL,
            decided_at DATETIME NULL,
            hired_user_id INT NULL,
            created_by INT NULL,
            created_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_hiring_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hiring_interviews (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            card_id INT NOT NULL,
            title VARCHAR(150) NOT NULL,
            scheduled_at DATETIME NOT NULL,
            mode VARCHAR(20) NOT NULL DEFAULT 'IN_PERSON',
            place VARCHAR(500) NULL,
            interviewer_id INT NULL,
            interviewer_name VARCHAR(255) NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED',
            notes VARCHAR(1000) NULL,
            created_by INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_hiring_iv_card (card_id),
            INDEX idx_hiring_iv_when (scheduled_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hiring_events (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            card_id INT NOT NULL,
            event VARCHAR(40) NOT NULL,
            note VARCHAR(1000) NULL,
            user_id INT NULL,
            user_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_hiring_ev_card (card_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});
const log = (cardId, event, note, u) => excuteQuery("INSERT INTO hiring_events (card_id, event, note, user_id, user_name) VALUES (?, ?, ?, ?, ?)",
    [cardId, event, note ? String(note).slice(0, 1000) : null, u?.id || null, who(u)]).catch(() => { });
const getCard = async (id) => (await excuteQuery("SELECT * FROM hiring_cards WHERE id = ?", [parseInt(id, 10) || 0]))?.[0] || null;

/* ------------------------------------------------------------------ private CV files */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
const dirFor = () => path.join(PRIVATE_ROOT, "hiring", `w${parseInt(tenant.current().id, 10) || 1}`);
const safeFile = (name) => (/^h\d+-[a-f0-9]{24}\.(pdf|docx|doc)$/.test(String(name || "")) ? path.join(dirFor(), name) : null);
const cvKind = (b, filename) => {
    if (!b || b.length < 100) return null;
    if (b.subarray(0, 5).toString() === "%PDF-") return "pdf";
    if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 && b.includes(Buffer.from("word/"))) return "docx";
    if (b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) && /\.doc$/i.test(filename || "")) return "doc";
    return null;
};
const saveCv = async (cardId, buffer, filename) => {
    const ext = cvKind(buffer, filename);
    if (!ext) return { error: "Upload the CV as a PDF or Word file (.pdf, .docx or .doc)" };
    await fs.promises.mkdir(dirFor(), { recursive: true, mode: 0o700 });
    const file = `h${cardId}-${crypto.randomBytes(12).toString("hex")}.${ext}`;
    await fs.promises.writeFile(path.join(dirFor(), file), buffer, { mode: 0o600 });
    const name = String(filename || `cv.${ext}`).replace(/[^\w .()-]+/g, "_").slice(0, 200);
    return { file, name, size: buffer.length };
};
/** Reads a multipart request: text fields and at most one file (the CV). */
const readForm = async (req) => {
    const fields = {};
    let cv = null;
    try {
        for await (const part of req.parts({ limits: { fileSize: MAX_CV, files: 1, fields: 20 } })) {
            if (part.type === "file") {
                const buffer = await part.toBuffer();
                if (part.file?.truncated) return { error: "The CV is larger than 10 MB" };
                if (buffer.length) cv = { buffer, filename: part.filename };
            } else fields[part.fieldname] = part.value;
        }
    } catch (e) {
        return { error: /size|large/i.test(e.message || e.code || "") ? "The CV is larger than 10 MB" : "Send one CV file only" };
    }
    return { fields, cv };
};

/* ------------------------------------------------------------------ shaping */
const parseJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const cardOut = (r, extra = {}) => ({
    id: r.id, name: r.name, email: r.email, phone: r.phone, position: r.position || "",
    cv: r.cv_file ? { name: r.cv_name, size: r.cv_size, type: String(r.cv_file).split(".").pop() } : null,
    status: r.status, assessment: parseJson(r.assessment), proposed_job: r.proposed_job, approved_job: r.approved_job,
    decision: r.decided_at ? { by: r.decided_by_name, at: r.decided_at, note: r.decision_note || "" } : null,
    hired_user_id: r.hired_user_id, created_by: r.created_by_name, created_at: r.date_created, updated_at: r.date_updated,
    ...extra,
});
/** A DATETIME as the office typed it ("2026-12-03 11:30"), not converted to UTC. */
const localStamp = (v) => {
    if (!(v instanceof Date)) return String(v || "").replace("T", " ").slice(0, 16);
    const p = (n) => String(n).padStart(2, "0");
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())} ${p(v.getHours())}:${p(v.getMinutes())}`;
};
const ivOut = (r) => ({
    id: r.id, card_id: r.card_id, title: r.title, scheduled_at: localStamp(r.scheduled_at), mode: r.mode, place: r.place || "",
    interviewer_id: r.interviewer_id, interviewer: r.interviewer_name || "", status: r.status, notes: r.notes || "",
});
const flags = (u, r) => ({
    can_run: canRun(u),
    can_decide: canDecide(u) && r?.status === "WAITING" && (!SENIOR.includes(r.proposed_job) || type(u) === ADMIN),
    needs_admin: SENIOR.includes(r?.proposed_job),
});

/* ------------------------------------------------------------------ endpoints */
/** Every job card (newest first) with its next interview; counts per status; how many wait for me. */
const GetHiringCards = async (req, reply) => {
    try {
        if (!canSee(req.userdata)) return fail(reply, "Hiring is for HR, Managers and Admin.", 403);
        await ensureTables();
        const rows = await excuteQuery("SELECT * FROM hiring_cards ORDER BY date_updated DESC, id DESC LIMIT 1000");
        const ivs = await excuteQuery("SELECT * FROM hiring_interviews WHERE status = 'SCHEDULED' ORDER BY scheduled_at ASC");
        const next = new Map();
        ivs.forEach((i) => { if (!next.has(i.card_id)) next.set(i.card_id, ivOut(i)); });
        const me = req.userdata;
        const cards = rows.map((r) => cardOut(r, { next_interview: next.get(r.id) || null, ...flags(me, r) }));
        const waitingForMe = cards.filter((c) => c.can_decide).length;
        return ok(reply, { cards, jobs: JOBS, waiting_for_me: waitingForMe, can_run: canRun(me), can_decide: canDecide(me), is_admin: type(me) === ADMIN });
    } catch (e) {
        console.error("[Hiring] list", e.message);
        return fail(reply, "Could not load the job cards");
    }
};

/** How many cards wait for my approval (for the menu badge). */
const GetHiringBadge = async (req, reply) => {
    try {
        if (!canDecide(req.userdata)) return ok(reply, { waiting: 0 });
        await ensureTables();
        const admin = type(req.userdata) === ADMIN;
        const [r] = await excuteQuery(`SELECT COUNT(*) AS n FROM hiring_cards WHERE status = 'WAITING' ${admin ? "" : "AND (proposed_job IS NULL OR proposed_job NOT IN ('MANAGER','HR'))"}`);
        return ok(reply, { waiting: Number(r?.n) || 0 });
    } catch { return ok(reply, { waiting: 0 }); }
};

/** One job card with its interviews and history. */
const GetHiringCard = async (req, reply) => {
    try {
        if (!canSee(req.userdata)) return fail(reply, "Hiring is for HR, Managers and Admin.", 403);
        await ensureTables();
        const r = await getCard(body(req).id);
        if (!r) return fail(reply, "This job card was not found", 404);
        const interviews = (await excuteQuery("SELECT * FROM hiring_interviews WHERE card_id = ? ORDER BY scheduled_at ASC, id ASC", [r.id])).map(ivOut);
        const events = (await excuteQuery("SELECT * FROM hiring_events WHERE card_id = ? ORDER BY id DESC LIMIT 200", [r.id]))
            .map((e) => ({ id: e.id, event: e.event, note: e.note || "", by: e.user_name || "", at: e.date_created }));
        let hired = null;
        if (r.hired_user_id) hired = (await excuteQuery("SELECT id, name, username, type, team FROM user WHERE id = ?", [r.hired_user_id]).catch(() => []))?.[0] || null;
        return ok(reply, cardOut(r, { interviews, events, hired, jobs: JOBS, ...flags(req.userdata, r) }));
    } catch (e) {
        console.error("[Hiring] get", e.message);
        return fail(reply, "Could not open the job card");
    }
};

/** New job card (multipart: name, email, phone, position + the CV file). HR and Admin. */
const CreateHiringCard = async (req, reply) => {
    try {
        if (!canRun(req.userdata)) return fail(reply, "Only HR or an Admin can add job cards.", 403);
        if (!req.isMultipart || !req.isMultipart()) return fail(reply, "Send the job card with its CV");
        await ensureTables();
        const form = await readForm(req);
        if (form.error) return fail(reply, form.error);
        const f = form.fields;
        const name = clean(f.name, 150), email = clean(f.email, 190).toLowerCase(), phone = clean(f.phone, 30), position = clean(f.position, 150);
        if (name.length < 2) return fail(reply, "Write the person's full name");
        if (!emailOk(email)) return fail(reply, "Write a correct email address");
        if (digits(phone).length < 7) return fail(reply, "Write a correct phone number");
        if (!form.cv) return fail(reply, "Add the person's CV (PDF or Word)");
        if (!cvKind(form.cv.buffer, form.cv.filename)) return fail(reply, "Upload the CV as a PDF or Word file (.pdf, .docx or .doc)");
        // the same person already has an open card
        const dup = await excuteQuery(
            "SELECT id, name, status FROM hiring_cards WHERE status NOT IN ('HIRED','REJECTED','CLOSED') AND (LOWER(email) = ? OR RIGHT(REPLACE(REPLACE(REPLACE(phone,' ',''),'-',''),'+',''), 10) = ?) LIMIT 1",
            [email, digits(phone).slice(-10)]);
        if (dup?.length) return fail(reply, `${dup[0].name} already has an open job card with this email or phone.`);
        const res = await excuteQuery("INSERT INTO hiring_cards (name, email, phone, position, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?)",
            [name, email, phone, position || null, req.userdata.id, who(req.userdata)]);
        const saved = await saveCv(res.insertId, form.cv.buffer, form.cv.filename);
        if (saved.error) { await excuteQuery("DELETE FROM hiring_cards WHERE id = ?", [res.insertId]); return fail(reply, saved.error); }
        await excuteQuery("UPDATE hiring_cards SET cv_file = ?, cv_name = ?, cv_size = ? WHERE id = ?", [saved.file, saved.name, saved.size, res.insertId]);
        await log(res.insertId, "CREATED", position ? `For: ${position}` : null, req.userdata);
        return ok(reply, { id: res.insertId }, `Job card for ${name} added`);
    } catch (e) {
        console.error("[Hiring] create", e.message);
        return fail(reply, "Could not add the job card");
    }
};

/** Change name, email, phone or position (multipart, an optional new CV). Before the person is hired. */
const UpdateHiringCard = async (req, reply) => {
    try {
        if (!canRun(req.userdata)) return fail(reply, "Only HR or an Admin can change job cards.", 403);
        if (!req.isMultipart || !req.isMultipart()) return fail(reply, "Send the changes as a form");
        await ensureTables();
        const form = await readForm(req);
        if (form.error) return fail(reply, form.error);
        const f = form.fields;
        const r = await getCard(f.id);
        if (!r) return fail(reply, "This job card was not found", 404);
        if (r.status === "HIRED") return fail(reply, "This person is already hired. Change their details in Users.");
        const name = clean(f.name ?? r.name, 150), email = clean(f.email ?? r.email, 190).toLowerCase(), phone = clean(f.phone ?? r.phone, 30);
        const position = clean(f.position ?? r.position, 150);
        if (name.length < 2) return fail(reply, "Write the person's full name");
        if (!emailOk(email)) return fail(reply, "Write a correct email address");
        if (digits(phone).length < 7) return fail(reply, "Write a correct phone number");
        await excuteQuery("UPDATE hiring_cards SET name = ?, email = ?, phone = ?, position = ? WHERE id = ?", [name, email, phone, position || null, r.id]);
        if (form.cv) {
            const saved = await saveCv(r.id, form.cv.buffer, form.cv.filename);
            if (saved.error) return fail(reply, saved.error);
            await excuteQuery("UPDATE hiring_cards SET cv_file = ?, cv_name = ?, cv_size = ? WHERE id = ?", [saved.file, saved.name, saved.size, r.id]);
            // the earlier CV is kept on disk; the history says it was replaced
            await log(r.id, "CV_REPLACED", `Earlier CV: ${r.cv_name || "-"}`, req.userdata);
        }
        await log(r.id, "EDITED", null, req.userdata);
        return ok(reply, { id: r.id }, "Job card saved");
    } catch (e) {
        console.error("[Hiring] update", e.message);
        return fail(reply, "Could not save the job card");
    }
};

/** The card's CV. */
const HiringCvFile = async (req, reply) => {
    try {
        if (!canSee(req.userdata)) return fail(reply, "Not found", 404);
        await ensureTables();
        const r = await getCard(body(req).id);
        const p = r && safeFile(r.cv_file);
        if (!p || !fs.existsSync(p)) return fail(reply, "Not found", 404);
        const ext = r.cv_file.split(".").pop();
        return reply.header("Content-Type", TYPES[ext] || "application/octet-stream").header("Cache-Control", "private, no-store")
            .header("X-Content-Type-Options", "nosniff").send(fs.createReadStream(p));
    } catch (e) {
        console.error("[Hiring] cv", e.message);
        return fail(reply, "Could not open the CV");
    }
};

/** Who can interview: Admin, HR and Managers only (recruiters and sales staff are not offered). */
const GetInterviewers = async (req, reply) => {
    try {
        if (!canRun(req.userdata)) return fail(reply, "Only HR or an Admin can schedule interviews.", 403);
        const rows = await excuteQuery("SELECT id, name, username, type FROM user WHERE type IN (1,2,3) AND status = 1 ORDER BY type, name");
        return ok(reply, rows.map((u) => ({ id: u.id, name: u.name || u.username, type: u.type })));
    } catch { return ok(reply, []); }
};

/** Schedule an interview: { card_id, title, scheduled_at, mode, place, interviewer_id }. */
const ScheduleInterview = async (req, reply) => {
    try {
        if (!canRun(req.userdata)) return fail(reply, "Only HR or an Admin can schedule interviews.", 403);
        await ensureTables();
        const d = body(req);
        const r = await getCard(d.card_id);
        if (!r) return fail(reply, "This job card was not found", 404);
        if (!["NEW", "INTERVIEW", "WAITING", "REJECTED"].includes(r.status)) return fail(reply, r.status === "HIRED" ? "This person is already hired." : "This card is closed.");
        if (r.status === "WAITING") return fail(reply, "The assessment is waiting for approval. Wait for the decision first.");
        const title = clean(d.title, 150) || "Interview";
        const when = cleanWhen(d.scheduled_at);
        if (!when) return fail(reply, "Pick the interview date and time");
        const mode = MODES.includes(d.mode) ? d.mode : "IN_PERSON";
        const place = clean(d.place, 500);
        let interviewer = null;
        if (d.interviewer_id) {
            interviewer = (await excuteQuery("SELECT id, name, username FROM user WHERE id = ? AND type IN (1,2,3) AND status = 1", [parseInt(d.interviewer_id, 10) || 0]))?.[0];
            if (!interviewer) return fail(reply, "Pick an Admin, HR or Manager as the interviewer");
        }
        await excuteQuery(
            "INSERT INTO hiring_interviews (card_id, title, scheduled_at, mode, place, interviewer_id, interviewer_name, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [r.id, title, when, mode, place || null, interviewer?.id || null, interviewer ? (interviewer.name || interviewer.username) : null, req.userdata.id]);
        await excuteQuery("UPDATE hiring_cards SET status = 'INTERVIEW' WHERE id = ?", [r.id]);
        await log(r.id, "INTERVIEW_SCHEDULED", `${title} · ${when.slice(0, 16)}${interviewer ? ` · with ${interviewer.name || interviewer.username}` : ""}`, req.userdata);
        return ok(reply, { id: r.id }, "Interview scheduled");
    } catch (e) {
        console.error("[Hiring] schedule", e.message);
        return fail(reply, "Could not schedule the interview");
    }
};

/** Mark an interview done / did not come / cancelled, or move it: { id, status?, scheduled_at?, notes? }. */
const UpdateInterview = async (req, reply) => {
    try {
        if (!canRun(req.userdata)) return fail(reply, "Only HR or an Admin can change interviews.", 403);
        await ensureTables();
        const d = body(req);
        const iv = (await excuteQuery("SELECT * FROM hiring_interviews WHERE id = ?", [parseInt(d.id, 10) || 0]))?.[0];
        if (!iv) return fail(reply, "This interview was not found", 404);
        const r = await getCard(iv.card_id);
        if (!r || ["HIRED", "CLOSED"].includes(r.status)) return fail(reply, "This card is closed.");
        const status = ["SCHEDULED", "DONE", "NO_SHOW", "CANCELLED"].includes(d.status) ? d.status : iv.status;
        const when = d.scheduled_at ? cleanWhen(d.scheduled_at) : iv.scheduled_at;
        if (d.scheduled_at && !when) return fail(reply, "Pick the new date and time");
        const notes = d.notes !== undefined ? cleanLong(d.notes, 1000) : iv.notes;
        await excuteQuery("UPDATE hiring_interviews SET status = ?, scheduled_at = ?, notes = ? WHERE id = ?", [status, when, notes || null, iv.id]);
        const what = { DONE: "Interview done", NO_SHOW: "Did not come to the interview", CANCELLED: "Interview cancelled", SCHEDULED: d.scheduled_at ? "Interview moved" : "Interview updated" }[status];
        await log(r.id, `INTERVIEW_${status}`, `${what}: ${iv.title}${d.scheduled_at ? ` · ${localStamp(when)}` : ""}`, req.userdata);
        return ok(reply, { id: r.id }, what);
    } catch (e) {
        console.error("[Hiring] interview", e.message);
        return fail(reply, "Could not save the interview");
    }
};

/**
 * The assessment after the interview, sent for approval:
 * { card_id, scores: { communication, experience, attitude, english, fit: 1-5 }, result, job, salary, joining_date, strengths, concerns, notes }
 */
const SubmitAssessment = async (req, reply) => {
    try {
        if (!canRun(req.userdata)) return fail(reply, "Only HR or an Admin can submit the assessment.", 403);
        await ensureTables();
        const d = body(req);
        const r = await getCard(d.card_id);
        if (!r) return fail(reply, "This job card was not found", 404);
        if (!["INTERVIEW", "REJECTED"].includes(r.status)) return fail(reply, r.status === "WAITING" ? "This assessment is already waiting for approval." : "Schedule and finish an interview first.");
        const done = await excuteQuery("SELECT COUNT(*) AS n FROM hiring_interviews WHERE card_id = ? AND status = 'DONE'", [r.id]);
        if (!Number(done?.[0]?.n)) return fail(reply, "Mark the interview as done first.");
        const scores = {};
        for (const k of SCORES) {
            const n = parseInt(d.scores?.[k], 10);
            if (!(n >= 1 && n <= 5)) return fail(reply, "Give every score from 1 to 5");
            scores[k] = n;
        }
        const result = RESULTS.includes(d.result) ? d.result : null;
        if (!result) return fail(reply, "Pick the interview result");
        const job = JOBS[d.job] ? d.job : null;
        if (!job) return fail(reply, "Pick the job: Sales, Recruiter, Manager or HR");
        const salary = clean(d.salary, 60);
        const joining = d.joining_date ? cleanDate(d.joining_date) : null;
        if (d.joining_date && !joining) return fail(reply, "Pick the joining date again");
        const assessment = {
            scores, average: Math.round((Object.values(scores).reduce((a, b) => a + b, 0) / SCORES.length) * 10) / 10,
            result, job, salary, joining_date: joining, strengths: cleanLong(d.strengths, 1000), concerns: cleanLong(d.concerns, 1000),
            notes: cleanLong(d.notes, 2000), by: who(req.userdata), at: new Date().toISOString(),
        };
        await excuteQuery("UPDATE hiring_cards SET status = 'WAITING', assessment = ?, proposed_job = ?, approved_job = NULL, decided_by = NULL, decided_by_name = NULL, decided_at = NULL, decision_note = NULL WHERE id = ?",
            [JSON.stringify(assessment), job, r.id]);
        await log(r.id, "ASSESSMENT_SENT", `${JOBS[job].label} · average ${assessment.average}/5 · ${result.replace("_", " ").toLowerCase()}${SENIOR.includes(job) ? " · needs an Admin" : ""}`, req.userdata);
        return ok(reply, { id: r.id }, SENIOR.includes(job) ? "Sent to Admin for approval" : "Sent to a Manager or Admin for approval");
    } catch (e) {
        console.error("[Hiring] assess", e.message);
        return fail(reply, "Could not submit the assessment");
    }
};

/** Approve or reject: { id, decision: 'APPROVE' | 'REJECT', job, note }. Manager or Admin; Manager / HR jobs need an Admin. */
const DecideHiring = async (req, reply) => {
    try {
        if (!canDecide(req.userdata)) return fail(reply, "Only a Manager or an Admin can approve.", 403);
        await ensureTables();
        const d = body(req);
        const r = await getCard(d.id);
        if (!r) return fail(reply, "This job card was not found", 404);
        if (r.status !== "WAITING") return fail(reply, "This card is not waiting for approval.");
        const approve = d.decision === "APPROVE";
        const job = approve ? (JOBS[d.job] ? d.job : r.proposed_job) : r.proposed_job;
        const admin = type(req.userdata) === ADMIN;
        if ((SENIOR.includes(r.proposed_job) || SENIOR.includes(job)) && !admin) return fail(reply, "Hiring a Manager or HR needs an Admin's approval.", 403);
        const note = cleanLong(d.note, 1000);
        if (!approve && note.length < 3) return fail(reply, "Write why it is rejected");
        await excuteQuery("UPDATE hiring_cards SET status = ?, approved_job = ?, decision_note = ?, decided_by = ?, decided_by_name = ?, decided_at = NOW() WHERE id = ?",
            [approve ? "APPROVED" : "REJECTED", approve ? job : null, note || null, req.userdata.id, who(req.userdata), r.id]);
        await log(r.id, approve ? "APPROVED" : "REJECTED", approve ? `As ${JOBS[job].label}${note ? ` · ${note}` : ""}` : note, req.userdata);
        return ok(reply, { id: r.id }, approve ? `Approved as ${JOBS[job].label}` : "Rejected");
    } catch (e) {
        console.error("[Hiring] decide", e.message);
        return fail(reply, "Could not save the decision");
    }
};

/** Close a card as not selected (HR / Admin): { id, note }. */
const CloseHiringCard = async (req, reply) => {
    try {
        if (!canRun(req.userdata)) return fail(reply, "Only HR or an Admin can close job cards.", 403);
        await ensureTables();
        const d = body(req);
        const r = await getCard(d.id);
        if (!r) return fail(reply, "This job card was not found", 404);
        if (r.status === "HIRED") return fail(reply, "This person is already hired.");
        const reopen = !!d.reopen;
        if (reopen && r.status !== "CLOSED") return fail(reply, "This card is open.");
        const note = cleanLong(d.note, 1000);
        if (!reopen && note.length < 3) return fail(reply, "Write why the person is not selected");
        await excuteQuery("UPDATE hiring_cards SET status = ? WHERE id = ?", [reopen ? "NEW" : "CLOSED", r.id]);
        await excuteQuery("UPDATE hiring_interviews SET status = 'CANCELLED' WHERE card_id = ? AND status = 'SCHEDULED'", [r.id]).catch(() => { });
        await log(r.id, reopen ? "REOPENED" : "CLOSED", note || null, req.userdata);
        return ok(reply, { id: r.id }, reopen ? "Job card opened again" : "Closed as not selected");
    } catch (e) {
        console.error("[Hiring] close", e.message);
        return fail(reply, "Could not close the job card");
    }
};

/**
 * Create the person's login in the approved job: { id, username, password }.
 * Sales → Recruiter account in the Sales team; Recruiter → Recruiter account (Marketing); Manager; HR.
 */
const HireFromCard = async (req, reply) => {
    try {
        if (!canRun(req.userdata)) return fail(reply, "Only HR or an Admin can create the account.", 403);
        await ensureTables();
        const d = body(req);
        const r = await getCard(d.id);
        if (!r) return fail(reply, "This job card was not found", 404);
        if (r.status === "HIRED") return fail(reply, "This person is already hired.");
        if (r.status !== "APPROVED" || !JOBS[r.approved_job]) return fail(reply, "A Manager or Admin has to approve first.");
        const job = JOBS[r.approved_job];
        const username = String(d.username || "").trim().toUpperCase();
        const password = String(d.password || "");
        if (!/^[A-Z0-9_.]{3,30}$/.test(username)) return fail(reply, "Username: 3–30 letters or numbers (no spaces)");
        if (password.length < 6) return fail(reply, "Password: at least 6 characters");
        const email = r.email.toLowerCase();
        const taken = await excuteQuery("SELECT id, username, email FROM user WHERE (username = ? OR (email = ? AND email != '')) AND (status != 2 OR status IS NULL) LIMIT 1", [username, email]).catch(() => []);
        if (taken?.length) return fail(reply, String(taken[0].username || "").toUpperCase() === username ? `Username @${username} is already taken.` : `The email ${email} already has an account.`);
        if (!(await workspaces.usernameFree(username))) return fail(reply, `Username @${username} is already taken.`);
        // claim the card first, so two clicks cannot make two accounts
        const claim = await excuteQuery("UPDATE hiring_cards SET status = 'HIRING' WHERE id = ? AND status = 'APPROVED'", [r.id]);
        if (!claim?.affectedRows) return fail(reply, "This person is already being hired.");
        try {
            const res = await excuteQuery(
                `INSERT INTO user SET name = ?, username = ?, mobile = ?, email = ?, password = ?, cpassword = '', type = ?, status = 1, department = ?, team = ?, date_created = NOW()`,
                [r.name, username, digits(r.phone).slice(-10), email, await hashPassword(password), job.type, job.department, job.team]);
            if (!tenant.isMain()) await workspaces.register(tenant.current(), { id: res.insertId, username, email, name: r.name, google_email: null }, { verified: true });
            await excuteQuery("UPDATE hiring_cards SET status = 'HIRED', hired_user_id = ? WHERE id = ?", [res.insertId, r.id]);
            await log(r.id, "HIRED", `Login @${username} created as ${job.label}`, req.userdata);
            return ok(reply, { id: r.id, user_id: res.insertId, username }, `${r.name} is hired. Login @${username} created as ${job.label}.`);
        } catch (e) {
            await excuteQuery("UPDATE hiring_cards SET status = 'APPROVED' WHERE id = ? AND status = 'HIRING'", [r.id]).catch(() => { });
            throw e;
        }
    } catch (e) {
        console.error("[Hiring] hire", e.message);
        return fail(reply, "Could not create the account");
    }
};

module.exports = {
    ensureTables, GetHiringCards, GetHiringBadge, GetHiringCard, CreateHiringCard, UpdateHiringCard, HiringCvFile, GetInterviewers,
    ScheduleInterview, UpdateInterview, SubmitAssessment, DecideHiring, CloseHiringCard, HireFromCard, JOBS,
};
