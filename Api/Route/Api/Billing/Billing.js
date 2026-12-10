const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

/**
 * Billing (Admin only): tax invoices like "GBT-2026-0085".
 *   Company details (name, address, phone, email, GSTIN, LUT, state, bank) are set once in the billing settings
 *   and printed on every invoice. Each invoice has a Bill To, one or more lines (date, service, USD × exchange rate
 *   = ₹ amount) and the total. Numbers are given in order: <prefix>-<year>-<0001>, the next number can be set.
 * Status: DRAFT → ISSUED → PAID, or CANCELLED. Only drafts can be deleted; issued invoices are cancelled instead.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanLong = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\r/g, "").trim().slice(0, max);
const isAdmin = (u) => Number(u?.type) === 1;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const STATUSES = ["DRAFT", "ISSUED", "PAID", "CANCELLED"];
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** What the company prints on its invoices (from GBT's own invoice). */
const DEFAULTS = {
    company_name: "GBTECHNOLOGIES INDIA PVT. LTD.",
    address: "CA 1101 KP Epitome Makarba Ahmedabad - 380051",
    phone: "8141062113",
    email: "info@geniusbridgetech.com",
    gstin: "24AAMCG3084F2ZL",
    lut_no: "AD2407260064349",
    state: "24-Gujarat",
    bank_name: "IDFC FIRST BANK",
    account_no: "10263634444",
    ifsc: "IDFB0040336",
    account_holder: "GBTECHNOLOGIES INDIA PRIVATE LIMITED",
    prefix: "GBT",
    next_number: 1,
    default_service: "Staffing Service",          // lines above $500
    registration_service: "Registration Fee",   // lines of $1–500
};
const TEXT_KEYS = Object.keys(DEFAULTS).filter((k) => k !== "next_number");

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS billing_settings (
            id INT NOT NULL PRIMARY KEY,
            data TEXT NOT NULL,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS invoices (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            invoice_no VARCHAR(40) NOT NULL,
            invoice_date DATE NOT NULL,
            bill_to_name VARCHAR(255) NOT NULL,
            bill_to_address VARCHAR(600) NULL,
            bill_to_email VARCHAR(190) NULL,
            items TEXT NOT NULL,
            total_usd DECIMAL(14,2) NOT NULL DEFAULT 0,
            total_inr DECIMAL(14,2) NOT NULL DEFAULT 0,
            status VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
            notes VARCHAR(1000) NULL,
            company TEXT NULL,
            paid_on DATE NULL,
            created_by INT NULL,
            created_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_invoice_no (invoice_no),
            INDEX idx_inv_date (invoice_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});
const getSettings = async () => {
    const [r] = await excuteQuery("SELECT data FROM billing_settings WHERE id = 1");
    let saved = {};
    try { saved = r ? JSON.parse(r.data) : {}; } catch { saved = {}; }
    return { ...DEFAULTS, ...saved };
};
const nextNumberFor = (s, date) => `${s.prefix}-${String(date).slice(0, 4)}-${String(Math.max(1, Number(s.next_number) || 1)).padStart(4, "0")}`;

const out = (r) => {
    let items = [];
    try { items = JSON.parse(r.items) || []; } catch { items = []; }
    let company = null;
    try { company = r.company ? JSON.parse(r.company) : null; } catch { company = null; }
    return {
        id: r.id, invoice_no: r.invoice_no, invoice_date: r.invoice_date instanceof Date ? ymd(r.invoice_date) : String(r.invoice_date).slice(0, 10),
        bill_to_name: r.bill_to_name, bill_to_address: r.bill_to_address || "", bill_to_email: r.bill_to_email || "",
        items, total_usd: Number(r.total_usd), total_inr: Number(r.total_inr), status: r.status, notes: r.notes || "",
        company, paid_on: r.paid_on ? (r.paid_on instanceof Date ? ymd(r.paid_on) : String(r.paid_on).slice(0, 10)) : "",
        created_by: r.created_by_name || "", created_at: r.date_created,
    };
};
/** Lines as sent → checked lines: the ₹ amount paid as typed, the USD worked out here from it and the rate. */
const cleanItems = (list, settings = DEFAULTS) => {
    const items = [];
    for (const it of (Array.isArray(list) ? list : []).slice(0, 30)) {
        // Lines are typed as the ₹ amount paid and the exchange rate; USD = ₹ ÷ rate. (Older lines: USD × rate.)
        const paid = round2(it?.inr);
        const rateIn = Number(it?.rate) || 0;
        const usd = paid > 0 && rateIn > 0 ? round2(paid / rateIn) : round2(it?.usd);
        // no service typed: $1–500 is the registration fee, above $500 the placement / staffing service
        const service = clean(it?.service, 200) || (usd > 0 ? (usd <= 500 ? settings.registration_service : settings.default_service) : "");
        const rate = Math.round((Number(it?.rate) || 0) * 1000000) / 1000000;
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(it?.date || "")) ? it.date : null;
        if (!service && !usd) continue;
        if (!service) return { error: "Write the service for every line" };
        if (!date) return { error: `Pick the date for “${service}”` };
        if (!(usd > 0)) return { error: `Write the amount paid for “${service}”` };
        if (!(rate > 0 && rate < 1000)) return { error: `Write the exchange rate for “${service}” (₹ for 1 USD)` };
        items.push({ date, service, usd, rate, amount: paid > 0 ? paid : round2(usd * rate) });
    }
    if (!items.length) return { error: "Add at least one line" };
    return { items };
};

