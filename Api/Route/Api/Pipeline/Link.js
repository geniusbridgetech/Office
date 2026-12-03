/**
 * Pipeline ⇄ existing modules.
 * One person = one Sales lead (sales_lead) → one Resumes row (candidate_resumes) → Marketing rows
 * (resume_marketing_history). The pipeline row (pipeline_candidates) only tracks the step, the
 * Compliance / Placement details and the recruiter, and keeps a copy of the contact details in sync.
 *
 *   Sales entry created      → pipeline row at SALES (automatic)
 *   Sales entry edited       → name / phone / email / role / visa updated everywhere
 *   Moves to RESUME or later → Resumes row created (same resume file)
 *   Resumes row edited       → name / phone / email / role / resume updated everywhere
 *   Resumes row added there  → pipeline row at RESUME (automatic)
 *   Marketing entry added    → linked to the person's pipeline row
 */
const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");

const firstAmount = (v) => {
    const m = String(v || "").match(/\d[\d,]*(?:\.\d+)?/);
    return m ? Number(m[0].replace(/,/g, "")) : null;
};
const clip = (v, n) => (v === null || v === undefined ? null : String(v).slice(0, n));

let columnsReady = null;
const ensureLinkColumns = () => {
    if (!columnsReady) {
        columnsReady = (async () => {
            await excuteQuery("ALTER TABLE pipeline_candidates ADD COLUMN resume_candidate_id INT NULL").catch(() => { });
            await excuteQuery("ALTER TABLE pipeline_candidates ADD INDEX idx_pc_resume (resume_candidate_id)").catch(() => { });
            await excuteQuery("ALTER TABLE candidate_resumes ADD COLUMN pipeline_id INT NULL").catch(() => { });
            await excuteQuery("ALTER TABLE resume_marketing_history ADD COLUMN pipeline_id INT NULL").catch(() => { });
        })();
    }
    return columnsReady;
};

const logEvent = (candidateId, userId, userName, event, note, to = null) =>
    excuteQuery("INSERT INTO pipeline_events (candidate_id, event, to_stage, note, user_id, user_name) VALUES (?, ?, ?, ?, ?, ?)",
        [candidateId, event, to, note, userId || null, userName || "System"]).catch(() => { });

/** A Sales entry starts the person's pipeline (once). Returns the pipeline id. */
const createForLead = async (leadId, user = null, overrides = {}) => {
    await ensureLinkColumns();
    const existing = await excuteQuery("SELECT id FROM pipeline_candidates WHERE sales_lead_id = ? LIMIT 1", [leadId]);
    if (existing?.length) return existing[0].id;
    const l = (await excuteQuery("SELECT * FROM sales_lead WHERE id = ? LIMIT 1", [leadId]))?.[0];
    if (!l || l.status === "DELETED") return null;
    const res = await excuteQuery(
        `INSERT INTO pipeline_candidates (name, email, phone, job_role, visa, linkedin_url, location, notes, deal_amount, sales_lead_id, stage, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SALES', ?)`,
        [clip(l.candidate_name, 255), l.email || null, l.contact_number || null, l.job_role || null, l.visa || null, l.linkedin_url || null,
            overrides.location || null, overrides.notes ?? l.notes ?? null, overrides.deal_amount ?? firstAmount(l.amount), l.id, user?.id || l.created_by || null]
    );
    await logEvent(res.insertId, user?.id, user?.name || user?.username, "CREATED", `From Sales entry #${l.id}`, "SALES");
    return res.insertId;
};

/** Copy the person's contact details from the pipeline row to the linked Resumes and Marketing rows. */
const spread = async (p) => {
    if (p.resume_candidate_id) {
        await excuteQuery("UPDATE candidate_resumes SET name = ?, role = COALESCE(?, role), email = COALESCE(?, email), phone = COALESCE(?, phone) WHERE id = ?",
            [p.name, p.job_role, p.email, p.phone, p.resume_candidate_id]);
    }
    await excuteQuery(`UPDATE resume_marketing_history SET candidate_name = ?, candidate_role = COALESCE(?, candidate_role), candidate_email = COALESCE(?, candidate_email),
        candidate_phone = COALESCE(?, candidate_phone) WHERE pipeline_id = ?`, [p.name, p.job_role, p.email, p.phone, p.id]);
};

/** Sales entry edited → same person everywhere. */
const syncFromLead = async (leadId) => {
    await ensureLinkColumns();
    const l = (await excuteQuery("SELECT * FROM sales_lead WHERE id = ? LIMIT 1", [leadId]))?.[0];
    if (!l) return;
    const pid = (await excuteQuery("SELECT id FROM pipeline_candidates WHERE sales_lead_id = ? LIMIT 1", [leadId]))?.[0]?.id || await createForLead(leadId);
    if (!pid) return;
    await excuteQuery("UPDATE pipeline_candidates SET name = ?, email = ?, phone = ?, job_role = ?, visa = ?, linkedin_url = ? WHERE id = ?",
        [clip(l.candidate_name, 255), l.email || null, l.contact_number || null, l.job_role || null, l.visa || null, l.linkedin_url || null, pid]);
    const p = (await excuteQuery("SELECT * FROM pipeline_candidates WHERE id = ?", [pid]))?.[0];
    if (p) await spread(p);
};

