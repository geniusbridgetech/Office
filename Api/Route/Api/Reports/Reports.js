const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ROLES, isManagement, userTeam } = require("../../../Utils/Security");

/**
 * Daily work reports. After the day's work each staff member submits one report for that day:
 * a few numbers for their department (Sales, Marketing, Resume, Compliance) and what they did in words.
 * Admin and HR see everyone's reports and who has not submitted. A Manager who belongs to a department sees that
 * department only (a Manager with no department set sees all). Staff see their own.
 *
 *   work_reports   one row per person per day
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const pad = (n) => String(n).padStart(2, "0");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(String(s || "")) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** The numbers each department reports. `money` fields are amounts, the rest are counts. */
const FORMS = {
    SALES: { label: "Sales", fields: [
        { key: "calls", label: "Calls made" }, { key: "leads", label: "New leads" }, { key: "followups", label: "Follow-ups done" },
        { key: "deals", label: "Deals closed" }, { key: "prospect_amount", label: "Prospect amount", money: true },
        { key: "amount", label: "Amount collected", money: true },
    ] },
    MARKETING: { label: "Marketing", fields: [
        { key: "applications", label: "Job applications sent" }, { key: "recruiter_calls", label: "Recruiter calls" },
        { key: "submissions", label: "Submissions to clients" }, { key: "interviews", label: "Interviews scheduled" },
    ] },
    RESUME: { label: "Resume", fields: [
        { key: "resumes_new", label: "New resumes made" }, { key: "resumes_updated", label: "Resumes updated" }, { key: "candidate_calls", label: "Candidate calls" },
    ] },
    COMPLIANCE: { label: "Compliance", fields: [
        { key: "documents", label: "Documents checked" }, { key: "bgc", label: "Background checks" },
        { key: "agreements", label: "Agreements sent" }, { key: "onboardings", label: "Onboardings done" },
    ] },
    // IT: how many tasks were done in each kind of work today
    IT: { label: "IT", fields: [
        { key: "development", label: "Website and application development" }, { key: "servers", label: "Server management" },
        { key: "databases", label: "Database management" }, { key: "maintenance", label: "Software maintenance" },
        { key: "support_security", label: "Technical support and security" },
    ] },
    // the other office departments write their day in words (no number boxes yet)
    SUPPORT: { label: "Support", fields: [] },
    // Social Media: what went out today and what was made
    SOCIAL: { label: "Social Media", fields: [
        { key: "posts", label: "Posts published (photo, carousel, text)" }, { key: "reels", label: "Reels published" },
        { key: "stories", label: "Stories posted" }, { key: "linkedin", label: "LinkedIn posts" },
        { key: "youtube_videos", label: "YouTube videos uploaded" }, { key: "youtube_shorts", label: "YouTube Shorts uploaded" },
        { key: "reels_made", label: "New reels and videos made (shot or edited)" }, { key: "designs", label: "Designs and thumbnails made" },
        { key: "replies", label: "Comments and messages answered" }, { key: "leads", label: "Leads from social media" },
    ] },
    BGC: { label: "BGC", fields: [] },
    // HR: hiring and staff work done today
    HR: { label: "HR", fields: [
        { key: "interviews", label: "Interviews taken" }, { key: "hiring_calls", label: "Hiring calls made" },
        { key: "offers", label: "Offer letters sent" }, { key: "joined", label: "New staff joined" },
        { key: "documents", label: "Staff documents collected" }, { key: "requests", label: "Leave and attendance requests handled" },
    ] },
    OTHER: { label: "General", fields: [] }, // no number boxes: recruiters fill in their candidates instead
};
// HR accounts have no team of their own: their reports go under "HR"
const teamOf = (user) => userTeam(user) || (Number(user?.type) === ROLES.SUPER ? "HR" : "OTHER");
const canSeeAll = (user) => isManagement(user?.type);
/** Every department (Admin, HR, and Managers with no department of their own). */
const seesEveryTeam = (user) => [ROLES.ADMIN, ROLES.SUPER].includes(Number(user?.type)) || (Number(user?.type) === ROLES.MANAGER && !userTeam(user));
const canSubmit = (user) => [ROLES.SUPER, ROLES.MANAGER, ROLES.USER].includes(Number(user?.type));

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS work_reports (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            user_name VARCHAR(100) NULL,
            team VARCHAR(20) NOT NULL DEFAULT 'OTHER',
            report_date DATE NOT NULL,
            numbers TEXT NULL,
            summary TEXT NOT NULL,
            issues TEXT NULL,
            tomorrow TEXT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_wr (user_id, report_date),
            INDEX idx_wr_date (report_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // Numbers per candidate (added later): [{ pipeline_id, name, applications, screenings, interviews, note }]
    const col = await excuteQuery("SHOW COLUMNS FROM work_reports LIKE 'candidates'");
    if (!col?.length) await excuteQuery("ALTER TABLE work_reports ADD COLUMN candidates TEXT NULL");
});