/* ------------------------------------------------------------------ endpoints */
const guard = (req, reply) => {
    if (!isAdmin(req.userdata)) { fail(reply, "Billing is for Admin only", 403); return false; }
    return true;
};

const GetBillingSettings = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const s = await getSettings();
        return ok(reply, { ...s, next_invoice_no: nextNumberFor(s, ymd(new Date())) });
    } catch (e) {
        console.error("[Billing] settings", e.message);
        return fail(reply, "Could not load the billing settings");
    }
};

const SaveBillingSettings = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const s = await getSettings();
        for (const k of TEXT_KEYS) if (d[k] !== undefined) s[k] = clean(d[k], k === "address" ? 400 : 150);
        if (!/^[A-Za-z0-9]{1,10}$/.test(s.prefix || "")) return fail(reply, "Invoice prefix: 1–10 letters or numbers, e.g. GBT");
        if (d.next_number !== undefined) {
            const n = parseInt(d.next_number, 10);
            if (!(n >= 1 && n <= 999999)) return fail(reply, "The next invoice number must be 1 or more");
            s.next_number = n;
        }
        if (!s.company_name) return fail(reply, "Write the company name");
        await excuteQuery("INSERT INTO billing_settings (id, data) VALUES (1, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)", [JSON.stringify(s)]);
        return ok(reply, { ...s, next_invoice_no: nextNumberFor(s, ymd(new Date())) }, "Billing settings saved");
    } catch (e) {
        console.error("[Billing] save settings", e.message);
        return fail(reply, "Could not save the billing settings");
    }
};

/** Every invoice (newest first) and the totals per status. */
const GetInvoices = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const rows = await excuteQuery("SELECT * FROM invoices ORDER BY invoice_date DESC, id DESC LIMIT 2000");
        const list = (rows || []).map(out);
        const sum = (st) => round2(list.filter((i) => st.includes(i.status)).reduce((n, i) => n + i.total_inr, 0));
        return ok(reply, { invoices: list, totals: { issued: sum(["ISSUED"]), paid: sum(["PAID"]), draft: sum(["DRAFT"]) } });
    } catch (e) {
        console.error("[Billing] list", e.message);
        return fail(reply, "Could not load the invoices");
    }
};

const GetInvoice = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const [r] = await excuteQuery("SELECT * FROM invoices WHERE id = ?", [parseInt(body(req).id, 10) || 0]);
        if (!r) return fail(reply, "This invoice was not found", 404);
        const inv = out(r);
        // the company details printed on it: as they were when it was issued, or today's for a draft
        if (!inv.company || inv.status === "DRAFT") inv.company = await getSettings();
        return ok(reply, inv);
    } catch (e) {
        console.error("[Billing] get", e.message);
        return fail(reply, "Could not open the invoice");
    }
};

/**
 * Create or change an invoice: { id?, invoice_no?, invoice_date, bill_to_name, bill_to_address, bill_to_email, items, notes, status? }
 * A new invoice gets the next number. Issued, paid and cancelled invoices can no longer be changed (only their status).
 */
