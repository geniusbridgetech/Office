const { excuteQuery } = require("../../../Database/db");
const { notify } = require("../../../Utils/Notify");
const once = require("../../../Utils/once");
const { saveUpload } = require("../Office/common");
const { isManagement } = require("../../../Utils/Security");

/**
 * Candidate portal. A Candidate (user type 5) signs in and sees only their own application,
 * the documents they uploaded, and the staff assigned to them (to chat or mail with).
 * They never see other candidates, the pipeline board, or any staff page — see CANDIDATE_ROUTES below,
 * which the Token middleware enforces for every request.
 */
const CANDIDATE = 5;
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });

/** The only API routes a Candidate may call. Everything else is refused before it runs. */
const CANDIDATE_ROUTES = new Set([
    // their own ID card (Profile)
    "/getMyIdCard",
    // portal
    "/getMyApplication", "/getMyDocuments", "/uploadMyDocument", "/deleteMyDocument", "/getMyContacts",
    // their CVs: upload the original once, see it and the company's current CV
    "/getCandidateCvs", "/uploadCandidateCv", "/candidateCvFile",
    // their job interviews (with the meeting link) and their daily report from the recruiters' work reports
    "/getCandidateInterviews", "/getMyDailyReports",
    // their pending tasks: see them and answer them
    "/getCandidateTasks", "/getMyPendingTaskCount", "/respondCandidateTask",
    // chat with assigned staff (the chat routes themselves also filter for candidates)
    "/getChatConversations", "/getChatMessages", "/sendChatMessage", "/editChatMessage", "/deleteChatMessage", "/reactChatMessage",
    "/starChatMessage", "/markChatRead", "/getChatPresence", "/getChatUsers", "/createDirectChat", "/uploadChatAttachment", "/getChatActivity",
    "/getCallConfig", "/getMeeting",
    // mail, docs, sheets
    "/getMailbox", "/getMailThread", "/sendMail", "/saveMailDraft", "/getMailDraft", "/deleteMailDraft", "/updateMailThreads", "/getMailCounts",
    "/saveMailLabel", "/deleteMailLabel", "/getMailSettings", "/saveMailSettings", "/getMailContacts",
    "/listOfficeFiles", "/createOfficeFile", "/getOfficeFile", "/saveOfficeFile", "/renameOfficeFile", "/starOfficeFile", "/trashOfficeFile",
    "/deleteOfficeFile", "/copyOfficeFile", "/getOfficeFileShares", "/shareOfficeFile", "/setOfficeFileVisibility", "/uploadOfficeFile",
    // own profile
    "/editUser", "/system_log_store",
]);

const DOC_KINDS = ["RESUME", "ID", "VISA", "EDUCATION", "EXPERIENCE", "CERTIFICATE", "OTHER"];

