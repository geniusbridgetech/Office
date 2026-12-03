const { excuteQuery } = require("../../../Database/db");
const { isManagement } = require("../../../Utils/Security");

/**
 * A recruiter's candidates: everyone assigned to them (Users → candidate → Assign), or whose recruiter they are.
 * Each comes with the profile (contact, role, visa, location, LinkedIn, skills, step), their Candidate login,
 * the agreements' state and a CV summary. Management can ask for one recruiter's list with { user_id }.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });

const STAGE_LABEL = { SALES: "Sales", COMPLIANCE: "Compliance", RESUME: "Resume", MARKETING: "Marketing", PLACED: "Placed", COMPLETED: "Completed", DROPPED: "Dropped" };

/** Is this staff member assigned to (or the recruiter of) this pipeline record? */
const isAssigned = async (userId, pipelineId) => {
    const r = await excuteQuery(
        `SELECT 1 FROM pipeline_candidates c WHERE c.id = ? AND (c.recruiter_id = ?
            OR EXISTS (SELECT 1 FROM pipeline_assignees pa WHERE pa.candidate_id = c.id AND pa.user_id = ?)) LIMIT 1`,
        [pipelineId, userId, userId]).catch(() => []);
    return !!r?.length;
};

const GetMyCandidates = async (req, reply) => {
    try {
        const me = req.userdata || {};
        if (Number(me.type) === 5) return fail(reply, "Not available", 403);
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        await require("../Cvs/Cvs").ensureTables();
        await require("../Agreements/Agreements").ensureTables();
        await require("../Portal/Portal").ensureTables();
        const d = body(req);
        const forUser = isManagement(me.type) && parseInt(d.user_id, 10) ? parseInt(d.user_id, 10) : Number(me.id);

        const rows = await excuteQuery(
            `SELECT c.id, c.name, c.email, c.phone, c.job_role, c.visa, c.location, c.linkedin_url, c.skills, c.stage,
                    c.placement_client, c.placement_job_title, c.placement_start_date, c.agreement_signed, c.placement_agreement_signed,
                    c.sales_lead_id, c.date_created,
                    (SELECT MIN(pa.assigned_on) FROM pipeline_assignees pa WHERE pa.candidate_id = c.id AND pa.user_id = ?) AS assigned_on,
                    (SELECT COALESCE(NULLIF(ab.name, ''), ab.username) FROM pipeline_assignees pa JOIN user ab ON ab.id = pa.assigned_by
                        WHERE pa.candidate_id = c.id AND pa.user_id = ? LIMIT 1) AS assigned_by_name,
                    s.lead_by, s.month AS sales_month,
                    cp.user_id AS login_id, u.username AS login_username, u.status AS login_status
             FROM pipeline_candidates c
             LEFT JOIN sales_lead s ON s.id = c.sales_lead_id
             LEFT JOIN candidate_portal cp ON cp.pipeline_id = c.id
             LEFT JOIN user u ON u.id = cp.user_id
             WHERE c.stage <> 'DROPPED' AND (c.recruiter_id = ?
                OR EXISTS (SELECT 1 FROM pipeline_assignees pa WHERE pa.candidate_id = c.id AND pa.user_id = ?))
             ORDER BY assigned_on DESC, c.id DESC`,
            [forUser, forUser, forUser, forUser]);
        const ids = rows.map((r) => r.id);
        const cvs = ids.length ? await excuteQuery(
            `SELECT pipeline_id, SUM(kind = 'ORIGINAL') AS orig, MAX(CASE WHEN kind = 'COMPANY' THEN version ELSE 0 END) AS v
             FROM candidate_cvs WHERE pipeline_id IN (?) GROUP BY pipeline_id`, [ids]) : [];
        const ags = ids.length ? await excuteQuery(
            "SELECT pipeline_id, kind, status FROM candidate_agreements WHERE status <> 'CANCELLED' AND pipeline_id IN (?) ORDER BY id", [ids]) : [];
        const cvBy = Object.fromEntries((cvs || []).map((c) => [c.pipeline_id, c]));
        const creds = await require("../Credentials/Credentials").completeness(ids).catch(() => new Map());
        const agBy = {};
        for (const g of ags || []) (agBy[g.pipeline_id] = agBy[g.pipeline_id] || {})[g.kind === "FINAL" ? "final" : "joining"] = g.status;

        return ok(reply, rows.map((r) => ({
            pipeline_id: r.id, name: r.name, email: r.email || "", phone: r.phone || "", job_role: r.job_role || "", visa: r.visa || "",
            location: r.location || "", linkedin_url: r.linkedin_url || "", skills: r.skills || "",
            stage: r.stage, stage_label: STAGE_LABEL[r.stage] || r.stage,
            placement: r.placement_client || r.placement_job_title ? { client: r.placement_client || "", job_title: r.placement_job_title || "", start_date: r.placement_start_date } : null,
            assigned_on: r.assigned_on, assigned_by: r.assigned_by_name || "", sales_rep: r.lead_by || "", added_on: r.date_created,
            login: r.login_id ? { id: r.login_id, username: r.login_username, active: Number(r.login_status) === 1 } : null,
            joining_agreement: agBy[r.id]?.joining || (Number(r.agreement_signed) === 1 ? "SIGNED" : ""),
            final_agreement: agBy[r.id]?.final || (Number(r.placement_agreement_signed) === 1 ? "SIGNED" : ""),
            cv_versions: Number(cvBy[r.id]?.v) || 0,
            credentials: creds.get(Number(r.id)) || { filled: 0, total: 26 }, // the original CV is not shown to recruiters
        })), "Candidates");
    } catch (e) {
        console.error("[Recruiter] candidates", e.message);
        return fail(reply, "Could not load your candidates");
    }
};

module.exports = { isAssigned, GetMyCandidates };