const SaveInvoice = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const me = req.userdata;
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.invoice_date || "")) ? d.invoice_date : null;
        if (!date) return fail(reply, "Pick the invoice date");
        const name = clean(d.bill_to_name, 255);
        if (name.length < 2) return fail(reply, "Write who the invoice is for (Bill To)");
        const email = clean(d.bill_to_email, 190).toLowerCase();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail(reply, "Write a correct email for Bill To, or leave it empty");
        const s = await getSettings();
        const lines = cleanItems(d.items, s);
        if (lines.error) return fail(reply, lines.error);
        const totalUsd = round2(lines.items.reduce((n, i) => n + i.usd, 0));
        const totalInr = round2(lines.items.reduce((n, i) => n + i.amount, 0));
        const vals = [date, name, cleanLong(d.bill_to_address, 600) || null, email || null, JSON.stringify(lines.items), totalUsd, totalInr, cleanLong(d.notes, 1000) || null];
        let id = parseInt(d.id, 10) || null;
        if (id) {
            const [old] = await excuteQuery("SELECT id, status, invoice_no FROM invoices WHERE id = ?", [id]);
            if (!old) return fail(reply, "This invoice was not found");
            if (old.status !== "DRAFT") return fail(reply, "This invoice is already issued. Press “Edit again” to change it, or cancel it.");
            const no = clean(d.invoice_no, 40) || old.invoice_no;
            if (no !== old.invoice_no && (await excuteQuery("SELECT id FROM invoices WHERE invoice_no = ? AND id <> ?", [no, id]))?.length) return fail(reply, `Invoice number ${no} is already used`);
            await excuteQuery("UPDATE invoices SET invoice_date = ?, bill_to_name = ?, bill_to_address = ?, bill_to_email = ?, items = ?, total_usd = ?, total_inr = ?, notes = ?, invoice_no = ? WHERE id = ?", [...vals, no, id]);
        } else {
            let no = clean(d.invoice_no, 40);
            let usedNext = false;
            if (!no) { no = nextNumberFor(s, date); usedNext = true; }
            if ((await excuteQuery("SELECT id FROM invoices WHERE invoice_no = ?", [no]))?.length) return fail(reply, `Invoice number ${no} is already used. Change the next number in Billing settings.`);
            const r = await excuteQuery(
                "INSERT INTO invoices (invoice_date, bill_to_name, bill_to_address, bill_to_email, items, total_usd, total_inr, notes, invoice_no, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [...vals, no, me.id, me.name || me.username || null]);
            id = r.insertId;
            if (usedNext) {
                s.next_number = (Number(s.next_number) || 1) + 1;
                await excuteQuery("INSERT INTO billing_settings (id, data) VALUES (1, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)", [JSON.stringify(s)]);
            }
        }
        const [row] = await excuteQuery("SELECT * FROM invoices WHERE id = ?", [id]);
        return ok(reply, out(row), d.id ? "Invoice saved" : `Invoice ${row.invoice_no} created`);
    } catch (e) {
        console.error("[Billing] save", e.message);
        return fail(reply, e.code === "ER_DUP_ENTRY" ? "That invoice number is already used" : "Could not save the invoice");
    }
};

/** DRAFT → ISSUED (the company details are frozen on it) → PAID; or CANCELLED. { id, status, paid_on? } */
const SetInvoiceStatus = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const status = STATUSES.includes(d.status) ? d.status : null;
        if (!status) return fail(reply, "Choose the status");
        const [old] = await excuteQuery("SELECT id, status, company FROM invoices WHERE id = ?", [parseInt(d.id, 10) || 0]);
        if (!old) return fail(reply, "This invoice was not found");
        const allowed = { DRAFT: ["ISSUED", "CANCELLED"], ISSUED: ["PAID", "CANCELLED", "DRAFT"], PAID: ["ISSUED"], CANCELLED: ["DRAFT"] }[old.status] || [];
        if (!allowed.includes(status)) return fail(reply, `A ${old.status.toLowerCase()} invoice cannot become ${status.toLowerCase()}`);
        const company = status === "ISSUED" && old.status === "DRAFT" ? JSON.stringify(await getSettings()) : old.company;
        const paidOn = status === "PAID" ? (/^\d{4}-\d{2}-\d{2}$/.test(String(d.paid_on || "")) ? d.paid_on : ymd(new Date())) : null;
        await excuteQuery("UPDATE invoices SET status = ?, company = ?, paid_on = ? WHERE id = ?", [status, status === "DRAFT" ? null : company, paidOn, old.id]);
        return ok(reply, { id: old.id, status }, { ISSUED: "Invoice issued", PAID: "Marked as paid", CANCELLED: "Invoice cancelled", DRAFT: "Back to draft" }[status]);
    } catch (e) {
        console.error("[Billing] status", e.message);
        return fail(reply, "Could not change the status");
    }
};

