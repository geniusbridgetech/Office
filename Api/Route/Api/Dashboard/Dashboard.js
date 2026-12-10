const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");

/**
 * The dashboard: one call that returns what matters to the person signed in.
 *   Everyone        my day (attendance), my month, today's work report, browser time, next holidays
 *   Recruiter       my candidates, my numbers today and this month (applications, screenings, interviews)
 *   Sales           my sales this month, money collected and pending, follow-ups due
 *   HR              hiring: job cards by step, interviews coming up, people to make logins for
 *   Manager, Admin  the team today (who started, late, on leave, reports, live in the browser),
 *                   recruiters' numbers today, sales this month, approvals waiting
 * Each block is worked out on its own; a block that cannot be read is left out instead of failing the page.
 */
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const money = (v) => Number(String(v ?? "").replace(/[^\d.]/g, "")) || 0;
const parse = (s) => { try { const v = typeof s === "string" ? JSON.parse(s) : s; return v || null; } catch { return null; } };
const safe = async (fn, fallback = null) => { try { return await fn(); } catch (e) { console.error("[Dashboard]", e.message); return fallback; } };
const ok = (reply, data) => reply.send({ error: "False", status: 1, message: "OK", data });
const CAND = ["long_applications", "short_applications", "screenings", "interviews"];

const OFFICE_TEAMS = { IT: "IT", SUPPORT: "Support", SOCIAL: "Social Media", BGC: "BGC" };
const kindOf = (u) => {
    const t = Number(u?.type);
    if (t === 1) return "ADMIN";
    if (t === 2) return "HR";
    if (t === 3) return "MANAGER";
    if (t === 4 && String(u?.team || "").toUpperCase() === "SALES") return "SALES";
    // office departments: no candidates of their own
    if (t === 4 && OFFICE_TEAMS[String(u?.team || "").toUpperCase()]) return String(u.team).toUpperCase();
    return "RECRUITER";
};

/** Sum of the per-candidate numbers in work reports. */
const candTotals = (rows) => {
    const t = { long_applications: 0, short_applications: 0, screenings: 0, interviews: 0 };
    for (const r of rows || []) for (const c of parse(r.candidates) || []) for (const k of CAND) t[k] += Number(c[k]) || 0;
    t.applications = t.long_applications + t.short_applications;
    return t;
};

/* ------------------------------------------------------------------ blocks */
/** The attendance day a person's punches go under now: a night shift keeps the day it started on (as punching does). */
const attendanceDayOf = async (userId, today) => {
    try {
        const { _day } = require("../Attendance/Attendance");
        const clock = await _day.serverClock();
        return await _day.attendanceDay(userId, clock);
    } catch (e) { return today; }
};
const myDay = async (me, today) => {
    const day = await attendanceDayOf(me.id, today);
    const [a] = await excuteQuery("SELECT status, punch_in, punch_out, total_hours, actual_work_mins FROM user_attendance WHERE user_id = ? AND attendance_date = ?", [me.id, day]);
    return a ? { started: !!a.punch_in, ended: !!a.punch_out, status: a.status || "", punch_in: a.punch_in || "", punch_out: a.punch_out || "", hours: a.total_hours || "", work_mins: Number(a.actual_work_mins) || 0 } : { started: false, ended: false };
};
const myMonth = async (me, from, to) => {
    const rows = await excuteQuery("SELECT status, punch_in FROM user_attendance WHERE user_id = ? AND attendance_date BETWEEN ? AND ?", [me.id, from, to]);
    const m = { worked: 0, late: 0, half: 0, leave: 0, absent: 0 };
    for (const r of rows || []) {
        const s = String(r.status || "");
        if (s === "Late") { m.late++; m.worked++; } else if (s === "Half Day") { m.half++; m.worked++; } else if (s === "Present" || (r.punch_in && !["Absent", "On Leave", "Holiday"].includes(s))) m.worked++;
        else if (s === "On Leave") m.leave++; else if (s === "Absent") m.absent++;
    }
    return m;
};
const myReport = async (me, today) => {
    const [r] = await excuteQuery("SELECT numbers, candidates FROM work_reports WHERE user_id = ? AND report_date = ?", [me.id, today]);
    return { submitted: !!r, numbers: parse(r?.numbers) || {}, candidates: candTotals(r ? [r] : []) };
};
const myBrowser = async (me, today) => {
    const [r] = await excuteQuery("SELECT COALESCE(SUM(seconds), 0) AS s, COUNT(*) AS sites FROM browse_time WHERE user_id = ? AND day = ?", [me.id, today]);
    return { seconds: Number(r?.s) || 0, sites: Number(r?.sites) || 0 };
};
const nextHolidays = async (me, today) => {
    const rows = await excuteQuery(
        `SELECT e.id, e.title, DATE_FORMAT(e.date_from, '%Y-%m-%d') AS date_from, DATE_FORMAT(e.date_to, '%Y-%m-%d') AS date_to
         FROM calendar_entries e
         WHERE e.kind = 'HOLIDAY' AND e.date_to >= ? AND (e.applies_all = 1 OR EXISTS (SELECT 1 FROM calendar_entry_users u WHERE u.entry_id = e.id AND u.user_id = ?))
         ORDER BY e.date_from LIMIT 4`, [today, me.id]);
    return rows || [];
};

