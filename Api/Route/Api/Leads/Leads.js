const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");
const once = require("../../../Utils/once");
const { hasTeamAccess, isManagement } = require("../../../Utils/Security");

/**
 * LinkedIn leads, used by the GBT Sales Helper browser extension.
 *
 * The sales person opens a LinkedIn profile themself. When they press the GBT button, the extension sends the
 * profile text that is on their screen here; the AI writes a short, personal connection note; the sales person
 * reads it and presses Connect / Send on LinkedIn THEMSELF. Nothing here (or in the extension) clicks, sends or
 * browses LinkedIn on its own.
 *
 *   linkedin_leads   one row per person per sales person (status, the note sent, follow-up date, and the Sales
 *                    entry it became when the person agreed to join)
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

const DAILY_TARGET = 25;
const NOTE_MAX = 280; // LinkedIn allows 300 characters in a connection note (200 on some free accounts)
const STATUSES = {
    REQUESTED: "Request sent",
    ACCEPTED: "Accepted",
    REPLIED: "Replied",
    INTERESTED: "Interested",
    JOINED: "Joined",
    NOT_INTERESTED: "Not interested",
};
const canUse = (user) => hasTeamAccess(user, "SALES");

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS linkedin_leads (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            owner_id INT NOT NULL,
            owner_name VARCHAR(100) NULL,
            profile_url VARCHAR(500) NOT NULL,
            name VARCHAR(150) NOT NULL,
            headline VARCHAR(300) NULL,
            location VARCHAR(150) NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
            note_sent TEXT NULL,
            notes TEXT NULL,
            follow_up DATE NULL,
            requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_ll_owner_url (owner_id, profile_url(250)),
            INDEX idx_ll_owner_day (owner_id, requested_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);    // Added for "Move to Sales" (already there on a second start: the database answer is ignored)
    await excuteQuery("ALTER TABLE linkedin_leads ADD COLUMN sale_id INT NULL").catch(() => { });
    await excuteQuery("ALTER TABLE linkedin_leads ADD COLUMN pipeline_id INT NULL").catch(() => { });
    await excuteQuery("ALTER TABLE linkedin_leads ADD COLUMN fee DECIMAL(10,2) NULL").catch(() => { });
    await excuteQuery("ALTER TABLE linkedin_leads ADD COLUMN moved_at DATETIME NULL").catch(() => { });
});

/** Only profile addresses (linkedin.com/in/…), without tracking parts, so the same person is never saved twice. */
const profileUrl = (u) => {
    try {
        const url = new URL(String(u || ""));
        const m = /^\/in\/([^/?#]+)/.exec(url.pathname);
        if (!m) return null;
        const host = /(^|\.)linkedin\.com$/i.test(url.hostname) ? "https://www.linkedin.com" : `${url.protocol}//${url.host}`; // other hosts: the practice page
        return `${host}/in/${decodeURIComponent(m[1]).toLowerCase()}`;
    } catch { return null; }
};
const readProfile = (p = {}) => ({
    url: profileUrl(p.url),
    name: clean(p.name, 150),
    first: clean(p.name, 150).split(" ")[0] || "",
    headline: clean(p.headline, 300),
    location: clean(p.location, 150),
    about: clean(p.about, 1500),
    experience: clean(p.experience, 1500),
});

const SELECT = `SELECT id, owner_id, owner_name, profile_url, name, headline, location, status, note_sent, notes,
    DATE_FORMAT(follow_up, '%Y-%m-%d') AS follow_up, requested_at, date_updated, sale_id, pipeline_id, fee, moved_at FROM linkedin_leads`;
const row = (r) => ({ ...r, status_label: STATUSES[r.status] || r.status });

const today = async (userId) => Number((await excuteQuery(`SELECT COUNT(*) n FROM linkedin_leads WHERE owner_id = ? AND requested_at >= ${await CT.sqlDayStart()}`, [userId]))?.[0]?.n || 0);

/* ------------------------------------------------------------------ AI note */
const SYSTEM = `You write LinkedIn connection notes for a sales person at Genius Bridge Technologies (GBT), a US IT staffing company.
GBT helps IT professionals with resume (CV) writing, profile marketing to recruiters and job-search support.

Write ONE connection note for the person described. Rules:
- At most ${NOTE_MAX} characters. Plain text, no emojis, no hashtags, no links.
- Start with their first name. Mention one real detail from their profile (role, skill, experience) so it is clearly written for them.
- Say briefly what GBT does and ask if they would be open to a short chat. Friendly, not pushy.
- Be honest: never promise a job, a salary, a guaranteed interview or a placement. Do not mention fees or prices.
- Do not invent facts that are not in the profile. Write in the first person as the sales person (no name signature needed).
Vary the wording naturally; do not use a fixed template.`;

const aiNote = async (p, senderName) => {
    let settings;
    try { settings = await require("../Apply/AiAnswers").getSettings(); } catch { return null; }
    if (!settings?.key || !settings.enabled) return null;
    const { clientFor } = require("../Apply/AiAnswers");
    const r = await clientFor(settings.key).messages.create({
        model: settings.model,
        max_tokens: 400,
        system: SYSTEM,
        messages: [{ role: "user", content: `Sales person: ${senderName}\nPROFILE (text from the page the sales person has open):\nName: ${p.name}\nHeadline: ${p.headline}\nLocation: ${p.location}\nAbout: ${p.about || "-"}\nExperience: ${p.experience || "-"}` }],
    });
    if (r.stop_reason === "refusal") return null;
    const text = (r.content || []).filter((b) => b.type === "text").map((b) => b.text).join(" ").replace(/\s+/g, " ").trim().replace(/^"|"$/g, "");
    return text ? text.slice(0, NOTE_MAX) : null;
};

/** Without an AI key: a short note built from the profile, one of several wordings. */
const ruleNote = (p) => {
    // "Java Full Stack Developer (Spring Boot, React) | MS CS" → "Java Full Stack Developer"
    const role = (p.headline.replace(/\([^)]*\)/g, " ").split(/[|,@•·]| - /)[0] || "").replace(/\s+/g, " ").trim() || "your field";
    const notes = [
        `Hi ${p.first}, I came across your profile and your work as ${role} stood out. At GBT we help IT professionals with resume writing and marketing their profile to US recruiters. Would you be open to a quick chat?`,
        `Hello ${p.first}, I see you work as ${role}. I'm with Genius Bridge Technologies; we support IT professionals with their resume and job search. Happy to connect and share how we work if useful.`,
        `Hi ${p.first}, great to see your experience as ${role}. I help IT professionals at GBT with resume updates and getting their profile in front of recruiters. Open to connecting?`,
        `Hi ${p.first}, your experience as ${role} caught my eye. GBT helps people like you with CV writing and job-search support in the US. Would you like to connect and talk briefly?`,
    ];
    return notes[Math.floor(Math.random() * notes.length)].slice(0, NOTE_MAX);
};

/* ------------------------------------------------------------------ endpoints */
/** Today's count, the daily target, my recent leads (and, for managers, everyone's). */
const GetLeadDay = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canUse(me)) return fail(reply, "LinkedIn leads are for the Sales team", 403);
        const d = body(req);
        const p = profileUrl(d.url);
        const [existing] = p ? await excuteQuery(`${SELECT} WHERE owner_id = ? AND profile_url = ?`, [me.id, p]) : [];
        const mine = await excuteQuery(`${SELECT} WHERE owner_id = ? ORDER BY date_updated DESC LIMIT 50`, [me.id]);
        const due = await excuteQuery(`${SELECT} WHERE owner_id = ? AND follow_up IS NOT NULL AND follow_up <= ${await CT.sqlToday()} AND status NOT IN ('JOINED','NOT_INTERESTED') ORDER BY follow_up`, [me.id]);
        return ok(reply, {
            today: await today(me.id), target: DAILY_TARGET, statuses: STATUSES, note_max: NOTE_MAX,
            existing: existing ? row(existing) : null, leads: (mine || []).map(row), follow_ups: (due || []).map(row), can_see_all: isManagement(me.type),
        });
    } catch (e) {
        console.error("[Leads] day", e.message);
        return fail(reply, "Could not load your leads");
    }
};