const DeleteInvoice = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const [old] = await excuteQuery("SELECT id, status FROM invoices WHERE id = ?", [parseInt(body(req).id, 10) || 0]);
        if (!old) return fail(reply, "This invoice was not found");
        if (old.status !== "DRAFT") return fail(reply, "Only drafts can be deleted. Cancel an issued invoice instead.");
        await excuteQuery("DELETE FROM invoices WHERE id = ?", [old.id]);
        return ok(reply, { id: old.id }, "Draft deleted");
    } catch (e) {
        return fail(reply, "Could not delete the invoice");
    }
};

/* ------------------------------------------------------------------ import from Excel */
const BANK_REF = /^(IMPS|NEFT|RTGS|IFT|UPI|TRANSFER|ATM|CHQ|CHEQUE)\b/i;
const num = (v) => {
    if (v === null || v === undefined) return 0;
    const n = Number(String(v).replace(/[,₹$\s]/g, ""));
    return Number.isFinite(n) ? n : 0;
};
/**
 * Bills from a spreadsheet → invoices ready to save. Each row: { invoice_no, name, date, details, usd, rate, inr, remark, sheet, row }.
 * Gaps are filled so nothing is lost: no name → "Unknown payer (via <bank>)", a bank reference goes to the notes
 * (not the address), and a bill with only a ₹ amount gets its USD worked out with the rate of the nearest dated bill.
 * Returns { invoices: [...], skipped: [{ invoice_no, row, reason }] }.
 */
const prepareImport = (rows, settings = DEFAULTS) => {
    const list = (Array.isArray(rows) ? rows : []).slice(0, 2000).map((r) => ({
        no: clean(r?.invoice_no, 40), name: clean(r?.name, 255), date: /^\d{4}-\d{2}-\d{2}$/.test(String(r?.date || "")) ? r.date : null,
        details: cleanLong(r?.details, 600), usd: num(r?.usd), rate: num(r?.rate), inr: num(r?.inr), remark: clean(r?.remark, 300),
        where: [clean(r?.sheet, 40), r?.row ? `row ${parseInt(r.row, 10)}` : ""].filter(Boolean).join(", "),
    }));
    const rated = list.filter((r) => r.date && r.usd > 0 && r.rate > 0 && r.rate < 1000).sort((a, b) => a.date.localeCompare(b.date));
    const nearestRate = (date) => {
        let best = null;
        for (const r of rated) if (!best || Math.abs(new Date(r.date) - new Date(date)) < Math.abs(new Date(best.date) - new Date(date))) best = r;
        return best;
    };
    const invoices = [], skipped = [];
    const seen = new Map();   // bill number → its invoice, so a repeat is never added twice
    for (const r of list) {
        const skip = (reason) => skipped.push({ invoice_no: r.no || "-", row: r.where, reason });
        if (!r.no || r.no === "-") { skip("No bill number"); continue; }
        // a repeat of a bill already taken: not added again, but it fills a name or address the first one lacks
        const first = seen.get(r.no);
        if (first) {
            const filled = fillFrom(first, rowParty(r), r.where);
            skip(filled.length ? `Bill number appears twice in the file: ${filled.join(" and ")} taken from this row` : "Bill number appears twice in the file");
            continue;
        }
        if (!r.date) { skip("No date"); continue; }
        const notes = [`Imported from Excel${r.where ? ` (${r.where})` : ""}.`];
        let address = "";
        if (r.details && r.details !== "-") {
            if (BANK_REF.test(r.details)) notes.push(`Bank ref: ${r.details}`);
            else if (r.details.toLowerCase() !== r.name.toLowerCase()) address = r.details;
        }
        let name = r.name && r.name !== "-" ? r.name : "";
        if (name.length < 2) {
            const via = BANK_REF.test(r.details) ? clean(r.details.split("/")[2], 60) : "";
            name = via ? `Unknown payer (via ${via})` : "Unknown payer";
            notes.push("Name was missing in the sheet.");
        }
        let { usd, rate, inr } = r;
        if (!(rate > 0 && rate < 1000)) rate = 0;
        if (!(usd > 0) && inr > 0 && rate > 0) usd = inr / rate;
        if (!(rate > 0) && usd > 0 && inr > 0) rate = inr / usd;
        if (!(usd > 0) || !(rate > 0)) {
            const near = inr > 0 && nearestRate(r.date);
            if (!near) { skip("No USD amount or exchange rate, and no other bill to estimate from"); continue; }
            rate = near.rate;
            usd = inr / rate;
            notes.push(`USD and rate estimated from the ₹ amount using the ${near.date} rate.`);
        }
        usd = round2(usd);
        rate = Math.round(rate * 1000000) / 1000000;
        // invoices show USD × rate, so with USD in cents the rate is nudged until it gives the sheet's ₹ exactly
        if (inr > 0 && round2(usd * rate) !== round2(inr)) rate = Math.round((inr / usd) * 1000000) / 1000000;
        const amount = inr > 0 ? round2(inr) : round2(usd * rate);
        if (r.remark && r.remark !== "-") notes.push(`Remark: ${r.remark}`);
        const service = usd <= 500 ? settings.registration_service : settings.default_service;
        const inv = {
            invoice_no: r.no, invoice_date: r.date, bill_to_name: name, bill_to_address: address,
            items: [{ date: r.date, service, usd, rate, amount }], total_usd: usd, total_inr: amount, notes: notes.join(" ").slice(0, 1000),
        };
        invoices.push(inv);
        seen.set(r.no, inv);
    }
    return { invoices, skipped };
};