/** Recruiter: assigned candidates with today's numbers for each. */
const recruiterBlock = async (me, today, from, to) => {
    const cands = await excuteQuery(
        `SELECT c.id, COALESCE(NULLIF(s.candidate_name, ''), c.name) AS name, c.stage
         FROM pipeline_candidates c LEFT JOIN sales_lead s ON s.id = c.sales_lead_id
         WHERE c.stage <> 'DROPPED' AND (c.recruiter_id = ? OR EXISTS (SELECT 1 FROM pipeline_assignees pa WHERE pa.candidate_id = c.id AND pa.user_id = ?))
         ORDER BY c.id DESC LIMIT 50`, [me.id, me.id]).catch(async () => excuteQuery(
        `SELECT c.id, c.name, c.stage FROM pipeline_candidates c
         WHERE c.recruiter_id = ? OR EXISTS (SELECT 1 FROM pipeline_assignees pa WHERE pa.candidate_id = c.id AND pa.user_id = ?) ORDER BY c.id DESC LIMIT 50`, [me.id, me.id]));
    const [todayRow] = await excuteQuery("SELECT candidates FROM work_reports WHERE user_id = ? AND report_date = ?", [me.id, today]);
    const monthRows = await excuteQuery("SELECT candidates FROM work_reports WHERE user_id = ? AND report_date BETWEEN ? AND ?", [me.id, from, to]);
    const perCand = new Map((parse(todayRow?.candidates) || []).map((c) => [Number(c.pipeline_id), c]));
    return {
        candidates: (cands || []).map((c) => {
            const t = perCand.get(Number(c.id)) || {};
            return { id: c.id, name: c.name, stage: c.stage, today: { applications: (Number(t.long_applications) || 0) + (Number(t.short_applications) || 0), screenings: Number(t.screenings) || 0, interviews: Number(t.interviews) || 0 } };
        }),
        today: candTotals(todayRow ? [todayRow] : []),
        month: candTotals(monthRows),
    };
};

/** Sales: mine (Sales staff) or everyone's (Manager, Admin) for this month. */
const salesBlock = async (me, today, from, to, all) => {
    let mine = "";
    const params = [from, `${to} 23:59:59`];
    if (!all) {
        const names = [me.name, me.username].filter(Boolean).map((n) => String(n).trim());
        mine = ` AND (created_by = ?${names.length ? ` OR lead_by IN (${names.map(() => "?").join(",")}) OR call_by IN (${names.map(() => "?").join(",")})` : ""})`;
        params.push(me.id, ...names, ...names);
    }
    const rows = await excuteQuery(
        `SELECT id, candidate_name, feedback, amount, payment_status, payment_amount, DATE_FORMAT(payment_date, '%Y-%m-%d') AS payment_date,
                DATE_FORMAT(follow_up_date, '%Y-%m-%d') AS follow_up, lead_by, call_by
         FROM sales_lead WHERE (status IS NULL OR status <> 'DELETED') AND date_created BETWEEN ? AND ?${mine}`, params);
    // a closed deal is exactly "Deal Closed / Signed" (or "Signed" in older entries), not a note that mentions it
    const closed = (rows || []).filter((r) => ["deal closed / signed", "signed"].includes(String(r.feedback || "").trim().toLowerCase()));
    const pending = (rows || []).filter((r) => r.payment_status === "PENDING");
    const received = (rows || []).filter((r) => r.payment_status === "RECEIVED");
    // follow-ups due today or overdue, and the next three days (any month)
    const fuParams = [today, today];
    let fuMine = "";
    if (!all) { fuMine = mine; fuParams.push(...params.slice(2)); }
    const due = await excuteQuery(
        `SELECT id, candidate_name, feedback, contact_number, DATE_FORMAT(follow_up_date, '%Y-%m-%d') AS follow_up, DATEDIFF(follow_up_date, ?) AS days_left
         FROM sales_lead WHERE (status IS NULL OR status <> 'DELETED') AND follow_up_date IS NOT NULL AND LOWER(TRIM(COALESCE(feedback, ''))) NOT IN ('deal closed / signed', 'signed', 'drop') AND DATEDIFF(follow_up_date, ?) <= 3${fuMine}
         ORDER BY follow_up_date LIMIT 8`, fuParams);
    const byRep = new Map();
    if (all) for (const r of rows || []) {
        const k = r.lead_by || "—";
        const x = byRep.get(k) || { name: k, leads: 0, closed: 0, amount: 0 };
        x.leads++; if (["deal closed / signed", "signed"].includes(String(r.feedback || "").trim().toLowerCase())) { x.closed++; x.amount += money(r.amount); }
        byRep.set(k, x);
    }
    return {
        leads: (rows || []).length, closed: closed.length,
        amount: closed.reduce((n, r) => n + money(r.amount), 0),
        received: received.reduce((n, r) => n + (money(r.payment_amount) || money(r.amount)), 0),
        pending_count: pending.length, pending_amount: pending.reduce((n, r) => n + (money(r.payment_amount) || money(r.amount)), 0),
        follow_ups: (due || []).map((r) => ({ id: r.id, name: r.candidate_name, stage: r.feedback, phone: r.contact_number, date: r.follow_up, days_left: Number(r.days_left) })),
        reps: all ? [...byRep.values()].sort((a, b) => b.amount - a.amount || b.leads - a.leads).slice(0, 8) : undefined,
    };
};

