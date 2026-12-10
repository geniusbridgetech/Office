const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { notify } = require("../../../Utils/Notify");
const { userTeam, hasTeamAccess, hashPassword, verifyPassword } = require("../../../Utils/Security");

/**
 * Staff background checks.
 *   HR, a Manager or an Admin sends a staff profile (Recruiter, Sales, Manager, any department) to the BGC department.
 *   BGC takes it, marks each check, and passes or fails it. The result goes back to the sender and to HR,
 *   and the profile shows "BGC passed".
 *
 *   HR can add the person's old companies (name, contact person, phone, email), often two or three of them.
 *   BGC calls or mails each one and writes down what the company said.
 *
 *   staff_bgc   one row per request. A person has at most one open request (PENDING or IN_PROGRESS).
 */
const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS staff_bgc (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
            checks TEXT NULL,
            note TEXT NULL,
            bgc_note TEXT NULL,
            requested_by INT NULL,
            requested_name VARCHAR(120) NULL,
            taken_by INT NULL,
            taken_name VARCHAR(120) NULL,
            decided_name VARCHAR(120) NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            decided_at DATETIME NULL,
            KEY idx_user (user_id), KEY idx_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // old companies of the person, as JSON (added later, so older tables get the column here)
    const [col] = await excuteQuery("SELECT 1 AS ok FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'staff_bgc' AND COLUMN_NAME = 'companies'");
    if (!col) await excuteQuery("ALTER TABLE staff_bgc ADD COLUMN companies TEXT NULL AFTER checks");
    // A BGC user sees the Candidates option (placed candidates) only when an Admin turned it on for that person
    const cand = await excuteQuery("SHOW COLUMNS FROM user LIKE 'bgc_candidates'");
    if (!cand?.length) await excuteQuery("ALTER TABLE user ADD COLUMN bgc_candidates TINYINT(1) NOT NULL DEFAULT 0").catch(() => { });
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS bgc_settings (
            setting_key VARCHAR(64) PRIMARY KEY,
            setting_value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
});

/**
 * May this person use the Candidates option of Background checks?
 * Management and Compliance: always. A BGC user: only when an Admin allowed it. Everyone else: no.
 */
const canSeeCandidates = async (user) => {
    if (hasTeamAccess(user, "COMPLIANCE")) return true;
    if (Number(user?.type) !== 4 || userTeam(user) !== "BGC") return false;
    await ensure();
    const [u] = await excuteQuery("SELECT bgc_candidates FROM user WHERE id = ? LIMIT 1", [user.id]);
    return Number(u?.bgc_candidates) === 1;
};

const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const bad = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const body = (req) => req.body?.data || req.body || {};
const clean = (v, n) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, n);
const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const ISO = (col) => `DATE_FORMAT(${col}, '%Y-%m-%dT%H:%i:%s')`;

const CHECKS = [
    { key: "identity", label: "Identity (ID proof)" }, { key: "address", label: "Address" }, { key: "education", label: "Education" },
    { key: "employment", label: "Past employment" }, { key: "criminal", label: "Criminal record" }, { key: "reference", label: "References" },
];
const MARKS = ["PENDING", "CLEARED", "FAILED", "NOT_NEEDED"];
const cleanChecks = (c) => Object.fromEntries(CHECKS.map((k) => [k.key, MARKS.includes(String(c?.[k.key] || "").toUpperCase()) ? String(c[k.key]).toUpperCase() : "PENDING"]));

