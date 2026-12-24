/**
 * Candidate pipeline — one record per candidate, moving through the company workflow:
 *
 *   SALES → COMPLIANCE → RESUME → MARKETING → PLACED → COMPLETED   (DROPPED at any point)
 *
 *   SALES       Manager/HR (or Sales dept) creates the entry
 *   COMPLIANCE  finalises the deal, records fee payments, signs the agreement
 *   RESUME      builds the resume
 *   MARKETING   a recruiter is assigned; sets up the marketing email + job portals, logs submissions
 *   PLACED      candidate got a job; Compliance signs the % agreement and collects the placement fee
 *   COMPLETED   placement agreement signed — candidate journey finished
 */
const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");
const once = require("../../../Utils/once");
const { isManagement, userTeam, hasTeamAccess } = require("../../../Utils/Security");
const { canSeeCandidates } = require("../Bgc/StaffBgc");
const { ensureMarketingTable } = require("../Marketing/Marketing");
const Link = require("./Link");
const E2E = require("../Chat/E2E");   // notes and reasons may arrive locked by the app ("e2c1:…"): kept whole
const { notify: sendNotification } = require("../../../Utils/Notify");

const STAGES = ["SALES", "COMPLIANCE", "RESUME", "MARKETING", "PLACED", "COMPLETED", "DROPPED"];
const FLOW = ["SALES", "COMPLIANCE", "RESUME", "MARKETING", "PLACED", "COMPLETED"];

// Which department works each stage (management can work every stage)
const STAGE_TEAM = {
    SALES: "SALES",
    COMPLIANCE: "COMPLIANCE",
    RESUME: "RESUME",
    MARKETING: "MARKETING",
    PLACED: "COMPLIANCE",
};

const PORTALS = ["LinkedIn", "Indeed", "Dice", "Monster", "CareerBuilder", "ZipRecruiter", "Glassdoor"];

// Fields each stage's department may edit (management may edit all of them)
const FIELD_GROUPS = {
    SALES: ["name", "email", "phone", "job_role", "visa", "linkedin_url", "location", "skills", "notes"],
    COMPLIANCE: ["deal_amount", "currency", "agreement_signed", "agreement_signed_on", "notes"],
    RESUME: ["resume_url", "resume_name", "notes"],
    // The recruiter enters the job they placed the candidate in (needed before moving to PLACED)
    MARKETING: ["marketing_email", "portals", "linkedin_url", "placement_client", "placement_job_title",
        "placement_start_date", "placement_salary", "placement_salary_basis", "notes"],
    PLACED: ["placement_client", "placement_job_title", "placement_start_date", "placement_salary",
        "placement_salary_basis", "placement_percent", "placement_agreement_signed",
        "placement_agreement_signed_on", "notes"],
};
const ALL_FIELDS = [...new Set(Object.values(FIELD_GROUPS).flat())];

const ensurePipelineTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS pipeline_candidates (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            email VARCHAR(255) NULL,
            phone VARCHAR(50) NULL,
            job_role VARCHAR(255) NULL,
            visa VARCHAR(50) NULL,
            linkedin_url TEXT NULL,
            location VARCHAR(255) NULL,
            stage VARCHAR(20) NOT NULL DEFAULT 'SALES',
            sales_lead_id INT NULL,
            deal_amount DECIMAL(12,2) NULL,
            currency VARCHAR(10) DEFAULT 'USD',
            agreement_signed TINYINT(1) DEFAULT 0,
            agreement_signed_on DATE NULL,
            resume_url LONGTEXT NULL,
            resume_name VARCHAR(255) NULL,
            recruiter_id INT NULL,
            marketing_email VARCHAR(255) NULL,
            portals TEXT NULL,
            placement_client VARCHAR(255) NULL,
            placement_job_title VARCHAR(255) NULL,
            placement_start_date DATE NULL,
            placement_salary DECIMAL(12,2) NULL,
            placement_salary_basis VARCHAR(20) DEFAULT 'YEARLY',
            placement_percent DECIMAL(5,2) NULL,
            placement_agreement_signed TINYINT(1) DEFAULT 0,
            placement_agreement_signed_on DATE NULL,
            drop_reason TEXT NULL,
            notes TEXT NULL,
            created_by INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_pc_stage (stage),
            INDEX idx_pc_recruiter (recruiter_id),
            INDEX idx_pc_lead (sales_lead_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS pipeline_events (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            candidate_id INT NOT NULL,
            event VARCHAR(30) NOT NULL,
            from_stage VARCHAR(20) NULL,
            to_stage VARCHAR(20) NULL,
            note TEXT NULL,
            user_id INT NULL,
            user_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_pe_candidate (candidate_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS pipeline_payments (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            candidate_id INT NOT NULL,
            kind VARCHAR(20) NOT NULL DEFAULT 'UPFRONT',
            amount DECIMAL(12,2) NOT NULL,
            currency VARCHAR(10) DEFAULT 'USD',
            paid_on DATE NULL,
            method VARCHAR(50) NULL,
            reference VARCHAR(255) NULL,
            note TEXT NULL,
            recorded_by INT NULL,
            recorded_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_pp_candidate (candidate_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS pipeline_bgc (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            candidate_id INT NOT NULL UNIQUE,
            status VARCHAR(20) DEFAULT 'PENDING',
            employment_check VARCHAR(20) DEFAULT 'PENDING',
            education_check VARCHAR(20) DEFAULT 'PENDING',
            identity_check VARCHAR(20) DEFAULT 'PENDING',
            criminal_check VARCHAR(20) DEFAULT 'PENDING',
            vendor VARCHAR(255) NULL,
            notes TEXT NULL,
            updated_by INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    // Department of each staff member + link marketing submissions to pipeline candidates
    await ensureMarketingTable();
    await excuteQuery("ALTER TABLE user ADD COLUMN team VARCHAR(30) NULL").catch(() => { });
    await excuteQuery("ALTER TABLE resume_marketing_history ADD COLUMN pipeline_id INT NULL").catch(() => { });
    // Staff member a candidate is assigned to (any step) + skills entered with the candidate
    await excuteQuery("ALTER TABLE pipeline_candidates ADD COLUMN assigned_to INT NULL").catch(() => { });
    await excuteQuery("ALTER TABLE pipeline_candidates ADD COLUMN assigned_on DATETIME NULL").catch(() => { });
    await excuteQuery("ALTER TABLE pipeline_candidates ADD COLUMN skills TEXT NULL").catch(() => { });
    await excuteQuery("ALTER TABLE pipeline_candidates ADD INDEX idx_pc_assigned (assigned_to)").catch(() => { });
    // A candidate can be assigned to several staff members; every assign / remove is kept as history.
    // pipeline_candidates.assigned_to stays as the first (longest-assigned) one for older screens.
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS pipeline_assignees (
            candidate_id INT NOT NULL,
            user_id INT NOT NULL,
            assigned_by INT NULL,
            assigned_on DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (candidate_id, user_id),
            INDEX idx_pa_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS pipeline_assign_history (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            candidate_id INT NOT NULL,
            user_id INT NOT NULL,
            user_name VARCHAR(255) NULL,
            action VARCHAR(10) NOT NULL,
            by_id INT NULL,
            by_name VARCHAR(255) NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_pah_candidate (candidate_id),
            INDEX idx_pah_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // Single assignments made before multi-assign existed
    await excuteQuery(
        `INSERT IGNORE INTO pipeline_assignees (candidate_id, user_id, assigned_on)
         SELECT id, assigned_to, COALESCE(assigned_on, NOW()) FROM pipeline_candidates WHERE assigned_to IS NOT NULL`
    ).catch((e) => console.warn("pipeline_assignees backfill notice:", e.message));
    // Pipeline is built from the existing screens: every Sales entry and Resumes row has its pipeline row
    try {
        await require("../Sales/Sales").ensureSalesTable();
        await require("../Candidate/Candidate").ensureCandidateTable();
        const done = await Link.backfill();
        if (done.orphans || done.leads || done.resumes || done.marketing) console.log("Pipeline linked to existing records:", done);
    } catch (e) {
        console.error("Pipeline backfill error:", e.message);
    }
    await E2E.widenToText("pipeline_payments", ["reference"]);
});

// ---------- helpers ----------
const ok = (reply, message, data = {}) => reply.send({ error: "False", message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", message });
const body = (req) => req.body?.data || req.body || {};
const actorName = (u) => u?.name || u?.username || "User";

const parsePortals = (v) => {
    if (!v) return [];
    try {
        const arr = Array.isArray(v) ? v : JSON.parse(v);
        return Array.isArray(arr) ? arr.filter((p) => typeof p === "string").slice(0, 20) : [];
    } catch (e) {
        return [];
    }
};

const toNumberOrNull = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
// MySQL DATE columns arrive as JS Dates at local midnight; format from local parts so the day never shifts
const dateOnly = (v) => {
    if (!v) return v ?? null;
    if (v instanceof Date && !isNaN(v)) {
        return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
    }
    return String(v).slice(0, 10);
};
const DATE_FIELDS = ["agreement_signed_on", "placement_start_date", "placement_agreement_signed_on", "paid_on", "submission_date"];
const fixDates = (row) => {
    if (!row) return row;
    const out = { ...row };
    DATE_FIELDS.forEach((f) => { if (f in out) out[f] = dateOnly(out[f]); });
    return out;
};

const toDateOrNull = (v) => (v && /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? String(v).slice(0, 10) : null);

const formatCandidate = (row, { includeResume = false, viewer = null } = {}) => {
    const out = {
        ...fixDates(row),
        deal_amount: row.deal_amount !== null && row.deal_amount !== undefined ? Number(row.deal_amount) : null,
        placement_salary: row.placement_salary !== null && row.placement_salary !== undefined ? Number(row.placement_salary) : null,
        placement_percent: row.placement_percent !== null && row.placement_percent !== undefined ? Number(row.placement_percent) : null,
        agreement_signed: Number(row.agreement_signed) === 1 ? 1 : 0,
        placement_agreement_signed: Number(row.placement_agreement_signed) === 1 ? 1 : 0,
        portals: parsePortals(row.portals),
        has_resume: !!row.resume_url || !!row.has_resume,
        upfront_paid: Number(row.upfront_paid || 0),
        placement_paid: Number(row.placement_paid || 0),
    };
    if (out.placement_salary !== null && out.placement_percent !== null) {
        out.placement_fee_expected = Math.round(out.placement_salary * out.placement_percent) / 100;
    }
    if (!includeResume) delete out.resume_url;
    // Everyone the candidate is assigned to (several staff members can share one candidate)
    const ids = Array.isArray(row.assignee_ids) ? row.assignee_ids
        : String(row.assignee_ids_csv || "").split(",").map(Number).filter((n) => n > 0);
    out.assignee_ids = ids.length ? ids : row.assigned_to ? [Number(row.assigned_to)] : [];
    delete out.assignee_ids_csv;
    if (viewer) out.assigned_to_me = out.assignee_ids.includes(Number(viewer.id));
    return out;
};

/**
 * Who may see a candidate: management sees all; a department member sees candidates at their
 * department's stage; a recruiter and the assigned staff member always see their candidates.
 */
// "Assigned to this user" as SQL (any of the candidate's assignees)
const ASSIGNED_SQL = "EXISTS (SELECT 1 FROM pipeline_assignees pa WHERE pa.candidate_id = c.id AND pa.user_id = ?)";

const visibilitySql = (user) => {
    if (isManagement(user.type)) return { sql: "1=1", params: [] };
    const team = userTeam(user);
    const stages = Object.entries(STAGE_TEAM).filter(([, t]) => t === team).map(([s]) => s);
    if (!stages.length) return { sql: `(c.recruiter_id = ? OR ${ASSIGNED_SQL})`, params: [user.id, user.id] };
    return {
        sql: `(c.stage IN (${stages.map(() => "?").join(",")}) OR c.recruiter_id = ? OR ${ASSIGNED_SQL})`,
        params: [...stages, user.id, user.id],
    };
};

const canView = (user, c) => {
    if (isManagement(user.type)) return true;
    if (Number(c.recruiter_id) === Number(user.id)) return true;
    if (c.assigned_to && Number(c.assigned_to) === Number(user.id)) return true;
    if (Array.isArray(c.assignee_ids) && c.assignee_ids.map(Number).includes(Number(user.id))) return true;
    return STAGE_TEAM[c.stage] && STAGE_TEAM[c.stage] === userTeam(user);
};

/** Can this user work (edit / move forward) the candidate at its current stage? */
const canWork = (user, c) => {
    if (isManagement(user.type)) return true;
    if (c.stage === "MARKETING") return Number(c.recruiter_id) === Number(user.id);
    return STAGE_TEAM[c.stage] && STAGE_TEAM[c.stage] === userTeam(user);
};

const logEvent = (candidateId, user, event, { from = null, to = null, note = null } = {}) =>
    excuteQuery(
        "INSERT INTO pipeline_events (candidate_id, event, from_stage, to_stage, note, user_id, user_name) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [candidateId, event, from, to, note ? E2E.field(note, (v) => String(v).slice(0, 2000)) : null, user.id, actorName(user)]
    ).catch((e) => console.error("pipeline event log error:", e.message));

const loadCandidate = async (id) => {
    const rows = await excuteQuery("SELECT * FROM pipeline_candidates WHERE id = ? LIMIT 1", [parseInt(id)]);
    const c = rows?.[0] || null;
    if (c) {
        const a = await excuteQuery("SELECT user_id FROM pipeline_assignees WHERE candidate_id = ? ORDER BY assigned_on, user_id", [c.id]).catch(() => []);
        c.assignee_ids = (a || []).map((r) => Number(r.user_id));
    }
    return c;
};

const paymentTotals = async (id) => {
    const rows = await excuteQuery(
        "SELECT kind, COALESCE(SUM(amount), 0) AS total FROM pipeline_payments WHERE candidate_id = ? GROUP BY kind",
        [id]
    );
    const t = { UPFRONT: 0, PLACEMENT: 0 };
    (rows || []).forEach((r) => { t[r.kind] = Number(r.total); });
    return t;
};

/** What must be true before a candidate can leave its current stage. Returns an error string or null. */
const gateError = (c, to) => {
    const from = c.stage;
    if (to === "DROPPED") return null;
    if (from === "DROPPED" || from === "COMPLETED") {
        return to === "SALES" ? null : "Reopen the candidate to Sales first.";
    }
    const next = FLOW[FLOW.indexOf(from) + 1];
    const prev = FLOW[FLOW.indexOf(from) - 1];
    if (to !== next && to !== prev) return `A candidate in ${from} can only move to ${next || "—"}${prev ? ` or back to ${prev}` : ""}.`;
    if (to === prev) return null;

    if (to === "COMPLIANCE" && !(c.phone || c.email)) return "Add the candidate's phone or email before sending to Compliance.";
    if (to === "RESUME") {
        if (!c.deal_amount || Number(c.deal_amount) <= 0) return "Enter the agreed deal amount first.";
        if (Number(c.agreement_signed) !== 1) return "The agreement must be signed before the Resume team can start.";
    }
    if (to === "MARKETING" && !c.resume_url) return "Upload or link the finished resume first.";
    if (to === "PLACED") {
        if (!c.recruiter_id) return "Assign a recruiter first.";
        if (!c.placement_client || !c.placement_start_date) return "Enter the client and start date of the placement.";
    }
    if (to === "COMPLETED") {
        if (!c.placement_percent || !c.placement_salary) return "Enter the placement salary and fee percentage.";
        if (Number(c.placement_agreement_signed) !== 1) return "The placement agreement must be signed first.";
    }
    return null;
};

// ---------- handlers ----------

/** List candidates visible to the caller, with per-stage counts. */
const GetPipeline = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        const { stage, search, recruiter_id, mine, assigned, assigned_to } = body(req);
        const vis = visibilitySql(user);

        let where = `WHERE ${vis.sql}`;
        const params = [...vis.params];
        if (search && String(search).trim()) {
            const t = `%${String(search).trim()}%`;
            where += " AND (c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR c.job_role LIKE ? OR c.placement_client LIKE ? OR c.skills LIKE ?)";
            params.push(t, t, t, t, t, t);
        }
        if (recruiter_id) {
            where += " AND c.recruiter_id = ?";
            params.push(parseInt(recruiter_id));
        }
        if (mine) {
            where += ` AND (c.recruiter_id = ? OR ${ASSIGNED_SQL})`;
            params.push(user.id, user.id);
        }
        // "Assigned to me" — candidates a manager assigned to the signed-in user
        if (assigned) {
            where += ` AND ${ASSIGNED_SQL}`;
            params.push(user.id);
        }
        // Management filter: a staff member's assigned candidates, or "none" for unassigned
        if (assigned_to && isManagement(user.type)) {
            if (String(assigned_to) === "none") where += " AND NOT EXISTS (SELECT 1 FROM pipeline_assignees pa WHERE pa.candidate_id = c.id)";
            else {
                where += ` AND ${ASSIGNED_SQL}`;
                params.push(parseInt(assigned_to) || 0);
            }
        }

        const counts = await excuteQuery(
            `SELECT c.stage, COUNT(*) AS n FROM pipeline_candidates c ${where} GROUP BY c.stage`, params
        );

        let listWhere = where;
        const listParams = [...params];
        if (stage && STAGES.includes(String(stage).toUpperCase())) {
            listWhere += " AND c.stage = ?";
            listParams.push(String(stage).toUpperCase());
        }

        const rows = await excuteQuery(`
            SELECT c.id, c.name, c.email, c.phone, c.job_role, c.visa, c.linkedin_url, c.location, c.stage,
                   c.sales_lead_id, c.deal_amount, c.currency, c.agreement_signed, c.agreement_signed_on,
                   c.resume_name, (c.resume_url IS NOT NULL AND c.resume_url != '') AS has_resume,
                   c.recruiter_id, r.name AS recruiter_name, c.marketing_email, c.portals,
                   c.placement_client, c.placement_job_title, c.placement_start_date, c.placement_salary,
                   c.placement_salary_basis, c.placement_percent, c.placement_agreement_signed,
                   c.placement_agreement_signed_on, c.drop_reason, c.date_created, c.date_updated,
                   c.skills, c.assigned_to, c.assigned_on,
                   (SELECT GROUP_CONCAT(COALESCE(NULLIF(au.name, ''), au.username) ORDER BY pa.assigned_on, pa.user_id SEPARATOR ', ')
                      FROM pipeline_assignees pa JOIN user au ON au.id = pa.user_id WHERE pa.candidate_id = c.id) AS assigned_name,
                   (SELECT GROUP_CONCAT(pa.user_id ORDER BY pa.assigned_on, pa.user_id) FROM pipeline_assignees pa WHERE pa.candidate_id = c.id) AS assignee_ids_csv,
                   COALESCE(pu.total, 0) AS upfront_paid, COALESCE(pp.total, 0) AS placement_paid,
                   b.status AS bgc_status
            FROM pipeline_candidates c
            LEFT JOIN user r ON r.id = c.recruiter_id
            LEFT JOIN (SELECT candidate_id, SUM(amount) total FROM pipeline_payments WHERE kind = 'UPFRONT' GROUP BY candidate_id) pu ON pu.candidate_id = c.id
            LEFT JOIN (SELECT candidate_id, SUM(amount) total FROM pipeline_payments WHERE kind = 'PLACEMENT' GROUP BY candidate_id) pp ON pp.candidate_id = c.id
            LEFT JOIN pipeline_bgc b ON b.candidate_id = c.id
            ${listWhere}
            ORDER BY c.date_updated DESC, c.id DESC
            LIMIT 1000
        `, listParams);

        const stageCounts = Object.fromEntries(STAGES.map((s) => [s, 0]));
        (counts || []).forEach((r) => { stageCounts[r.stage] = Number(r.n); });
        const assignedCount = await excuteQuery("SELECT COUNT(*) AS n FROM pipeline_assignees WHERE user_id = ?", [user.id]);

        return ok(reply, "Pipeline loaded", {
            candidates: (rows || []).map((r) => formatCandidate(r, { viewer: user })),
            counts: stageCounts,
            assigned_count: Number(assignedCount?.[0]?.n || 0),
            stages: STAGES,
            portals: PORTALS,
        });
    } catch (err) {
        console.error("GetPipeline error:", err);
        return fail(reply, "Failed to load pipeline. Please try again.");
    }
};

/** Full candidate record with timeline, payments, marketing submissions and BGC. */
const GetPipelineCandidate = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        const c = await loadCandidate(body(req).id);
        // A BGC user the Admin allowed opens every candidate on the Background checks list (placed or completed)
        const bgcUser = userTeam(user) === "BGC" && !isManagement(user.type);
        const bgcAllowed = bgcUser ? await canSeeCandidates(user) : hasTeamAccess(user, "COMPLIANCE");
        const viaBgc = !!c && bgcUser && bgcAllowed && ["PLACED", "COMPLETED"].includes(c.stage);
        if (!c || !(canView(user, c) || viaBgc)) return fail(reply, "Candidate not found", 404);

        const [events, payments, submissions, bgcRows, recruiter, assignee, leadRows] = await Promise.all([
            excuteQuery("SELECT * FROM pipeline_events WHERE candidate_id = ? ORDER BY id DESC LIMIT 200", [c.id]),
            excuteQuery("SELECT * FROM pipeline_payments WHERE candidate_id = ? ORDER BY COALESCE(paid_on, DATE(date_created)) DESC, id DESC", [c.id]),
            excuteQuery(
                "SELECT id, platform, client_name, job_title, job_url, rate, marketed_by, submission_date, status, feedback, date_created FROM resume_marketing_history WHERE pipeline_id = ? OR (candidate_id IS NOT NULL AND candidate_id = ?) ORDER BY id DESC LIMIT 500",
                [c.id, c.resume_candidate_id || 0]
            ).catch(() => []),
            excuteQuery("SELECT * FROM pipeline_bgc WHERE candidate_id = ? LIMIT 1", [c.id]),
            c.recruiter_id ? excuteQuery("SELECT id, name, username FROM user WHERE id = ? LIMIT 1", [c.recruiter_id]) : [],
            loadAssignees(c.id),
            // What was entered on the Sales form when the candidate was added
            c.sales_lead_id ? excuteQuery(
                "SELECT id, lead_date, lead_by, call_by, linkedin_id, linkedin_url, feedback, amount, month, notes FROM sales_lead WHERE id = ? LIMIT 1",
                [c.sales_lead_id]
            ).catch(() => []) : [],
        ]);
        const totals = await paymentTotals(c.id);

        return ok(reply, "Candidate loaded", {
            candidate: formatCandidate({
                ...c,
                recruiter_name: recruiter?.[0]?.name || recruiter?.[0]?.username || null,
                assigned_name: assignee.length ? assignee.map((a) => a.name || a.username).join(", ") : null,
                upfront_paid: totals.UPFRONT,
                placement_paid: totals.PLACEMENT,
            }, { includeResume: true, viewer: user }),
            sales_lead: leadRows?.[0] || null,
            assignees: assignee,
            assign_history: isManagement(user.type) ? await loadAssignHistory(c.id) : [],
            events: events || [],
            payments: (payments || []).map((p) => ({ ...fixDates(p), amount: Number(p.amount) })),
            submissions: (submissions || []).map(fixDates),
            bgc: bgcRows?.[0] || null,
            can_work: !!canWork(user, c),
            can_manage: isManagement(user.type),
            can_bgc: bgcAllowed,
            portals: PORTALS,
        });
    } catch (err) {
        console.error("GetPipelineCandidate error:", err);
        return fail(reply, "Failed to load candidate. Please try again.");
    }
};

/** New candidate in the Sales stage — from scratch or from an existing sales lead. */
const CreatePipelineCandidate = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!hasTeamAccess(user, "SALES")) return fail(reply, "Only Sales, Managers, HR and Admin can add candidates.", 403);

        const d = body(req);
        let src = { ...d };
        if (d.sales_lead_id) {
            const existing = await excuteQuery("SELECT id, stage FROM pipeline_candidates WHERE sales_lead_id = ? LIMIT 1", [parseInt(d.sales_lead_id)]);
            if (existing?.length) return fail(reply, `This lead is already in the pipeline (${existing[0].stage}).`);
            const leads = await excuteQuery("SELECT * FROM sales_lead WHERE id = ? LIMIT 1", [parseInt(d.sales_lead_id)]);
            const l = leads?.[0];
            if (!l) return fail(reply, "Sales lead not found");
            // Lead amounts are free text ("$200", "$300/$500", "$300-1000") — take the first number only
            const firstNumber = String(l.amount || "").match(/\d[\d,]*(?:\.\d+)?/);
            const amount = firstNumber ? toNumberOrNull(firstNumber[0].replace(/,/g, "")) : null;
            src = {
                name: l.candidate_name, email: l.email, phone: l.contact_number, job_role: l.job_role,
                visa: l.visa, linkedin_url: l.linkedin_url, notes: l.notes, deal_amount: amount, ...d,
            };
        }

        const name = String(src.name || "").trim();
        if (!name) return fail(reply, "Candidate name is required");

        // Everyone starts as a Sales entry, so Sales and Pipeline always show the same people
        let leadId = d.sales_lead_id ? parseInt(d.sales_lead_id) : null;
        if (!leadId) {
            await require("../Sales/Sales").ensureSalesTable();
            const lead = await excuteQuery(
                `INSERT INTO sales_lead (lead_date, lead_by, call_by, linkedin_id, candidate_name, job_role, visa, contact_number, feedback, linkedin_url, email, amount, month, notes, created_by, date_created)
                 VALUES (?, ?, ?, 'Pipeline', ?, ?, ?, ?, 'Interested', ?, ?, ?, ?, ?, ?, NOW())`,
                [new Date().toLocaleDateString("en-US"), actorName(user), actorName(user), name.toUpperCase().slice(0, 255), src.job_role || null, src.visa || null,
                    src.phone || null, src.linkedin_url || null, src.email || null, src.deal_amount ? `$${src.deal_amount}` : "", new Date().toLocaleString("en-US", { month: "long" }), src.notes || null, user.id]
            );
            leadId = lead.insertId;
        }
        const id = await Link.createForLead(leadId, user, { location: src.location || null, deal_amount: toNumberOrNull(src.deal_amount) ?? undefined });
        if (id && src.skills) {
            await excuteQuery("UPDATE pipeline_candidates SET skills = ? WHERE id = ?", [String(src.skills).slice(0, 2000), id]);
        }
        // Management can assign the new candidate to a staff member straight away
        if (id && d.assigned_to && isManagement(user.type)) {
            const assignee = await findAssignee(d.assigned_to);
            if (assignee) await setAssignee([id], assignee, user);
        }
        return ok(reply, `${name} added to Sales and the pipeline`, { id, sales_lead_id: leadId });
    } catch (err) {
        console.error("CreatePipelineCandidate error:", err);
        return fail(reply, "Failed to add candidate. Please try again.");
    }
};

/** Update candidate fields. Each department may only edit its own stage's fields. */
const UpdatePipelineCandidate = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        const d = body(req);
        const c = await loadCandidate(d.id);
        if (!c || !canView(user, c)) return fail(reply, "Candidate not found", 404);
        if (!canWork(user, c)) return fail(reply, "You can only edit candidates at your department's step.", 403);

        const allowed = isManagement(user.type) ? ALL_FIELDS : (FIELD_GROUPS[c.stage] || []);
        const sets = [];
        const params = [];
        const changed = [];
        for (const f of allowed) {
            if (!(f in d)) continue;
            let v = d[f];
            if (["deal_amount", "placement_salary", "placement_percent"].includes(f)) v = toNumberOrNull(v);
            else if (["agreement_signed", "placement_agreement_signed"].includes(f)) v = v ? 1 : 0;
            else if (["agreement_signed_on", "placement_agreement_signed_on", "placement_start_date"].includes(f)) v = toDateOrNull(v);
            else if (f === "portals") v = JSON.stringify(parsePortals(v));
            else if (f === "placement_salary_basis") v = ["YEARLY", "MONTHLY", "HOURLY"].includes(String(v).toUpperCase()) ? String(v).toUpperCase() : "YEARLY";
            else if (f === "resume_url") {
                v = v ? String(v) : null;
                if (v && v.length > 15 * 1024 * 1024) return fail(reply, "Resume file is too large (max ~10 MB).");
            } else v = v === null || v === undefined ? null : E2E.field(v, (x) => String(x).slice(0, f === "notes" ? 5000 : f === "skills" ? 2000 : 500));
            if (f === "placement_percent" && v !== null && (v < 0 || v > 100)) return fail(reply, "Percentage must be between 0 and 100.");
            sets.push(`${f} = ?`);
            params.push(v);
            changed.push(f);
        }
        // Signing date defaults to today when the box is ticked
        if (d.agreement_signed && !d.agreement_signed_on && !c.agreement_signed_on && allowed.includes("agreement_signed_on")) {
            sets.push(`agreement_signed_on = ${await CT.sqlToday()}`);
        }
        if (d.placement_agreement_signed && !d.placement_agreement_signed_on && !c.placement_agreement_signed_on && allowed.includes("placement_agreement_signed_on")) {
            sets.push(`placement_agreement_signed_on = ${await CT.sqlToday()}`);
        }
        if (!sets.length) return fail(reply, "Nothing to update for this step.");

        params.push(c.id);
        await excuteQuery(`UPDATE pipeline_candidates SET ${sets.join(", ")} WHERE id = ?`, params);
        await Link.pushToSources(c.id, changed);

        const label = changed.filter((f) => f !== "resume_url").join(", ") + (changed.includes("resume_url") ? (changed.length > 1 ? ", resume" : "resume") : "");
        let event = "UPDATED";
        if (changed.includes("agreement_signed") && d.agreement_signed && !Number(c.agreement_signed)) event = "AGREEMENT_SIGNED";
        if (changed.includes("placement_agreement_signed") && d.placement_agreement_signed && !Number(c.placement_agreement_signed)) event = "PLACEMENT_AGREEMENT_SIGNED";
        if (changed.includes("resume_url") && d.resume_url) event = "RESUME_UPLOADED";
        await logEvent(c.id, user, event, { note: `Updated: ${label}` });

        return ok(reply, "Candidate updated");
    } catch (err) {
        console.error("UpdatePipelineCandidate error:", err);
        return fail(reply, "Failed to update candidate. Please try again.");
    }
};