const ensureTables = once(async () => {
    // Shared with the Pipeline (multi-staff assignment); created here too so portal queries never miss it
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS pipeline_assignees (
            candidate_id INT NOT NULL,
            user_id INT NOT NULL,
            assigned_by INT NULL,
            assigned_on DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (candidate_id, user_id),
            INDEX idx_pa_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`).catch(() => { });
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_portal (
            user_id INT NOT NULL PRIMARY KEY,
            pipeline_id INT NULL,
            created_by INT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_cp_pipeline (pipeline_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_documents (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            pipeline_id INT NULL,
            kind VARCHAR(20) NOT NULL DEFAULT 'OTHER',
            name VARCHAR(255) NOT NULL,
            url VARCHAR(255) NOT NULL,
            size VARCHAR(20) NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'RECEIVED',
            review_note TEXT NULL,
            reviewed_by_name VARCHAR(100) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_reviewed DATETIME NULL,
            INDEX idx_cd_user (user_id),
            INDEX idx_cd_pipeline (pipeline_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** The candidate's portal link: { pipeline_id, created_by } (or null). */
const portalOf = async (userId) => {
    await ensureTables();
    const [p] = await excuteQuery("SELECT pipeline_id, created_by FROM candidate_portal WHERE user_id = ?", [userId]);
    return p || null;
};

/** The pipeline record linked to a Candidate login, or null. */
const linkedPipelineId = async (userId) => (await portalOf(userId))?.pipeline_id || null;

/** Staff a candidate may talk to: whoever made their login, their recruiter, whoever added them to the pipeline, and their assigned staff. */
const contactIdsOf = async (candidateUserId) => {
    const p = await portalOf(candidateUserId);
    const ids = new Set();
    if (p?.created_by) ids.add(Number(p.created_by));
    if (p?.pipeline_id) {
        const [c] = await excuteQuery("SELECT recruiter_id, created_by FROM pipeline_candidates WHERE id = ?", [p.pipeline_id]).catch(() => []);
        if (c?.recruiter_id) ids.add(Number(c.recruiter_id));
        if (c?.created_by) ids.add(Number(c.created_by));
        const assigned = await excuteQuery("SELECT user_id FROM pipeline_assignees WHERE candidate_id = ?", [p.pipeline_id]).catch(() => []);
        for (const a of assigned || []) ids.add(Number(a.user_id));
    }
    ids.delete(Number(candidateUserId));
    if (!ids.size) return [];
    const rows = await excuteQuery(`SELECT id FROM user WHERE id IN (${[...ids].map(() => "?").join(",")}) AND status = 1 AND type <> ${CANDIDATE}`, [...ids]);
    return rows.map((r) => Number(r.id));
};

/** Candidates a staff member may see in chat: all of them for management, otherwise only the ones assigned to them. */
const candidateIdsFor = async (staff) => {
    await ensureTables();
    if (isManagement(staff.type)) return null; // null = every candidate
    const rows = await excuteQuery(
        `SELECT cp.user_id FROM candidate_portal cp LEFT JOIN pipeline_candidates c ON c.id = cp.pipeline_id
         WHERE cp.created_by = ? OR c.recruiter_id = ? OR c.created_by = ?
            OR EXISTS (SELECT 1 FROM pipeline_assignees pa WHERE pa.candidate_id = cp.pipeline_id AND pa.user_id = ?)`,
        [staff.id, staff.id, staff.id, staff.id]
    ).catch(() => []);
    return rows.map((r) => Number(r.user_id));
};

/** May these two people chat directly? Candidates only with their assigned staff, never with each other. */
const canDirectChat = async (a, b) => {
    const ca = Number(a.type) === CANDIDATE; const cb = Number(b.type) === CANDIDATE;
    if (!ca && !cb) return true;
    if (ca && cb) return false;
    const cand = ca ? a : b; const staff = ca ? b : a;
    return (await contactIdsOf(cand.id)).includes(Number(staff.id));
};

/** Links a new Candidate login to their pipeline record (the one chosen, or the one with the same email). */
const linkLogin = async ({ userId, email, pipelineId, createdBy }) => {
    await ensureTables();
    let pid = pipelineId ? parseInt(pipelineId, 10) : null;
    if (pid) {
        const [c] = await excuteQuery("SELECT id FROM pipeline_candidates WHERE id = ?", [pid]).catch(() => []);
        if (!c) pid = null;
    }
    if (!pid && email) {
        const [c] = await excuteQuery("SELECT id FROM pipeline_candidates WHERE LOWER(email) = LOWER(?) AND email <> '' ORDER BY id DESC LIMIT 1", [String(email)]).catch(() => []);
        pid = c?.id || null;
    }
    if (pid) {
        // one login per pipeline record
        const [taken] = await excuteQuery("SELECT user_id FROM candidate_portal WHERE pipeline_id = ? AND user_id <> ?", [pid, userId]);
        if (taken) pid = null;
    }
    await excuteQuery(
        "INSERT INTO candidate_portal (user_id, pipeline_id, created_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE pipeline_id = VALUES(pipeline_id)",
        [userId, pid, createdBy || null]
    );
    return pid;
};

/* ------------------------------------------------------------ candidate endpoints */
const STAGE_STEPS = ["SALES", "COMPLIANCE", "RESUME", "MARKETING", "PLACED", "COMPLETED"];
const STAGE_LABEL = { SALES: "Onboarding", COMPLIANCE: "Documents & agreement", RESUME: "Resume", MARKETING: "Marketing to clients", PLACED: "Placed", COMPLETED: "Completed", DROPPED: "On hold" };

const GetMyApplication = async (req, reply) => {
    try {
        const me = req.userdata;
        const p = await portalOf(me.id);
        if (!p?.pipeline_id) return ok(reply, { linked: false });
        const [c] = await excuteQuery(
            `SELECT id, name, email, phone, job_role, visa, location, stage, resume_name, placement_client, placement_job_title, placement_start_date,
                    recruiter_id, date_created, date_updated FROM pipeline_candidates WHERE id = ?`,
            [p.pipeline_id]
        );
        if (!c) return ok(reply, { linked: false });
        // What the candidate may see: their steps, submissions (client + job + status), and a few milestones — no rates, payments or internal notes
        const subs = await excuteQuery(
            `SELECT client_name, job_title, platform, status, submission_date, date_created FROM resume_marketing_history
             WHERE pipeline_id = ? ORDER BY id DESC LIMIT 100`, [c.id]
        ).catch(() => []);
        const events = await excuteQuery(
            `SELECT event, from_stage, to_stage, date_created FROM pipeline_events WHERE candidate_id = ? AND event IN ('CREATED','MOVED','STAGE','PLACED') ORDER BY id DESC LIMIT 30`, [c.id]
        ).catch(() => []);
        const [bgc] = await excuteQuery("SELECT status FROM pipeline_bgc WHERE candidate_id = ?", [c.id]).catch(() => []);
        const [rec] = c.recruiter_id ? await excuteQuery("SELECT id, name FROM user WHERE id = ?", [c.recruiter_id]) : [];
        return ok(reply, {
            linked: true,
            name: c.name, job_role: c.job_role, location: c.location, visa: c.visa,
            stage: c.stage, stage_label: STAGE_LABEL[c.stage] || c.stage,
            steps: STAGE_STEPS.map((s) => ({ id: s, label: STAGE_LABEL[s] })),
            step_index: STAGE_STEPS.indexOf(c.stage),
            placement: c.stage === "PLACED" || c.stage === "COMPLETED" ? { client: c.placement_client, job_title: c.placement_job_title, start_date: c.placement_start_date } : null,
            background_check: bgc?.status || null,
            recruiter: rec ? { id: rec.id, name: rec.name } : null,
            submissions: subs.map((s) => ({ client: s.client_name || "A client", job_title: s.job_title, status: s.status, date: s.submission_date || s.date_created })),
            timeline: events.map((e) => ({ to: STAGE_LABEL[e.to_stage] || e.to_stage, event: e.event, date: e.date_created })),
            updated: c.date_updated,
        });
    } catch (e) {
        console.error("[Portal] GetMyApplication", e.message);
        return fail(reply, "Could not load your application");
    }
};

const docRow = (d) => ({ id: d.id, kind: d.kind, name: d.name, url: d.url, size: d.size, status: d.status, review_note: d.review_note, reviewed_by_name: d.reviewed_by_name, date: d.date_created, date_reviewed: d.date_reviewed });

const GetMyDocuments = async (req, reply) => {
    try {
        await ensureTables();
        const rows = await excuteQuery("SELECT * FROM candidate_documents WHERE user_id = ? ORDER BY id DESC", [req.userdata.id]);
        return ok(reply, rows.map(docRow));
    } catch (e) {
        return fail(reply, "Could not load your documents");
    }
};

const UploadMyDocument = async (req, reply) => {
    try {
        await ensureTables();
        const { base64, filename, kind } = body(req);
        if (!base64 || !filename) return fail(reply, "Choose a file to upload");
        const k = DOC_KINDS.includes(String(kind).toUpperCase()) ? String(kind).toUpperCase() : "OTHER";
        const count = await excuteQuery("SELECT COUNT(*) n FROM candidate_documents WHERE user_id = ?", [req.userdata.id]);
        if (count[0].n >= 50) return fail(reply, "You can keep up to 50 documents. Delete one first.");
        const m = String(base64).match(/^data:[^;,]*;base64,(.+)$/);
        let file;
        try { file = saveUpload(Buffer.from(m ? m[1] : String(base64), "base64"), filename); } catch (e) { return fail(reply, e.message); }
        const p = await portalOf(req.userdata.id);
        const r = await excuteQuery(
            "INSERT INTO candidate_documents (user_id, pipeline_id, kind, name, url, size) VALUES (?, ?, ?, ?, ?, ?)",
            [req.userdata.id, p?.pipeline_id || null, k, file.name, file.url, file.size]
        );
        // A new resume also becomes the resume on their pipeline record, so the team has the latest one
        if (k === "RESUME" && p?.pipeline_id) {
            await excuteQuery("UPDATE pipeline_candidates SET resume_url = ?, resume_name = ? WHERE id = ?", [file.url, file.name, p.pipeline_id]).catch(() => { });
        }
        await notify(await contactIdsOf(req.userdata.id), { title: "New document", message: `${req.userdata.name || req.userdata.username} uploaded ${file.name}`, kind: "document", link: "/Pipeline" });
        const [d] = await excuteQuery("SELECT * FROM candidate_documents WHERE id = ?", [r.insertId]);
        return ok(reply, docRow(d), "Uploaded");
    } catch (e) {
        console.error("[Portal] UploadMyDocument", e.message);
        return fail(reply, "Could not upload the file");
    }
};

const DeleteMyDocument = async (req, reply) => {
    try {
        await ensureTables();
        const id = parseInt(body(req).id, 10);
        const r = await excuteQuery("DELETE FROM candidate_documents WHERE id = ? AND user_id = ? AND status <> 'APPROVED'", [id, req.userdata.id]);
        if (!r.affectedRows) return fail(reply, "This document can’t be removed (approved documents stay on file)");
        return ok(reply, { id }, "Removed");
    } catch (e) {
        return fail(reply, "Could not remove the document");
    }
};

const GetMyContacts = async (req, reply) => {
    try {
        const ids = await contactIdsOf(req.userdata.id);
        if (!ids.length) return ok(reply, []);
        const rows = await excuteQuery(`SELECT id, name, username, department, team, type FROM user WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
        // the database's old default department is the text 'All Departments' with its quote marks
        for (const r of rows || []) if (r.department) r.department = String(r.department).replace(/^'+|'+$/g, "");
        return ok(reply, rows);
    } catch (e) {
        return fail(reply, "Could not load your contacts");
    }
};

/* ------------------------------------------------------------ staff endpoints */
/** Documents a candidate uploaded, for staff working that pipeline record. */
const GetCandidateDocuments = async (req, reply) => {
    try {
        await ensureTables();
        const pid = parseInt(body(req).pipeline_id, 10);
        if (!pid) return fail(reply, "pipeline_id is required");
        const P = require("../Pipeline/Pipeline");
        const c = await P.loadCandidate(pid);
        if (!c || !P.canView(req.userdata, c)) return fail(reply, "Candidate not found", 404);
        const rows = await excuteQuery("SELECT * FROM candidate_documents WHERE pipeline_id = ? ORDER BY id DESC", [pid]);
        const [link] = await excuteQuery("SELECT cp.user_id, u.username, u.name, u.status FROM candidate_portal cp JOIN user u ON u.id = cp.user_id WHERE cp.pipeline_id = ?", [pid]);
        return ok(reply, { login: link || null, documents: rows.map(docRow) });
    } catch (e) {
        return fail(reply, "Could not load documents");
    }
};

const ReviewCandidateDocument = async (req, reply) => {
    try {
        await ensureTables();
        const { id, status, note } = body(req);
        const st = String(status || "").toUpperCase();
        if (!["APPROVED", "REJECTED", "RECEIVED"].includes(st)) return fail(reply, "status must be APPROVED, REJECTED or RECEIVED");
        const [doc] = await excuteQuery("SELECT pipeline_id FROM candidate_documents WHERE id = ?", [parseInt(id, 10)]);
        const P = require("../Pipeline/Pipeline");
        const c = doc?.pipeline_id ? await P.loadCandidate(doc.pipeline_id) : null;
        if (!c || !P.canView(req.userdata, c)) return fail(reply, "Document not found", 404);
        const r = await excuteQuery(
            "UPDATE candidate_documents SET status = ?, review_note = ?, reviewed_by_name = ?, date_reviewed = NOW() WHERE id = ?",
            [st, note ? String(note).slice(0, 2000) : null, req.userdata.name || req.userdata.username, parseInt(id, 10)]
        );
        if (!r.affectedRows) return fail(reply, "Document not found");
        const [d] = await excuteQuery("SELECT * FROM candidate_documents WHERE id = ?", [parseInt(id, 10)]);
        if (global.io) global.io.to(`user_id_${d.user_id}`).emit("portal_documents_changed", { id: d.id, status: st });
        return ok(reply, docRow(d), "Saved");
    } catch (e) {
        return fail(reply, "Could not save the review");
    }
};

module.exports = {
    CANDIDATE, CANDIDATE_ROUTES, ensureTables, portalOf, contactIdsOf, candidateIdsFor, canDirectChat, linkLogin, linkedPipelineId,
    GetMyApplication, GetMyDocuments, UploadMyDocument, DeleteMyDocument, GetMyContacts, GetCandidateDocuments, ReviewCandidateDocument,
};