/* Old companies. HR fills name, contact, phone and email; BGC fills result and answer. */
const MAX_COMPANIES = 8;
const RESULTS = ["PENDING", "VERIFIED", "NOT_VERIFIED", "NO_ANSWER"];
const cleanCompanies = (list) => (Array.isArray(list) ? list : []).map((c) => ({
    name: clean(c?.name, 150), contact: clean(c?.contact, 120), phone: clean(c?.phone, 40).replace(/[^0-9+()\-\s.,/]/g, ""), email: clean(c?.email, 150),
    result: RESULTS.includes(String(c?.result || "").toUpperCase()) ? String(c.result).toUpperCase() : "PENDING", answer: clean(c?.answer, 2000),
})).filter((c) => c.name || c.phone || c.email).slice(0, MAX_COMPANIES);
/** BGC may change only the result and the answer of each company; what HR wrote stays. */
const mergeCompanies = (saved, sent) => saved.map((c, i) => {
    const n = Array.isArray(sent) ? sent[i] : null;
    if (!n) return c;
    return { ...c, result: RESULTS.includes(String(n.result || "").toUpperCase()) ? String(n.result).toUpperCase() : c.result, answer: n.answer !== undefined ? clean(n.answer, 2000) : c.answer };
});

const canSend = (u) => [1, 2, 3].includes(Number(u?.type));
const canDecide = (u) => Number(u?.type) === 1 || (Number(u?.type) === 4 && userTeam(u) === "BGC");
const roleOf = (u) => {
    const t = Number(u.type);
    if (t === 1) return "Admin";
    if (t === 2) return "HR";
    if (t === 3) return "Manager";
    const team = String(u.team || "").toUpperCase();
    return { SALES: "Sales", IT: "IT", SUPPORT: "Support", SOCIAL: "Social Media", BGC: "BGC", COMPLIANCE: "Compliance", RESUME: "Resume", MARKETING: "Marketing" }[team] || "Recruiter";
};
const bgcTeam = async () => ((await excuteQuery("SELECT id FROM user WHERE status = 1 AND type = 4 AND UPPER(COALESCE(team, '')) = 'BGC'")) || []).map((r) => r.id);
const hrPeople = async () => ((await excuteQuery("SELECT id FROM user WHERE status = 1 AND type = 2")) || []).map((r) => r.id);

const COLS = `b.id, b.user_id, b.status, b.checks, b.companies, b.note, b.bgc_note, b.requested_by, b.requested_name, b.taken_by, b.taken_name, b.decided_name,
    ${ISO("b.created_at")} AS created_at, ${ISO("b.decided_at")} AS decided_at,
    u.name, u.username, u.email, u.mobile, u.type, u.team, ${ISO("u.date_created")} AS joined_at`;
const view = (r) => ({
    id: r.id, user_id: r.user_id, status: r.status, checks: cleanChecks(parse(r.checks, {})), companies: cleanCompanies(parse(r.companies, [])), note: r.note || "", bgc_note: r.bgc_note || "",
    requested_by: r.requested_by, requested_name: r.requested_name || "", taken_by: r.taken_by, taken_name: r.taken_name || "", decided_name: r.decided_name || "",
    created_at: r.created_at, decided_at: r.decided_at,
    person: { name: r.name || r.username || "Removed user", username: r.username || "", email: r.email || "", mobile: r.mobile || "", role: roleOf(r), joined_at: r.joined_at },
});

