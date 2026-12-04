const fs = require("fs");
const CT = require("../../../Utils/CompanyTime");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const once = require("../../../Utils/once");
const { hasTeamAccess, isManagement } = require("../../../Utils/Security");

/**
 * Candidate agreements (the Services Agreement).
 *
 *  1. When a candidate is added (deal closed), a DRAFT is made from the company template with their name filled in.
 *  2. Staff check it, change anything they need (name, date, amounts, any wording) and confirm.
 *  3. "Send" emails the candidate a private link (no login). The link works for LINK_DAYS days.
 *  4. The candidate reads it, types their name, draws their signature and ticks "I agree". The agreement is then
 *     SIGNED: the exact text they saw is frozen, the signature is kept in the private folder, and the candidate's
 *     pipeline record gets "Agreement signed" with today's date.
 */
const LINK_DAYS = 14;
const MAX_BODY = 200 * 1024;
const MAX_SIGNATURE = 300 * 1024;
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const TEMPLATE = fs.readFileSync(path.join(__dirname, "template.html"), "utf8");
/** The two agreements: Joining (when a candidate joins) and the Final Agreement of Payment (after placement). */
const KINDS = {
    JOINING: { title: "Joining Agreement", template: TEMPLATE },
    FINAL: { title: "Final Agreement of Payment", template: fs.readFileSync(path.join(__dirname, "template-final.html"), "utf8") },
};
const kindOf = (v) => (String(v || "").toUpperCase() === "FINAL" ? "FINAL" : "JOINING");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cleanDate = (v) => {
    const t = String(v || "").trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T00:00:00Z`)) ? t : null;
};
/** Today on the server's own calendar (not UTC, which is still "yesterday" in India early in the morning). */
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Sales, Compliance and management work with agreements. */
const canWork = (user) => hasTeamAccess(user, "SALES", "COMPLIANCE");

/**
 * Agreement text is HTML from the staff editor. Only plain formatting is kept (paragraphs, headings, lists,
 * bold / italic / underline, line breaks); every attribute, script, style and other tag is removed, and any
 * stray "<" or ">" becomes text. The candidate's page shows this, so nothing active can get through.
 */
const ALLOWED = new Set(["p", "br", "b", "strong", "i", "em", "u", "ul", "ol", "li", "h1", "h2", "h3", "h4", "div", "span", "blockquote", "table", "thead", "tbody", "tr", "th", "td"]);
const sanitize = (html) => {
    let s = String(html || "").slice(0, MAX_BODY);
    s = s.replace(/<!--[\s\S]*?-->/g, "");
    s = s.replace(/<(script|style|iframe|object|embed|template|svg|math|noscript|textarea|select|title|head)\b[\s\S]*?<\/\1\s*>/gi, "");
    let out = "";
    let last = 0;
    const tagRe = /<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*>/g;
    const text = (t) => t.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    let m;
    while ((m = tagRe.exec(s))) {
        out += text(s.slice(last, m.index));
        const tag = m[2].toLowerCase();
        if (ALLOWED.has(tag)) out += tag === "br" ? "<br>" : `<${m[1] ? "/" : ""}${tag}>`;
        last = tagRe.lastIndex;
    }
    out += text(s.slice(last));
    return out;
};

/** The template's blanks filled in from the agreement's fields. */
/** A date from the database (a Date object) or a "YYYY-MM-DD" string → "YYYY-MM-DD" (local calendar). */
const ymd = (v) => {
    if (v instanceof Date && !Number.isNaN(v.getTime())) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
    return cleanDate(v);
};
/** Money as on the agreement: $7,966.40 */
const money = (n) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
    "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const percentText = (p) => (Number.isInteger(p) && WORDS[p] ? `${WORDS[p]} percent (${p}%)` : `${p} percent (${p}%)`);
const extraOf = (a) => { try { return JSON.parse(a.extra || "{}") || {}; } catch { return {}; } };
/** Final Agreement amounts from the salary, the fee % and what was paid at BGV. */
const amountsOf = (x) => {
    const salary = Math.max(Number(x.salary) || 0, 0);
    const percent = Math.max(Number(x.percent) || 10, 0);
    const fee = Math.round(salary * percent) / 100;
    const installment = Math.round(fee * 25) / 100; // a quarter, to the cent
    const bgv = x.bgv === "" || x.bgv === undefined || x.bgv === null ? installment : Math.max(Number(x.bgv) || 0, 0);
    return { salary, percent, fee, installment, bgv, remaining: Math.max(Math.round((fee - bgv) * 100) / 100, 0) };
};

/**
 * The template's blanks filled in from the agreement's fields. `signing` (only when the candidate signs) puts their
 * signature, name and date into the signature block of the copy that is kept.
 */
const render = (a, signing = null) => {
    const d = ymd(a.agreement_date) || today();
    const [y, mo, day] = d.split("-").map(Number);
    const x = extraOf(a);
    const m = amountsOf(x);
    const line = "______________________";
    const values = {
        CANDIDATE_NAME: a.candidate_name || "",
        DAY: String(day), MONTH: MONTHS[mo - 1], YEAR: String(y), DATE_LONG: `${MONTHS[mo - 1]} ${day}, ${y}`,
        UPFRONT_AMOUNT: a.upfront_amount || "$200",
        FEE: a.fee_text || "ten percent (10%)",
        CANDIDATE_EMAIL: a.candidate_email || line, CANDIDATE_PHONE: x.phone || line, CANDIDATE_ADDRESS: x.address || line,
        ANNUAL_SALARY: money(m.salary), FEE_PERCENT: `${m.percent}%`, FEE_PERCENT_TEXT: percentText(m.percent),
        PLACEMENT_FEE: money(m.fee), BGV_PAID: money(m.bgv), REMAINING: money(m.remaining), INSTALLMENT: money(m.installment),
        COMPANY_SIGNER: a._signer || "",
        CANDIDATE_SIGNED_NAME: signing ? signing.name : line,
        CANDIDATE_SIGNED_DATE: signing ? signing.date : line,
    };
    // Pictures the server adds itself (never from the editable text): the company's and, once signed, the candidate's
    const img = (src, alt) => `<img src="${src}" alt="${alt}" style="height:64px;vertical-align:bottom">`;
    return String(a.body || "")
        .replace(/\{\{COMPANY_SIGNATURE\}\}/g, a._sig ? img(a._sig, "Company signature") : line)
        .replace(/\{\{CANDIDATE_SIGNATURE\}\}/g, signing?.sig ? img(signing.sig, "Candidate signature") : line)
        .replace(/\{\{([A-Z_]+)\}\}/g, (all, k) => (k in values ? `<b>${esc(values[k])}</b>` : all));
};

const ensureTablesRaw = async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_agreements (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            pipeline_id INT NULL,
            sale_id INT NULL,
            candidate_user_id INT NULL,
            candidate_name VARCHAR(255) NOT NULL,
            candidate_email VARCHAR(255) NULL,
            agreement_date DATE NULL,
            upfront_amount VARCHAR(50) NULL,
            fee_text VARCHAR(100) NULL,
            body MEDIUMTEXT NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
            confirmed_by_name VARCHAR(255) NULL,
            token VARCHAR(80) NULL,
            token_expires DATETIME NULL,
            sent_to VARCHAR(255) NULL,
            sent_at DATETIME NULL,
            sent_by_name VARCHAR(255) NULL,
            signed_html MEDIUMTEXT NULL,
            signed_hash CHAR(64) NULL,
            signed_name VARCHAR(255) NULL,
            signature_file VARCHAR(100) NULL,
            signed_at DATETIME NULL,
            signed_ip VARCHAR(60) NULL,
            signed_device VARCHAR(250) NULL,
            created_by INT NULL,
            created_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_ca_token (token),
            INDEX idx_ca_pipeline (pipeline_id),
            INDEX idx_ca_sale (sale_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
};
const ensureTablesExtra = async () => {
    await ensureTablesRaw();
    // The company's saved signatures (for the "By:" line); one is the default
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS company_signatures (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            label VARCHAR(100) NOT NULL,
            mime VARCHAR(20) NOT NULL DEFAULT 'image/png',
            image MEDIUMBLOB NOT NULL,
            is_default TINYINT(1) NOT NULL DEFAULT 0,
            created_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const col = await excuteQuery("SHOW COLUMNS FROM candidate_agreements LIKE 'company_signature_id'");
    if (!col?.length) await excuteQuery("ALTER TABLE candidate_agreements ADD COLUMN company_signature_id INT NULL");
    const kcol = await excuteQuery("SHOW COLUMNS FROM candidate_agreements LIKE 'kind'");
    if (!kcol?.length) await excuteQuery("ALTER TABLE candidate_agreements ADD COLUMN kind VARCHAR(10) NOT NULL DEFAULT 'JOINING', ADD COLUMN extra TEXT NULL");
    // An agreement the candidate already signed on paper / elsewhere, uploaded as a PDF
    const ucol = await excuteQuery("SHOW COLUMNS FROM candidate_agreements LIKE 'upload_file'");
    if (!ucol?.length) await excuteQuery("ALTER TABLE candidate_agreements ADD COLUMN upload_file VARCHAR(100) NULL, ADD COLUMN upload_name VARCHAR(255) NULL, ADD COLUMN upload_size INT NULL, ADD COLUMN uploaded_by_name VARCHAR(255) NULL");
};
const ensureTables = once(ensureTablesExtra);

/** The chosen company signature as a data address, ready to put in the agreement. */
const sigCache = new Map();
const signatureData = async (id) => {
    if (!id) return "";
    const key = `${parseInt(tenant.current().id, 10) || 1}:${id}`;
    if (sigCache.has(key)) return sigCache.get(key);
    const [r] = await excuteQuery("SELECT mime, image FROM company_signatures WHERE id = ?", [id]);
    const data = r ? `data:${r.mime};base64,${Buffer.from(r.image).toString("base64")}` : "";
    sigCache.set(key, data);
    return data;
};
/** Loads what render() needs (the company signature). */
const prep = async (a) => {
    if (a && !a._sig && a.company_signature_id) {
        a._sig = await signatureData(a.company_signature_id);
        a._signer = (await excuteQuery("SELECT label FROM company_signatures WHERE id = ?", [a.company_signature_id]))?.[0]?.label || "";
    }
    return a;
};
const defaultSignatureId = async () => (await excuteQuery("SELECT id FROM company_signatures ORDER BY is_default DESC, id LIMIT 1"))?.[0]?.id || null;

/* ------------------------------------------------------------------ private signature files */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
const dirFor = () => path.join(PRIVATE_ROOT, "agreements", `w${parseInt(tenant.current().id, 10) || 1}`);
const safePdf = (name) => (/^a\d+-[a-f0-9]{24}\.pdf$/.test(String(name || "")) ? path.join(dirFor(), name) : null);
const MAX_PDF = 15 * 1024 * 1024;
const safeFile = (name) => (/^a\d+-[a-f0-9]{24}\.png$/.test(String(name || "")) ? path.join(dirFor(), name) : null);

/** What staff see. The link itself is never sent back once made (only whether there is one). */
const view = (a) => ({
    kind: kindOf(a.kind), title: KINDS[kindOf(a.kind)].title,
    address: extraOf(a).address || "", phone: extraOf(a).phone || "",
    salary: extraOf(a).salary ?? "", percent: extraOf(a).percent ?? 10, bgv: extraOf(a).bgv ?? "", amounts: amountsOf(extraOf(a)),
    id: a.id, pipeline_id: a.pipeline_id, sale_id: a.sale_id, candidate_user_id: a.candidate_user_id,
    candidate_name: a.candidate_name, candidate_email: a.candidate_email || "",
    agreement_date: ymd(a.agreement_date) || "",
    upfront_amount: a.upfront_amount || "", fee_text: a.fee_text || "",
    body: a.body, preview: a.status === "SIGNED" ? a.signed_html : render(a),
    status: a.status, confirmed_by_name: a.confirmed_by_name || "", company_signature_id: a.company_signature_id || null,
    sent_to: a.sent_to || "", sent_at: a.sent_at, sent_by_name: a.sent_by_name || "",
    link_expires: a.token_expires,
    signed_name: a.signed_name || "", signed_at: a.signed_at, signed_ip: a.signed_ip || "", signed_hash: a.signed_hash || "",
    has_signature: !!a.signature_file,
    uploaded: !!a.upload_file, upload_name: a.upload_name || "", upload_size: a.upload_size || 0, uploaded_by_name: a.uploaded_by_name || "",
});

/** The pipeline record and Sales entry behind a request ({ pipeline_id } or { sale_id }). */
const recordFor = async (d) => {
    await require("../Pipeline/Pipeline").ensurePipelineTables();
    let pid = parseInt(d.pipeline_id, 10) || null;
    let sid = parseInt(d.sale_id, 10) || null;
    // A Candidate login from the Users screen: its linked pipeline record
    const uid = parseInt(d.candidate_user_id, 10) || null;
    if (!pid && !sid && uid) pid = (await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ? LIMIT 1", [uid]).catch(() => []))?.[0]?.pipeline_id || null;
    if (!pid && sid) pid = (await excuteQuery("SELECT id FROM pipeline_candidates WHERE sales_lead_id = ? LIMIT 1", [sid]))?.[0]?.id || null;
    if (!pid && !sid) return null;
    const [p] = pid ? await excuteQuery("SELECT id, name, email, phone, sales_lead_id, deal_amount, placement_salary, placement_salary_basis, placement_percent FROM pipeline_candidates WHERE id = ?", [pid]) : [];
    if (!sid && p) sid = p.sales_lead_id || null;
    const [s] = sid ? await excuteQuery("SELECT id, candidate_name, email, contact_number, payment_amount, amount FROM sales_lead WHERE id = ?", [sid]) : [];
    const [login] = pid ? await excuteQuery("SELECT u.id, u.email FROM candidate_portal cp JOIN user u ON u.id = cp.user_id WHERE cp.pipeline_id = ? LIMIT 1", [pid]).catch(() => []) : [];
    return { pid: p?.id || null, sid: s?.id || null, p, s, login };
};

/** Makes a draft agreement from the template for a candidate (once; an existing one is returned). */
const ensureDraft = async (d, user) => {
    await ensureTables();
    const kind = kindOf(d.kind);
    const r = await recordFor(d);
    if (!r || (!r.pid && !r.sid)) return null;
    const [existing] = await excuteQuery(
        "SELECT * FROM candidate_agreements WHERE (pipeline_id = ? OR (pipeline_id IS NULL AND sale_id = ?)) AND kind = ? AND status <> 'CANCELLED' ORDER BY id DESC LIMIT 1",
        [r.pid || 0, r.sid || 0, kind]);
    if (existing) return existing;
    const titled = (n) => String(n || "").trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    const name = titled(r.s?.candidate_name || r.p?.name || "Candidate").slice(0, 255);
    const email = [r.s?.email, r.p?.email, r.login?.email].map((e) => String(e || "").trim()).find((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !/@geniusbridgetech\.com$/i.test(e)) || "";
    // Final Agreement: the placement details already on the candidate's record (salary made yearly)
    let extra = null;
    if (kind === "FINAL") {
        const sal = Number(r.p?.placement_salary) || 0;
        const basis = String(r.p?.placement_salary_basis || "YEARLY").toUpperCase();
        const yearly = basis === "HOURLY" ? sal * 2080 : basis === "MONTHLY" ? sal * 12 : sal;
        extra = JSON.stringify({
            salary: yearly ? Math.round(yearly * 100) / 100 : "", percent: Number(r.p?.placement_percent) || 10, bgv: "",
            phone: String(r.p?.phone || r.s?.contact_number || "").trim().slice(0, 40), address: "",
        });
    }
    const res = await excuteQuery(
        `INSERT INTO candidate_agreements (kind, extra, pipeline_id, sale_id, candidate_user_id, candidate_name, candidate_email, agreement_date, upfront_amount, fee_text, body, company_signature_id, created_by, created_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [kind, extra, r.pid, r.sid, r.login?.id || null, name, email || null, today(), "$200", "ten percent (10%)", KINDS[kind].template, await defaultSignatureId(), user?.id || null, user?.name || user?.username || null]
    );
    // Two requests at the same moment can both get here: keep the oldest agreement, remove the extra draft
    const all = await excuteQuery(
        "SELECT * FROM candidate_agreements WHERE (pipeline_id = ? OR (pipeline_id IS NULL AND sale_id = ?)) AND kind = ? AND status <> 'CANCELLED' ORDER BY id",
        [r.pid || 0, r.sid || 0, kind]);
    const keep = all[0];
    if (keep && keep.id !== res.insertId) await excuteQuery("DELETE FROM candidate_agreements WHERE id = ? AND status = 'DRAFT'", [res.insertId]);
    return keep || (await excuteQuery("SELECT * FROM candidate_agreements WHERE id = ?", [res.insertId]))[0];
};