/** Hiring (HR, Manager, Admin). */
const hiringBlock = async (me) => {
    const rows = await excuteQuery("SELECT status, proposed_job, COUNT(*) AS n FROM hiring_cards GROUP BY status, proposed_job");
    const by = {};
    let waitingForMe = 0;
    for (const r of rows || []) {
        by[r.status] = (by[r.status] || 0) + Number(r.n);
        if (r.status === "WAITING" && (Number(me.type) === 1 || (Number(me.type) === 3 && !["MANAGER", "HR"].includes(r.proposed_job)))) waitingForMe += Number(r.n);
    }
    const p = (n) => String(n).padStart(2, "0");
    // Interview times are typed as the company's wall clock, so compare with the company's "now"
    const d = CT.partsIn(await CT.companyTz());
    const now = `${d.year}-${p(d.month)}-${p(d.day)} ${p(d.hour)}:${p(d.minute)}:00`;
    const ivs = await excuteQuery(
        `SELECT i.id, i.card_id, i.title, DATE_FORMAT(i.scheduled_at, '%Y-%m-%d %H:%i') AS at, i.mode, i.interviewer_name, c.name
         FROM hiring_interviews i JOIN hiring_cards c ON c.id = i.card_id
         WHERE i.status = 'SCHEDULED' AND i.scheduled_at >= ? ORDER BY i.scheduled_at LIMIT 6`, [now]);
    return {
        counts: { new: by.NEW || 0, interview: by.INTERVIEW || 0, waiting: by.WAITING || 0, approved: (by.APPROVED || 0) + (by.HIRING || 0), hired: by.HIRED || 0 },
        waiting_for_me: waitingForMe,
        interviews: (ivs || []).map((i) => ({ id: i.id, card_id: i.card_id, title: i.title, at: i.at, mode: i.mode, with: i.interviewer_name || "", name: i.name })),
    };
};