/** A name that is really no name: blank, "-", or the "Unknown payer" the import writes. */
const noName = (n) => { const t = String(n || "").trim(); return t.length < 2 || t === "-" || /^unknown\b/i.test(t); };
/** The proper name and address a sheet row carries (blank when it has none). */
const rowParty = (r) => {
    const name = r.name && r.name !== "-" && !noName(r.name) ? r.name : "";
    const address = r.details && r.details !== "-" && !BANK_REF.test(r.details) && r.details.toLowerCase() !== String(r.name || "").toLowerCase() ? r.details : "";
    return { name, address };
};
/** Fills a missing name or address on an invoice from a duplicate. Returns what was filled ("name", "address"). */
const fillFrom = (inv, dup, where) => {
    const filled = [];
    if (noName(inv.bill_to_name) && dup.name) {
        inv.bill_to_name = dup.name;
        inv.notes = String(inv.notes || "").replace(" Name was missing in the sheet.", "");
        filled.push("name");
    }
    if (!String(inv.bill_to_address || "").trim() && dup.address) { inv.bill_to_address = dup.address; filled.push("address"); }
    if (filled.length) inv.notes = `${inv.notes || ""} ${filled.join(" and ").replace(/^./, (c) => c.toUpperCase())} taken from a repeat of this bill${where ? ` (${where})` : ""}.`.trim().slice(0, 1000);
    return filled;
};