/** Move a candidate to another stage (next step, one step back, drop or reopen). */
const MovePipelineCandidate = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        const { id, to_stage, note } = body(req);
        const to = String(to_stage || "").toUpperCase();
        const c = await loadCandidate(id);
        if (!c || !canView(user, c)) return fail(reply, "Candidate not found", 404);
        if (!STAGES.includes(to) || to === c.stage) return fail(reply, "Choose a valid next step.");

        const goingBack = FLOW.indexOf(to) >= 0 && FLOW.indexOf(to) < FLOW.indexOf(c.stage);
        if (to === "DROPPED" || c.stage === "DROPPED" || c.stage === "COMPLETED" || goingBack) {
            if (!isManagement(user.type)) return fail(reply, "Only Managers, HR and Admin can drop, reopen or send a candidate back.", 403);
        } else if (!canWork(user, c)) {
            return fail(reply, "You can only move candidates at your department's step.", 403);
        }
        if (to === "DROPPED" && !String(note || "").trim()) return fail(reply, "Please give a reason for dropping the candidate.");

        const gate = gateError(c, to);
        if (gate) return fail(reply, gate);

        await excuteQuery(
            "UPDATE pipeline_candidates SET stage = ?, drop_reason = ? WHERE id = ?",
            [to, to === "DROPPED" ? E2E.field(note, (v) => String(v).slice(0, 2000)) : null, c.id]
        );
        if (["RESUME", "MARKETING", "PLACED", "COMPLETED"].includes(to)) await Link.ensureResumeFor(c.id);
        await logEvent(c.id, user, to === "DROPPED" ? "DROPPED" : "MOVED", { from: c.stage, to, note });

        if (global.io) {
            global.io.to("admin").to("super").to("master").emit("pipeline_updated", { id: c.id, stage: to });
        }
        return ok(reply, `${c.name} moved to ${to}`, { id: c.id, stage: to });
    } catch (err) {
        console.error("MovePipelineCandidate error:", err);
        return fail(reply, "Failed to move candidate. Please try again.");
    }
};