/* ------------------------------------------------------------------ staff endpoints */
const guard = (req, reply) => (canWork(req.userdata) ? null : fail(reply, "You do not have permission to work with agreements.", 403));

/** { pipeline_id | sale_id, create? } → the candidate's agreement (made from the template when `create`). */
const GetCandidateAgreement = async (req, reply) => {
    const g = guard(req, reply); if (g) return g;
    try {
        await ensureTables();
        const d = body(req);
        let a;
        if (d.create) a = await ensureDraft(d, req.userdata);
        else {
            const r = await recordFor(d);
            if (r) [a] = await excuteQuery("SELECT * FROM candidate_agreements WHERE (pipeline_id = ? OR (pipeline_id IS NULL AND sale_id = ?)) AND kind = ? AND status <> 'CANCELLED' ORDER BY id DESC LIMIT 1", [r.pid || 0, r.sid || 0, kindOf(d.kind)]);
        }
        return ok(reply, a ? view(await prep(a)) : null, a ? "Agreement" : "No agreement yet");
    } catch (e) {
        console.error("[Agreements] get", e.message);
        return fail(reply, "Could not load the agreement");
    }
};

/** Save the staff's changes (only before it is signed). Sent links stop working until it is sent again. */
const SaveCandidateAgreement = async (req, reply) => {
    const g = guard(req, reply); if (g) return g;
    try {
        await ensureTables();
        const d = body(req);
        const [a] = await excuteQuery("SELECT * FROM candidate_agreements WHERE id = ?", [parseInt(d.id, 10) || 0]);
        if (!a) return fail(reply, "Agreement not found");
        if (a.status === "SIGNED") return fail(reply, "This agreement is already signed and cannot be changed.");
        const name = clean(d.candidate_name, 255);
        if (name.length < 2) return fail(reply, "Enter the candidate's name");
        const email = clean(d.candidate_email, 255);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(reply, "Enter a valid email address");
        const html = sanitize(d.body);
        if (html.replace(/<[^>]+>/g, "").trim().length < 50) return fail(reply, "The agreement text is empty");
        // A change after sending: the old link stops working, so the candidate can only sign what was sent again
        const changed = a.status === "SENT";
        // Final Agreement details
        const num = (v) => (v === "" || v === null || v === undefined ? "" : Math.max(Math.round(Number(String(v).replace(/[^0-9.]/g, "")) * 100) / 100 || 0, 0));
        const extra = kindOf(a.kind) === "FINAL" ? JSON.stringify({
            salary: num(d.salary), percent: num(d.percent) || 10, bgv: num(d.bgv),
            phone: clean(d.phone, 40), address: clean(d.address, 300),
        }) : a.extra;
        let sigId = d.company_signature_id === undefined ? a.company_signature_id : (parseInt(d.company_signature_id, 10) || null);
        if (sigId && !(await excuteQuery("SELECT id FROM company_signatures WHERE id = ?", [sigId]))?.length) sigId = a.company_signature_id;
        await excuteQuery(
            `UPDATE candidate_agreements SET candidate_name = ?, candidate_email = ?, agreement_date = ?, upfront_amount = ?, fee_text = ?, body = ?, extra = ?,
                company_signature_id = ?, status = 'DRAFT', token = IF(?, NULL, token), token_expires = IF(?, NULL, token_expires) WHERE id = ?`,
            [name, email || null, cleanDate(d.agreement_date) || today(), clean(d.upfront_amount, 50) || "$200", clean(d.fee_text, 100) || "ten percent (10%)", html, extra,
                sigId || null, changed ? 1 : 0, changed ? 1 : 0, a.id]
        );
        const [fresh] = await excuteQuery("SELECT * FROM candidate_agreements WHERE id = ?", [a.id]);
        return ok(reply, view(await prep(fresh)), changed ? "Saved. The link sent earlier no longer works: send the agreement again." : "Agreement saved");
    } catch (e) {
        console.error("[Agreements] save", e.message);
        return fail(reply, "Could not save the agreement");
    }
};

