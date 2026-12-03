const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { hasTeamAccess } = require("../../../Utils/Security");

/**
 * The candidate's Credential Form (what the recruiter asks on the call and fills in).
 * Every save is recorded in a history (what changed, old → new, who, when).
 * The candidate's LinkedIn password is a secret: it is stored encrypted (AES-256-GCM), never sent with the form,
 * and only shown on request ("Show"), and each time it is shown that is written in the history.
 */
const FIELDS = [
    ["name", "Name"], ["preferred_name", "Preferred name"], ["address", "Address"], ["dob", "Date of birth"],
    ["sex", "Sex"], ["race", "Race"], ["visa", "Visa status"], ["technology", "Technology (job title)"],
    ["experience", "Real time experience"], ["us_entry", "First time entered the United States"],
    ["masters_degree", "Master's degree"], ["masters_dates", "Master's start and end"], ["masters_university", "Master's university and ZIP"],
    ["bachelors_degree", "Bachelor's degree"], ["bachelors_dates", "Bachelor's start and end"], ["bachelors_university", "Bachelor's university and ZIP"],
    ["other_courses", "Other courses"], ["work_mode", "Remote / Hybrid / On-site / Relocate"], ["availability", "Daily availability for screening"],
    ["previous_salary", "Previous annual salary"], ["expected_hourly", "Expected salary (hourly)"], ["expected_annual", "Expected salary (annual)"],
    ["linkedin_email", "LinkedIn email"], ["career_advisor", "Career advisor"], ["other", "Other"],
];
const KEYS = FIELDS.map(([k]) => k);
const LABEL = Object.fromEntries(FIELDS);
const MAX = { address: 300, other_courses: 600, other: 1500, availability: 200 };

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max);

