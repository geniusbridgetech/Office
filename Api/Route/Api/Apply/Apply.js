/**
 * Apply Assistant — candidate application profiles, the shared question bank and a record of
 * every job application made with the GBT Apply Assistant Chrome extension.
 *
 * Nothing here talks to job sites; the extension fills forms in the recruiter's own browser and
 * the recruiter always clicks Submit. Free to run: matching is rule-based (no paid AI).
 */
const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");
const once = require("../../../Utils/once");
const { isManagement } = require("../../../Utils/Security");
const { ensurePipelineTables } = require("../Pipeline/Pipeline");

const { PROFILE_FIELDS, deriveAnswers, SEED_ANSWERS } = require("./applyRules");

const ensureApplyTables = once(async () => {
    await ensurePipelineTables();
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS apply_profiles (
            candidate_id INT NOT NULL PRIMARY KEY,
            data LONGTEXT NULL,
            updated_by INT NULL,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS apply_answers (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            category VARCHAR(100) NOT NULL,
            priority INT DEFAULT 50,
            keywords TEXT NOT NULL,
            question TEXT NULL,
            answer TEXT NOT NULL,
            active TINYINT(1) DEFAULT 1,
            updated_by INT NULL,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS job_applications (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            candidate_id INT NOT NULL,
            portal VARCHAR(100) NULL,
            company VARCHAR(255) NULL,
            job_title VARCHAR(255) NULL,
            job_url TEXT NULL,
            status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
            method VARCHAR(30) DEFAULT 'EXTENSION',
            fields_filled INT DEFAULT 0,
            fields_flagged INT DEFAULT 0,
            answers LONGTEXT NULL,
            missing LONGTEXT NULL,
            screenshot LONGTEXT NULL,
            notes TEXT NULL,
            applied_by INT NULL,
            applied_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_ja_candidate (candidate_id),
            INDEX idx_ja_created (date_created)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    // Built-in questions carry a version; each database gets the versions it has not seen yet
    // (so new questions arrive, and questions a manager deleted do not come back).
    await excuteQuery("CREATE TABLE IF NOT EXISTS apply_meta (k VARCHAR(50) PRIMARY KEY, v VARCHAR(255)) ENGINE=InnoDB");
    const meta = await excuteQuery("SELECT v FROM apply_meta WHERE k = 'seed_version'");
    const count = await excuteQuery("SELECT COUNT(*) AS n FROM apply_answers");
    let seen = meta?.length ? Number(meta[0].v) : (Number(count?.[0]?.n) > 0 ? 1 : 0);
    const latest = Math.max(...SEED_ANSWERS.map((a) => a[5] || 1));
    for (const [category, priority, keywords, question, answer, version = 1] of SEED_ANSWERS) {
        if (version <= seen) continue;
        await excuteQuery("INSERT INTO apply_answers (category, priority, keywords, question, answer) VALUES (?, ?, ?, ?, ?)",
            [category, priority, keywords, question, answer]);
    }
    await excuteQuery("REPLACE INTO apply_meta (k, v) VALUES ('seed_version', ?)", [String(latest)]);
});

// ---------- helpers ----------
const ok = (reply, message, data = {}) => reply.send({ error: "False", message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", message });
const body = (req) => req.body?.data || req.body || {};
const clip = (v, n) => (v === null || v === undefined ? null : String(v).slice(0, n));

const loadCandidate = async (id) => (await excuteQuery("SELECT * FROM pipeline_candidates WHERE id = ? LIMIT 1", [parseInt(id)]))?.[0] || null;

/** Management, or the recruiter assigned to the candidate. */
const canApplyFor = (user, c) => !!c && (isManagement(user.type) || Number(c.recruiter_id) === Number(user.id));

const parseJSON = (v, fallback) => { try { return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } };

/** Profile = saved credential form, with sensible starting values taken from the pipeline record. */
// Sales saves names in capitals ("HOULTON O LOSAH"); job applications need "Houlton O Losah"
const nameCase = (s) => {
    const t = String(s || "").trim();
    if (!t || t !== t.toUpperCase()) return t;
    return t.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, sep, ch) => sep + ch.toUpperCase()).replace(/\bMc(\p{L})/gu, (m, ch) => "Mc" + ch.toUpperCase());
};

const buildProfile = (c, saved) => {
    const [first, ...rest] = nameCase(c.name).split(/\s+/);
    const base = {
        first_name: first || "", last_name: rest.join(" "),
        email: c.marketing_email || c.email || "", phone: c.phone || "",
        visa_status: c.visa || "", job_title: c.job_role || "", linkedin_url: c.linkedin_url || "",
        country: "United States",
    };
    const out = { ...base, ...(saved || {}) };
    PROFILE_FIELDS.forEach((f) => { if (out[f] === undefined || out[f] === null) out[f] = ""; });
    return out;
};

const profileCompleteness = (p) => {
    const important = ["first_name", "last_name", "email", "phone", "city", "state", "zip", "visa_status", "job_title",
        "years_experience", "expected_salary_annual", "work_mode", "willing_to_relocate"];
    const done = important.filter((f) => String(p[f] || "").trim()).length;
    return Math.round((done / important.length) * 100);
};

const portalFromUrl = (url) => {
    let host = "";
    try { host = new URL(String(url)).hostname.toLowerCase(); } catch (e) { return "Other"; }
    const map = [
        ["myworkdayjobs", "Workday"], ["workday", "Workday"], ["greenhouse", "Greenhouse"], ["lever.co", "Lever"],
        ["ashbyhq", "Ashby"], ["smartrecruiters", "SmartRecruiters"], ["icims", "iCIMS"], ["workable", "Workable"],
        ["dayforce", "Dayforce"], ["rippling", "Rippling"], ["adp.com", "ADP"], ["ultipro", "UKG"], ["ukg", "UKG"],
        ["clearcompany", "ClearCompany"], ["applytojob", "ApplyToJob"], ["isolvedhire", "iSolved Hire"],
        ["linkedin", "LinkedIn"], ["indeed", "Indeed"], ["ziprecruiter", "ZipRecruiter"], ["glassdoor", "Glassdoor"],
        ["monster", "Monster"], ["jobright", "Jobright"], ["hiring.cafe", "Hiring Cafe"],
    ];
    return (map.find(([k]) => host.includes(k)) || [null, host.replace(/^www\./, "") || "Other"])[1];
};

// ---------- handlers ----------

/** Candidates this user may apply for (management: all active; recruiters: their assigned ones). */
const GetApplyCandidates = async (req, reply) => {
    try {
        await ensureApplyTables();
        const user = req.userdata;
        const params = [];
        let where = "c.stage NOT IN ('DROPPED', 'COMPLETED')";
        if (!isManagement(user.type)) {
            where += " AND c.recruiter_id = ?";
            params.push(user.id);
        }
        const rows = await excuteQuery(`
            SELECT c.id, c.name, c.job_role, c.visa, c.stage, c.recruiter_id, c.resume_name,
                   (c.resume_url IS NOT NULL AND c.resume_url != '') AS has_resume, p.data AS profile,
                   (SELECT COUNT(*) FROM job_applications j WHERE j.candidate_id = c.id) AS applications,
                   (SELECT COUNT(*) FROM job_applications j WHERE j.candidate_id = c.id AND j.date_created >= ${await CT.sqlDayStart()}) AS applications_today
            FROM pipeline_candidates c
            LEFT JOIN apply_profiles p ON p.candidate_id = c.id
            WHERE ${where}
            ORDER BY (c.stage = 'MARKETING') DESC, c.name ASC
        `, params);
        return ok(reply, "Candidates loaded", (rows || []).map((r) => {
            const profile = buildProfile(r, parseJSON(r.profile, {}));
            return {
                id: r.id, name: r.name, job_role: profile.job_title || r.job_role, visa: profile.visa_status || r.visa, stage: r.stage,
                has_resume: !!Number(r.has_resume), resume_name: r.resume_name,
                completeness: profileCompleteness(profile),
                applications: Number(r.applications), applications_today: Number(r.applications_today),
            };
        }));
    } catch (err) {
        console.error("GetApplyCandidates error:", err);
        return fail(reply, "Failed to load candidates.");
    }
};

/** Everything the extension needs to fill forms for one candidate. */
const GetApplyBundle = async (req, reply) => {
    try {
        await ensureApplyTables();
        const user = req.userdata;
        const { candidate_id, include_resume } = body(req);
        const c = await loadCandidate(candidate_id);
        if (!canApplyFor(user, c)) return fail(reply, "Candidate not found or not assigned to you", 404);
        const saved = await excuteQuery("SELECT data FROM apply_profiles WHERE candidate_id = ? LIMIT 1", [c.id]);
        const profile = buildProfile(c, parseJSON(saved?.[0]?.data, {}));
        const answers = await excuteQuery("SELECT id, category, priority, keywords, question, answer FROM apply_answers WHERE active = 1 ORDER BY priority DESC, id ASC");
        return ok(reply, "Bundle loaded", {
            candidate: { id: c.id, name: c.name, job_role: c.job_role, stage: c.stage },
            profile,
            derived: deriveAnswers(profile),
            answers: answers || [],
            completeness: profileCompleteness(profile),
            resume: c.resume_url ? { name: c.resume_name || "resume.pdf", data_url: include_resume ? c.resume_url : undefined } : null,
        });
    } catch (err) {
        console.error("GetApplyBundle error:", err);
        return fail(reply, "Failed to load candidate details.");
    }
};

/** Save the credential-form profile (management or the assigned recruiter). */
const SaveApplyProfile = async (req, reply) => {
    try {
        await ensureApplyTables();
        const user = req.userdata;
        const { candidate_id, profile } = body(req);
        const c = await loadCandidate(candidate_id);
        if (!canApplyFor(user, c)) return fail(reply, "Candidate not found or not assigned to you", 404);
        const clean = {};
        PROFILE_FIELDS.forEach((f) => {
            if (profile && profile[f] !== undefined) clean[f] = clip(profile[f], f === "notes" || f === "other_courses" || f === "reason_for_change" ? 2000 : 300) || "";
        });
        // Auto-submit authorization: stamp when it is given and record who recorded it
        const prev = parseJSON((await excuteQuery("SELECT data FROM apply_profiles WHERE candidate_id = ? LIMIT 1", [c.id]))?.[0]?.data, {});
        clean.auto_submit_consent = clean.auto_submit_consent === "Yes" ? "Yes" : "No";
        if (clean.auto_submit_consent === "Yes" && prev.auto_submit_consent !== "Yes") {
            clean.auto_submit_consent_date = await CT.companyToday();
            await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'AUTO_SUBMIT_AUTHORIZED', 'Candidate authorized automatic job applications', ?, ?)",
                [c.id, user.id, user.name || user.username]).catch(() => { });
        } else if (clean.auto_submit_consent === "Yes") {
            clean.auto_submit_consent_date = prev.auto_submit_consent_date || clean.auto_submit_consent_date || "";
        } else {
            clean.auto_submit_consent_date = "";
        }
        // Passwords are never stored here — keep them in a password manager
        await excuteQuery(
            `INSERT INTO apply_profiles (candidate_id, data, updated_by) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE data = VALUES(data), updated_by = VALUES(updated_by)`,
            [c.id, JSON.stringify(clean), user.id]
        );
        await excuteQuery(
            "INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'PROFILE_UPDATED', 'Application profile updated', ?, ?)",
            [c.id, user.id, user.name || user.username]
        ).catch(() => { });
        return ok(reply, "Application profile saved", { completeness: profileCompleteness(buildProfile(c, clean)) });
    } catch (err) {
        console.error("SaveApplyProfile error:", err);
        return fail(reply, "Failed to save profile.");
    }
};

const GetAnswerBank = async (req, reply) => {
    try {
        await ensureApplyTables();
        const rows = await excuteQuery("SELECT * FROM apply_answers ORDER BY category ASC, priority DESC, id ASC");
        return ok(reply, "Question bank loaded", rows || []);
    } catch (err) {
        console.error("GetAnswerBank error:", err);
        return fail(reply, "Failed to load question bank.");
    }
};

/** Add or edit a question-bank entry (management only). */
const SaveAnswer = async (req, reply) => {
    try {
        await ensureApplyTables();
        const user = req.userdata;
        if (!isManagement(user.type)) return fail(reply, "Only Admin, HR and Managers can edit the question bank.", 403);
        const d = body(req);
        const keywords = String(d.keywords || "").trim();
        const answer = String(d.answer || "").trim();
        if (!keywords || !answer) return fail(reply, "Keywords and answer are required.");
        try { new RegExp(keywords, "i"); } catch (e) { return fail(reply, "Keywords are not valid. Separate phrases with |"); }
        const vals = [clip(d.category || "General", 100), parseInt(d.priority) || 50, clip(keywords, 2000), clip(d.question, 1000), clip(answer, 2000), d.active === 0 || d.active === false ? 0 : 1, user.id];
        if (d.id) {
            await excuteQuery("UPDATE apply_answers SET category = ?, priority = ?, keywords = ?, question = ?, answer = ?, active = ?, updated_by = ? WHERE id = ?", [...vals, parseInt(d.id)]);
        } else {
            await excuteQuery("INSERT INTO apply_answers (category, priority, keywords, question, answer, active, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)", vals);
        }
        return ok(reply, "Question saved");
    } catch (err) {
        console.error("SaveAnswer error:", err);
        return fail(reply, "Failed to save question.");
    }
};

const DeleteAnswer = async (req, reply) => {
    try {
        await ensureApplyTables();
        if (!isManagement(req.userdata.type)) return fail(reply, "Only Admin, HR and Managers can edit the question bank.", 403);
        await excuteQuery("DELETE FROM apply_answers WHERE id = ?", [parseInt(body(req).id)]);
        return ok(reply, "Question deleted");
    } catch (err) {
        console.error("DeleteAnswer error:", err);
        return fail(reply, "Failed to delete question.");
    }
};

/** Record one application (from the extension). Also shows up in the candidate's Marketing submissions. */
const LogJobApplication = async (req, reply) => {
    try {
        await ensureApplyTables();
        const user = req.userdata;
        const d = body(req);
        const c = await loadCandidate(d.candidate_id);
        if (!canApplyFor(user, c)) return fail(reply, "Candidate not found or not assigned to you", 404);
        const url = clip(d.job_url, 2000);
        if (!url) return fail(reply, "Job link is required.");

        // Same candidate + same job link = already applied
        const dup = await excuteQuery("SELECT id, date_created FROM job_applications WHERE candidate_id = ? AND job_url = ? AND status = 'SUBMITTED' LIMIT 1", [c.id, url]);
        if (dup?.length && String(d.status || "SUBMITTED").toUpperCase() === "SUBMITTED" && !d.force) {
            return reply.send({ error: "True", duplicate: true, message: `${c.name} already applied to this job.`, data: { id: dup[0].id } });
        }

        const status = ["SUBMITTED", "FILLED", "NEEDS_ATTENTION", "FAILED"].includes(String(d.status).toUpperCase()) ? String(d.status).toUpperCase() : "SUBMITTED";
        const shot = d.screenshot && /^data:image\/(jpeg|png|webp);base64,/.test(d.screenshot) && d.screenshot.length < 4 * 1024 * 1024 ? d.screenshot : null;
        const portal = clip(d.portal, 100) || portalFromUrl(url);
        const res = await excuteQuery(`
            INSERT INTO job_applications (candidate_id, portal, company, job_title, job_url, status, method, fields_filled, fields_flagged,
                answers, missing, screenshot, notes, applied_by, applied_by_name)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [c.id, portal, clip(d.company, 255), clip(d.job_title, 255), url, status, clip(d.method || "EXTENSION", 30),
                parseInt(d.fields_filled) || 0, parseInt(d.fields_flagged) || 0,
                JSON.stringify(Array.isArray(d.answers) ? d.answers.slice(0, 300) : []),
                JSON.stringify(Array.isArray(d.missing) ? d.missing.slice(0, 100) : []),
                shot, clip(d.notes, 2000), user.id, user.name || user.username]
        );
        if (status === "SUBMITTED") {
            await excuteQuery(
                `INSERT INTO resume_marketing_history (pipeline_id, candidate_name, candidate_role, candidate_email, candidate_phone, platform, client_name, job_title, job_url, marketed_by, submission_date, status, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${await CT.sqlToday()}, 'SUBMITTED', ?)`,
                [c.id, c.name, c.job_role, c.email, c.phone, portal, clip(d.company, 255), clip(d.job_title, 255), url, user.name || user.username, user.id]
            ).catch((e) => console.error("marketing history insert:", e.message));
            await excuteQuery(
                "INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'SUBMISSION', ?, ?, ?)",
                [c.id, `Applied on ${portal}${d.company ? ` to ${clip(d.company, 100)}` : ""}${d.job_title ? ` — ${clip(d.job_title, 100)}` : ""}`, user.id, user.name || user.username]
            ).catch(() => { });
        }
        return ok(reply, status === "SUBMITTED" ? "Application recorded" : "Saved", { id: res.insertId });
    } catch (err) {
        console.error("LogJobApplication error:", err);
        return fail(reply, "Failed to record application.");
    }
};

/** Application records (no screenshots in the list). */
const GetJobApplications = async (req, reply) => {
    try {
        await ensureApplyTables();
        const user = req.userdata;
        const { candidate_id, status, search, portal, limit } = body(req);
        const max = Math.min(500, Math.max(1, parseInt(limit) || 500));
        const where = ["1=1"];
        const params = [];
        if (!isManagement(user.type)) { where.push("c.recruiter_id = ?"); params.push(user.id); }
        if (candidate_id) { where.push("j.candidate_id = ?"); params.push(parseInt(candidate_id)); }
        if (status) { where.push("j.status = ?"); params.push(String(status).toUpperCase()); }
        if (portal) { where.push("j.portal = ?"); params.push(String(portal)); }
        if (search && String(search).trim()) {
            const t = `%${String(search).trim()}%`;
            where.push("(c.name LIKE ? OR j.company LIKE ? OR j.job_title LIKE ? OR j.portal LIKE ?)");
            params.push(t, t, t, t);
        }
        const rows = await excuteQuery(`
            SELECT j.id, j.candidate_id, c.name AS candidate_name, j.portal, j.company, j.job_title, j.job_url, j.status, j.method,
                   j.fields_filled, j.fields_flagged, j.applied_by_name, j.date_created, (j.screenshot IS NOT NULL) AS has_screenshot
            FROM job_applications j
            JOIN pipeline_candidates c ON c.id = j.candidate_id
            WHERE ${where.join(" AND ")}
            ORDER BY j.id DESC
            LIMIT ${max}
        `, params);
        // Totals for the cards (only the user's own candidates for recruiters)
        const mine = isManagement(user.type) ? "" : "AND c.recruiter_id = ?";
        const stats = await excuteQuery(`
            SELECT COUNT(*) AS total, COALESCE(SUM(j.date_created >= ${await CT.sqlDayStart()}), 0) AS today,
                   COALESCE(SUM(j.date_created >= ${await CT.sqlDayStart(-6)}), 0) AS week
            FROM job_applications j JOIN pipeline_candidates c ON c.id = j.candidate_id
            WHERE j.status = 'SUBMITTED' ${mine}
        `, isManagement(user.type) ? [] : [user.id]);
        return ok(reply, "Applications loaded", {
            applications: (rows || []).map((r) => ({ ...r, has_screenshot: !!Number(r.has_screenshot) })),
            stats: { total: Number(stats?.[0]?.total || 0), today: Number(stats?.[0]?.today || 0), week: Number(stats?.[0]?.week || 0) },
        });
    } catch (err) {
        console.error("GetJobApplications error:", err);
        return fail(reply, "Failed to load applications.");
    }
};

/** One application with its answers and screenshot. */
const GetJobApplication = async (req, reply) => {
    try {
        await ensureApplyTables();
        const user = req.userdata;
        const rows = await excuteQuery(
            "SELECT j.*, c.name AS candidate_name, c.recruiter_id FROM job_applications j JOIN pipeline_candidates c ON c.id = j.candidate_id WHERE j.id = ? LIMIT 1",
            [parseInt(body(req).id)]
        );
        const j = rows?.[0];
        if (!j || !(isManagement(user.type) || Number(j.recruiter_id) === Number(user.id))) return fail(reply, "Application not found", 404);
        return ok(reply, "Application loaded", { ...j, answers: parseJSON(j.answers, []), missing: parseJSON(j.missing, []) });
    } catch (err) {
        console.error("GetJobApplication error:", err);
        return fail(reply, "Failed to load application.");
    }
};

module.exports = {
    loadCandidate,
    canApplyFor,
    buildProfile,
    parseJSON,
    PROFILE_FIELDS,
    deriveAnswers,
    portalFromUrl,
    ensureApplyTables,
    GetApplyCandidates,
    GetApplyBundle,
    SaveApplyProfile,
    GetAnswerBank,
    SaveAnswer,
    DeleteAnswer,
    LogJobApplication,
    GetJobApplications,
    GetJobApplication,
};
