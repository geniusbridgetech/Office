const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ROLES, isManagement, userTeam } = require("../../../Utils/Security");
const Pipeline = require("../Pipeline/Pipeline");

/**
 * Daily candidate update (what the team used to post in a WhatsApp group):
 *
 *     Sahil:   Lexi – 1 Interview
 *     Priti:   Kelechi – 1 Call
 *     Prospect – Daniel, Noah, Lexi
 *     Daniel got a rejection from Blackrock
 *
 * Each line is one row: who did the work, which candidate, what kind (interview, call, screening…), how many, and a note.
 * A team lead can enter lines for the people in their team. The candidate is picked from the Pipeline when they are
 * there, or typed as a name when they are not.
 *
 *   candidate_updates   one row per line
 *
 * Each department sees only its own lines: Sales does not see Marketing's and Marketing does not see Sales'.
 * Admin and HR see every line. A Manager who belongs to a department sees that department; a Manager with no
 * department set sees everything.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const pad = (n) => String(n).padStart(2, "0");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(String(s || "")) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const serverToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const backDays = (today, n) => Array.from({ length: n + 1 }, (_, i) => new Date(new Date(`${today}T00:00:00Z`).getTime() - i * 86400000).toISOString().slice(0, 10));

// `counted` kinds have a number ("2 screening"); the others are a fact about the candidate
const KINDS = [
    { key: "INTERVIEW", label: "Interview", plural: "Interviews", counted: true },
    { key: "SCREENING", label: "Screening", plural: "Screenings", counted: true },
    { key: "CALL", label: "Call", plural: "Calls", counted: true },
    { key: "SUBMISSION", label: "Submission", plural: "Submissions", counted: true },
    { key: "APPLICATION", label: "Job application", plural: "Job applications", counted: true },
    { key: "FOLLOWUP", label: "Follow-up", plural: "Follow-ups", counted: true },
    { key: "OFFER", label: "Offer", plural: "Offers", counted: false },
    { key: "REJECTION", label: "Rejection", plural: "Rejections", counted: false },
    { key: "PROSPECT", label: "Prospect", plural: "Prospects", counted: false },
    { key: "NOTE", label: "Note", plural: "Notes", counted: false },
];
const KIND = Object.fromEntries(KINDS.map((k) => [k.key, k]));
const EVENT_LABEL = { CREATED: "Added to the pipeline", MOVED: "Moved to the next step", DROPPED: "Dropped", RECRUITER_ASSIGNED: "Recruiter assigned", ASSIGNED: "Assignment changed", SUBMISSION: "Submission added", BGC_UPDATED: "Background check updated", UPDATED: "Profile updated", PAYMENT: "Payment recorded", PAYMENT_DELETED: "Payment removed" };
const MONEY_EVENTS = ["PAYMENT", "PAYMENT_DELETED"];
const ACTIVE_STAGES = ["SALES", "COMPLIANCE", "RESUME", "MARKETING", "PLACED"];

/** Sees every department's lines. */
const seesAll = (u) => [ROLES.ADMIN, ROLES.SUPER].includes(Number(u?.type)) || (Number(u?.type) === ROLES.MANAGER && !userTeam(u));