/** What a recruiter reports for each of their candidates. */
// Applications are counted as long (full form on the company site) and short (quick / easy apply)
const CAND_FIELDS = [["long_applications", "Long applications"], ["short_applications", "Short applications"], ["screenings", "Screenings"], ["interviews", "Interviews"]];
const candTotals = (list) => Object.fromEntries(CAND_FIELDS.map(([k]) => [k, (list || []).reduce((n, c) => n + (Number(c[k]) || 0), 0)]));
/** The candidates assigned to (or recruited by) this person, still active. */
const myCandidates = async (userId) => (await excuteQuery(
    `SELECT c.id, c.name, c.job_role FROM pipeline_candidates c
     WHERE c.stage NOT IN ('DROPPED', 'COMPLETED') AND (c.recruiter_id = ?
        OR EXISTS (SELECT 1 FROM pipeline_assignees pa WHERE pa.candidate_id = c.id AND pa.user_id = ?))
     ORDER BY c.name`, [userId, userId]).catch(() => [])) || [];

const SELECT = `SELECT r.id, r.user_id, r.user_name, r.team, DATE_FORMAT(r.report_date, '%Y-%m-%d') AS report_date, r.numbers, r.candidates, r.summary, r.issues, r.tomorrow, r.date_created, r.date_updated FROM work_reports r`;
const row = (r) => ({
    id: r.id, user_id: r.user_id, user_name: r.user_name, team: r.team, team_label: (FORMS[r.team] || FORMS.OTHER).label, report_date: r.report_date,
    numbers: parse(r.numbers, {}), candidates: parse(r.candidates, []), candidate_totals: candTotals(parse(r.candidates, [])), summary: r.summary || "", issues: r.issues || "", tomorrow: r.tomorrow || "",
    submitted_at: r.date_created, edited: String(r.date_updated) !== String(r.date_created),
});
/** A report can only be written or changed for today (the live date; no other day can be picked). */
const openDays = (today) => [validDate(today) ? today : serverTodayRaw()];
const serverTodayRaw = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const serverToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** The form for my department, my report for the day (if any) and my recent reports. */
const GetMyWorkReport = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const d = body(req);
        const today = serverToday();
        const date = today; // always today
        const team = teamOf(me);
        const [mine] = await excuteQuery(`${SELECT} WHERE r.user_id = ? AND r.report_date = ?`, [me.id, date]);
        const recent = await excuteQuery(`${SELECT} WHERE r.user_id = ? ORDER BY r.report_date DESC LIMIT 31`, [me.id]);
        const cands = await myCandidates(me.id);
        return ok(reply, {
            my_candidates: cands.map((c) => ({ pipeline_id: c.id, name: c.name, job_role: c.job_role || "" })), candidate_fields: CAND_FIELDS.map(([key, label]) => ({ key, label })),
            can_submit: canSubmit(me), can_see_all: canSeeAll(me), all_teams: seesEveryTeam(me), today, open_days: openDays(today), date,
            team, form: FORMS[team], report: mine ? row(mine) : null, recent: (recent || []).map(row),
        });
    } catch (e) {
        console.error("[Reports] mine", e.message);
        return fail(reply, "Could not load your report");
    }
};