/** Assign (or change) the Marketing recruiter — management only. */
const AssignRecruiter = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!isManagement(user.type)) return fail(reply, "Only Managers, HR and Admin can assign recruiters.", 403);
        const { id, recruiter_id } = body(req);
        const c = await loadCandidate(id);
        if (!c) return fail(reply, "Candidate not found", 404);

        let recruiterName = null;
        if (recruiter_id) {
            const r = await excuteQuery("SELECT id, name, username, type, status FROM user WHERE id = ? LIMIT 1", [parseInt(recruiter_id)]);
            if (!r?.length || Number(r[0].status) !== 1) return fail(reply, "Recruiter not found or inactive");
            recruiterName = r[0].name || r[0].username;
        }
        await excuteQuery("UPDATE pipeline_candidates SET recruiter_id = ? WHERE id = ?", [recruiter_id ? parseInt(recruiter_id) : null, c.id]);
        tellAssignChanged([c.recruiter_id, recruiter_id]);
        await logEvent(c.id, user, "RECRUITER_ASSIGNED", { note: recruiterName ? `Assigned to ${recruiterName}` : "Recruiter removed" });

        if (recruiter_id) {
            await sendNotification([recruiter_id], {
                title: "New candidate assigned",
                message: `${c.name} has been assigned to you for marketing.`,
                kind: "candidate", link: "/Pipeline",
            });
        }
        return ok(reply, recruiterName ? `Assigned to ${recruiterName}` : "Recruiter removed");
    } catch (err) {
        console.error("AssignRecruiter error:", err);
        return fail(reply, "Failed to assign recruiter. Please try again.");
    }
};