const ensureTables = once(async () => {
    await Pipeline.ensurePipelineTables();
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_updates (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            update_date DATE NOT NULL,
            for_user_id INT NOT NULL,
            for_user_name VARCHAR(100) NULL,
            candidate_id INT NULL,
            candidate_name VARCHAR(200) NOT NULL,
            kind VARCHAR(20) NOT NULL,
            qty INT NOT NULL DEFAULT 1,
            note TEXT NULL,
            team VARCHAR(20) NULL,
            user_id INT NOT NULL,
            user_name VARCHAR(100) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_cu_date (update_date), INDEX idx_cu_candidate (candidate_id), INDEX idx_cu_for (for_user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const UPD = `SELECT u.id, DATE_FORMAT(u.update_date, '%Y-%m-%d') AS update_date, u.for_user_id, u.for_user_name, u.candidate_id, u.candidate_name,
                    u.kind, u.qty, u.note, u.team, u.user_id, u.user_name, u.date_created FROM candidate_updates u`;
const canDelete = (me, r) => isManagement(me.type) || ((Number(r.user_id) === Number(me.id) || Number(r.for_user_id) === Number(me.id)) && r.update_date >= backDays(serverToday(), 2)[2]);
const updRow = (r, me) => ({
    id: r.id, date: r.update_date, for_user_id: r.for_user_id, for_user_name: r.for_user_name || "", candidate_id: r.candidate_id, candidate_name: r.candidate_name,
    kind: r.kind, kind_label: KIND[r.kind]?.label || "Update", qty: r.qty, note: r.note || "", team: r.team || "",
    posted_by: Number(r.user_id) !== Number(r.for_user_id) ? (r.user_name || "") : "", time: r.date_created, can_delete: canDelete(me, r),
});
/** Which lines a person may read: Admin and HR all; everyone else their own department's and their own. */
const scope = (me) => {
    if (seesAll(me)) return { sql: "1 = 1", params: [] };
    const team = userTeam(me);
    return team ? { sql: "(u.team = ? OR u.user_id = ? OR u.for_user_id = ?)", params: [team, me.id, me.id] } : { sql: "(u.user_id = ? OR u.for_user_id = ?)", params: [me.id, me.id] };
};
/** People a person may enter lines for: management anyone on staff; staff their own team (a lead posts for the team). */
const colleagues = async (me) => {
    const rows = await excuteQuery("SELECT id, name, username, team FROM user WHERE status = 1 AND type IN (3, 4) ORDER BY name");
    const team = userTeam(me);
    const list = (rows || []).filter((u) => seesAll(me) || Number(u.id) === Number(me.id) || (team && String(u.team || "").toUpperCase() === team));
    const out = list.map((u) => ({ id: u.id, name: u.name || u.username }));
    if (!out.some((u) => Number(u.id) === Number(me.id))) out.unshift({ id: me.id, name: me.name || me.username });
    return out;
};

/** Pipeline candidates to pick from (the ones this person may see). */
const SearchProgressCandidates = async (req, reply) => {
    try {
        await ensureTables();
        const v = Pipeline.visibilitySql(req.userdata);
        const q = String(body(req).q || "").trim().slice(0, 100);
        const params = [...v.params];
        let where = `${v.sql} AND c.stage <> 'DROPPED'`;
        if (q) { where += " AND (c.name LIKE ? OR c.job_role LIKE ?)"; params.push(`%${q}%`, `%${q}%`); }
        const rows = await excuteQuery(`SELECT c.id, c.name, c.job_role, c.stage FROM pipeline_candidates c WHERE ${where} ORDER BY c.name LIMIT 300`, params);
        return ok(reply, { candidates: rows || [] });
    } catch (e) {
        console.error("[Progress] search", e.message);
        return fail(reply, "Could not load candidates");
    }
};

/**
 * Save the day's lines in one go.
 * rows: [{ for_user_id, candidate_id | candidate_name, kind, qty, note }]
 */
const SaveCandidateUpdates = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const d = body(req);
        const today = serverToday();
        const date = validDate(d.date) ? d.date : today;
        if (!backDays(today, 2).includes(date)) return fail(reply, "You can add updates for today or the two days before");
        const rows = Array.isArray(d.rows) ? d.rows : [];
        if (!rows.length) return fail(reply, "Add at least one line");
        if (rows.length > 80) return fail(reply, "That is too many lines at once (80 at most)");
        const people = await colleagues(me);
        const clean = [];
        for (const [i, r] of rows.entries()) {
            const n = i + 1;
            const kind = String(r?.kind || "").toUpperCase();
            if (!KIND[kind]) return fail(reply, `Line ${n}: choose the type (Interview, Call, Screening…)`);
            const who = people.find((p) => Number(p.id) === Number(r.for_user_id || me.id));
            if (!who) return fail(reply, `Line ${n}: you can add updates for yourself and the people in your team`);
            let candidateId = null; let name = String(r.candidate_name || "").trim().slice(0, 200);
            if (r.candidate_id) {
                const c = await Pipeline.loadCandidate(r.candidate_id);
                if (!c || !Pipeline.canView(me, c)) return fail(reply, `Line ${n}: candidate not found`);
                candidateId = c.id; name = c.name;
            }
            const note = String(r.note || "").trim().slice(0, 2000);
            if (!name && kind !== "NOTE") return fail(reply, `Line ${n}: type the candidate's name`);
            if (kind === "NOTE" && !note) return fail(reply, `Line ${n}: write the note`);
            const qty = KIND[kind].counted ? Math.round(Number(r.qty) || 1) : 1;
            if (qty < 1 || qty > 500) return fail(reply, `Line ${n}: the number must be between 1 and 500`);
            clean.push([date, who.id, who.name, candidateId, name || "", kind, qty, note || null, userTeam(me) || null, me.id, me.name || me.username]);
        }
        for (const c of clean) {
            await excuteQuery("INSERT INTO candidate_updates (update_date, for_user_id, for_user_name, candidate_id, candidate_name, kind, qty, note, team, user_id, user_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", c);
        }
        return ok(reply, { saved: clean.length }, clean.length === 1 ? "Update saved" : `${clean.length} updates saved`);
    } catch (e) {
        console.error("[Progress] save", e.message);
        return fail(reply, "Could not save the updates");
    }
};

const DeleteCandidateUpdate = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const s = scope(me);
        const [u] = await excuteQuery(`${UPD} WHERE u.id = ? AND ${s.sql}`, [parseInt(body(req).id, 10), ...s.params]);
        if (!u) return fail(reply, "Update not found");
        if (!canDelete(me, u)) return fail(reply, "You can remove your own line for a few days; after that ask a manager", 403);
        await excuteQuery("DELETE FROM candidate_updates WHERE id = ?", [u.id]);
        return ok(reply, { id: u.id }, "Removed");
    } catch (e) {
        return fail(reply, "Could not remove it");
    }
};