/** Sales entry deleted → a person still at the Sales step is dropped (later steps keep going). */
const leadDeleted = async (leadId, user = null) => {
    const p = (await excuteQuery("SELECT id, stage FROM pipeline_candidates WHERE sales_lead_id = ? LIMIT 1", [leadId]))?.[0];
    if (p && p.stage === "SALES") {
        await excuteQuery("UPDATE pipeline_candidates SET stage = 'DROPPED', drop_reason = 'Sales entry deleted' WHERE id = ?", [p.id]);
        await logEvent(p.id, user?.id, user?.name || user?.username, "DROPPED", "Sales entry deleted", "DROPPED");
    }
};

/** Reaching the Resume step → the person gets their row in the Resumes screen. Returns its id. */
const ensureResumeFor = async (pipelineId) => {
    await ensureLinkColumns();
    const p = (await excuteQuery("SELECT * FROM pipeline_candidates WHERE id = ?", [pipelineId]))?.[0];
    if (!p) return null;
    if (p.resume_candidate_id) return p.resume_candidate_id;
    const res = await excuteQuery(
        `INSERT INTO candidate_resumes (cand_code, name, role, dept, email, phone, status, applied_date, resume_url, notes, created_by, pipeline_id)
         VALUES (?, ?, ?, 'Engineering & Tech', ?, ?, 'NEW', ${await CT.sqlToday()}, ?, ?, ?, ?)`,
        [`CAN-P${p.id}`, p.name, p.job_role || "", p.email || "", p.phone || "", p.resume_url || "", p.visa ? `Visa: ${p.visa}` : "", p.created_by || null, p.id]
    );
    await excuteQuery("UPDATE pipeline_candidates SET resume_candidate_id = ? WHERE id = ?", [res.insertId, p.id]);
    await excuteQuery("UPDATE resume_marketing_history SET candidate_id = ?, cand_code = ? WHERE pipeline_id = ? AND candidate_id IS NULL", [res.insertId, `CAN-P${p.id}`, p.id]);
    return res.insertId;
};