/** POST /getStaffBgc → what I may do, the requests, and (for senders) every staff member with their latest result. */
const GetStaffBgc = async (req, reply) => {
    try {
        await ensure();
        const me = req.userdata || {};
        const send = canSend(me), decide = canDecide(me);
        const data = { can_send: send, can_decide: decide, checks: CHECKS, requests: [], people: [], mine: null,
            can_candidates: await canSeeCandidates(me), bgc_users: [] };
        // Admin: every BGC user, with the Candidates switch
        if (Number(me.type) === 1) {
            const team = await excuteQuery("SELECT id, name, username, COALESCE(bgc_candidates, 0) AS bgc_candidates FROM user WHERE status = 1 AND type = 4 AND UPPER(COALESCE(team, '')) = 'BGC' ORDER BY name");
            data.bgc_users = (team || []).map((u) => ({ id: u.id, name: u.name || u.username, on: Number(u.bgc_candidates) === 1 }));
        }
        const [mine] = await excuteQuery(`SELECT status, ${ISO("decided_at")} AS decided_at FROM staff_bgc WHERE user_id = ? ORDER BY id DESC LIMIT 1`, [me.id]);
        if (mine) data.mine = { status: mine.status, decided_at: mine.decided_at };
        if (!send && !decide) return ok(reply, data);
        const rows = await excuteQuery(`SELECT ${COLS} FROM staff_bgc b LEFT JOIN user u ON u.id = b.user_id ORDER BY (b.status IN ('PENDING', 'IN_PROGRESS')) DESC, b.id DESC LIMIT 500`);
        data.requests = (rows || []).map(view);
        if (send) {
            const staff = await excuteQuery("SELECT id, name, username, type, team FROM user WHERE status = 1 AND type IN (2, 3, 4) ORDER BY name");
            const last = new Map();
            for (const r of data.requests) if (!last.has(r.user_id)) last.set(r.user_id, r);
            data.people = (staff || []).map((u) => ({ id: u.id, name: u.name || u.username, username: u.username, role: roleOf(u), status: last.get(u.id)?.status || "NONE", request_id: last.get(u.id)?.id || 0 }));
        }
        return ok(reply, data);
    } catch (e) {
        console.error("GetStaffBgc:", e.message);
        return bad(reply, "Could not load the background checks");
    }
};

/** POST /sendStaffBgc { user_id, note, companies } — HR, Manager or Admin sends a staff profile to BGC. */
const SendStaffBgc = async (req, reply) => {
    try {
        await ensure();
        const me = req.userdata || {};
        if (!canSend(me)) return bad(reply, "Only HR, a Manager or an Admin can send a profile to BGC.", 403);
        const d = body(req);
        const [u] = await excuteQuery("SELECT id, name, username, type, team FROM user WHERE id = ? AND status = 1 AND type IN (2, 3, 4)", [parseInt(d.user_id, 10) || 0]);
        if (!u) return bad(reply, "This person was not found.");
        const [open] = await excuteQuery("SELECT id FROM staff_bgc WHERE user_id = ? AND status IN ('PENDING', 'IN_PROGRESS') LIMIT 1", [u.id]);
        if (open) return bad(reply, "This profile is already with BGC.");
        const by = me.name || me.username || "Someone";
        // HR sends only the contact details; the result and the answer are for BGC
        const companies = cleanCompanies(d.companies).map((c) => ({ ...c, result: "PENDING", answer: "" }));
        const r = await excuteQuery("INSERT INTO staff_bgc (user_id, status, checks, companies, note, requested_by, requested_name) VALUES (?, 'PENDING', ?, ?, ?, ?, ?)",
            [u.id, JSON.stringify(cleanChecks({})), companies.length ? JSON.stringify(companies) : null, clean(d.note, 2000) || null, me.id, clean(by, 120)]);
        const who = u.name || u.username;
        await notify((await bgcTeam()).filter((id) => Number(id) !== Number(me.id)),
            { title: `New profile for background check: ${who}`, message: `${by} sent ${who} (${roleOf(u)}) for a background check.${companies.length ? ` ${companies.length} old ${companies.length === 1 ? "company" : "companies"} to call.` : ""}`, link: "/BGC", kind: "bgc", type: "info", sender: by });
        if (global.io) global.io.emit("staff_bgc_changed", { id: r.insertId });
        return ok(reply, { id: r.insertId }, `${who} was sent to BGC.`);
    } catch (e) {
        console.error("SendStaffBgc:", e.message);
        return bad(reply, "Could not send the profile to BGC");
    }
};

/**
 * POST /updateStaffBgc { id, action, checks, companies, note }
 *   BGC (or Admin):  take · save · pass · fail
 *   the sender, HR or Admin:  cancel (only while it is still waiting)
 */