/** Where the candidate's link points: the address the staff member is using (checked), else the live Office. */
const linkBase = (origin) => {
    try {
        const u = new URL(String(origin || ""));
        const host = u.hostname.toLowerCase();
        const okHost = host === "localhost" || host === "127.0.0.1" || host === "geniusbridgetech.com" || host.endsWith(".geniusbridgetech.com")
            || (process.env.PUBLIC_WEB_HOST && host === process.env.PUBLIC_WEB_HOST.toLowerCase());
        if ((u.protocol === "https:" || u.protocol === "http:") && okHost) return `${u.origin}${u.pathname.replace(/[^/]*$/, "")}`;
    } catch { /* fall back */ }
    return "https://office.geniusbridgetech.com/";
};

/** Confirm and send: makes the private link and emails it to the candidate. The link is also returned to copy. */
const SendCandidateAgreement = async (req, reply) => {
    const g = guard(req, reply); if (g) return g;
    try {
        await ensureTables();
        const d = body(req);
        const [a] = await excuteQuery("SELECT * FROM candidate_agreements WHERE id = ?", [parseInt(d.id, 10) || 0]);
        if (!a) return fail(reply, "Agreement not found");
        if (a.status === "SIGNED") return fail(reply, "This agreement is already signed.");
        const email = clean(d.email || a.candidate_email, 255).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(reply, "Enter the candidate's email address");
        const me = req.userdata || {};
        const token = `${parseInt(tenant.current().id, 10) || 1}.${crypto.randomBytes(24).toString("hex")}`;
        const expires = new Date(Date.now() + LINK_DAYS * 86400000);
        await excuteQuery(
            `UPDATE candidate_agreements SET status = 'SENT', token = ?, token_expires = ?, candidate_email = ?, sent_to = ?, sent_at = NOW(), sent_by_name = ?, confirmed_by_name = ? WHERE id = ?`,
            [token, expires, email, email, me.name || me.username || null, me.name || me.username || null, a.id]
        );
        const link = `${linkBase(d.origin)}#/Agreement/${token}`;
        const title = KINDS[kindOf(a.kind)].title;

        // Email it (outside email must be set up on the server: SMTP_* in Api/.env)
        const transport = require("../Office/MailTransport");
        let emailed = false;
        let emailError = "";
        if (transport.canSend()) {
            const who = esc(me.name || me.username || "Genius Bridge Technologies");
            const name = esc(a.candidate_name);
            const html = `<p>Dear ${name},</p>
<p>${kindOf(a.kind) === "FINAL" ? "Congratulations on your new job! Please read and sign your Final Agreement of Payment" : "Welcome to Genius Bridge Technologies! Please read and sign your Joining Agreement"}. It takes about five minutes: open the link, read the agreement, type your name and sign.</p>
<p><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;background:#4a154b;color:#fff;border-radius:6px;text-decoration:none;font-weight:bold">Read and sign the ${title}</a></p>
<p>Or copy this address into your browser:<br>${esc(link)}</p>
<p>This link is only for you and works for ${LINK_DAYS} days.</p>
<p>Thank you,<br>${who}<br>Genius Bridge Technologies, LLC</p>`;
            const text = `Dear ${a.candidate_name},\n\nPlease read and sign your ${title}:\n${link}\n\nThis link is only for you and works for ${LINK_DAYS} days.\n\nThank you,\n${me.name || me.username || ""}\nGenius Bridge Technologies, LLC`;
            const domain = String(process.env.MAIL_DOMAIN || "geniusbridgetech.com").toLowerCase();
            try {
                await transport.send({
                    from: { name: `${me.name || me.username || "GBT"} · Genius Bridge Technologies`, address: `${String(me.username || "office").toLowerCase()}@${domain}` },
                    to: [{ address: email }], cc: [], bcc: [], headerTo: [{ address: email, name: a.candidate_name }],
                    subject: `Your ${title} with Genius Bridge Technologies – please sign`, html, text,
                });
                emailed = true;
            } catch (e) {
                emailError = e.message || "The email could not be sent";
                console.error("[Agreements] email", emailError);
            }
        } else {
            emailError = "Outside email is not set up on the server";
        }
        const [fresh] = await excuteQuery("SELECT * FROM candidate_agreements WHERE id = ?", [a.id]);
        await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, ?, ?)",
            [a.pipeline_id, `${title} sent to ${email}${emailed ? "" : " (link to be shared by hand)"}`, me.id || null, me.name || me.username || "System"]).catch(() => { });
        return ok(reply, { ...view(await prep(fresh)), link, emailed, email_error: emailError },
            emailed ? `Agreement emailed to ${email}` : `Link ready. ${emailError}: copy the link and send it to the candidate.`);
    } catch (e) {
        console.error("[Agreements] send", e.message);
        return fail(reply, "Could not send the agreement");
    }
};