/** Active staff a candidate can be assigned to (HR, Managers and Users — never Candidate logins). */
const findAssignee = async (userId) => {
    const r = await excuteQuery("SELECT id, name, username, type, status FROM user WHERE id = ? LIMIT 1", [parseInt(userId) || 0]);
    const u = r?.[0];
    if (!u || Number(u.status) !== 1 || ![2, 3, 4].includes(Number(u.type))) return null;
    return u;
};

/** Staff assigned to a candidate, oldest first: [{ id, name, username, type, team, assigned_on, assigned_by_name }] */
const loadAssignees = async (candidateId) => {
    const rows = await excuteQuery(
        `SELECT u.id, u.name, u.username, u.type, u.team, pa.assigned_on, b.name AS assigned_by_name
         FROM pipeline_assignees pa JOIN user u ON u.id = pa.user_id LEFT JOIN user b ON b.id = pa.assigned_by
         WHERE pa.candidate_id = ? ORDER BY pa.assigned_on, pa.user_id`, [candidateId]
    ).catch(() => []);
    // the person picked as the candidate's recruiter also sees the candidate: list them, so they can be taken off here
    const rec = await excuteQuery(
        `SELECT u.id, u.name, u.username, u.type, u.team, NULL AS assigned_on, NULL AS assigned_by_name
         FROM pipeline_candidates c JOIN user u ON u.id = c.recruiter_id WHERE c.id = ?`, [candidateId]
    ).catch(() => []);
    const all = [...(rows || [])];
    for (const r of rec || []) if (!all.some((x) => Number(x.id) === Number(r.id))) all.push(r);
    return all.map(fixDates);
};

/** Tell these people's open apps that their candidate list changed (they reload it at once). */
const tellAssignChanged = (userIds) => {
    if (!global.io) return;
    for (const id of new Set((userIds || []).map(Number).filter(Boolean))) global.io.to(`user_id_${id}`).emit("candidate_assignment_changed", {});
};

/** Every assign / remove for a candidate, newest first. */
const loadAssignHistory = async (candidateId) => {
    const rows = await excuteQuery(
        "SELECT id, user_id, user_name, action, by_id, by_name, created_at FROM pipeline_assign_history WHERE candidate_id = ? ORDER BY id DESC LIMIT 500",
        [candidateId]
    ).catch(() => []);
    return (rows || []).map(fixDates);
};

/**
 * Add and remove staff on candidates: records history, notes it on the timeline, tells the people
 * who were added, and keeps pipeline_candidates.assigned_to on the longest-assigned person.
 *   changes: [{ id, name, add: [user rows], remove: [user rows] }]
 */
