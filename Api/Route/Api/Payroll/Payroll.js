const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

/**
 * Payroll (Admin only): monthly pay slips from working days.
 *
 * For each staff member (HR, Manager, Recruiter / Sales) and month:
 *   - every day of the month is one of: weekly off (paid), holiday (paid), paid leave, worked, half day, or LOP
 *     (loss of pay: absent, unpaid leave, or no attendance on a working day that has passed);
 *   - pay per day = monthly gross ÷ divisor (days in the month, 30 or 26 — set once for the company);
 *   - earned gross = monthly gross − LOP days × pay per day; every component (basic, HRA, …) is cut in the same ratio;
 *   - deductions: PF, professional tax (Gujarat slab), TDS, other, advance; additions: bonus, incentive.
 * A slip stays live (DRAFT) until it is finalised; FINAL and PAID slips are frozen copies.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
// bank details may be locked by the app ("e2c1:…"): they go on the payslip as they are, and the app opens them
const lockedOr = (s, max) => require("../Chat/E2E").field(s, (v) => clean(v, max));
const isAdmin = (u) => Number(u?.type) === 1;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v, max = 1e9) => Math.min(max, Math.max(0, Number(v) || 0));
const pad = (n) => String(n).padStart(2, "0");
const ymdLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dstr = (v) => (v instanceof Date ? ymdLocal(v) : String(v || "").slice(0, 10));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const STAFF_TYPES = [2, 3, 4];
const STATUSES = ["DRAFT", "FINAL", "PAID"];

const DEFAULTS = {
    divisor: "MONTH",          // MONTH = days in the month, or "30" / "26"
    week_offs: [0],            // 0 = Sunday … 6 = Saturday
    unmarked: "LOP",           // a passed working day with no attendance: LOP or PRESENT
    pt_enabled: true,          // Gujarat professional tax: ₹200 a month when earned gross ≥ ₹12,000
    pt_amount: 200,
    pt_limit: 12000,
    hr_access: false,          // HR can open Payroll: off until an Admin switches it on
};

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS payroll_settings (
            id INT NOT NULL PRIMARY KEY,
            data TEXT NULL,
            updated_by INT NULL,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS payslips (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            pay_year INT NOT NULL,
            pay_month INT NOT NULL,
            status VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
            adjust TEXT NULL,
            snapshot MEDIUMTEXT NULL,
            net_pay DECIMAL(14,2) NOT NULL DEFAULT 0,
            paid_on DATE NULL,
            expense_id INT NULL,
            updated_by INT NULL,
            updated_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_slip (user_id, pay_year, pay_month)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});
const adminOnly = (req, reply) => { if (!isAdmin(req.userdata)) { fail(reply, "Only an Admin can change this", 403); return false; } return true; };
/** Payroll is for Admin. HR may use it too while an Admin keeps "HR can use Payroll" switched on (Payroll settings). */
const hrAllowed = async () => { try { await ensureTables(); return (await getSettings()).hr_access === true; } catch { return false; } };
const guard = async (req, reply) => {
    if (isAdmin(req.userdata)) return true;
    if (Number(req.userdata?.type) === 2 && (await hrAllowed())) return true;
    fail(reply, "Payroll is not switched on for your account", 403);
    return false;
};

const getSettings = async () => {
    const [row] = await excuteQuery("SELECT data FROM payroll_settings WHERE id = 1");
    let saved = {};
    try { saved = JSON.parse(row?.data || "{}") || {}; } catch { saved = {}; }
    return { ...DEFAULTS, ...saved };
};
const cleanSettings = (d) => ({
    divisor: ["MONTH", "30", "26"].includes(String(d.divisor)) ? String(d.divisor) : "MONTH",
    week_offs: Array.isArray(d.week_offs) ? [...new Set(d.week_offs.map(Number).filter((n) => n >= 0 && n <= 6))] : [0],
    unmarked: d.unmarked === "PRESENT" ? "PRESENT" : "LOP",
    pt_enabled: d.pt_enabled !== false,
    pt_amount: num(d.pt_amount, 10000),
    pt_limit: num(d.pt_limit, 1e7),
    hr_access: d.hr_access === true,   // HR can open Payroll (Admin switches it on or off)
});

