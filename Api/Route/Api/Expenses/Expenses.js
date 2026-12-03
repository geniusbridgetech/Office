const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { toNarration } = require("./narration");

/**
 * Expenses (Admin only): the company's outgoing payments, kept like the expense sheet —
 * name (paid to), date, details, USD × exchange rate (for foreign payments) or the INR amount, remark, and a category.
 * Rows can be added one by one or pasted from the sheet (import); totals per month and per category.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const isAdmin = (u) => Number(u?.type) === 1;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const CATEGORIES = ["Salary", "Rent", "Utilities", "Tea & food", "Office supply", "Fuel", "Software & servers", "Professional fees", "Assets & equipment", "Events & gifts", "Tax", "Other"];
/** A first guess at the category from the name and details (can be changed). */
const guessCategory = (name, details) => {
    const t = `${name || ""} ${details || ""}`.toLowerCase();
    if (/salary|incentive|settlement/.test(t)) return "Salary";
    if (/\btds\b/.test(t)) return "Tax";
    // bills first: "Torrent" (electricity) contains "rent"
    if (/electric|torrent|internet|airtel|broadband|water/.test(t)) return "Utilities";
    if (/\brent\b|officerent/.test(t)) return "Rent";
    if (/tea|food|zomato|swiggy|cafe/.test(t)) return "Tea & food";
    if (/fuel|petrol|petroleum/.test(t)) return "Fuel";
    if (/utho|hostinger|google|claude|vyapar|linkedin|subscription|server|software|workspace/.test(t)) return "Software & servers";
    if (/\bca\b|cafees|ca fees|dsc|consult|cunsult|inc 20a|fees/.test(t)) return "Professional fees";
    if (/fix(ed)? assets|laptop|\bpc\b|pcexpenses|mobile|repair|ro ?repair/.test(t)) return "Assets & equipment";
    if (/cricket|fun friday|diwali|gift/.test(t)) return "Events & gifts";
    if (/office supply|amazon|d mart|dmart|blinkit|supply/.test(t)) return "Office supply";
    return "Other";
};

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS expenses (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            expense_date DATE NOT NULL,
            paid_to VARCHAR(255) NOT NULL,
            details VARCHAR(500) NULL,
            category VARCHAR(40) NOT NULL DEFAULT 'Other',
            usd DECIMAL(14,2) NULL,
            rate DECIMAL(14,6) NULL,
            amount_inr DECIMAL(14,2) NOT NULL,
            remark VARCHAR(500) NULL,
            created_by INT NULL,
            created_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_exp_date (expense_date),
            INDEX idx_exp_cat (category)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});
const guard = (req, reply) => { if (!isAdmin(req.userdata)) { fail(reply, "Expenses are for Admin only", 403); return false; } return true; };

/** One expense checked: { date, paid_to, details, category, usd, rate, amount_inr, remark } → row or { error } */
const cleanRow = (d, imported = false) => {
    const date = DATE_RE.test(String(d.date || "")) ? d.date : null;
    if (!date) return { error: "Pick the date" };
    // a pasted row with no name is kept as "(no name)" so nothing from the sheet goes missing
    const paidTo = clean(d.paid_to, 255) || (imported ? "(no name)" : "");
    if (!paidTo) return { error: "Write who was paid (Name)" };
    const usd = d.usd === "" || d.usd === null || d.usd === undefined ? null : round2(d.usd);
    const rate = d.rate === "" || d.rate === null || d.rate === undefined ? null : Math.round((Number(d.rate) || 0) * 1e6) / 1e6;
    let amount = d.amount_inr === "" || d.amount_inr === null || d.amount_inr === undefined ? null : round2(d.amount_inr);
    if (usd && rate) amount = round2(usd * rate);   // a foreign payment: the INR amount is worked out
    if (!(amount > 0)) return { error: "Write the INR amount (or USD and the exchange rate)" };
    const details = clean(d.details, 500) || null;
    const category = CATEGORIES.includes(d.category) ? d.category : guessCategory(paidTo, details);
    return { row: [date, paidTo, details, category, usd || null, rate || null, amount, clean(d.remark, 500) || null] };
};
const out = (r) => ({
    id: r.id, date: r.expense_date instanceof Date ? ymd(r.expense_date) : String(r.expense_date).slice(0, 10), paid_to: r.paid_to, details: r.details || "",
    category: r.category, usd: r.usd === null ? null : Number(r.usd), rate: r.rate === null ? null : Number(r.rate), amount_inr: Number(r.amount_inr), remark: r.remark || "",
});