/* ------------------------------------------------------------------ encryption key for the password */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
let KEY = null;
/** CREDENTIALS_KEY (64 hex characters) in Api/.env, or a key made once and kept in the private folder. */
const key = () => {
    if (KEY) return KEY;
    const fromEnv = String(process.env.CREDENTIALS_KEY || "").trim();
    if (/^[a-f0-9]{64}$/i.test(fromEnv)) { KEY = Buffer.from(fromEnv, "hex"); return KEY; }
    const file = path.join(PRIVATE_ROOT, "credentials.key");
    if (fs.existsSync(file)) KEY = Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex");
    else {
        fs.mkdirSync(PRIVATE_ROOT, { recursive: true, mode: 0o700 });
        KEY = crypto.randomBytes(32);
        fs.writeFileSync(file, KEY.toString("hex"), { mode: 0o600 });
    }
    return KEY;
};
const encrypt = (text) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
    const enc = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
    return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${enc.toString("base64")}`;
};
const decrypt = (blob) => {
    const [v, iv, tag, enc] = String(blob || "").split(":");
    if (v !== "v1") return null;
    const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
};

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_credentials (
            pipeline_id INT NOT NULL PRIMARY KEY,
            data TEXT NOT NULL,
            linkedin_password_enc TEXT NULL,
            updated_by_name VARCHAR(255) NULL,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_credential_history (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            pipeline_id INT NOT NULL,
            action VARCHAR(20) NOT NULL,
            changes TEXT NULL,
            user_id INT NULL,
            user_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_cch_pipeline (pipeline_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** Recruiters assigned to the candidate, and Sales / Compliance / Resume and management (other recruiters cannot). */
const canAccess = async (user, pid) => {
    if (!pid || Number(user?.type) === 5) return false;
    if (hasTeamAccess(user, "SALES", "COMPLIANCE", "RESUME")) return true;
    return require("../Recruiter/Recruiter").isAssigned(Number(user.id), Number(pid));
};
const pipelineFor = async (d) => {
    let pid = parseInt(d.pipeline_id, 10) || null;
    if (!pid && parseInt(d.sale_id, 10)) pid = (await excuteQuery("SELECT id FROM pipeline_candidates WHERE sales_lead_id = ? LIMIT 1", [parseInt(d.sale_id, 10)]))?.[0]?.id || null;
    if (!pid && parseInt(d.candidate_user_id, 10)) pid = (await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ? LIMIT 1", [parseInt(d.candidate_user_id, 10)]).catch(() => []))?.[0]?.pipeline_id || null;
    return pid;
};
const parse = (t) => { try { return JSON.parse(t || "{}") || {}; } catch { return {}; } };
const filledCount = (data, hasPassword) => KEYS.filter((k) => String(data[k] || "").trim()).length + (hasPassword ? 1 : 0);

/** What is on the form; empty fields are filled from the candidate's record the first time. */
const GetCandidateCredentials = async (req, reply) => {
    try {
        await ensureTables();
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        const pid = await pipelineFor(body(req));
        if (!(await canAccess(req.userdata, pid))) return fail(reply, "You do not have access to this candidate's details.", 403);
        const [row] = await excuteQuery("SELECT * FROM candidate_credentials WHERE pipeline_id = ?", [pid]);
        let data = parse(row?.data);
        if (!row) {
            const [c] = await excuteQuery("SELECT name, visa, job_role, location FROM pipeline_candidates WHERE id = ?", [pid]);
            const advisor = (await excuteQuery(
                `SELECT COALESCE(NULLIF(u.name, ''), u.username) AS n FROM pipeline_assignees pa JOIN user u ON u.id = pa.user_id
                 WHERE pa.candidate_id = ? ORDER BY pa.assigned_on LIMIT 1`, [pid]).catch(() => []))?.[0]?.n || "";
            const titled = (n) => String(n || "").toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase());
            data = { name: titled(c?.name), visa: c?.visa || "", technology: c?.job_role || "", address: c?.location || "", career_advisor: advisor };
        }
        const history = await excuteQuery("SELECT action, changes, user_name, date_created FROM candidate_credential_history WHERE pipeline_id = ? ORDER BY id DESC LIMIT 100", [pid]);
        return ok(reply, {
            pipeline_id: pid, fields: FIELDS.map(([k, l]) => ({ key: k, label: l })), data, saved: !!row,
            has_password: !!row?.linkedin_password_enc, filled: filledCount(data, !!row?.linkedin_password_enc), total: KEYS.length + 1,
            updated_by: row?.updated_by_name || "", updated_at: row?.date_updated || null,
            history: history.map((h) => {
                let changes = [];
                try { changes = JSON.parse(h.changes || "[]"); } catch { changes = []; }
                return { action: h.action, changes: Array.isArray(changes) ? changes : [], by: h.user_name || "", at: h.date_created };
            }),
        });
    } catch (e) {
        console.error("[Credentials] get", e.message);
        return fail(reply, "Could not load the credential form");
    }
};

/** Save the form. Only changed fields are written in the history. A new password replaces the old one (encrypted). */
const SaveCandidateCredentials = async (req, reply) => {
    try {
        await ensureTables();
        const d = body(req);
        const pid = await pipelineFor(d);
        if (!(await canAccess(req.userdata, pid))) return fail(reply, "You do not have access to this candidate's details.", 403);
        const [row] = await excuteQuery("SELECT * FROM candidate_credentials WHERE pipeline_id = ?", [pid]);
        const before = parse(row?.data);
        const input = d.data && typeof d.data === "object" ? d.data : {};
        const next = {};
        for (const k of KEYS) next[k] = clean(input[k], MAX[k] || 150);
        const changes = KEYS.filter((k) => (before[k] || "") !== next[k]).map((k) => ({ field: LABEL[k], from: before[k] || "", to: next[k] }));
        const newPassword = typeof d.linkedin_password === "string" && d.linkedin_password.length ? d.linkedin_password.slice(0, 200) : null;
        if (newPassword) changes.push({ field: "LinkedIn password", from: "", to: "(changed, hidden)" });
        if (!changes.length && row) return ok(reply, { unchanged: true }, "Nothing changed");
        const me = req.userdata || {};
        const who = me.name || me.username || null;
        const enc = newPassword ? encrypt(newPassword) : (row?.linkedin_password_enc || null);
        await excuteQuery(
            `INSERT INTO candidate_credentials (pipeline_id, data, linkedin_password_enc, updated_by_name) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE data = VALUES(data), linkedin_password_enc = VALUES(linkedin_password_enc), updated_by_name = VALUES(updated_by_name)`,
            [pid, JSON.stringify(next), enc, who]);
        await excuteQuery("INSERT INTO candidate_credential_history (pipeline_id, action, changes, user_id, user_name) VALUES (?, ?, ?, ?, ?)",
            [pid, row ? "UPDATED" : "CREATED", JSON.stringify(changes), me.id || null, who]);
        await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, ?, ?)",
            [pid, `Credential form ${row ? "updated" : "filled in"} (${changes.length} field${changes.length === 1 ? "" : "s"})`, me.id || null, who || "System"]).catch(() => { });
        return ok(reply, { changed: changes.length }, `Saved (${changes.length} change${changes.length === 1 ? "" : "s"})`);
    } catch (e) {
        console.error("[Credentials] save", e.message);
        return fail(reply, "Could not save the credential form");
    }
};

/** Show the LinkedIn password (each time is written in the history). */
const RevealCredentialPassword = async (req, reply) => {
    try {
        await ensureTables();
        const pid = await pipelineFor(body(req));
        if (!(await canAccess(req.userdata, pid))) return fail(reply, "You do not have access to this candidate's details.", 403);
        const [row] = await excuteQuery("SELECT linkedin_password_enc FROM candidate_credentials WHERE pipeline_id = ?", [pid]);
        if (!row?.linkedin_password_enc) return fail(reply, "No password saved");
        let password;
        try { password = decrypt(row.linkedin_password_enc); } catch { return fail(reply, "The saved password cannot be read (the encryption key changed)."); }
        const me = req.userdata || {};
        await excuteQuery("INSERT INTO candidate_credential_history (pipeline_id, action, changes, user_id, user_name) VALUES (?, 'VIEWED_PASSWORD', NULL, ?, ?)",
            [pid, me.id || null, me.name || me.username || null]);
        return reply.header("Cache-Control", "no-store").send({ error: "False", status: 1, message: "OK", data: { password } });
    } catch (e) {
        console.error("[Credentials] reveal", e.message);
        return fail(reply, "Could not show the password");
    }
};

/** How full each candidate's form is (for lists): Map(pipeline_id → { filled, total }). */
const completeness = async (pids) => {
    if (!pids.length) return new Map();
    await ensureTables();
    const rows = await excuteQuery("SELECT pipeline_id, data, linkedin_password_enc FROM candidate_credentials WHERE pipeline_id IN (?)", [pids]);
    return new Map(rows.map((r) => [Number(r.pipeline_id), { filled: filledCount(parse(r.data), !!r.linkedin_password_enc), total: KEYS.length + 1 }]));
};

module.exports = { ensureTables, completeness, GetCandidateCredentials, SaveCandidateCredentials, RevealCredentialPassword };