/** A Resumes row added directly in the Resumes screen → the person appears in Pipeline at the Resume step. */
const createForResume = async (resumeId, user = null) => {
    await ensureLinkColumns();
    const r = (await excuteQuery("SELECT * FROM candidate_resumes WHERE id = ?", [resumeId]))?.[0];
    if (!r) return null;
    if (r.pipeline_id) return r.pipeline_id;
    const mk = await excuteQuery("SELECT status FROM resume_marketing_history WHERE candidate_id = ?", [r.id]);
    const stage = String(r.status).toUpperCase() === "HIRED" || (mk || []).some((m) => m.status === "PLACED") ? "PLACED" : mk?.length ? "MARKETING" : "RESUME";
    const res = await excuteQuery(
        `INSERT INTO pipeline_candidates (name, email, phone, job_role, resume_url, resume_name, stage, resume_candidate_id, created_by, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [clip(r.name, 255), r.email || null, r.phone || null, r.role || null, r.resume_url || null, r.resume_url ? `${String(r.name).replace(/\s+/g, "_")}_Resume` : null,
            stage, r.id, user?.id || r.created_by || null, "Added from the Resumes screen"]
    );
    await excuteQuery("UPDATE candidate_resumes SET pipeline_id = ? WHERE id = ?", [res.insertId, r.id]);
    await excuteQuery("UPDATE resume_marketing_history SET pipeline_id = ? WHERE candidate_id = ? AND pipeline_id IS NULL", [res.insertId, r.id]);
    await logEvent(res.insertId, user?.id, user?.name || user?.username, "CREATED", `From Resumes (${r.cand_code || r.id})`, stage);
    return res.insertId;
};

/** Resumes row edited → same person everywhere (pipeline, Sales entry, Marketing rows). */
const syncFromResume = async (resumeId) => {
    await ensureLinkColumns();
    const r = (await excuteQuery("SELECT * FROM candidate_resumes WHERE id = ?", [resumeId]))?.[0];
    if (!r) return;
    const pid = r.pipeline_id || (await excuteQuery("SELECT id FROM pipeline_candidates WHERE resume_candidate_id = ? LIMIT 1", [r.id]))?.[0]?.id || await createForResume(r.id);
    if (!pid) return;
    await excuteQuery("UPDATE pipeline_candidates SET name = ?, email = ?, phone = ?, job_role = ?, resume_url = COALESCE(NULLIF(?, ''), resume_url) WHERE id = ?",
        [clip(r.name, 255), r.email || null, r.phone || null, r.role || null, r.resume_url || "", pid]);
    const p = (await excuteQuery("SELECT * FROM pipeline_candidates WHERE id = ?", [pid]))?.[0];
    if (!p) return;
    if (p.sales_lead_id) {
        await excuteQuery("UPDATE sales_lead SET candidate_name = ?, email = ?, contact_number = ?, job_role = ? WHERE id = ?",
            [String(r.name || "").toUpperCase(), r.email || null, r.phone || null, r.role || null, p.sales_lead_id]);
    }
    await excuteQuery(`UPDATE resume_marketing_history SET candidate_name = ?, candidate_role = ?, candidate_email = ?, candidate_phone = ? WHERE pipeline_id = ? OR candidate_id = ?`,
        [r.name, r.role, r.email, r.phone, p.id, r.id]);
};

/** Pipeline details edited → push contact details and resume to the Sales entry and the Resumes row. */
const pushToSources = async (pipelineId, changed = []) => {
    await ensureLinkColumns();
    const p = (await excuteQuery("SELECT * FROM pipeline_candidates WHERE id = ?", [pipelineId]))?.[0];
    if (!p) return;
    const contact = ["name", "email", "phone", "job_role", "visa", "linkedin_url"].some((f) => changed.includes(f));
    if (contact && p.sales_lead_id) {
        await excuteQuery("UPDATE sales_lead SET candidate_name = ?, email = ?, contact_number = ?, job_role = ?, visa = ?, linkedin_url = ? WHERE id = ?",
            [String(p.name || "").toUpperCase(), p.email, p.phone, p.job_role, p.visa, p.linkedin_url, p.sales_lead_id]);
    }
    if (p.resume_candidate_id && changed.includes("resume_url")) {
        await excuteQuery("UPDATE candidate_resumes SET resume_url = ? WHERE id = ?", [p.resume_url || "", p.resume_candidate_id]);
    }
    if (contact) await spread(p);
};

/** A Marketing entry → linked to the person (by their Resumes row). */
const linkMarketing = async (marketingId) => {
    await ensureLinkColumns();
    const m = (await excuteQuery("SELECT id, candidate_id, pipeline_id FROM resume_marketing_history WHERE id = ?", [marketingId]))?.[0];
    if (!m || m.pipeline_id || !m.candidate_id) return;
    const pid = (await excuteQuery("SELECT id FROM pipeline_candidates WHERE resume_candidate_id = ? LIMIT 1", [m.candidate_id]))?.[0]?.id
        || await createForResume(m.candidate_id);
    if (pid) await excuteQuery("UPDATE resume_marketing_history SET pipeline_id = ? WHERE id = ?", [pid, m.id]);
};

/** One-time catch-up: every existing Sales entry and Resumes row gets its pipeline row; Marketing rows are linked. */
const backfill = async () => {
    await ensureLinkColumns();
    // People added in the old Pipeline "New candidate" form get their Sales entry
    const orphans = await excuteQuery("SELECT * FROM pipeline_candidates WHERE sales_lead_id IS NULL AND resume_candidate_id IS NULL").catch(() => []);
    for (const p of orphans || []) {
        const when = new Date(p.date_created || Date.now());
        const res = await excuteQuery(
            `INSERT INTO sales_lead (lead_date, lead_by, call_by, linkedin_id, candidate_name, job_role, visa, contact_number, feedback, linkedin_url, email, amount, month, notes, created_by, date_created)
             VALUES (?, 'Pipeline', 'Pipeline', 'Pipeline', ?, ?, ?, ?, 'Interested', ?, ?, ?, ?, ?, ?, ?)`,
            [when.toLocaleDateString("en-US"), String(p.name || "").toUpperCase(), p.job_role, p.visa, p.phone, p.linkedin_url, p.email,
                p.deal_amount ? "$" + Number(p.deal_amount) : "", when.toLocaleString("en-US", { month: "long" }), p.notes, p.created_by, when]
        );
        await excuteQuery("UPDATE pipeline_candidates SET sales_lead_id = ? WHERE id = ?", [res.insertId, p.id]);
    }
    const leads = await excuteQuery("SELECT l.id FROM sales_lead l LEFT JOIN pipeline_candidates p ON p.sales_lead_id = l.id WHERE p.id IS NULL AND l.status <> 'DELETED'").catch(() => []);
    for (const l of leads || []) await createForLead(l.id);
    // Pipeline rows that already reached Resume or later but have no Resumes row yet
    const late = await excuteQuery("SELECT id FROM pipeline_candidates WHERE resume_candidate_id IS NULL AND stage IN ('RESUME','MARKETING','PLACED','COMPLETED')").catch(() => []);
    for (const p of late || []) await ensureResumeFor(p.id);
    const resumes = await excuteQuery("SELECT r.id FROM candidate_resumes r LEFT JOIN pipeline_candidates p ON p.resume_candidate_id = r.id WHERE p.id IS NULL").catch(() => []);
    for (const r of resumes || []) await createForResume(r.id);
    const mk = await excuteQuery("SELECT id FROM resume_marketing_history WHERE pipeline_id IS NULL AND candidate_id IS NOT NULL").catch(() => []);
    for (const m of mk || []) await linkMarketing(m.id);
    return { orphans: (orphans || []).length, leads: (leads || []).length, resumes: (resumes || []).length, marketing: (mk || []).length };
};

module.exports = { ensureLinkColumns, createForLead, syncFromLead, leadDeleted, ensureResumeFor, createForResume, syncFromResume, pushToSources, linkMarketing, backfill, firstAmount };
