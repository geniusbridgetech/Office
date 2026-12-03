const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");
const once = require("../../../Utils/once");

/**
 * A candidate's job interviews with client companies, and their daily report.
 *   Managers and Admin add, change and remove interviews (from the candidate's row in Users).
 *   The candidate sees their own interviews (with the meeting link for video interviews) and, day by day,
 *   what their recruiters did for them (applications, screenings, interviews) from the recruiters' work reports.
 * The interview time is kept exactly as typed, with its time zone (ET, CT, PT, IST …).
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanLong = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\r/g, "").trim().slice(0, max);
const type = (u) => Number(u?.type) || 0;
const canManage = (u) => [1, 3].includes(type(u));
const isCandidate = (u) => type(u) === 5;
const MODES = ["VIDEO", "PHONE", "IN_PERSON"];
const STATUSES = ["SCHEDULED", "DONE", "RESCHEDULED", "CANCELLED"];
const TZS = ["ET", "CT", "MT", "PT", "IST", "GMT"];
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_interviews (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            pipeline_id INT NOT NULL,
            company VARCHAR(150) NOT NULL,
            job_title VARCHAR(150) NULL,
            round VARCHAR(80) NULL,
            interview_date DATE NOT NULL,
            interview_time VARCHAR(5) NOT NULL,
            tz VARCHAR(5) NOT NULL DEFAULT 'ET',
            duration_mins INT NULL,
            mode VARCHAR(12) NOT NULL DEFAULT 'VIDEO',
            meeting_link VARCHAR(600) NULL,
            location VARCHAR(300) NULL,
            interviewer VARCHAR(200) NULL,
            notes VARCHAR(2000) NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'SCHEDULED',
            created_by INT NULL,
            created_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_ci_pipe (pipeline_id, interview_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // Video meetings: the meeting ID and the passcode the company sends with the link
    const col = await excuteQuery("SHOW COLUMNS FROM candidate_interviews LIKE 'meeting_password'");
    if (!col?.length) await excuteQuery("ALTER TABLE candidate_interviews ADD COLUMN meeting_id VARCHAR(100) NULL, ADD COLUMN meeting_password VARCHAR(100) NULL");
});

/** The candidate's pipeline record: their own, or the one picked by { pipeline_id | candidate_user_id }. */
const pipelineFor = async (d, user) => {
    if (isCandidate(user)) return (await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ?", [user.id]).catch(() => []))?.[0]?.pipeline_id || null;
    const pid = parseInt(d.pipeline_id, 10) || null;
    if (pid) return pid;
    const uid = parseInt(d.candidate_user_id, 10) || null;
    return uid ? (await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ? LIMIT 1", [uid]).catch(() => []))?.[0]?.pipeline_id || null : null;
};
const out = (r) => ({
    id: r.id, company: r.company, job_title: r.job_title || "", round: r.round || "",
    date: r.interview_date instanceof Date ? ymd(r.interview_date) : String(r.interview_date).slice(0, 10),
    time: r.interview_time, tz: r.tz, duration_mins: r.duration_mins || null, mode: r.mode,
    meeting_link: r.meeting_link || "", meeting_id: r.meeting_id || "", meeting_password: r.meeting_password || "", location: r.location || "", interviewer: r.interviewer || "", notes: r.notes || "", status: r.status,
});

/** Interviews: the candidate's own, or (Managers / Admin) a candidate's. Upcoming first, then the past ones. */
const GetCandidateInterviews = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!isCandidate(me) && !canManage(me)) return fail(reply, "Only Managers and Admin can see a candidate's interviews", 403);
        const pid = await pipelineFor(body(req), me);
        if (!pid) return ok(reply, { interviews: [], can_edit: canManage(me), linked: false }, isCandidate(me) ? "Your application is not set up yet" : "This candidate has no pipeline record yet");
        const rows = await excuteQuery("SELECT * FROM candidate_interviews WHERE pipeline_id = ? ORDER BY interview_date DESC, interview_time DESC LIMIT 300", [pid]);
        const today = await CT.companyToday();
        const list = (rows || []).map(out);
        const upcoming = list.filter((i) => i.date >= today && ["SCHEDULED", "RESCHEDULED"].includes(i.status)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
        const past = list.filter((i) => !upcoming.includes(i));
        return ok(reply, { interviews: [...upcoming, ...past], upcoming: upcoming.length, today, can_edit: canManage(me), linked: true, pipeline_id: pid });
    } catch (e) {
        console.error("[Interviews] get", e.message);
        return fail(reply, "Could not load the interviews");
    }
};