/** Expenses with filters { from, to, category, q } and the totals (all time, per month, per category). */
const GetExpenses = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const where = ["1=1"], params = [];
        if (DATE_RE.test(String(d.from || ""))) { where.push("expense_date >= ?"); params.push(d.from); }
        if (DATE_RE.test(String(d.to || ""))) { where.push("expense_date <= ?"); params.push(d.to); }
        if (CATEGORIES.includes(d.category)) { where.push("category = ?"); params.push(d.category); }
        if (clean(d.q, 100)) { where.push("(paid_to LIKE ? OR details LIKE ? OR remark LIKE ?)"); const p = `%${clean(d.q, 100)}%`; params.push(p, p, p); }
        // totals per name for the other filters (so the name list always shows every name in the period)
        const names = await excuteQuery(
            `SELECT MIN(TRIM(paid_to)) AS name, SUM(amount_inr) AS total, COUNT(*) AS n, MIN(expense_date) AS first_d, MAX(expense_date) AS last_d
             FROM expenses WHERE ${where.join(" AND ")} GROUP BY LOWER(TRIM(paid_to)) ORDER BY total DESC`, params);
        // one name (the same person written with different spaces or capitals counts as one)
        const name = clean(d.paid_to, 255);
        if (name) { where.push("LOWER(TRIM(paid_to)) = LOWER(?)"); params.push(name); }
        const rows = await excuteQuery(`SELECT * FROM expenses WHERE ${where.join(" AND ")} ORDER BY expense_date ASC, id ASC LIMIT 5000`, params);
        const months = await excuteQuery("SELECT DATE_FORMAT(expense_date, '%Y-%m') AS m, SUM(amount_inr) AS total, COUNT(*) AS n FROM expenses GROUP BY m ORDER BY m");
        const cats = await excuteQuery(`SELECT category, SUM(amount_inr) AS total, COUNT(*) AS n FROM expenses WHERE ${where.join(" AND ")} GROUP BY category ORDER BY total DESC`, params);
        const list = (rows || []).map(out);
        return ok(reply, {
            expenses: list, total: round2(list.reduce((n, e) => n + e.amount_inr, 0)),
            months: (months || []).map((m) => ({ month: m.m, total: round2(m.total), count: Number(m.n) })),
            categories: (cats || []).map((c) => ({ category: c.category, total: round2(c.total), count: Number(c.n) })),
            all_categories: CATEGORIES,
            names: (names || []).map((x) => ({ name: x.name, total: round2(x.total), count: Number(x.n),
                first: x.first_d instanceof Date ? ymd(x.first_d) : String(x.first_d || "").slice(0, 10), last: x.last_d instanceof Date ? ymd(x.last_d) : String(x.last_d || "").slice(0, 10) })),
        });
    } catch (e) {
        console.error("[Expenses] list", e.message);
        return fail(reply, "Could not load the expenses");
    }
};

const SaveExpense = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const r = cleanRow(d);
        if (r.error) return fail(reply, r.error);
        const me = req.userdata;
        if (d.id) {
            const res = await excuteQuery("UPDATE expenses SET expense_date = ?, paid_to = ?, details = ?, category = ?, usd = ?, rate = ?, amount_inr = ?, remark = ? WHERE id = ?", [...r.row, parseInt(d.id, 10)]);
            if (!res?.affectedRows) return fail(reply, "This expense was not found");
            return ok(reply, { id: d.id }, "Expense saved");
        }
        const res = await excuteQuery("INSERT INTO expenses (expense_date, paid_to, details, category, usd, rate, amount_inr, remark, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [...r.row, me.id, me.name || me.username || null]);
        return ok(reply, { id: res.insertId }, "Expense added");
    } catch (e) {
        console.error("[Expenses] save", e.message);
        return fail(reply, "Could not save the expense");
    }
};