const UpdateStaffBgc = async (req, reply) => {
    try {
        await ensure();
        const me = req.userdata || {};
        const d = body(req);
        const action = String(d.action || "");
        const [row] = await excuteQuery(`SELECT ${COLS} FROM staff_bgc b LEFT JOIN user u ON u.id = b.user_id WHERE b.id = ?`, [parseInt(d.id, 10) || 0]);
        if (!row) return bad(reply, "This request was not found.");
        const open = ["PENDING", "IN_PROGRESS"].includes(row.status);
        const by = clean(me.name || me.username || "Someone", 120);
        const who = row.name || row.username || "The person";

        if (action === "cancel") {
            if (!canSend(me)) return bad(reply, "You cannot take this request back.", 403);
            if (row.status !== "PENDING") return bad(reply, "BGC already started this check.");
            await excuteQuery("DELETE FROM staff_bgc WHERE id = ?", [row.id]);
            if (global.io) global.io.emit("staff_bgc_changed", { id: row.id });
            return ok(reply, null, "The request was taken back.");
        }
        if (!canDecide(me)) return bad(reply, "Only the BGC department can do this.", 403);
        if (!open) return bad(reply, "This check is already finished.");
        const checks = d.checks ? cleanChecks(d.checks) : cleanChecks(parse(row.checks, {}));
        const note = d.note !== undefined ? clean(d.note, 4000) : (row.bgc_note || "");
        const companies = mergeCompanies(cleanCompanies(parse(row.companies, [])), d.companies);
        const companiesJson = companies.length ? JSON.stringify(companies) : null;

        if (action === "take" || action === "save") {
            await excuteQuery("UPDATE staff_bgc SET status = 'IN_PROGRESS', checks = ?, companies = ?, bgc_note = ?, taken_by = COALESCE(taken_by, ?), taken_name = COALESCE(taken_name, ?) WHERE id = ?",
                [JSON.stringify(checks), companiesJson, note || null, me.id, by, row.id]);
            if (action === "take" && row.requested_by && Number(row.requested_by) !== Number(me.id)) {
                await notify(row.requested_by, { title: `BGC started the check for ${who}`, message: `${by} is working on it.`, link: "/BGC", kind: "bgc", type: "info", sender: by });
            }
        } else if (action === "pass" || action === "fail") {
            const pass = action === "pass";
            if (pass && Object.values(checks).some((v) => v === "FAILED")) return bad(reply, "A check is marked as failed. Change it, or fail the profile.");
            if (pass && Object.values(checks).some((v) => v === "PENDING")) return bad(reply, "Mark every check as cleared or not needed first.");
            if (!pass && note.length < 5) return bad(reply, "Write why it failed, so HR knows.");
            await excuteQuery("UPDATE staff_bgc SET status = ?, checks = ?, companies = ?, bgc_note = ?, taken_by = COALESCE(taken_by, ?), taken_name = COALESCE(taken_name, ?), decided_name = ?, decided_at = NOW() WHERE id = ?",
                [pass ? "PASSED" : "FAILED", JSON.stringify(checks), companiesJson, note || null, me.id, by, by, row.id]);
            // back to the sender and to HR
            const to = [...new Set([row.requested_by, ...(await hrPeople())].filter((id) => id && Number(id) !== Number(me.id)))];
            await notify(to, {
                title: pass ? `BGC passed: ${who}` : `BGC failed: ${who}`,
                message: pass ? `${by} cleared the background check.` : `${by} did not clear the background check. ${note}`.slice(0, 300),
                link: "/BGC", kind: "bgc", type: pass ? "success" : "error", sender: by,
            });
            if (pass && Number(row.user_id) !== Number(me.id)) {
                await notify(row.user_id, { title: "Your background check is passed", message: "The BGC department cleared your profile.", link: "/Dashboard", kind: "bgc", type: "success", sender: by });
            }
        } else return bad(reply, "This action is not known.");

        if (global.io) global.io.emit("staff_bgc_changed", { id: row.id });
        const [fresh] = await excuteQuery(`SELECT ${COLS} FROM staff_bgc b LEFT JOIN user u ON u.id = b.user_id WHERE b.id = ?`, [row.id]);
        return ok(reply, view(fresh), action === "pass" ? `${who} passed the background check.` : action === "fail" ? `${who} did not pass.` : action === "take" ? "You took this check." : "Saved.");
    } catch (e) {
        console.error("UpdateStaffBgc:", e.message);
        return bad(reply, "Could not save the background check");
    }
};