/** A connection note for the profile the sales person has open. */
const DraftLeadNote = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canUse(me)) return fail(reply, "LinkedIn leads are for the Sales team", 403);
        const p = readProfile(body(req).profile);
        if (!p.url || p.name.length < 2) return fail(reply, "Open a LinkedIn profile first (an address with /in/ in it).");
        let note = null, by = "rules";
        try { note = await aiNote(p, me.name || me.username); if (note) by = "ai"; } catch (e) { console.error("[Leads] ai", e.message); }
        if (!note) note = ruleNote(p);
        return ok(reply, { note, by, note_max: NOTE_MAX });
    } catch (e) {
        console.error("[Leads] draft", e.message);
        return fail(reply, "Could not write a note");
    }
};

/** The sales person says "I sent it": the person goes on their lead list (once). */
const SaveLead = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canUse(me)) return fail(reply, "LinkedIn leads are for the Sales team", 403);
        const d = body(req);
        const p = readProfile(d.profile);
        if (!p.url || p.name.length < 2) return fail(reply, "Open a LinkedIn profile first.");
        const note = String(d.note || "").replace(/[<>]/g, "").trim().slice(0, 1000);
        const [already] = await excuteQuery("SELECT id FROM linkedin_leads WHERE owner_id = ? AND profile_url = ?", [me.id, p.url]);
        if (already) return fail(reply, `${p.name} is already on your list.`);
        // A first follow-up three days later, so nobody is forgotten
        await excuteQuery(
            `INSERT INTO linkedin_leads (owner_id, owner_name, profile_url, name, headline, location, status, note_sent, follow_up)
             VALUES (?, ?, ?, ?, ?, ?, 'REQUESTED', ?, DATE_ADD(${await CT.sqlToday()}, INTERVAL 3 DAY))`,
            [me.id, me.name || me.username, p.url, p.name, p.headline, p.location, note || null]);
        const n = await today(me.id);
        return ok(reply, { today: n, target: DAILY_TARGET }, n >= DAILY_TARGET ? `Saved. That's ${n} today: your target is done.` : `Saved. ${n} of ${DAILY_TARGET} today.`);
    } catch (e) {
        console.error("[Leads] save", e.message);
        return fail(reply, "Could not save this person");
    }
};