const monthOf = (d) => {
    const now = new Date();
    const y = Math.min(2100, Math.max(2000, parseInt(d.year, 10) || now.getFullYear()));
    const m = Math.min(12, Math.max(1, parseInt(d.month, 10) || now.getMonth() + 1));
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { y, m, days, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(days)}`, label: `${MONTHS[m - 1]} ${y}` };
};

/** Every date (YYYY-MM-DD) from a to b inside the month. */
const datesBetween = (a, b, mon) => {
    const out = [];
    const start = a < mon.from ? mon.from : a, end = b > mon.to ? mon.to : b;
    for (let d = new Date(`${start}T00:00:00Z`); ymdUtc(d) <= end; d.setUTCDate(d.getUTCDate() + 1)) out.push(ymdUtc(d));
    return out;
};
const ymdUtc = (d) => d.toISOString().slice(0, 10);

/** Day-by-day facts for these users in the month: attendance, holidays and leave. */
const loadMonth = async (ids, mon) => {
    const att = new Map(), hol = new Map(), leave = new Map();
    if (!ids.length) return { att, hol, leave };
    const marks = ids.map(() => "?").join(",");
    const rows = await excuteQuery(
        `SELECT user_id, attendance_date, status FROM user_attendance WHERE user_id IN (${marks}) AND attendance_date BETWEEN ? AND ?`,
        [...ids, mon.from, mon.to]);
    for (const r of rows || []) att.set(`${r.user_id}|${dstr(r.attendance_date)}`, String(r.status || "Present"));

    const entries = await excuteQuery(
        `SELECT e.id, e.kind, e.date_from, e.date_to, e.leave_type, e.title, e.applies_all
           FROM calendar_entries e WHERE e.date_to >= ? AND e.date_from <= ?`, [mon.from, mon.to]).catch(() => []);
    const who = new Map();
    if (entries?.length) {
        const eids = entries.map((e) => e.id);
        const links = await excuteQuery(`SELECT entry_id, user_id FROM calendar_entry_users WHERE entry_id IN (${eids.map(() => "?").join(",")})`, eids);
        for (const l of links || []) { if (!who.has(l.entry_id)) who.set(l.entry_id, new Set()); who.get(l.entry_id).add(Number(l.user_id)); }
    }
    for (const e of entries || []) {
        const users = e.applies_all ? ids : ids.filter((id) => who.get(e.id)?.has(Number(id)));
        for (const day of datesBetween(dstr(e.date_from), dstr(e.date_to), mon)) {
            for (const id of users) {
                if (e.kind === "HOLIDAY") hol.set(`${id}|${day}`, e.title);
                else leave.set(`${id}|${day}`, String(e.leave_type || "Other"));
            }
        }
    }
    return { att, hol, leave };
};

/** Count the days of one person's month. */
const countDays = (id, mon, facts, settings, todayStr) => {
    const c = { days: mon.days, week_off: 0, holiday: 0, worked: 0, half_day: 0, paid_leave: 0, unpaid_leave: 0, absent: 0, unmarked: 0, future: 0, lop: 0 };
    const offs = new Set(settings.week_offs);
    for (let i = 1; i <= mon.days; i++) {
        const day = `${mon.y}-${pad(mon.m)}-${pad(i)}`;
        const key = `${id}|${day}`;
        const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
        const st = (facts.att.get(key) || "").toLowerCase();
        const lv = facts.leave.get(key);
        if (offs.has(dow)) { c.week_off++; continue; }
        if (facts.hol.has(key) || st === "holiday") { c.holiday++; continue; }
        if (lv) {
            if (/unpaid/i.test(lv)) { c.unpaid_leave++; c.lop++; }
            else if (/half/i.test(lv)) { c.half_day++; c.paid_leave += 0.5; c.worked += 0.5; }
            else c.paid_leave++;
            continue;
        }
        if (st === "present" || st === "late") { c.worked++; continue; }
        if (st === "half day") { c.half_day++; c.worked += 0.5; c.lop += 0.5; continue; }
        if (st === "absent") { c.absent++; c.lop++; continue; }
        if (st === "on leave") { c.unpaid_leave++; c.lop++; continue; } // leave not on the calendar → unpaid
        if (st) { c.worked++; continue; }
        if (day > todayStr) { c.future++; continue; }                   // not happened yet: counted as paid
        c.unmarked++;
        if (settings.unmarked === "LOP") c.lop++; else c.worked++;
    }
    return c;
};

/** Pay for one person from the salary row, the day counts and the Admin's changes. */
const computeSlip = (user, sal, counts, adjust, settings, mon) => {
    const comp = {
        basic: num(sal?.base_salary), hra: num(sal?.hra), da: num(sal?.da), special: num(sal?.special_allowance),
    };
    const gross = round2(comp.basic + comp.hra + comp.da + comp.special);
    const divisor = settings.divisor === "MONTH" ? mon.days : Number(settings.divisor);
    const lop = adjust.lop_days !== undefined && adjust.lop_days !== null && adjust.lop_days !== ""
        ? Math.min(mon.days, num(adjust.lop_days)) : counts.lop;
    const perDay = divisor ? gross / divisor : 0;
    const lopAmount = round2(Math.min(gross, perDay * lop));
    const earnedGross = round2(gross - lopAmount);
    const ratio = gross ? earnedGross / gross : 0;
    const earn = Object.fromEntries(Object.entries(comp).map(([k, v]) => [k, round2(v * ratio)]));
    // keep the rounding difference on basic so the parts add up
    earn.basic = round2(earn.basic + earnedGross - (earn.basic + earn.hra + earn.da + earn.special));
    const bonus = adjust.bonus !== undefined ? num(adjust.bonus) : num(sal?.bonus);
    const incentive = num(adjust.incentive);
    const totalEarnings = round2(earnedGross + bonus + incentive);

    const pt = adjust.pt !== undefined ? num(adjust.pt) : (settings.pt_enabled && earnedGross >= settings.pt_limit ? settings.pt_amount : 0);
    const ded = {
        pf: adjust.pf !== undefined ? num(adjust.pf) : num(sal?.pf_deduction),
        pt,
        tds: adjust.tds !== undefined ? num(adjust.tds) : num(sal?.tax_deduction),
        other: adjust.other !== undefined ? num(adjust.other) : num(sal?.other_deductions),
        advance: num(adjust.advance),
    };
    const totalDeductions = round2(Object.values(ded).reduce((a, b) => a + b, 0));
    const net = round2(Math.max(0, totalEarnings - totalDeductions));
    return {
        user: { id: user.id, name: user.name || user.username, username: user.username, type: user.type, team: user.team || "", department: user.department || "",
            pan: lockedOr(sal?.pan_no, 20), bank: lockedOr(sal?.bank_name, 80), account: lockedOr(sal?.bank_account, 40), ifsc: lockedOr(sal?.bank_ifsc, 20) },
        month: { year: mon.y, month: mon.m, label: mon.label, days: mon.days },
        counts, lop_days: lop, lop_edited: lop !== counts.lop, paid_days: round2(mon.days - lop),
        divisor, per_day: round2(perDay), monthly_gross: gross, lop_amount: lopAmount,
        earnings: { ...earn, bonus, incentive }, earned_gross: earnedGross, total_earnings: totalEarnings,
        deductions: ded, total_deductions: totalDeductions, net_pay: net,
        note: clean(adjust.note, 300), has_salary: gross > 0,
    };
};
const cleanAdjust = (a = {}) => {
    const out = {};
    for (const k of ["lop_days", "bonus", "incentive", "pf", "pt", "tds", "other", "advance"]) {
        if (a[k] !== undefined && a[k] !== null && a[k] !== "") out[k] = round2(num(a[k]));
    }
    if (a.note) out.note = clean(a.note, 300);
    return out;
};
const parse = (s, d) => { try { return JSON.parse(s || "") ?? d; } catch { return d; } };

/** Live slips for the given users (or all staff) of one month, merged with saved ones. */
const buildMonth = async (mon, onlyId) => {
    const settings = await getSettings();
    const staff = await excuteQuery(
        `SELECT id, name, username, type, team, department FROM user
          WHERE status = 1 AND type IN (${STAFF_TYPES.join(",")})${onlyId ? " AND id = ?" : ""} ORDER BY type, name`, onlyId ? [onlyId] : []);
    const ids = (staff || []).map((u) => Number(u.id));
    if (!ids.length) return { settings, rows: [] };
    const marks = ids.map(() => "?").join(",");
    await require("../Salary/Salary").ensureTable();
    const sal = await excuteQuery(`SELECT * FROM user_salary WHERE user_id IN (${marks}) ORDER BY id`, ids);
    const salBy = new Map((sal || []).map((s) => [Number(s.user_id), s]));
    const saved = await excuteQuery(`SELECT * FROM payslips WHERE pay_year = ? AND pay_month = ? AND user_id IN (${marks})`, [mon.y, mon.m, ...ids]);
    const slipBy = new Map((saved || []).map((s) => [Number(s.user_id), s]));
    const facts = await loadMonth(ids, mon);
    const today = ymdLocal(new Date());
    const rows = staff.map((u) => {
        const s = slipBy.get(Number(u.id));
        const status = s?.status || "NEW";
        if (s && (status === "FINAL" || status === "PAID")) {
            const snap = parse(s.snapshot, null);
            if (snap) return { ...snap, id: s.id, status, paid_on: s.paid_on ? dstr(s.paid_on) : null, expense_id: s.expense_id, adjust: parse(s.adjust, {}) };
        }
        const adjust = parse(s?.adjust, {});
        const counts = countDays(u.id, mon, facts, settings, today);
        return { ...computeSlip(u, salBy.get(Number(u.id)), counts, adjust, settings, mon), id: s?.id || null, status, adjust, paid_on: null };
    });
    return { settings, rows };
};

// ---------------- handlers ----------------

const GetPayroll = async (req, reply) => {
    if (!(await guard(req, reply))) return;
    try {
        await ensureTables();
        const mon = monthOf(body(req));
        const { settings, rows } = await buildMonth(mon);
        // people without a salary yet are not in the totals
        const totals = rows.filter((r) => r.has_salary).reduce((t, r) => ({
            gross: round2(t.gross + r.total_earnings), deductions: round2(t.deductions + r.total_deductions),
            net: round2(t.net + r.net_pay), lop: round2(t.lop + r.lop_days),
        }), { gross: 0, deductions: 0, net: 0, lop: 0 });
        // the company details printed on a pay slip (HR cannot read Billing settings, so they come with the payroll)
        let company = null;
        try { const [b] = await excuteQuery("SELECT data FROM billing_settings WHERE id = 1"); company = b ? JSON.parse(b.data) : null; } catch { company = null; }
        ok(reply, { month: { year: mon.y, month: mon.m, label: mon.label, days: mon.days }, settings, rows, totals, company, can_settings: isAdmin(req.userdata) });
    } catch (e) {
        req.log?.error?.(e);
        fail(reply, "Could not load payroll", 500);
    }
};

/** Save the Admin's changes for one person (DRAFT), or finalise it (FINAL: frozen copy). */
const SavePayslip = async (req, reply) => {
    if (!(await guard(req, reply))) return;
    try {
        await ensureTables();
        const d = body(req);
        const userId = parseInt(d.user_id, 10);
        if (!userId) return fail(reply, "Choose a person");
        const mon = monthOf(d);
        const status = d.status === "FINAL" ? "FINAL" : "DRAFT";
        const [cur] = await excuteQuery("SELECT id, status, adjust FROM payslips WHERE user_id = ? AND pay_year = ? AND pay_month = ?", [userId, mon.y, mon.m]);
        if (cur?.status === "PAID") return fail(reply, "This slip is already paid and cannot be changed");
        const adjust = d.adjust !== undefined ? cleanAdjust(d.adjust) : parse(cur?.adjust, {});
        await excuteQuery(
            `INSERT INTO payslips (user_id, pay_year, pay_month, status, adjust, updated_by, updated_by_name)
             VALUES (?, ?, ?, 'DRAFT', ?, ?, ?)
             ON DUPLICATE KEY UPDATE status = 'DRAFT', adjust = VALUES(adjust), snapshot = NULL, updated_by = VALUES(updated_by), updated_by_name = VALUES(updated_by_name)`,
            [userId, mon.y, mon.m, JSON.stringify(adjust), req.userdata.id, req.userdata.name || req.userdata.username || ""]);
        const { rows } = await buildMonth(mon, userId);
        const row = rows[0];
        if (!row) return fail(reply, "This person is not active staff");
        if (status === "FINAL") {
            if (!row.has_salary) return fail(reply, `Set ${row.user.name}'s monthly salary first`);
            const snap = { ...row };
            delete snap.id; delete snap.status; delete snap.adjust; delete snap.paid_on;
            snap.finalised_on = ymdLocal(new Date());
            await excuteQuery("UPDATE payslips SET status = 'FINAL', snapshot = ?, net_pay = ? WHERE user_id = ? AND pay_year = ? AND pay_month = ?",
                [JSON.stringify(snap), row.net_pay, userId, mon.y, mon.m]);
            return ok(reply, { ...snap, id: row.id, status: "FINAL", adjust }, "Pay slip finalised");
        }
        await excuteQuery("UPDATE payslips SET net_pay = ? WHERE user_id = ? AND pay_year = ? AND pay_month = ?", [row.net_pay, userId, mon.y, mon.m]);
        ok(reply, row, "Saved");
    } catch (e) {
        req.log?.error?.(e);
        fail(reply, "Could not save the pay slip", 500);
    }
};