/** The team today (Manager: recruiters, Sales and HR; Admin: everyone but candidates). */
const teamBlock = async (me, today) => {
    const types = Number(me.type) === 1 ? "2, 3, 4" : "2, 4";
    const staff = await excuteQuery(`SELECT id, name, username, type, team FROM user WHERE status = 1 AND type IN (${types}) ORDER BY name`);
    const ids = (staff || []).map((u) => u.id);
    if (!ids.length) return { total: 0, started: 0, late: 0, on_leave: 0, not_started: [], no_report: [], reports: 0, live: 0, numbers: candTotals([]) };
    const ph = ids.map(() => "?").join(",");
    // each person's attendance day (night shifts after midnight are still on the day they started)
    const dayOf = new Map(await Promise.all(ids.map(async (id) => [Number(id), await attendanceDayOf(id, today)])));
    const days = [...new Set(dayOf.values())];
    const attAll = await excuteQuery(`SELECT user_id, status, punch_in, DATE_FORMAT(attendance_date, '%Y-%m-%d') AS d FROM user_attendance WHERE attendance_date IN (${days.map(() => "?").join(",")}) AND user_id IN (${ph})`, [...days, ...ids]);
    const att = (attAll || []).filter((a) => a.d === dayOf.get(Number(a.user_id)));
    const leave = await excuteQuery(
        `SELECT DISTINCT u.user_id FROM calendar_entries e JOIN calendar_entry_users u ON u.entry_id = e.id
         WHERE e.kind = 'LEAVE' AND ? BETWEEN e.date_from AND e.date_to AND u.user_id IN (${ph})`, [today, ...ids]).catch(() => []);
    const reports = await excuteQuery(`SELECT user_id, candidates FROM work_reports WHERE report_date = ? AND user_id IN (${ph})`, [today, ...ids]).catch(() => []);
    const live = await excuteQuery(`SELECT COUNT(*) AS n FROM browse_live WHERE TIMESTAMPDIFF(SECOND, updated_at, NOW()) <= 90 AND user_id IN (${ph})`, ids).catch(() => [{ n: 0 }]);
    const startedIds = new Set((att || []).filter((a) => a.punch_in).map((a) => Number(a.user_id)));
    const leaveIds = new Set([...(leave || []).map((l) => Number(l.user_id)), ...(att || []).filter((a) => a.status === "On Leave").map((a) => Number(a.user_id))]);
    const reportIds = new Set((reports || []).map((r) => Number(r.user_id)));
    const label = (u) => (Number(u.type) === 2 ? "HR" : Number(u.type) === 3 ? "Manager" : String(u.team || "").toUpperCase() === "SALES" ? "Sales" : OFFICE_TEAMS[String(u.team || "").toUpperCase()] || "Recruiter");
    return {
        total: ids.length, started: startedIds.size, late: (att || []).filter((a) => a.status === "Late").length, on_leave: leaveIds.size,
        reports: reportIds.size, live: Number(live?.[0]?.n) || 0,
        not_started: (staff || []).filter((u) => !startedIds.has(Number(u.id)) && !leaveIds.has(Number(u.id))).slice(0, 12).map((u) => ({ id: u.id, name: u.name || u.username, role: label(u) })),
        no_report: (staff || []).filter((u) => startedIds.has(Number(u.id)) && !reportIds.has(Number(u.id))).slice(0, 12).map((u) => ({ id: u.id, name: u.name || u.username, role: label(u) })),
        numbers: candTotals(reports),
    };
};

/** Social Media: this month's totals from my daily work reports (posts, reels, YouTube...) and the accounts given to me. */
const socialBlock = async (me, from, to) => {
    const rows = (await excuteQuery("SELECT numbers FROM work_reports WHERE user_id = ? AND report_date BETWEEN ? AND ?", [me.id, from, to])) || [];
    const month = {};
    for (const r of rows) for (const [k, v] of Object.entries(parse(r.numbers) || {})) month[k] = (month[k] || 0) + (Number(v) || 0);
    let accounts = 0;
    try {
        const [a] = await excuteQuery("SELECT accounts FROM social_access WHERE user_id = ?", [me.id]);
        accounts = (parse(a?.accounts) || []).length;
    } catch { accounts = 0; } // the Social page has not been opened yet
    return { month, days: rows.length, accounts };
};

/* ------------------------------------------------------------------ endpoint */
const GetMyDashboard = async (req, reply) => {
    const me = req.userdata || {};
    const kind = kindOf(me);
    // Every day on the dashboard is the company's day (the time zone the Admin picked)
    const tz = await CT.companyTz();
    const cp = CT.partsIn(tz);
    const d = new Date(cp.year, cp.month - 1, cp.day);
    const today = ymd(d);
    // The attendance day is the one Start my day files punches under (Attendance.serverClock: the company's date)
    const attDay = today;
    const from = ymd(new Date(d.getFullYear(), d.getMonth(), 1));
    const to = ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    const [day, month, report, browser, holidays] = await Promise.all([
        safe(() => myDay(me, attDay)), safe(() => myMonth(me, from, to)), safe(() => myReport(me, today)),
        safe(() => myBrowser(me, today)), safe(() => nextHolidays(me, today), []),
    ]);
    const data = {
        kind, name: me.name || me.username || "", today, month_label: d.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        me: { day, month, report, browser, holidays },
    };
    if (kind === "RECRUITER") data.recruiter = await safe(() => recruiterBlock(me, today, from, to));
    if (kind === "SALES") data.sales = await safe(() => salesBlock(me, today, from, to, false));
    if (kind === "SOCIAL") data.social = await safe(() => socialBlock(me, from, to));
    if (["HR", "MANAGER", "ADMIN"].includes(kind)) data.hiring = await safe(() => hiringBlock(me));
    if (["MANAGER", "ADMIN"].includes(kind)) {
        data.team = await safe(() => teamBlock(me, today));
        data.sales = await safe(() => salesBlock(me, today, from, to, true));
    }
    return ok(reply, data);
};

module.exports = { GetMyDashboard };