/** Every line logged on one Pipeline candidate, newest first (for the candidate's own page). */
const GetCandidateUpdates = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const c = await Pipeline.loadCandidate(body(req).candidate_id);
        if (!c || !Pipeline.canView(me, c)) return fail(reply, "Candidate not found");
        const rows = await excuteQuery(`${UPD} WHERE u.candidate_id = ? ORDER BY u.update_date DESC, u.id DESC LIMIT 300`, [c.id]);
        return ok(reply, { updates: (rows || []).map((r) => updRow(r, me)), kinds: KINDS });
    } catch (e) {
        return fail(reply, "Could not load the updates");
    }
};

/**
 * One day, the way the group message read:
 *   people[]   each person with their candidates ("Lexi – 1 Interview"), their prospects and their notes
 *   totals     interviews, calls, screenings… for the day
 *   quiet      (management) active Pipeline candidates with nothing that day
 *   pipeline   what the Pipeline recorded by itself that day (moved a step, recruiter assigned…)
 */
const GetCandidateProgress = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const mgmt = seesAll(me);
        const d = body(req);
        const today = serverToday();
        const date = validDate(d.date) ? d.date : today;
        const forUser = parseInt(d.for_user_id, 10) || null;
        const s = scope(me);

        const rows = (await excuteQuery(`${UPD} WHERE u.update_date = ? AND ${s.sql}${forUser ? " AND u.for_user_id = ?" : ""} ORDER BY u.for_user_name, u.id`, [date, ...s.params, ...(forUser ? [forUser] : [])]))
            .map((r) => updRow(r, me));

        const byPerson = new Map();
        for (const r of rows) {
            if (!byPerson.has(r.for_user_id)) byPerson.set(r.for_user_id, { user_id: r.for_user_id, name: r.for_user_name, candidates: [], prospects: [], notes: [] });
            const p = byPerson.get(r.for_user_id);
            if (r.kind === "PROSPECT") p.prospects.push(r);
            else if (r.kind === "NOTE" && !r.candidate_name) p.notes.push(r);
            else {
                const key = r.candidate_id ? `id${r.candidate_id}` : `n${r.candidate_name.toLowerCase()}`;
                let c = p.candidates.find((x) => x.key === key);
                if (!c) { c = { key, candidate_id: r.candidate_id, name: r.candidate_name, items: [] }; p.candidates.push(c); }
                c.items.push(r);
            }
        }
        const totals = KINDS.filter((k) => k.key !== "NOTE").map((k) => ({ key: k.key, label: k.label, plural: k.plural, total: rows.filter((r) => r.kind === k.key).reduce((n, r) => n + (Number(r.qty) || 1), 0) }));

        // Pipeline's own record of the day, and (management) active candidates nobody touched
        const v = Pipeline.visibilitySql(me);
        const cands = await excuteQuery(`SELECT c.id, c.name, c.job_role, c.stage, r.name AS recruiter_name FROM pipeline_candidates c LEFT JOIN user r ON r.id = c.recruiter_id WHERE ${v.sql}`, v.params);
        const cById = new Map((cands || []).map((c) => [Number(c.id), c]));
        const events = (await excuteQuery("SELECT e.id, e.candidate_id, e.event, e.from_stage, e.to_stage, e.note, e.user_name, e.date_created FROM pipeline_events e WHERE DATE(e.date_created) = ? ORDER BY e.id", [date]).catch(() => []))
            .filter((e) => cById.has(Number(e.candidate_id)) && (mgmt || !MONEY_EVENTS.includes(e.event)))
            .map((e) => ({ id: e.id, candidate_id: e.candidate_id, candidate_name: cById.get(Number(e.candidate_id)).name, label: EVENT_LABEL[e.event] || "Pipeline change",
                note: e.event === "MOVED" && e.from_stage && e.to_stage ? `${e.from_stage} → ${e.to_stage}` : (e.note || ""), user_name: e.user_name || "", time: e.date_created }));
        let quiet = [];
        if (mgmt && !forUser) {
            const touched = new Set([...rows.filter((r) => r.candidate_id).map((r) => Number(r.candidate_id)), ...events.map((e) => Number(e.candidate_id))]);
            const ids = (cands || []).filter((c) => ACTIVE_STAGES.includes(c.stage) && !touched.has(Number(c.id))).map((c) => c.id);
            let last = new Map();
            if (ids.length) {
                const marks = ids.map(() => "?").join(",");
                const lr = await excuteQuery(
                    `SELECT candidate_id, DATE_FORMAT(MAX(d), '%Y-%m-%d') AS d FROM (
                        SELECT candidate_id, update_date AS d FROM candidate_updates WHERE candidate_id IN (${marks})
                        UNION ALL SELECT candidate_id, DATE(date_created) AS d FROM pipeline_events WHERE candidate_id IN (${marks})
                     ) x GROUP BY candidate_id`, [...ids, ...ids]).catch(() => []);
                last = new Map((lr || []).map((r) => [Number(r.candidate_id), r.d]));
            }
            quiet = ids.map((id) => { const c = cById.get(Number(id)); return { id: c.id, name: c.name, job_role: c.job_role || "", stage: c.stage, recruiter_name: c.recruiter_name || "", last_update: last.get(Number(id)) || "" }; })
                .sort((a, b) => (a.last_update || "0").localeCompare(b.last_update || "0"));
        }

        return ok(reply, {
            date, today, open_days: backDays(today, 2), kinds: KINDS, can_see_all: mgmt, me: { id: me.id, name: me.name || me.username },
            people: [...byPerson.values()], totals, lines: rows.length, colleagues: await colleagues(me), pipeline: events, quiet,
        });
    } catch (e) {
        console.error("[Progress] day", e.message);
        return fail(reply, "Could not load the daily update");
    }
};

module.exports = { ensureTables, KINDS, SearchProgressCandidates, SaveCandidateUpdates, DeleteCandidateUpdate, GetCandidateUpdates, GetCandidateProgress };