/** Saves prepared invoices as PAID (or the given status). Bill numbers already in Billing are skipped, never overwritten. */
const saveImported = async (invoices, { status = "PAID", by = {} } = {}) => {
    await ensureTables();
    const s = await getSettings();
    const company = status === "DRAFT" ? null : JSON.stringify(s);
    let added = 0, updated = 0;
    const skipped = [];
    for (const inv of invoices) {
        const have = (await excuteQuery("SELECT id, bill_to_name, bill_to_address, notes FROM invoices WHERE invoice_no = ?", [inv.invoice_no]))?.[0];
        if (have) {
            // already in Billing: never added again, but a missing name or address is filled from the sheet
            const fix = { bill_to_name: have.bill_to_name, bill_to_address: have.bill_to_address, notes: have.notes };
            const filled = fillFrom(fix, { name: noName(inv.bill_to_name) ? "" : inv.bill_to_name, address: inv.bill_to_address || "" }, "Excel import");
            if (filled.length) {
                await excuteQuery("UPDATE invoices SET bill_to_name = ?, bill_to_address = ?, notes = ? WHERE id = ?", [fix.bill_to_name, fix.bill_to_address || null, fix.notes || null, have.id]);
                updated++;
                skipped.push({ invoice_no: inv.invoice_no, reason: `Already in Billing: ${filled.join(" and ")} filled in` });
            } else skipped.push({ invoice_no: inv.invoice_no, reason: "Already in Billing" });
            continue;
        }
        await excuteQuery(
            "INSERT INTO invoices (invoice_no, invoice_date, bill_to_name, bill_to_address, bill_to_email, items, total_usd, total_inr, status, notes, company, paid_on, created_by, created_by_name) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [inv.invoice_no, inv.invoice_date, inv.bill_to_name, inv.bill_to_address || null, JSON.stringify(inv.items), inv.total_usd, inv.total_inr,
                status, inv.notes || null, company, status === "PAID" ? inv.invoice_date : null, by.id || null, by.name || "Excel import"]);
        added++;
    }
    // the next new invoice must not reuse an imported number (<prefix>-<year>-<n>)
    const re = new RegExp(`^${s.prefix}-\\d{4}-(\\d+)$`);
    const top = Math.max(0, ...invoices.map((i) => Number((re.exec(i.invoice_no) || [])[1]) || 0));
    if (top + 1 > (Number(s.next_number) || 1)) {
        s.next_number = top + 1;
        await excuteQuery("INSERT INTO billing_settings (id, data) VALUES (1, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)", [JSON.stringify(s)]);
    }
    return { added, updated, skipped };
};

/** { rows: [...from the spreadsheet], status? } → { added, skipped: [{ invoice_no, row?, reason }] } */
/**
 * The rupee–dollar rate for a date: RBI's reference rate (from RBI's Reference Rate Archive page; FBIL's own feed as a
 * backup, it can lag behind by days). Published on working days at about 1:30 pm IST. A holiday, a weekend, or today before it is out gives the last working day before it,
 * and the answer says which day that was. Past days are kept in fx_rates, so each day is asked for only once.
 */
const FX_URL = "https://www.fbil.org.in/wasdm/refrates/fetchfiltered";
const ensureFx = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS fx_rates (
            rate_date DATE NOT NULL,
            pair VARCHAR(12) NOT NULL DEFAULT 'USD',
            rate DECIMAL(12,4) NOT NULL,
            source VARCHAR(20) NOT NULL DEFAULT 'FBIL',
            date_fetched DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (rate_date, pair)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});