/** Finalise every DRAFT/NEW slip of the month that has a salary. */
const FinaliseMonth = async (req, reply) => {
    if (!(await guard(req, reply))) return;
    try {
        await ensureTables();
        const mon = monthOf(body(req));
        const { rows } = await buildMonth(mon);
        let done = 0, skipped = 0;
        for (const r of rows) {
            if (r.status === "FINAL" || r.status === "PAID") continue;
            if (!r.has_salary) { skipped++; continue; }
            const snap = { ...r };
            delete snap.id; delete snap.status; delete snap.adjust; delete snap.paid_on;
            snap.finalised_on = ymdLocal(new Date());
            await excuteQuery(
                `INSERT INTO payslips (user_id, pay_year, pay_month, status, adjust, snapshot, net_pay, updated_by, updated_by_name)
                 VALUES (?, ?, ?, 'FINAL', ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE status = 'FINAL', snapshot = VALUES(snapshot), net_pay = VALUES(net_pay), updated_by = VALUES(updated_by), updated_by_name = VALUES(updated_by_name)`,
                [r.user.id, mon.y, mon.m, JSON.stringify(r.adjust || {}), JSON.stringify(snap), r.net_pay, req.userdata.id, req.userdata.name || req.userdata.username || ""]);
            done++;
        }
        ok(reply, { done, skipped }, `${done} pay slip${done === 1 ? "" : "s"} finalised${skipped ? `, ${skipped} without a salary skipped` : ""}`);
    } catch (e) {
        req.log?.error?.(e);
        fail(reply, "Could not finalise the month", 500);
    }
};