/** POST /setBgcCandidates { user_id, on } — Admin only: show or hide the Candidates option for one BGC user. */
const SetBgcCandidates = async (req, reply) => {
    try {
        if (Number(req.userdata?.type) !== 1) return bad(reply, "Only an Admin can change this.", 403);
        await ensure();
        const d = body(req);
        const [u] = await excuteQuery("SELECT id, name, username, type, team FROM user WHERE id = ? LIMIT 1", [parseInt(d.user_id, 10) || 0]);
        if (!u || Number(u.type) !== 4 || userTeam(u) !== "BGC") return bad(reply, "Only a BGC user has this switch.");
        const on = d.on === true || d.on === 1 || d.on === "1";
        await excuteQuery("UPDATE user SET bgc_candidates = ? WHERE id = ?", [on ? 1 : 0, u.id]);
        // that person's open Background checks page shows or hides Candidates straight away
        try { if (global.io) global.io.to(`user_id_${u.id}`).emit("staff_bgc_changed", { access: true }); } catch { /* live update is best-effort */ }
        const who = u.name || u.username;
        return ok(reply, { user_id: u.id, on }, on ? `${who} can now see Candidates.` : `${who} can no longer see Candidates.`);
    } catch (e) {
        console.error("SetBgcCandidates:", e.message);
        return bad(reply, "Could not save");
    }
};

/** POST /getBgcLockStatus — returns whether a BGC Candidates unlock password has been configured. */
const GetBgcLockStatus = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!(await canSeeCandidates(me))) return bad(reply, "You do not have permission.", 403);
        await ensure();
        const [row] = await excuteQuery("SELECT setting_value FROM bgc_settings WHERE setting_key = 'candidates_password' LIMIT 1");
        return ok(reply, { has_password: Boolean(row?.setting_value), is_admin: Number(me.type) === 1 });
    } catch (e) {
        console.error("GetBgcLockStatus:", e.message);
        return bad(reply, "Could not check BGC lock status");
    }
};

/** POST /setBgcPassword { password } — Admin only: set or update the Candidates BGC unlock password. */
const SetBgcPassword = async (req, reply) => {
    try {
        if (Number(req.userdata?.type) !== 1) return bad(reply, "Only an Admin can set the BGC password.", 403);
        await ensure();
        const password = String(body(req).password || "").trim();
        if (password.length < 4) return bad(reply, "Password must be at least 4 characters.");
        const hashed = await hashPassword(password);
        await excuteQuery(
            `INSERT INTO bgc_settings (setting_key, setting_value) VALUES ('candidates_password', ?)
             ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
            [hashed]
        );
        return ok(reply, { has_password: true }, "BGC unlock password saved.");
    } catch (e) {
        console.error("SetBgcPassword:", e.message);
        return bad(reply, "Could not save BGC password");
    }
};

/** POST /unlockBgcCandidates { password } — verifies the Candidates BGC unlock password. */
const UnlockBgcCandidates = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!(await canSeeCandidates(me))) return bad(reply, "You do not have permission.", 403);
        await ensure();
        const password = String(body(req).password || "");
        const [row] = await excuteQuery("SELECT setting_value FROM bgc_settings WHERE setting_key = 'candidates_password' LIMIT 1");
        if (!row?.setting_value) return bad(reply, "Admin has not set a BGC password yet.");
        const { ok: valid } = await verifyPassword(password, row.setting_value);
        if (!valid) return bad(reply, "Incorrect BGC password.");
        return ok(reply, { unlocked: true }, "Unlocked.");
    } catch (e) {
        console.error("UnlockBgcCandidates:", e.message);
        return bad(reply, "Could not verify BGC password");
    }
};

module.exports = { GetStaffBgc, SendStaffBgc, UpdateStaffBgc, SetBgcCandidates, GetBgcLockStatus, SetBgcPassword, UnlockBgcCandidates, canSeeCandidates };