/** Submit (or correct) my report for a day. */
const SaveWorkReport = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canSubmit(me)) return fail(reply, "Daily reports are for staff, HR and managers", 403);
        const d = body(req);
        const today = serverToday();
        const date = today; // only today's report can be submitted or corrected
        if (d.date && d.date !== today) return fail(reply, "You can only submit today's report.");
        const summary = String(d.summary || "").trim().slice(0, 5000);
        // Numbers per candidate: only the candidates assigned to me are kept
        const mine = new Map((await myCandidates(me.id)).map((c) => [Number(c.id), c]));
        const candidates = [];
        for (const c of Array.isArray(d.candidates) ? d.candidates.slice(0, 100) : []) {
            const pc = mine.get(Number(c?.pipeline_id));
            if (!pc) continue;
            const item = { pipeline_id: pc.id, name: pc.name };
            for (const [k, label] of CAND_FIELDS) {
                const raw = c[k];
                const n = raw === "" || raw === null || raw === undefined ? 0 : Number(raw);
                if (!Number.isFinite(n) || n < 0 || n > 10000) return fail(reply, `${pc.name}: “${label}” must be a number, 0 or more`);
                item[k] = Math.round(n);
            }
            item.note = String(c.note || "").trim().slice(0, 300);
            if (CAND_FIELDS.some(([k]) => item[k] > 0) || item.note) candidates.push(item);
        }
        if (summary.length < 10 && !candidates.length) return fail(reply, "Write a few words about what you did today, or fill in your candidates");
        const team = teamOf(me);
        const numbers = {};
        for (const f of FORMS[team].fields) {
            const raw = d.numbers?.[f.key];
            const n = raw === "" || raw === null || raw === undefined ? 0 : Number(raw);
            if (!Number.isFinite(n) || n < 0 || n > 100000000) return fail(reply, `“${f.label}” must be a number, 0 or more`);
            numbers[f.key] = f.money ? Math.round(n * 100) / 100 : Math.round(n);
        }
        const issues = String(d.issues || "").trim().slice(0, 3000);
        const tomorrow = String(d.tomorrow || "").trim().slice(0, 3000);
        await excuteQuery(
            `INSERT INTO work_reports (user_id, user_name, team, report_date, numbers, candidates, summary, issues, tomorrow) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE user_name = VALUES(user_name), team = VALUES(team), numbers = VALUES(numbers), candidates = VALUES(candidates), summary = VALUES(summary), issues = VALUES(issues), tomorrow = VALUES(tomorrow)`,
            [me.id, me.name || me.username, team, date, JSON.stringify(numbers), JSON.stringify(candidates), summary, issues, tomorrow]);
        const [saved] = await excuteQuery(`${SELECT} WHERE r.user_id = ? AND r.report_date = ?`, [me.id, date]);
        return ok(reply, { report: row(saved) }, "Report submitted");
    } catch (e) {
        console.error("[Reports] save", e.message);
        return fail(reply, "Could not submit your report");
    }
};

/**
 * Everyone's reports for one day (Admin, HR, Managers): the reports, who has not submitted, and totals per department.
 * Filters: team, user_id.
 */