/** Add or change an interview (Managers, Admin). */
const SaveCandidateInterview = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canManage(me)) return fail(reply, "Only Managers and Admin can add interviews", 403);
        const d = body(req);
        const pid = await pipelineFor(d, me);
        if (!pid) return fail(reply, "This candidate has no pipeline record yet");
        const company = clean(d.company, 150);
        if (company.length < 2) return fail(reply, "Write the company name");
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? d.date : null;
        if (!date) return fail(reply, "Pick the interview date");
        const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(d.time || "")) ? d.time : null;
        if (!time) return fail(reply, "Pick the interview time");
        const tz = TZS.includes(d.tz) ? d.tz : "ET";
        const mode = MODES.includes(d.mode) ? d.mode : "VIDEO";
        const link = clean(d.meeting_link, 600);
        if (link && !/^https:\/\/\S+$/i.test(link)) return fail(reply, "The meeting link must start with https://");
        if (mode === "VIDEO" && !link) return fail(reply, "Add the video meeting link");
        const status = STATUSES.includes(d.status) ? d.status : "SCHEDULED";
        const duration = Math.min(Math.max(parseInt(d.duration_mins, 10) || 0, 0), 600) || null;
        const vals = [company, clean(d.job_title, 150) || null, clean(d.round, 80) || null, date, time, tz, duration, mode, link || null,
            clean(d.location, 300) || null, clean(d.interviewer, 200) || null, cleanLong(d.notes, 2000) || null, status,
            mode === "VIDEO" ? clean(d.meeting_id, 100) || null : null, mode === "VIDEO" ? String(d.meeting_password ?? "").replace(/[<>\s]/g, "").slice(0, 100) || null : null];
        let id = parseInt(d.id, 10) || null;
        if (id) {
            const [old] = await excuteQuery("SELECT id FROM candidate_interviews WHERE id = ? AND pipeline_id = ?", [id, pid]);
            if (!old) return fail(reply, "This interview no longer exists");
            await excuteQuery(`UPDATE candidate_interviews SET company = ?, job_title = ?, round = ?, interview_date = ?, interview_time = ?, tz = ?, duration_mins = ?,
                mode = ?, meeting_link = ?, location = ?, interviewer = ?, notes = ?, status = ?, meeting_id = ?, meeting_password = ? WHERE id = ?`, [...vals, id]);
        } else {
            const r = await excuteQuery(`INSERT INTO candidate_interviews (company, job_title, round, interview_date, interview_time, tz, duration_mins, mode, meeting_link,
                location, interviewer, notes, status, meeting_id, meeting_password, pipeline_id, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [...vals, pid, me.id, me.name || me.username || null]);
            id = r.insertId;
        }
        await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, ?, ?)",
            [pid, `Interview ${d.id ? "updated" : "scheduled"}: ${company} · ${date} ${time} ${tz}`, me.id, me.name || me.username || "Staff"]).catch(() => { });
        return ok(reply, { id }, d.id ? "Interview saved" : "Interview added");
    } catch (e) {
        console.error("[Interviews] save", e.message);
        return fail(reply, "Could not save the interview");
    }
};

const DeleteCandidateInterview = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Managers and Admin can remove interviews", 403);
        const id = parseInt(body(req).id, 10) || 0;
        const r = await excuteQuery("DELETE FROM candidate_interviews WHERE id = ?", [id]);
        return r?.affectedRows ? ok(reply, { id }, "Interview removed") : fail(reply, "This interview no longer exists");
    } catch (e) {
        return fail(reply, "Could not remove the interview");
    }
};

/**
 * The candidate's daily report: for each day, what their recruiters reported for them in the work reports
 * (long / short applications, screenings, interviews). Recruiters' private notes are not shown.
 */
const GetMyDailyReports = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!isCandidate(me)) return fail(reply, "This is the candidate's own report", 403);
        const pid = await pipelineFor({}, me);
        if (!pid) return ok(reply, { days: [], totals: null, linked: false });
        const since = new Date(); since.setDate(since.getDate() - 60);
        const rows = await excuteQuery(
            "SELECT DATE_FORMAT(report_date, '%Y-%m-%d') AS d, candidates FROM work_reports WHERE report_date >= ? AND candidates LIKE ? ORDER BY report_date DESC",
            [ymd(since), `%"pipeline_id":${Number(pid)}%`]).catch(() => []);
        const byDay = new Map();
        for (const r of rows || []) {
            let list = [];
            try { list = JSON.parse(r.candidates) || []; } catch { list = []; }
            for (const c of list) {
                if (Number(c.pipeline_id) !== Number(pid)) continue;
                const day = byDay.get(r.d) || { date: r.d, long_applications: 0, short_applications: 0, screenings: 0, interviews: 0 };
                for (const k of ["long_applications", "short_applications", "screenings", "interviews"]) day[k] += Number(c[k]) || 0;
                byDay.set(r.d, day);
            }
        }
        const days = [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date)).map((x) => ({ ...x, applications: x.long_applications + x.short_applications }));
        const totals = days.reduce((t, x) => ({ applications: t.applications + x.applications, screenings: t.screenings + x.screenings, interviews: t.interviews + x.interviews }), { applications: 0, screenings: 0, interviews: 0 });
        return ok(reply, { days, totals, linked: true, today: await CT.companyToday() });
    } catch (e) {
        console.error("[Interviews] report", e.message);
        return fail(reply, "Could not load your daily report");
    }
};

module.exports = { ensureTables, GetCandidateInterviews, SaveCandidateInterview, DeleteCandidateInterview, GetMyDailyReports };