/** FINAL → DRAFT again (to fix something), only before it is paid. */
const ReopenPayslip = async (req, reply) => {
    if (!(await guard(req, reply))) return;
    try {
        await ensureTables();
        const id = parseInt(body(req).id, 10);
        const [s] = await excuteQuery("SELECT status FROM payslips WHERE id = ?", [id]);
        if (!s) return fail(reply, "Pay slip not found");
        if (s.status === "PAID") return fail(reply, "A paid slip cannot be reopened");
        await excuteQuery("UPDATE payslips SET status = 'DRAFT', snapshot = NULL WHERE id = ?", [id]);
        ok(reply, { id }, "Reopened");
    } catch (e) {
        req.log?.error?.(e);
        fail(reply, "Could not reopen", 500);
    }
};

/** FINAL → PAID, with the pay date; can also add the salary to Expenses. */
const MarkPayslipPaid = async (req, reply) => {
    if (!(await guard(req, reply))) return;
    try {
        await ensureTables();
        const d = body(req);
        const id = parseInt(d.id, 10);
        const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(String(d.paid_on || "")) ? d.paid_on : ymdLocal(new Date());
        const [s] = await excuteQuery("SELECT * FROM payslips WHERE id = ?", [id]);
        if (!s) return fail(reply, "Pay slip not found");
        if (s.status !== "FINAL") return fail(reply, s.status === "PAID" ? "Already paid" : "Finalise the slip first");
        const snap = parse(s.snapshot, {});
        let expenseId = null;
        if (d.add_expense) {
            const r = await excuteQuery(
                `INSERT INTO expenses (expense_date, paid_to, details, category, amount_inr, remark, created_by, created_by_name)
                 VALUES (?, ?, ?, 'Salary', ?, ?, ?, ?)`,
                [paidOn, snap.user?.name || "Staff", `Salary – ${snap.month?.label || ""}`, Number(s.net_pay) || 0, "From payroll", req.userdata.id, req.userdata.name || req.userdata.username || ""])
                .catch(() => null);
            expenseId = r?.insertId || null;
        }
        await excuteQuery("UPDATE payslips SET status = 'PAID', paid_on = ?, expense_id = ? WHERE id = ?", [paidOn, expenseId, id]);
        ok(reply, { id, paid_on: paidOn, expense_id: expenseId }, expenseId ? "Marked paid and added to Expenses" : "Marked paid");
    } catch (e) {
        req.log?.error?.(e);
        fail(reply, "Could not mark paid", 500);
    }
};