const dayStr = (v) => (v instanceof Date ? ymd(v) : String(v || "").slice(0, 10));
const fetchFx = async (from, to) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    try {
        const r = await fetch(`${FX_URL}?fromDate=${from}&toDate=${to}&authenticated=false`, { signal: ctl.signal, headers: { accept: "application/json" } });
        if (!r.ok) throw new Error(`FBIL ${r.status}`);
        const rows = await r.json();
        return (Array.isArray(rows) ? rows : [])
            .filter((x) => String(x.subProdName || "").replace(/\s+/g, " ").trim() === "INR / 1 USD" && Number(x.rate) > 0)
            .map((x) => ({ date: String(x.processRunDate).slice(0, 10), rate: Math.round(Number(x.rate) * 10000) / 10000 }));
    } finally { clearTimeout(t); }
};
// RBI's archive page is a form: read it once for its hidden fields, then ask for the dates (DD/MM/YYYY)
const RBI_URL = "https://www.rbi.org.in/scripts/ReferenceRateArchive.aspx";
const RBI_UA = { "user-agent": "Mozilla/5.0 (compatible; GBT-Office billing)" };
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const fetchRbi = async (from, to) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    try {
        const g = await fetch(RBI_URL, { headers: RBI_UA, signal: ctl.signal });
        const html = await g.text();
        const cookie = (g.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
        const val = (n) => (html.match(new RegExp(`name="${n}"[^>]*value="([^"]*)"`)) || [])[1] || "";
        const form = new URLSearchParams({
            __VIEWSTATE: val("__VIEWSTATE"), __VIEWSTATEGENERATOR: val("__VIEWSTATEGENERATOR"), __EVENTVALIDATION: val("__EVENTVALIDATION"),
            chkUSD: "on", txtFromDate: dmy(from), txtToDate: dmy(to), btnSubmit: " GO ",
        });
        const p = await fetch(RBI_URL, { method: "POST", signal: ctl.signal, headers: { ...RBI_UA, "content-type": "application/x-www-form-urlencoded", referer: RBI_URL, ...(cookie ? { cookie } : {}) }, body: form });
        if (!p.ok) throw new Error(`RBI ${p.status}`);
        const out = await p.text();
        if (!/INR\s*\/\s*1\s*USD/i.test(out)) throw new Error("RBI page changed");
        return [...out.matchAll(/<tr[^>]*>\s*<td[^>]*>\s*(\d{2})\/(\d{2})\/(\d{4})\s*<\/td>\s*<td[^>]*>\s*([\d.]+)\s*<\/td>/g)]
            .map((m) => ({ date: `${m[3]}-${m[2]}-${m[1]}`, rate: Math.round(Number(m[4]) * 10000) / 10000 }))
            .filter((x) => x.rate > 0);
    } finally { clearTimeout(t); }
};
const lastAsked = new Map();   // date asked → when the sources were last asked (a day without its own rate: ask again after 30 min)
const GetUsdRate = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        const want = String(body(req).date || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(want) || Number.isNaN(Date.parse(want))) return fail(reply, "Pick a date");
        const today = ymd(new Date());
        if (want > today) return fail(reply, "No rate yet for a future date");
        if (want < "2018-07-10") return fail(reply, "Rates are available from July 2018");
        await ensureFx();
        // the last working day up to that date (holidays: at most about 10 days back)
        const back = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
        const from = back(want, 10);
        const known = async () => (await excuteQuery("SELECT rate_date, rate FROM fx_rates WHERE pair = 'USD' AND rate_date BETWEEN ? AND ? ORDER BY rate_date DESC LIMIT 1", [from, want]))[0];
        let row = await known();
        // asked for a day we have no exact rate for: ask FBIL (it may be out now, or the cached one is an older day)
        if (!row || (dayStr(row.rate_date) !== want && Date.now() - (lastAsked.get(want) || 0) > 30 * 60000)) {
            lastAsked.set(want, Date.now());
            try {
                let got = [];
                try { got = await fetchRbi(from, want); } catch (e) { console.error("[Billing] RBI rate", e.message); }
                if (!got.length) got = await fetchFx(from, want);   // RBI not reachable: FBIL's feed
                for (const g of got) await excuteQuery("INSERT INTO fx_rates (rate_date, pair, rate) VALUES (?, 'USD', ?) ON DUPLICATE KEY UPDATE rate = VALUES(rate)", [g.date, g.rate]);
                row = await known();
            } catch (e) {
                console.error("[Billing] FBIL rate", e.message);
                if (!row) return fail(reply, "Could not get the rate now. Type it in.");
            }
        }
        if (!row) return fail(reply, "No rate found for that date. Type it in.");
        const of = dayStr(row.rate_date);
        return ok(reply, { date: want, rate_date: of, rate: Number(row.rate), source: "RBI reference rate", exact: of === want });
    } catch (e) {
        console.error("[Billing] rate", e.message);
        return fail(reply, "Could not get the rate");
    }
};

const ImportInvoices = async (req, reply) => {
    try {
        if (!guard(req, reply)) return;
        await ensureTables();
        const d = body(req);
        const status = ["DRAFT", "ISSUED", "PAID"].includes(d.status) ? d.status : "PAID";
        const prepared = prepareImport(d.rows, await getSettings());
        if (!prepared.invoices.length) return fail(reply, prepared.skipped.length ? `No bill could be imported (${prepared.skipped[0].reason})` : "The file has no bills with a bill number");
        const me = req.userdata || {};
        const res = await saveImported(prepared.invoices, { status, by: { id: me.id, name: me.name || me.username } });
        const skipped = [...prepared.skipped, ...res.skipped];
        return ok(reply, { added: res.added, updated: res.updated, skipped }, `${res.added} invoice${res.added === 1 ? "" : "s"} imported${res.updated ? `, ${res.updated} completed` : ""}${skipped.length ? `, ${skipped.length} not added again` : ""}`);
    } catch (e) {
        console.error("[Billing] import", e.message);
        return fail(reply, "Could not import the invoices");
    }
};

module.exports = { GetUsdRate, prepareImport, saveImported, ImportInvoices, ensureTables, GetBillingSettings, SaveBillingSettings, GetInvoices, GetInvoice, SaveInvoice, SetInvoiceStatus, DeleteInvoice };