const applyAssignChanges = async (changes, actor) => {
    const by = actorName(actor);
    const notify = new Map(); // user id → candidate names
    const touched = [];       // everyone added or removed: their lists reload
    for (const ch of changes) {
        for (const u of ch.remove) {
            touched.push(u.id);
            await excuteQuery("DELETE FROM pipeline_assignees WHERE candidate_id = ? AND user_id = ?", [ch.id, u.id]);
            // also when they were set as the candidate's recruiter, or the candidate would stay in their list
            await excuteQuery("UPDATE pipeline_candidates SET recruiter_id = NULL WHERE id = ? AND recruiter_id = ?", [ch.id, u.id]);
            await excuteQuery("INSERT INTO pipeline_assign_history (candidate_id, user_id, user_name, action, by_id, by_name) VALUES (?, ?, ?, 'REMOVED', ?, ?)",
                [ch.id, u.id, u.name || u.username, actor.id, by]);
        }
        for (const u of ch.add) {
            touched.push(u.id);
            await excuteQuery("INSERT IGNORE INTO pipeline_assignees (candidate_id, user_id, assigned_by, assigned_on) VALUES (?, ?, ?, NOW())", [ch.id, u.id, actor.id]);
            await excuteQuery("INSERT INTO pipeline_assign_history (candidate_id, user_id, user_name, action, by_id, by_name) VALUES (?, ?, ?, 'ASSIGNED', ?, ?)",
                [ch.id, u.id, u.name || u.username, actor.id, by]);
            if (!notify.has(u.id)) notify.set(u.id, []);
            notify.get(u.id).push(ch.name);
        }
        const [first] = await excuteQuery("SELECT user_id, assigned_on FROM pipeline_assignees WHERE candidate_id = ? ORDER BY assigned_on, user_id LIMIT 1", [ch.id]);
        await excuteQuery("UPDATE pipeline_candidates SET assigned_to = ?, assigned_on = ? WHERE id = ?", [first ? first.user_id : null, first ? first.assigned_on : null, ch.id]);
        const names = (list) => list.map((u) => u.name || u.username).join(", ");
        const note = [ch.add.length ? `Assigned to ${names(ch.add)}` : "", ch.remove.length ? `Removed ${names(ch.remove)}` : ""].filter(Boolean).join(" · ");
        await logEvent(ch.id, actor, "ASSIGNED", { note: note || "Assignment removed" });
    }
    for (const [uid, list] of notify) {
        await sendNotification([uid], {
            title: list.length === 1 ? "New candidate assigned" : `${list.length} candidates assigned`,
            message: list.length === 1 ? `${list[0]} has been assigned to you.` : `${list.slice(0, 5).join(", ")}${list.length > 5 ? "…" : ""} have been assigned to you.`,
            kind: "candidate", link: "/Pipeline",
        });
    }
    // the candidates themselves: their portal's "Your team" changes at once
    const ids = changes.map((ch) => ch.id).filter(Boolean);
    if (ids.length) {
        const logins = await excuteQuery(`SELECT user_id FROM candidate_portal WHERE pipeline_id IN (${ids.map(() => "?").join(",")})`, ids).catch(() => []);
        for (const r of logins || []) touched.push(r.user_id);
    }
    tellAssignChanged(touched);
};

/** Current assignees of each candidate: Map id → [user rows]. */
const assigneesOf = async (ids) => {
    const map = new Map(ids.map((id) => [Number(id), []]));
    if (!ids.length) return map;
    const rows = await excuteQuery(
        `SELECT pa.candidate_id, u.id, u.name, u.username FROM pipeline_assignees pa JOIN user u ON u.id = pa.user_id
         WHERE pa.candidate_id IN (${ids.map(() => "?").join(",")})`, ids
    );
    for (const r of rows || []) map.get(Number(r.candidate_id))?.push({ id: Number(r.id), name: r.name, username: r.username });
    // the candidate's recruiter counts as assigned too
    const recs = await excuteQuery(
        `SELECT c.id AS candidate_id, u.id, u.name, u.username FROM pipeline_candidates c JOIN user u ON u.id = c.recruiter_id
         WHERE c.id IN (${ids.map(() => "?").join(",")})`, ids
    );
    for (const r of recs || []) {
        const list = map.get(Number(r.candidate_id));
        if (list && !list.some((u) => u.id === Number(r.id))) list.push({ id: Number(r.id), name: r.name, username: r.username });
    }
    return map;
};

/**
 * Make `assignee` the only person on each candidate (or nobody). Used by the Pipeline "Assign"
 * picker and bulk bar. Returns the ids that changed.
 */
const setAssignee = async (ids, assignee, actor) => {
    if (!ids.length) return [];
    const marks = ids.map(() => "?").join(",");
    const rows = await excuteQuery(`SELECT id, name FROM pipeline_candidates WHERE id IN (${marks})`, ids);
    const current = await assigneesOf(ids);
    const changes = [];
    for (const c of rows || []) {
        const now = current.get(Number(c.id)) || [];
        const same = assignee ? now.length === 1 && now[0].id === Number(assignee.id) : now.length === 0;
        if (same) continue;
        changes.push({
            id: c.id, name: c.name,
            add: assignee && !now.some((u) => u.id === Number(assignee.id)) ? [assignee] : [],
            remove: now.filter((u) => !assignee || u.id !== Number(assignee.id)),
        });
    }
    await applyAssignChanges(changes, actor);
    return changes.map((ch) => ch.id);
};

/** Assign one or more candidates to a staff member, or remove the assignment (user_id empty) — management only. */
const AssignCandidates = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!isManagement(user.type)) return fail(reply, "Only Managers, HR and Admin can assign candidates.", 403);
        const d = body(req);
        const raw = Array.isArray(d.ids) ? d.ids : d.id !== undefined ? [d.id] : [];
        const ids = [...new Set(raw.map((v) => parseInt(v)).filter((v) => Number.isInteger(v) && v > 0))];
        if (!ids.length) return fail(reply, "Choose at least one candidate.");
        if (ids.length > 500) return fail(reply, "You can assign up to 500 candidates at a time.");

        let assignee = null;
        if (d.user_id) {
            assignee = await findAssignee(d.user_id);
            if (!assignee) return fail(reply, "That staff member was not found or is inactive.");
        }
        const found = await excuteQuery(`SELECT COUNT(*) AS n FROM pipeline_candidates WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
        if (Number(found?.[0]?.n || 0) !== ids.length) return fail(reply, "Some of those candidates were not found.", 404);

        const who = assignee ? assignee.name || assignee.username : null;
        const n = ids.length;
        // mode "add" / "remove": add or take off this one person and keep everyone else on the candidates
        if (d.mode === "add" || d.mode === "remove") {
            if (!assignee) return fail(reply, "Choose the staff member.");
            const rows = await excuteQuery(`SELECT id, name FROM pipeline_candidates WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
            const current = await assigneesOf(ids);
            const me = { ...assignee, id: Number(assignee.id) };
            const changes = (rows || []).map((c) => {
                const has = (current.get(Number(c.id)) || []).some((u) => u.id === me.id);
                return d.mode === "add" ? (has ? null : { id: c.id, name: c.name, add: [me], remove: [] })
                    : (has ? { id: c.id, name: c.name, add: [], remove: [me] } : null);
            }).filter(Boolean);
            await applyAssignChanges(changes, user);
            return ok(reply, d.mode === "add" ? `${changes.length} candidate${changes.length === 1 ? "" : "s"} assigned to ${who}` : `${who} removed from ${changes.length} candidate${changes.length === 1 ? "" : "s"}`,
                { ids, changed: changes.length, assigned_to: me.id });
        }
        const changed = await setAssignee(ids, assignee, user);
        return ok(reply, who ? `${n} candidate${n === 1 ? "" : "s"} assigned to ${who}` : `Assignment removed from ${n} candidate${n === 1 ? "" : "s"}`,
            { ids, changed: changed.length, assigned_to: assignee ? assignee.id : null });
    } catch (err) {
        console.error("AssignCandidates error:", err);
        return fail(reply, "Failed to assign candidates. Please try again.");
    }
};

/**
 * The pipeline record behind a request: { pipeline_id } directly, or { candidate_user_id } (a Candidate
 * login from the Users screen) through candidate_portal. With `create`, a login that has no pipeline
 * record yet gets one (a Sales entry, like any new candidate) and is linked to it.
 */