const SavePayrollSettings = async (req, reply) => {
    if (!adminOnly(req, reply)) return;
    try {
        await ensureTables();
        const s = cleanSettings(body(req));
        await excuteQuery(
            "INSERT INTO payroll_settings (id, data, updated_by) VALUES (1, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data), updated_by = VALUES(updated_by)",
            [JSON.stringify(s), req.userdata.id]);
        // HR apps show or hide Payroll at once
        try { if (global.io) global.io.to("broadcast_channel").emit("app_access_changed", { payroll_hr: s.hr_access }); } catch { /* live update is best-effort */ }
        ok(reply, s, "Payroll settings saved");
    } catch (e) {
        req.log?.error?.(e);
        fail(reply, "Could not save settings", 500);
    }
};

/** One day's share of a day's pay, by the same rules as countDays (1 = full day paid, 0.5 = half, 0 = no pay). */
const dayShare = (id, day, facts, settings, todayStr) => {
    const key = `${id}|${day}`;
    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    const st = (facts.att.get(key) || "").toLowerCase();
    const lv = facts.leave.get(key);
    if (new Set(settings.week_offs).has(dow)) return { kind: "Weekly off (paid)", share: 1 };
    if (facts.hol.has(key) || st === "holiday") return { kind: "Holiday (paid)", share: 1 };
    if (lv) return /unpaid/i.test(lv) ? { kind: "Unpaid leave", share: 0 } : { kind: /half/i.test(lv) ? "Half-day leave (paid)" : "Paid leave", share: 1 };
    if (st === "present" || st === "late") return { kind: st === "late" ? "Worked (late)" : "Worked", share: 1 };
    if (st === "half day") return { kind: "Half day", share: 0.5 };
    if (st === "absent") return { kind: "Absent", share: 0 };
    if (st === "on leave") return { kind: "Unpaid leave", share: 0 };
    if (st) return { kind: "Worked", share: 1 };
    if (day > todayStr) return { kind: "Not happened yet", share: 1 };
    return settings.unmarked === "LOP" ? { kind: "No attendance", share: 0 } : { kind: "Counted as worked", share: 1 };
};