/** The candidate's drawn signature (staff only). */
const AgreementSignatureFile = async (req, reply) => {
    const g = guard(req, reply); if (g) return g;
    try {
        await ensureTables();
        const [a] = await excuteQuery("SELECT signature_file FROM candidate_agreements WHERE id = ?", [parseInt(body(req).id, 10) || 0]);
        const p = safeFile(a?.signature_file);
        if (!p || !fs.existsSync(p)) return fail(reply, "Not found", 404);
        return reply.header("Content-Type", "image/png").header("Cache-Control", "private, no-store").header("X-Content-Type-Options", "nosniff").send(fs.createReadStream(p));
    } catch (e) {
        console.error("[Agreements] signature", e.message);
        return fail(reply, "Could not open the signature");
    }
};

/* ------------------------------------------------------------------ an already-signed PDF */
/** The pipeline record's "signed" mark for this kind of agreement (on = 1 signed today, 0 = not signed). */
const markPipeline = async (a, on) => {
    if (!a.pipeline_id) return;
    const final = kindOf(a.kind) === "FINAL";
    const col = final ? "placement_agreement_signed" : "agreement_signed";
    await excuteQuery(`UPDATE pipeline_candidates SET ${col} = ?, ${col}_on = ${on ? await CT.sqlToday() : "NULL"} WHERE id = ?`, [on ? 1 : 0, a.pipeline_id]).catch(() => { });
};