const GetWorkReports = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canSeeAll(me)) return fail(reply, "Only Admin, HR and Managers can see everyone's reports", 403);
        const d = body(req);
        const date = validDate(d.date) ? d.date : serverToday();
        // A department's manager is held to their own department
        const team = !seesEveryTeam(me) ? teamOf(me) : FORMS[String(d.team || "").toUpperCase()] ? String(d.team).toUpperCase() : null;
        const userId = parseInt(d.user_id, 10) || null;

        const where = ["r.report_date = ?"]; const params = [date];
        if (team) { where.push("r.team = ?"); params.push(team); }
        if (userId) { where.push("r.user_id = ?"); params.push(userId); }
        const reports = (await excuteQuery(`${SELECT} WHERE ${where.join(" AND ")} ORDER BY r.team, r.user_name`, params)).map(row);

        // Staff expected to report (active Users), minus those who did
        const staff = await excuteQuery("SELECT id, name, username, team, department, type FROM user WHERE status = 1 AND type IN (2, 4) ORDER BY name");
        const done = new Set(reports.map((r) => Number(r.user_id)));
        const expected = (staff || []).map((u) => ({ id: u.id, name: u.name || u.username, team: teamOf(u) })).filter((u) => (!team || u.team === team) && (!userId || u.id === userId));
        const missing = expected.filter((u) => !done.has(Number(u.id))).map((u) => ({ ...u, team_label: FORMS[u.team].label }));

        const totals = Object.entries(FORMS).map(([key, f]) => {
            const rs = reports.filter((r) => r.team === key);
            return { team: key, label: f.label, reports: rs.length, fields: f.fields.map((x) => ({ ...x, total: Math.round(rs.reduce((s, r) => s + (Number(r.numbers?.[x.key]) || 0), 0) * 100) / 100 })) };
        }).filter((t) => t.reports > 0);

        const candidateTotals = candTotals(reports.flatMap((r) => r.candidates || []));
        return ok(reply, {
            date, reports, missing, totals, candidate_totals: candidateTotals, candidate_fields: CAND_FIELDS.map(([key, label]) => ({ key, label })), expected: expected.length, submitted: expected.filter((u) => done.has(Number(u.id))).length,
            teams: Object.entries(FORMS).filter(([key]) => seesEveryTeam(me) || key === team).map(([key, f]) => ({ key, label: f.label })), forms: FORMS, all_teams: seesEveryTeam(me),
            people: (staff || []).map((u) => ({ id: u.id, name: u.name || u.username })),
        });
    } catch (e) {
        console.error("[Reports] list", e.message);
        return fail(reply, "Could not load the reports");
    }
};

/** One person's reports over a date range (Admin, HR, Managers), newest first. */
const GetWorkReportHistory = async (req, reply) => {
    try {
        await ensureTables();
        if (!canSeeAll(req.userdata)) return fail(reply, "Only Admin, HR and Managers can see everyone's reports", 403);
        const d = body(req);
        const userId = parseInt(d.user_id, 10);
        if (!userId) return fail(reply, "Pick a person");
        const own = seesEveryTeam(req.userdata) ? null : teamOf(req.userdata);
        const rows = await excuteQuery(`${SELECT} WHERE r.user_id = ?${own ? " AND r.team = ?" : ""} ORDER BY r.report_date DESC LIMIT 62`, own ? [userId, own] : [userId]);
        return ok(reply, { reports: (rows || []).map(row), forms: FORMS });
    } catch (e) {
        return fail(reply, "Could not load the reports");
    }
};

/**
 * One candidate's numbers, day by day, from the recruiters' work reports (newest first) with totals.
 * The candidate's assigned recruiters, Sales / Compliance / Resume and management may look.
 */
const GetCandidateReportHistory = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata || {};
        const pid = parseInt(body(req).pipeline_id, 10) || 0;
        if (!pid) return fail(reply, "Pick a candidate");
        const { hasTeamAccess } = require("../../../Utils/Security");
        const allowed = hasTeamAccess(me, "SALES", "COMPLIANCE", "RESUME") || await require("../Recruiter/Recruiter").isAssigned(Number(me.id), pid);
        if (!allowed) return fail(reply, "You do not have access to this candidate", 403);
        const rows = await excuteQuery(`${SELECT} WHERE r.candidates LIKE ? ORDER BY r.report_date DESC, r.user_name LIMIT 400`, [`%"pipeline_id":${pid},%`]);
        const days = [];
        for (const r of rows || []) {
            const c = parse(r.candidates, []).find((x) => Number(x.pipeline_id) === pid);
            if (!c) continue;
            days.push({ date: r.report_date, by: r.user_name || "", note: c.note || "", ...Object.fromEntries(CAND_FIELDS.map(([k]) => [k, Number(c[k]) || 0])) });
        }
        return ok(reply, { days, totals: candTotals(days), fields: CAND_FIELDS.map(([key, label]) => ({ key, label })) });
    } catch (e) {
        console.error("[Reports] candidate history", e.message);
        return fail(reply, "Could not load the candidate's reports");
    }
};

module.exports = { ensureTables, FORMS, GetMyWorkReport, SaveWorkReport, GetWorkReports, GetWorkReportHistory, GetCandidateReportHistory };