const DeleteExpense = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const ids = (Array.isArray(body(req).ids) ? body(req).ids : [body(req).id]).map((x) => parseInt(x, 10)).filter(Boolean).slice(0, 5000);
        if (!ids.length) return fail(reply, "Nothing to delete");
        const r = await excuteQuery(`DELETE FROM expenses WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
        return ok(reply, { deleted: r?.affectedRows || 0 }, `${r?.affectedRows || 0} deleted`);
    } catch { return fail(reply, "Could not delete"); }
};

/**
 * Import rows pasted from the sheet (already split by the page): [{ date, paid_to, details, usd, rate, amount_inr, remark, category? }].
 * A row that is already saved (same date, name and amount) is skipped, so pasting the same sheet twice adds nothing.
 */
const ImportExpenses = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const rows = Array.isArray(body(req).rows) ? body(req).rows.slice(0, 3000) : [];
        const tidy = body(req).tidy !== false;   // details in accounting style (default)
        if (!rows.length) return fail(reply, "No rows to import");
        const me = req.userdata;
        let added = 0, skipped = 0;
        const problems = [];
        // Rows already saved are skipped — but the sheet can hold the same payment twice on purpose (two salaries of
        // the same amount on the same day), so each saved row cancels only one pasted row.
        const keyOf = (date, name, amount) => `${date}|${String(name).toLowerCase()}|${Number(amount).toFixed(2)}`;
        const existing = new Map();
        for (const e of await excuteQuery("SELECT DATE_FORMAT(expense_date, '%Y-%m-%d') AS d, paid_to, amount_inr FROM expenses")) {
            const k = keyOf(e.d, e.paid_to, e.amount_inr);
            existing.set(k, (existing.get(k) || 0) + 1);
        }
        for (let i = 0; i < rows.length; i++) {
            const src = rows[i] || {};
            const r = cleanRow(tidy ? { ...src, details: toNarration(src.details, src.paid_to) } : src, true);
            if (r.error) { problems.push(`Row ${i + 1}: ${r.error}`); continue; }
            const [date, paidTo, , , , , amount] = r.row;
            const k = keyOf(date, paidTo, amount);
            if (existing.get(k) > 0) { existing.set(k, existing.get(k) - 1); skipped++; continue; }
            await excuteQuery("INSERT INTO expenses (expense_date, paid_to, details, category, usd, rate, amount_inr, remark, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [...r.row, me.id, me.name || me.username || null]);
            added++;
        }
        return ok(reply, { added, skipped, problems: problems.slice(0, 50) }, `${added} imported${skipped ? `, ${skipped} already saved` : ""}${problems.length ? `, ${problems.length} with problems` : ""}`);
    } catch (e) {
        console.error("[Expenses] import", e.message);
        return fail(reply, "Could not import the expenses");
    }
};

/**
 * Details in accounting style for saved expenses: { apply: false } lists what would change (before → after),
 * { apply: true } changes them. Category is worked out again only where it was "Other".
 */
const TidyExpenses = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const rows = await excuteQuery("SELECT id, paid_to, details, category FROM expenses ORDER BY expense_date, id");
        const changes = [];
        for (const r of rows || []) {
            const after = toNarration(r.details, r.paid_to);
            if (after && after !== (r.details || "")) changes.push({ id: r.id, name: r.paid_to, before: r.details || "", after: after.slice(0, 500), category: r.category });
        }
        if (!body(req).apply) return ok(reply, { changes, count: changes.length });
        for (const c of changes) {
            const cat = c.category === "Other" ? guessCategory(c.name, c.after) : c.category;
            await excuteQuery("UPDATE expenses SET details = ?, category = ? WHERE id = ?", [c.after, cat, c.id]);
        }
        return ok(reply, { count: changes.length }, `${changes.length} details tidied`);
    } catch (e) {
        console.error("[Expenses] tidy", e.message);
        return fail(reply, "Could not tidy the details");
    }
};

module.exports = { ensureTables, GetExpenses, SaveExpense, DeleteExpense, ImportExpenses, TidyExpenses, CATEGORIES };