/**
 * Upload an agreement the candidate has already signed (multipart: fields `kind` and `pipeline_id` | `sale_id` |
 * `candidate_user_id`, then the PDF). The agreement becomes SIGNED with the PDF as its copy. A newer PDF replaces
 * an earlier upload; an agreement signed online through the link cannot be replaced.
 */
const UploadAgreementPdf = async (req, reply) => {
    const g = guard(req, reply); if (g) return g;
    try {
        await ensureTables();
        if (!req.isMultipart || !req.isMultipart()) return fail(reply, "Send the agreement as a PDF file");
        const part = await req.file({ limits: { fileSize: MAX_PDF, files: 1 } });
        if (!part) return fail(reply, "No file was sent");
        const f = Object.fromEntries(Object.entries(part.fields || {}).map(([k, v]) => [k, v?.value]));
        let buf;
        try { buf = await part.toBuffer(); } catch { return fail(reply, "The PDF is larger than 15 MB"); }
        if (part.file?.truncated) return fail(reply, "The PDF is larger than 15 MB");
        if (!buf || buf.length < 100 || buf.subarray(0, 5).toString() !== "%PDF-") return fail(reply, "Upload a PDF file");
        const a = await ensureDraft({ kind: f.kind, pipeline_id: f.pipeline_id, sale_id: f.sale_id, candidate_user_id: f.candidate_user_id }, req.userdata);
        if (!a) return fail(reply, "This candidate is not linked to a Sales entry or pipeline record yet.");
        if (a.status === "SIGNED" && !a.upload_file) return fail(reply, "The candidate already signed this agreement online. It cannot be replaced.");
        await fs.promises.mkdir(dirFor(), { recursive: true, mode: 0o700 });
        const file = `a${a.id}-${crypto.randomBytes(12).toString("hex")}.pdf`;
        await fs.promises.writeFile(path.join(dirFor(), file), buf, { mode: 0o600 });
        const original = String(part.filename || "agreement.pdf").replace(/[^\w .()-]+/g, "_").slice(0, 200);
        const me = req.userdata || {};
        const who = me.name || me.username || null;
        const title = KINDS[kindOf(a.kind)].title;
        const note = `<p><b>${esc(title)}</b> signed outside the app and uploaded as a PDF (${esc(original)}) by ${esc(who || "staff")}.</p>`;
        const hash = crypto.createHash("sha256").update(buf).digest("hex");
        await excuteQuery(
            `UPDATE candidate_agreements SET status = 'SIGNED', upload_file = ?, upload_name = ?, upload_size = ?, uploaded_by_name = ?,
                signed_html = ?, signed_hash = ?, signed_name = candidate_name, signed_at = NOW(), signed_ip = NULL, signed_device = 'Uploaded PDF',
                token = NULL, token_expires = NULL WHERE id = ?`,
            [file, original, buf.length, who, note, hash, a.id]);
        // The earlier upload (if any) is replaced
        const old = safePdf(a.upload_file);
        if (old) await fs.promises.unlink(old).catch(() => { });
        await markPipeline(a, true);
        if (a.pipeline_id) await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, ?, ?)",
            [a.pipeline_id, `${title} uploaded as a signed PDF (${original})`, me.id || null, who || "System"]).catch(() => { });
        const [fresh] = await excuteQuery("SELECT * FROM candidate_agreements WHERE id = ?", [a.id]);
        return ok(reply, view(await prep(fresh)), "Signed PDF uploaded");
    } catch (e) {
        console.error("[Agreements] upload pdf", e.message);
        return fail(reply, "Could not upload the PDF");
    }
};