/** Change a lead's status, notes or follow-up date (own leads; managers any). */
const UpdateLead = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canUse(me)) return fail(reply, "LinkedIn leads are for the Sales team", 403);
        const d = body(req);
        const [l] = await excuteQuery("SELECT id, owner_id FROM linkedin_leads WHERE id = ?", [parseInt(d.id, 10)]);
        if (!l || (Number(l.owner_id) !== Number(me.id) && !isManagement(me.type))) return fail(reply, "Lead not found");
        const sets = []; const params = [];
        if (d.status !== undefined) { if (!STATUSES[d.status]) return fail(reply, "Unknown status"); sets.push("status = ?"); params.push(d.status); }
        if (d.notes !== undefined) { sets.push("notes = ?"); params.push(String(d.notes || "").replace(/[<>]/g, "").slice(0, 3000)); }
        if (d.follow_up !== undefined) {
            const f = /^\d{4}-\d{2}-\d{2}$/.test(String(d.follow_up || "")) ? d.follow_up : null;
            sets.push("follow_up = ?"); params.push(f);
        }
        if (!sets.length) return fail(reply, "Nothing to change");
        await excuteQuery(`UPDATE linkedin_leads SET ${sets.join(", ")} WHERE id = ?`, [...params, l.id]);
        const [saved] = await excuteQuery(`${SELECT} WHERE id = ?`, [l.id]);
        return ok(reply, { lead: row(saved) }, "Saved");
    } catch (e) {
        console.error("[Leads] update", e.message);
        return fail(reply, "Could not save");
    }
};

/* ------------------------------------------------------------------ Move to Sales */
// Month names as the Sales screen's tabs spell them
const SALES_MONTHS = ["Jan", "Feb", "March", "April", "May", "June", "July", "August", "September", "Oct", "Nov", "Dec"];

/**
 * The person agreed to join: make the Sales entry (which also starts them in the Pipeline at the Sales step),
 * with the agreed fee, credited to the sales person who brought them in. Once per lead.
 */
const MoveLeadToSales = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canUse(me)) return fail(reply, "LinkedIn leads are for the Sales team", 403);
        const d = body(req);
        const [l] = await excuteQuery("SELECT * FROM linkedin_leads WHERE id = ?", [parseInt(d.id, 10)]);
        if (!l || (Number(l.owner_id) !== Number(me.id) && !isManagement(me.type))) return fail(reply, "Lead not found");
        if (l.sale_id) return fail(reply, `${l.name} is already in Sales.`);
        const fee = Number(String(d.fee ?? "").replace(/[$,\s]/g, ""));
        if (!Number.isFinite(fee) || fee <= 0 || fee > 100000) return fail(reply, "Type the joining fee they agreed to, for example 300");
        const phone = clean(d.phone, 100);
        const email = clean(d.email, 255);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(reply, "That email address does not look right");
        const visa = clean(d.visa, 50) || null;
        const notes = String(d.notes || "").replace(/[<>]/g, "").trim().slice(0, 3000);
        const role = (l.headline || "").replace(/\([^)]*\)/g, " ").split(/[|,@•·]| - /)[0].replace(/\s+/g, " ").trim().slice(0, 255) || null;
        const owner = l.owner_name || me.name || me.username;
        const now = new Date();

        await require("../Sales/Sales").ensureSalesTable?.();
        const ins = await excuteQuery(
            `INSERT INTO sales_lead (lead_date, lead_by, call_by, linkedin_id, candidate_name, job_role, visa, contact_number, feedback, linkedin_url, email, amount, month, notes, created_by, date_created)
             VALUES (?, ?, ?, 'LinkedIn', ?, ?, ?, ?, 'Deal Closed / Signed', ?, ?, ?, ?, ?, ?, NOW())`,
            [now.toLocaleDateString("en-US"), owner, owner, String(l.name).toUpperCase().slice(0, 255), role, visa, phone, l.profile_url, email, `$${fee}`,
                SALES_MONTHS[now.getMonth()], [notes, `From LinkedIn lead (connected ${new Date(l.requested_at).toLocaleDateString("en-US")}).`].filter(Boolean).join("\n"), l.owner_id]);
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        const pipelineId = await require("../Pipeline/Link").createForLead(ins.insertId, me, { location: l.location || null, deal_amount: fee }).catch((e) => { console.error("[Leads] pipeline", e.message); return null; });
        await excuteQuery("UPDATE linkedin_leads SET status = 'JOINED', sale_id = ?, pipeline_id = ?, fee = ?, moved_at = NOW(), follow_up = NULL WHERE id = ?", [ins.insertId, pipelineId, fee, l.id]);
        const [saved] = await excuteQuery(`${SELECT} WHERE id = ?`, [l.id]);
        return ok(reply, { lead: row(saved), sale_id: ins.insertId, pipeline_id: pipelineId }, `${l.name} is now in Sales and the Pipeline, with a $${fee} joining fee.`);
    } catch (e) {
        console.error("[Leads] move", e.message);
        return fail(reply, "Could not move this lead to Sales");
    }
};