const resolveCandidate = async (d, actor, { create = false } = {}) => {
    if (d.pipeline_id) return loadCandidate(d.pipeline_id);
    const uid = parseInt(d.candidate_user_id);
    if (!Number.isInteger(uid) || uid <= 0) return null;
    const [login] = await excuteQuery("SELECT id, name, username, email, mobile, type FROM user WHERE id = ? AND (status != 2 OR status IS NULL) LIMIT 1", [uid]);
    if (!login || Number(login.type) !== 5) return null;
    const Portal = require("../Portal/Portal");
    const pid = await Portal.linkedPipelineId(uid);
    if (pid) return loadCandidate(pid);
    if (!create) return { id: null, login, name: login.name || login.username };
    // No application yet: add them to Sales / Pipeline so the assigned staff can work with them
    await require("../Sales/Sales").ensureSalesTable();
    const name = String(login.name || login.username).trim();
    const lead = await excuteQuery(
        `INSERT INTO sales_lead (lead_date, lead_by, call_by, linkedin_id, candidate_name, contact_number, feedback, email, amount, month, notes, created_by, date_created)
         VALUES (?, ?, ?, 'Users screen', ?, ?, 'Interested', ?, '', ?, 'Added when assigning staff from the Users screen', ?, NOW())`,
        [new Date().toLocaleDateString("en-US"), actorName(actor), actorName(actor), name.toUpperCase().slice(0, 255),
            login.mobile || null, login.email || null, new Date().toLocaleString("en-US", { month: "long" }), actor.id]
    );
    const newId = await Link.createForLead(lead.insertId, actor, {});
    if (!newId) return null;
    await Portal.linkLogin({ userId: uid, pipelineId: newId, createdBy: actor.id });
    await logEvent(newId, actor, "CREATED", { note: `Added from the Users screen for ${login.username}` });
    return loadCandidate(newId);
};

/** A candidate's assigned staff and the full assign / remove history — management only. */
const GetCandidateAssignment = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!isManagement(user.type)) return fail(reply, "Only Managers, HR and Admin can assign candidates.", 403);
        const c = await resolveCandidate(body(req), user);
        if (!c) return fail(reply, "Candidate not found", 404);
        if (!c.id) {
            return ok(reply, "No application yet", { candidate: { id: null, name: c.name, stage: null }, linked: false, assignees: [], history: [] });
        }
        const [assignees, history] = await Promise.all([loadAssignees(c.id), loadAssignHistory(c.id)]);
        return ok(reply, "Assignment loaded", {
            candidate: { id: c.id, name: c.name, email: c.email, phone: c.phone, job_role: c.job_role, stage: c.stage },
            linked: true, assignees, history,
        });
    } catch (err) {
        console.error("GetCandidateAssignment error:", err);
        return fail(reply, "Failed to load the assignment. Please try again.");
    }
};

/**
 * Set exactly who works on a candidate: { pipeline_id | candidate_user_id, user_ids: [] }.
 * Adds the new people and removes the rest (an empty list removes everyone) — management only.
 */
const SetCandidateAssignees = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!isManagement(user.type)) return fail(reply, "Only Managers, HR and Admin can assign candidates.", 403);
        const d = body(req);
        if (!Array.isArray(d.user_ids)) return fail(reply, "Choose the staff members (a list).");
        const ids = [...new Set(d.user_ids.map((v) => parseInt(v)))];
        if (ids.some((v) => !Number.isInteger(v) || v <= 0)) return fail(reply, "Some of those staff members are not valid.");
        if (ids.length > 50) return fail(reply, "You can assign up to 50 staff members to one candidate.");
        const people = [];
        for (const id of ids) {
            const a = await findAssignee(id);
            if (!a) return fail(reply, "One of those staff members was not found or is inactive.");
            people.push({ ...a, id: Number(a.id) });
        }
        const c = await resolveCandidate(d, user, { create: ids.length > 0 });
        if (!c) return fail(reply, "Candidate not found", 404);
        if (!c.id) return ok(reply, "Nothing to change", { pipeline_id: null, added: 0, removed: 0, assignees: [] });

        const now = (await assigneesOf([c.id])).get(Number(c.id)) || [];
        const add = people.filter((p) => !now.some((u) => u.id === p.id));
        const remove = now.filter((u) => !ids.includes(u.id));
        if (add.length || remove.length) await applyAssignChanges([{ id: c.id, name: c.name, add, remove }], user);
        const assignees = await loadAssignees(c.id);
        const msg = add.length || remove.length
            ? `${c.name}: ${add.length} added, ${remove.length} removed`
            : "No changes";
        return ok(reply, msg, { pipeline_id: c.id, added: add.length, removed: remove.length, assignees, history: await loadAssignHistory(c.id) });
    } catch (err) {
        console.error("SetCandidateAssignees error:", err);
        return fail(reply, "Failed to save the assignment. Please try again.");
    }
};

/** Active users who can be assigned as recruiters (Marketing department first). */
const GetRecruiters = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const rows = await excuteQuery(
            "SELECT id, name, username, team, type FROM user WHERE status = 1 AND type IN (3, 4) ORDER BY (team = 'MARKETING') DESC, name ASC"
        );
        return ok(reply, "Recruiters loaded", rows || []);
    } catch (err) {
        console.error("GetRecruiters error:", err);
        return fail(reply, "Failed to load recruiters.");
    }
};

/** Record a payment — Compliance (or management). */
const AddPipelinePayment = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!hasTeamAccess(user, "COMPLIANCE")) return fail(reply, "Only Compliance, Managers, HR and Admin can record payments.", 403);
        const d = body(req);
        const c = await loadCandidate(d.candidate_id);
        if (!c) return fail(reply, "Candidate not found", 404);

        const amount = toNumberOrNull(d.amount);
        if (!amount || amount <= 0) return fail(reply, "Enter a payment amount greater than 0.");
        const kind = String(d.kind || "UPFRONT").toUpperCase() === "PLACEMENT" ? "PLACEMENT" : "UPFRONT";

        await excuteQuery(
            `INSERT INTO pipeline_payments (candidate_id, kind, amount, currency, paid_on, method, reference, note, recorded_by, recorded_by_name)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [c.id, kind, amount, String(d.currency || c.currency || "USD").slice(0, 10), toDateOrNull(d.paid_on),
                d.method ? String(d.method).slice(0, 50) : null, d.reference ? E2E.field(d.reference, (v) => String(v).slice(0, 255)) : null,
                d.note ? E2E.field(d.note, (v) => String(v).slice(0, 2000)) : null, user.id, actorName(user)]
        );
        await logEvent(c.id, user, "PAYMENT", { note: `${kind === "PLACEMENT" ? "Placement fee" : "Fee"} payment: ${amount} ${d.currency || c.currency || "USD"}` });
        return ok(reply, "Payment recorded");
    } catch (err) {
        console.error("AddPipelinePayment error:", err);
        return fail(reply, "Failed to record payment. Please try again.");
    }
};

/** Delete a wrongly entered payment — management only. */
const DeletePipelinePayment = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!isManagement(user.type)) return fail(reply, "Only Managers, HR and Admin can delete payments.", 403);
        const rows = await excuteQuery("SELECT * FROM pipeline_payments WHERE id = ? LIMIT 1", [parseInt(body(req).id)]);
        const p = rows?.[0];
        if (!p) return fail(reply, "Payment not found", 404);
        await excuteQuery("DELETE FROM pipeline_payments WHERE id = ?", [p.id]);
        await logEvent(p.candidate_id, user, "PAYMENT_DELETED", { note: `Removed payment of ${Number(p.amount)} ${p.currency}` });
        return ok(reply, "Payment deleted");
    } catch (err) {
        console.error("DeletePipelinePayment error:", err);
        return fail(reply, "Failed to delete payment. Please try again.");
    }
};

/** Log a job submission (Marketing) linked to the candidate. */
const AddPipelineSubmission = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        const d = body(req);
        const c = await loadCandidate(d.candidate_id);
        if (!c || !canView(user, c)) return fail(reply, "Candidate not found", 404);
        if (!isManagement(user.type) && Number(c.recruiter_id) !== Number(user.id)) {
            return fail(reply, "Only the assigned recruiter can log submissions.", 403);
        }
        const platform = String(d.platform || "").trim();
        if (!platform) return fail(reply, "Choose the job portal.");

        const resumeId = await Link.ensureResumeFor(c.id);
        await excuteQuery(
            `INSERT INTO resume_marketing_history
             (pipeline_id, candidate_id, cand_code, candidate_name, candidate_role, candidate_email, candidate_phone, platform, client_name, job_title, job_url, rate, marketed_by, submission_date, status, feedback, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [c.id, resumeId || null, resumeId ? `CAN-P${c.id}` : null, c.name, c.job_role, c.email, c.phone, platform.slice(0, 100), d.client_name || null, d.job_title || null,
                d.job_url || null, d.rate || null, actorName(user), toDateOrNull(d.submission_date) || await CT.companyToday(),
                String(d.status || "SUBMITTED").toUpperCase().slice(0, 50), d.feedback || null, user.id]
        );
        await logEvent(c.id, user, "SUBMISSION", { note: `Submitted on ${platform}${d.client_name ? ` to ${d.client_name}` : ""}` });
        return ok(reply, "Submission logged");
    } catch (err) {
        console.error("AddPipelineSubmission error:", err);
        return fail(reply, "Failed to log submission. Please try again.");
    }
};