/** The uploaded PDF (staff only): { id }. */
const AgreementPdfFile = async (req, reply) => {
    const g = guard(req, reply); if (g) return g;
    try {
        await ensureTables();
        const [a] = await excuteQuery("SELECT upload_file, upload_name FROM candidate_agreements WHERE id = ?", [parseInt(body(req).id, 10) || 0]);
        const p = safePdf(a?.upload_file);
        if (!p || !fs.existsSync(p)) return fail(reply, "Not found", 404);
        return reply.header("Content-Type", "application/pdf").header("Cache-Control", "private, no-store").header("X-Content-Type-Options", "nosniff")
            .header("Content-Disposition", `inline; filename="${String(a.upload_name || "agreement.pdf").replace(/["\\\r\n]/g, "")}"`).send(fs.createReadStream(p));
    } catch (e) {
        console.error("[Agreements] pdf", e.message);
        return fail(reply, "Could not open the PDF");
    }
};

/** Remove an uploaded PDF (a wrong file): the agreement goes back to a draft. { id } */
const RemoveAgreementPdf = async (req, reply) => {
    const g = guard(req, reply); if (g) return g;
    try {
        await ensureTables();
        const [a] = await excuteQuery("SELECT * FROM candidate_agreements WHERE id = ?", [parseInt(body(req).id, 10) || 0]);
        if (!a || !a.upload_file) return fail(reply, "There is no uploaded PDF on this agreement");
        await excuteQuery(
            `UPDATE candidate_agreements SET status = 'DRAFT', upload_file = NULL, upload_name = NULL, upload_size = NULL, uploaded_by_name = NULL,
                signed_html = NULL, signed_hash = NULL, signed_name = NULL, signed_at = NULL, signed_device = NULL WHERE id = ?`, [a.id]);
        const p = safePdf(a.upload_file);
        if (p) await fs.promises.unlink(p).catch(() => { });
        await markPipeline(a, false);
        const me = req.userdata || {};
        if (a.pipeline_id) await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, ?, ?)",
            [a.pipeline_id, `Uploaded ${KINDS[kindOf(a.kind)].title} PDF removed`, me.id || null, me.name || me.username || "System"]).catch(() => { });
        const [fresh] = await excuteQuery("SELECT * FROM candidate_agreements WHERE id = ?", [a.id]);
        return ok(reply, view(await prep(fresh)), "Uploaded PDF removed");
    } catch (e) {
        console.error("[Agreements] remove pdf", e.message);
        return fail(reply, "Could not remove the PDF");
    }
};