/* ------------------------------------------------------------------ report (LinkedIn leads page) */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Requests sent per person per day, totals by status, and the leads themselves, for a date range.
 * Admin, HR and Managers see everyone; a sales person sees only their own.
 */
const GetLeadReport = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canUse(me)) return fail(reply, "LinkedIn leads are for the Sales team", 403);
        const d = body(req);
        const all = isManagement(me.type);
        const pad = (n) => String(n).padStart(2, "0");
        const fmt = (t) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
        const to = DATE_RE.test(d.to || "") ? d.to : fmt(new Date());
        const from = DATE_RE.test(d.from || "") ? d.from : fmt(new Date(Date.now() - 6 * 86400000));
        if (from > to) return fail(reply, "The start date is after the end date");
        const where = ["requested_at >= ?", "requested_at < DATE_ADD(?, INTERVAL 1 DAY)"];
        const params = [from, to];
        const owner = all ? parseInt(d.owner_id, 10) || null : me.id;
        if (owner) { where.push("owner_id = ?"); params.push(owner); }
        if (STATUSES[d.status]) { where.push("status = ?"); params.push(d.status); }
        const w = where.join(" AND ");

        const perDay = await excuteQuery(`SELECT owner_id, MAX(owner_name) owner_name, DATE_FORMAT(requested_at, '%Y-%m-%d') day, COUNT(*) n FROM linkedin_leads WHERE ${w} GROUP BY owner_id, day ORDER BY day DESC, n DESC`, params);
        const byStatus = await excuteQuery(`SELECT status, COUNT(*) n FROM linkedin_leads WHERE ${w} GROUP BY status`, params);
        const people = await excuteQuery(`SELECT owner_id, MAX(owner_name) owner_name, COUNT(*) sent, SUM(status IN ('ACCEPTED','REPLIED','INTERESTED','JOINED')) accepted,
            SUM(status = 'JOINED') joined, COALESCE(SUM(fee), 0) fees FROM linkedin_leads WHERE ${w} GROUP BY owner_id ORDER BY sent DESC`, params);
        const leads = await excuteQuery(`${SELECT} WHERE ${w} ORDER BY requested_at DESC LIMIT 500`, params);
        const owners = all ? await excuteQuery("SELECT DISTINCT owner_id, owner_name FROM linkedin_leads ORDER BY owner_name") : [];
        return ok(reply, {
            from, to, all, target: DAILY_TARGET, statuses: STATUSES,
            per_day: perDay || [], by_status: Object.fromEntries((byStatus || []).map((r) => [r.status, Number(r.n)])),
            people: (people || []).map((p) => ({ ...p, sent: Number(p.sent), accepted: Number(p.accepted || 0), joined: Number(p.joined || 0), fees: Number(p.fees || 0) })),
            leads: (leads || []).map(row), owners: owners || [],
        });
    } catch (e) {
        console.error("[Leads] report", e.message);
        return fail(reply, "Could not load the LinkedIn leads");
    }
};

module.exports = { ensureTables, profileUrl, DAILY_TARGET, STATUSES, GetLeadDay, DraftLeadNote, SaveLead, UpdateLead, MoveLeadToSales, GetLeadReport };