/** Save background check status for a placed candidate — Compliance (or management). */
const SavePipelineBgc = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!(await canSeeCandidates(user))) return fail(reply, "Only Compliance, BGC users an Admin allowed, Managers, HR and Admin can update background checks.", 403);
        const d = body(req);
        const c = await loadCandidate(d.candidate_id);
        if (!c) return fail(reply, "Candidate not found", 404);

        const S = ["PENDING", "IN_PROGRESS", "CLEARED", "FAILED", "NOT_REQUIRED"];
        const pick = (v) => (S.includes(String(v || "").toUpperCase()) ? String(v).toUpperCase() : "PENDING");
        const vals = [pick(d.status), pick(d.employment_check), pick(d.education_check), pick(d.identity_check), pick(d.criminal_check),
            d.vendor ? String(d.vendor).slice(0, 255) : null, d.notes ? E2E.field(d.notes, (v) => String(v).slice(0, 5000)) : null, user.id];
        await excuteQuery(
            `INSERT INTO pipeline_bgc (status, employment_check, education_check, identity_check, criminal_check, vendor, notes, updated_by, candidate_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE status = VALUES(status), employment_check = VALUES(employment_check),
               education_check = VALUES(education_check), identity_check = VALUES(identity_check),
               criminal_check = VALUES(criminal_check), vendor = VALUES(vendor), notes = VALUES(notes), updated_by = VALUES(updated_by)`,
            [...vals, c.id]
        );
        await logEvent(c.id, user, "BGC_UPDATED", { note: `Background check: ${vals[0]}` });
        return ok(reply, "Background check saved");
    } catch (err) {
        console.error("SavePipelineBgc error:", err);
        return fail(reply, "Failed to save background check. Please try again.");
    }
};

/** Background checks of placed / completed candidates (BGC screen). */
const GetPipelineBgc = async (req, reply) => {
    try {
        await ensurePipelineTables();
        const user = req.userdata;
        if (!(await canSeeCandidates(user))) return fail(reply, "You do not have permission to view candidate background checks. Ask an Admin to allow it.", 403);
        const rows = await excuteQuery(`
            SELECT c.id AS candidate_id, c.name, c.job_role, c.placement_client, c.placement_start_date, c.stage,
                   COALESCE(b.status, 'PENDING') AS status, b.employment_check, b.education_check, b.identity_check,
                   b.criminal_check, b.vendor, b.notes, b.date_updated
            FROM pipeline_candidates c
            LEFT JOIN pipeline_bgc b ON b.candidate_id = c.id
            WHERE c.stage IN ('PLACED', 'COMPLETED') OR b.id IS NOT NULL
            ORDER BY c.date_updated DESC
        `);
        return ok(reply, "Background checks loaded", (rows || []).map(fixDates));
    } catch (err) {
        console.error("GetPipelineBgc error:", err);
        return fail(reply, "Failed to load background checks.");
    }
};

/**
 * Move a candidate to Placement (the PLACED stage): they finished and got a job offer.
 * Who: Admin, Sub Admin (both type 1), Managers (type 3) and the Sales team (type 4, team SALES); HR and everyone else are refused.
 * Admin and Managers do it from the Users screen ({ candidate_user_id }), the Sales team from the Sales page ({ sale_id }).
 * Unlike a normal step it may come from any open stage: the person moving it confirms the job offer and can add a note.
 * POST /moveToPlacement { candidate_user_id | sale_id | pipeline_id, note? }
 */
const canMoveToPlacement = (u) => {
    const t = Number(u?.type);
    return t === 1 || t === 3 || (t === 4 && String(u?.team || "").toUpperCase() === "SALES");
};
const MoveToPlacement = async (req, reply) => {
    try {
        const user = req.userdata;
        if (!canMoveToPlacement(user)) return fail(reply, "Only Admin, Sub Admin, Managers and the Sales team can move a candidate to Placement.", 403);
        await ensurePipelineTables();
        const d = body(req);
        let c = null;
        const saleId = parseInt(d.sale_id, 10) || 0;
        if (saleId) {
            const [row] = await excuteQuery("SELECT id FROM pipeline_candidates WHERE sales_lead_id = ? ORDER BY id DESC LIMIT 1", [saleId]).catch(() => []);
            if (!row) return fail(reply, "This sale has no pipeline record yet, so it cannot go to Placement. Close the deal first so the candidate is added to the pipeline.");
            c = await loadCandidate(row.id);
        } else if (Number(user.type) === 4) {
            // the Sales team moves candidates from their Sales page only
            return fail(reply, "Move the candidate from the Sales page.", 403);
        } else {
            c = await resolveCandidate({ pipeline_id: d.pipeline_id, candidate_user_id: d.candidate_user_id }, user);
            if (c && !c.id) return fail(reply, `${c.name} has no pipeline record yet, so they cannot go to Placement. Assign staff to them or add them from Sales first.`);
        }
        if (!c) return fail(reply, "Candidate not found.", 404);
        if (c.stage === "PLACED") return fail(reply, `${c.name} is already in Placement.`);
        if (c.stage === "COMPLETED") return fail(reply, `${c.name} has already completed placement.`);
        if (c.stage === "DROPPED") return fail(reply, `${c.name} was dropped. Reopen them before moving to Placement.`);

        const note = String(d.note || "").trim();
        await excuteQuery("UPDATE pipeline_candidates SET stage = 'PLACED', drop_reason = NULL WHERE id = ?", [c.id]);
        await Link.ensureResumeFor(c.id).catch(() => { });
        await logEvent(c.id, user, "MOVED", { from: c.stage, to: "PLACED", note: note ? `Moved to Placement: ${note}` : "Moved to Placement" });
        if (global.io) global.io.to("admin").to("super").to("master").emit("pipeline_updated", { id: c.id, stage: "PLACED" });
        return ok(reply, `${c.name} moved to Placement`, { id: c.id, stage: "PLACED", from: c.stage });
    } catch (err) {
        console.error("MoveToPlacement error:", err);
        return fail(reply, "Could not move the candidate to Placement. Please try again.");
    }
};

module.exports = {
    canView,
    visibilitySql,
    loadCandidate,
    STAGES,
    FLOW,
    gateError,
    ensurePipelineTables,
    GetPipeline,
    MoveToPlacement,
    GetPipelineCandidate,
    CreatePipelineCandidate,
    UpdatePipelineCandidate,
    MovePipelineCandidate,
    AssignRecruiter,
    AssignCandidates,
    GetCandidateAssignment,
    SetCandidateAssignees,
    GetRecruiters,
    AddPipelinePayment,
    DeletePipelinePayment,
    AddPipelineSubmission,
    SavePipelineBgc,
    GetPipelineBgc,
};