/* ------------------------------------------------------------------ company signatures */
/** Saved signatures for the "By:" line (with the pictures). */
const GetCompanySignatures = async (req, reply) => {
    const g = guard(req, reply); if (g) return g;
    try {
        await ensureTables();
        const rows = await excuteQuery("SELECT id, label, mime, image, is_default FROM company_signatures ORDER BY is_default DESC, id");
        return ok(reply, {
            can_manage: isManagement(req.userdata?.type),
            signatures: rows.map((r) => ({ id: r.id, label: r.label, is_default: !!Number(r.is_default), data: `data:${r.mime};base64,${Buffer.from(r.image).toString("base64")}` })),
        });
    } catch (e) {
        console.error("[Agreements] signatures", e.message);
        return fail(reply, "Could not load the company signatures");
    }
};

/** Add a company signature (management only): { label, image: "data:image/png;base64,…", is_default }. */
const SaveCompanySignature = async (req, reply) => {
    if (!isManagement(req.userdata?.type)) return fail(reply, "Only Admin, HR and Managers can add company signatures.", 403);
    try {
        await ensureTables();
        const d = body(req);
        const label = clean(d.label, 100) || "Company signature";
        const m = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(String(d.image || ""));
        const buf = m ? Buffer.from(m[2], "base64") : null;
        const isPng = buf && buf.subarray(0, 8).equals(PNG_HEAD);
        const isJpg = buf && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
        if (!buf || buf.length < 200 || buf.length > 3 * 1024 * 1024 || !(isPng || isJpg)) return fail(reply, "Upload a PNG or JPG picture of the signature (up to 3 MB)");
        const count = (await excuteQuery("SELECT COUNT(*) AS n FROM company_signatures"))?.[0]?.n || 0;
        const makeDefault = d.is_default === true || Number(count) === 0;
        if (makeDefault) await excuteQuery("UPDATE company_signatures SET is_default = 0");
        const res = await excuteQuery("INSERT INTO company_signatures (label, mime, image, is_default, created_by_name) VALUES (?, ?, ?, ?, ?)",
            [label, isPng ? "image/png" : "image/jpeg", buf, makeDefault ? 1 : 0, req.userdata?.name || req.userdata?.username || null]);
        return ok(reply, { id: res.insertId }, "Signature saved");
    } catch (e) {
        console.error("[Agreements] save signature", e.message);
        return fail(reply, "Could not save the signature");
    }
};

/** Make one signature the default (management only). */
const SetDefaultCompanySignature = async (req, reply) => {
    if (!isManagement(req.userdata?.type)) return fail(reply, "Only Admin, HR and Managers can change the default signature.", 403);
    try {
        await ensureTables();
        const id = parseInt(body(req).id, 10) || 0;
        if (!(await excuteQuery("SELECT id FROM company_signatures WHERE id = ?", [id]))?.length) return fail(reply, "Signature not found");
        await excuteQuery("UPDATE company_signatures SET is_default = (id = ?)", [id]);
        return ok(reply, { id }, "Default signature changed");
    } catch (e) {
        console.error("[Agreements] default signature", e.message);
        return fail(reply, "Could not change the default signature");
    }
};