/**
 * POST /getMyEarnings { date } — the signed-in person's OWN pay for one day and their month so far.
 * Never anyone else's: the user id comes from the sign-in, not from the request.
 */
const GetMyEarnings = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata || {};
        const d = body(req);
        const today = ymdLocal(new Date());
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? String(d.date) : today;
        const mon = monthOf({ year: date.slice(0, 4), month: date.slice(5, 7) });
        if (!STAFF_TYPES.includes(Number(me.type))) return ok(reply, { has_salary: false, month: mon.label });
        const { settings, rows } = await buildMonth(mon, Number(me.id));
        const slip = rows[0];
        if (!slip || !slip.has_salary) return ok(reply, { has_salary: false, month: mon.label });
        const facts = await loadMonth([Number(me.id)], mon);
        const day = dayShare(Number(me.id), date, facts, settings, today);
        return ok(reply, {
            has_salary: true, month: mon.label, status: slip.status,
            per_day: slip.per_day, divisor: slip.divisor, monthly_gross: slip.monthly_gross,
            day: { date, kind: day.kind, share: day.share, pay: round2(slip.per_day * day.share) },
            paid_days: slip.paid_days, lop_days: slip.lop_days, lop_amount: slip.lop_amount,
            earned_gross: slip.earned_gross, total_earnings: slip.total_earnings,
            total_deductions: slip.total_deductions, net_pay: slip.net_pay,
        });
    } catch (e) {
        console.error("GetMyEarnings Error:", e);
        return fail(reply, "Could not load your pay", 500);
    }
};


module.exports = { hrAllowed, GetPayroll, SavePayslip, FinaliseMonth, ReopenPayslip, MarkPayslipPaid, SavePayrollSettings, GetMyEarnings, _test: { countDays, computeSlip, DEFAULTS } };