/* ------------------------------------------------------------------ the candidate's link (no login) */
const GONE = "This link does not work. Ask Genius Bridge Technologies for a new link.";
const findLink = async (token) => {
    const t = String(token || "");
    const m = /^(\d{1,9})\.([a-f0-9]{48})$/.exec(t);
    if (!m) return { message: GONE };
    const ws = await require("../../../Database/workspaces").byId(parseInt(m[1], 10)).catch(() => null);
    if (!ws || ws.status !== 1) return { message: GONE };
    return tenant.run(ws, async () => {
        await ensureTables();
        const [a] = await excuteQuery("SELECT * FROM candidate_agreements WHERE token = ?", [t]);
        if (!a) return { message: GONE };
        if (a.status === "SIGNED") return { a, ws, done: true };
        if (a.status !== "SENT") return { message: GONE };
        if (new Date(a.token_expires).getTime() < Date.now()) return { message: "This link has expired. Ask Genius Bridge Technologies to send the agreement again." };
        return { a, ws };
    });
};

/** What the candidate sees. */
const AgreementInfo = async (req, reply) => {
    try {
        const f = await findLink(body(req).token);
        if (f.message) return fail(reply, f.message);
        const a = f.a;
        if (!f.done) await tenant.run(f.ws, () => prep(a));
        return ok(reply, {
            candidate_name: a.candidate_name, html: f.done ? a.signed_html : render(a), kind: kindOf(a.kind), title: KINDS[kindOf(a.kind)].title,
            signed: !!f.done, signed_name: f.done ? a.signed_name : "", signed_at: f.done ? a.signed_at : null,
            expires: a.token_expires,
        });
    } catch (e) {
        console.error("[Agreements] info", e.message);
        return fail(reply, "Could not open the agreement. Please try again.");
    }
};

/** The candidate signs: typed full name, drawn signature (PNG) and the "I agree" tick. */
const AgreementSign = async (req, reply) => {
    try {
        const d = body(req);
        const name = clean(d.signed_name, 120);
        if (name.length < 3) return fail(reply, "Type your full name");
        if (d.agree !== true) return fail(reply, "Tick the box to say you agree");
        const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(d.signature || ""));
        const png = m ? Buffer.from(m[1], "base64") : null;
        if (!png || png.length < 200 || png.length > MAX_SIGNATURE || !png.subarray(0, 8).equals(PNG_HEAD)) return fail(reply, "Draw your signature in the box");
        const f = await findLink(d.token);
        if (f.message) return fail(reply, f.message);
        if (f.done) return fail(reply, "This agreement is already signed. Nothing more is needed.");
        return await tenant.run(f.ws, async () => {
            const a = f.a;
            await fs.promises.mkdir(dirFor(), { recursive: true, mode: 0o700 });
            const file = `a${a.id}-${crypto.randomBytes(12).toString("hex")}.png`;
            await fs.promises.writeFile(path.join(dirFor(), file), png, { mode: 0o600 });
            // The exact text they signed (with the company signature in it) is frozen, with a fingerprint of it
            const signedDate = (() => { const t = new Date(); return `${MONTHS[t.getMonth()]} ${t.getDate()}, ${t.getFullYear()}`; })();
            const html = render(await prep(a), { name, date: signedDate, sig: `data:image/png;base64,${png.toString("base64")}` });
            const title = KINDS[kindOf(a.kind)].title;
            const hash = crypto.createHash("sha256").update(html).update(png).digest("hex");
            const upd = await excuteQuery(
                `UPDATE candidate_agreements SET status = 'SIGNED', signed_html = ?, signed_hash = ?, signed_name = ?, signature_file = ?, signed_at = NOW(),
                    signed_ip = ?, signed_device = ? WHERE id = ? AND status = 'SENT'`,
                [html, hash, name, file, String(req.ip || "").slice(0, 60), String(req.headers["user-agent"] || "").slice(0, 250), a.id]
            );
            if (!upd?.affectedRows) { await fs.promises.unlink(path.join(dirFor(), file)).catch(() => { }); return fail(reply, "This agreement was already signed."); }
            // The candidate's pipeline record: agreement signed today
            if (a.pipeline_id) {
                // Joining → "Agreement signed"; Final → "Placement agreement signed" (and the fee % used)
                if (kindOf(a.kind) === "FINAL") {
                    const pct = Number(extraOf(a).percent) || null;
                    await excuteQuery(`UPDATE pipeline_candidates SET placement_agreement_signed = 1, placement_agreement_signed_on = ${await CT.sqlToday()}, placement_percent = COALESCE(?, placement_percent) WHERE id = ?`, [pct, a.pipeline_id]).catch(() => { });
                } else {
                    await excuteQuery(`UPDATE pipeline_candidates SET agreement_signed = 1, agreement_signed_on = ${await CT.sqlToday()} WHERE id = ?`, [a.pipeline_id]).catch(() => { });
                }
                await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, NULL, ?)",
                    [a.pipeline_id, `${title} signed online by ${name}`, name]).catch(() => { });
            }
            return ok(reply, { signed: true }, `Thank you. Your ${title} is signed.`);
        });
    } catch (e) {
        console.error("[Agreements] sign", e.message);
        return fail(reply, "Could not save your signature. Please try again.");
    }
};

module.exports = {
    ensureTables, ensureDraft, sanitize, render, view,
    GetCandidateAgreement, SaveCandidateAgreement, SendCandidateAgreement, AgreementSignatureFile,
    UploadAgreementPdf, AgreementPdfFile, RemoveAgreementPdf,
    GetCompanySignatures, SaveCompanySignature, SetDefaultCompanySignature,
    AgreementInfo, AgreementSign,
};
