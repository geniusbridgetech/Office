const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const once = require("../../../Utils/once");
const { hasTeamAccess } = require("../../../Utils/Security");
const E2E = require("../Chat/E2E");

/**
 * A candidate's CVs.
 *   ORIGINAL  the candidate's own CV. Uploaded once (by the candidate or by staff) and never changed or removed.
 *   COMPANY   the CV the company makes for them. Every change is uploaded as a new version (v1, v2, v3 …) with a note
 *             of what changed; earlier versions are kept, so the whole history can be opened at any time.
 * Files are PDF or Word, kept in the private folder (never at a public address).
 */
const MAX_CV = 10 * 1024 * 1024;
const TYPES = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword" };

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
/** Sales, Compliance, the Resume team and management work with CVs. */
const canWork = (user) => hasTeamAccess(user, "SALES", "COMPLIANCE", "RESUME");
const isCandidate = (user) => Number(user?.type) === 5;
/** The candidate's original CV: only Admin and Sub Admins (both type 1) see and upload it, besides the candidate themselves. */
const seesOriginal = (user) => Number(user?.type) === 1;
/** A recruiter assigned to the candidate works with the company CV: sees every version and uploads new ones.
 *  The candidate's original stays with Sales, Compliance and the Resume team. */
const assignedTo = (user, pid) => require("../Recruiter/Recruiter").isAssigned(Number(user?.id), Number(pid));

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS candidate_cvs (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            pipeline_id INT NOT NULL,
            kind VARCHAR(10) NOT NULL,
            version INT NOT NULL DEFAULT 1,
            file VARCHAR(100) NOT NULL,
            original_name VARCHAR(255) NULL,
            size INT NULL,
            note VARCHAR(500) NULL,
            uploaded_by INT NULL,
            uploaded_by_name VARCHAR(255) NULL,
            uploaded_by_candidate TINYINT(1) NOT NULL DEFAULT 0,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_cv_version (pipeline_id, kind, version),
            INDEX idx_cv_pipeline (pipeline_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // sealed = 1: the file was locked on the uploader's device (end-to-end encryption); the server cannot read it
    const col = await excuteQuery("SHOW COLUMNS FROM candidate_cvs LIKE 'sealed'").catch(() => []);
    if (!col.length) await excuteQuery("ALTER TABLE candidate_cvs ADD COLUMN sealed TINYINT(1) NOT NULL DEFAULT 0").catch(() => { });
    await E2E.ensure();
});

/* ------------------------------------------------------------------ private files */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
const dirFor = () => path.join(PRIVATE_ROOT, "cvs", `w${parseInt(tenant.current().id, 10) || 1}`);
const safeFile = (name) => (/^p\d+-(o|c)\d+-[a-f0-9]{24}\.(pdf|docx|doc)(\.enc)?$/.test(String(name || "")) ? path.join(dirFor(), name) : null);
const extOf = (file) => String(file).replace(/\.enc$/, "").split(".").pop();
/** The candidate's own login for a pipeline record (they may open their CVs themselves), or null. */
const candidateUserOf = async (pid) => (await excuteQuery("SELECT user_id FROM candidate_portal WHERE pipeline_id = ? LIMIT 1", [pid]).catch(() => []))?.[0]?.user_id || null;
/** What the bytes really are: PDF, Word (.docx) or old Word (.doc). */
const cvKind = (b, filename) => {
    if (!b || b.length < 100) return null;
    if (b.subarray(0, 5).toString() === "%PDF-") return "pdf";
    if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 && b.includes(Buffer.from("word/"))) return "docx";
    if (b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) && /\.doc$/i.test(filename || "")) return "doc";
    return null;
};

/** The pipeline record behind a request: { pipeline_id | sale_id | candidate_user_id }, or the candidate's own. */
const pipelineFor = async (d, user) => {
    if (isCandidate(user)) return (await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ?", [user.id]).catch(() => []))?.[0]?.pipeline_id || null;
    let pid = parseInt(d.pipeline_id, 10) || null;
    const sid = parseInt(d.sale_id, 10) || null;
    const uid = parseInt(d.candidate_user_id, 10) || null;
    if (!pid && sid) pid = (await excuteQuery("SELECT id FROM pipeline_candidates WHERE sales_lead_id = ? LIMIT 1", [sid]))?.[0]?.id || null;
    if (!pid && uid) pid = (await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ? LIMIT 1", [uid]).catch(() => []))?.[0]?.pipeline_id || null;
    return pid;
};

const row = (r) => ({
    id: r.id, kind: r.kind, version: r.version, name: r.original_name || `cv.${extOf(r.file)}`,
    type: extOf(r.file), size: r.size, note: r.note || "", sealed: !!Number(r.sealed),
    uploaded_by: r.uploaded_by_name || "", by_candidate: !!Number(r.uploaded_by_candidate), uploaded_at: r.date_created,
});

/** Both CVs for a candidate: the original (or null) and every company version, newest first. */
const listFor = async (pid) => {
    const rows = await excuteQuery("SELECT * FROM candidate_cvs WHERE pipeline_id = ? ORDER BY kind, version DESC", [pid]);
    const original = rows.find((r) => r.kind === "ORIGINAL");
    const company = rows.filter((r) => r.kind === "COMPANY").map(row);
    return { pipeline_id: pid, original: original ? row(original) : null, company, current: company[0] || null };
};

/* ------------------------------------------------------------------ endpoints */
/** { pipeline_id | sale_id | candidate_user_id } → { original, company: [v3, v2, v1], current } */
const GetCandidateCvs = async (req, reply) => {
    try {
        await ensureTables();
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        const pid = await pipelineFor(body(req), req.userdata);
        const canSee = isCandidate(req.userdata) || canWork(req.userdata) || (pid && await assignedTo(req.userdata, pid));
        if (!canSee) return fail(reply, "You do not have permission to see CVs.", 403);
        if (!pid) return ok(reply, null, isCandidate(req.userdata) ? "Your application is not set up yet" : "This candidate has no pipeline record yet");
        const data = await listFor(pid);
        // the assigned recruiter may add company CV versions too (the pop-up shows them only that part)
        data.can_upload = canWork(req.userdata) || (!isCandidate(req.userdata) && await assignedTo(req.userdata, pid));
        // Staff other than Admin / Sub Admin see only the company CV, never the candidate's original
        if (!isCandidate(req.userdata) && !seesOriginal(req.userdata)) { data.original = null; data.original_hidden = true; }
        // A candidate sees their own original and the company's current CV (not the company's earlier drafts)
        if (isCandidate(req.userdata)) data.company = data.current ? [data.current] : [];
        // End-to-end encryption: who a new CV is locked for (the company, and the candidate when they have a key pair)
        const candId = isCandidate(req.userdata) ? req.userdata.id : await candidateUserOf(pid);
        data.e2e = { company: await E2E.companyNow(), candidate: await E2E.userKey(candId) };
        return ok(reply, data);
    } catch (e) {
        console.error("[Cvs] get", e.message);
        return fail(reply, "Could not load the CVs");
    }
};

/**
 * Upload a CV (multipart: fields `kind`, `pipeline_id` | `sale_id` | `candidate_user_id`, `note`, then the file).
 * ORIGINAL only once. COMPANY adds the next version. Candidates may only upload their own original.
 */
const UploadCandidateCv = async (req, reply) => {
    try {
        await ensureTables();
        if (!req.isMultipart || !req.isMultipart()) return fail(reply, "Send the CV as a file");
        const part = await req.file({ limits: { fileSize: MAX_CV, files: 1 } });
        if (!part) return fail(reply, "No file was sent");
        const f = part.fields || {};
        const val = (k) => f[k]?.value;
        const kind = String(val("kind") || "").toUpperCase() === "COMPANY" ? "COMPANY" : "ORIGINAL";
        const me = req.userdata || {};
        if (isCandidate(me) && kind !== "ORIGINAL") { part.file.resume(); return fail(reply, "You can upload your original CV only.", 403); }
        await require("../Pipeline/Pipeline").ensurePipelineTables();
        const pid = await pipelineFor({ pipeline_id: val("pipeline_id"), sale_id: val("sale_id"), candidate_user_id: val("candidate_user_id") }, me);
        // Sales, Compliance, Resume and management upload both kinds; the recruiter assigned to this candidate
        // uploads the company CV only
        const recruiter = !isCandidate(me) && !canWork(me) && !!pid && await assignedTo(me, pid);
        if (!isCandidate(me) && !canWork(me) && !recruiter) { part.file.resume(); return fail(reply, "You do not have permission to upload CVs.", 403); }
        if (recruiter && kind !== "COMPANY") { part.file.resume(); return fail(reply, "You can upload the company CV only.", 403); }
        if (kind === "ORIGINAL" && !isCandidate(me) && !seesOriginal(me)) { part.file.resume(); return fail(reply, "Only Admin can upload the original CV.", 403); }
        if (!pid) { part.file.resume(); return fail(reply, "This candidate has no pipeline record yet"); }
        // The original is uploaded once and never replaced (checked before the file is read)
        if (kind === "ORIGINAL" && (await excuteQuery("SELECT id FROM candidate_cvs WHERE pipeline_id = ? AND kind = 'ORIGINAL'", [pid]))?.length) {
            part.file.resume();
            return fail(reply, "The original CV is already saved. It cannot be changed.");
        }
        const note = clean(val("note"), 500);
        if (kind === "COMPANY" && note.length < 3) { part.file.resume(); return fail(reply, "Write what changed in this version"); }
        let buffer;
        try { buffer = await part.toBuffer(); } catch { return fail(reply, "The file is larger than 10 MB"); }
        if (part.file?.truncated) return fail(reply, "The file is larger than 10 MB");
        // End-to-end encryption: once the company has its key, a CV arrives locked on the uploader's device, with its
        // key locked for the company (and for the candidate). The server cannot look inside, so the kind of file is
        // taken from its name.
        const company = await E2E.companyNow();
        const sealed = String(val("sealed") || "") === "1";
        let wraps = [];
        if (sealed) { try { wraps = JSON.parse(String(val("e2e_keys") || "[]")); } catch { wraps = []; } }
        if (company && !sealed) return fail(reply, "CVs are encrypted now. Update the app to upload a CV.");
        if (sealed && (!company || !Array.isArray(wraps) || !wraps.some((w) => Number(w?.user_id) === 0 && String(w?.key_id) === company.key_id))) return fail(reply, "Could not save the CV");
        const ext = sealed ? (String(part.filename || "").toLowerCase().match(/\.(pdf|docx|doc)$/) || [])[1] : cvKind(buffer, part.filename);
        if (!ext) return fail(reply, "Upload the CV as a PDF or Word file (.pdf, .docx or .doc)");

        const [last] = await excuteQuery("SELECT MAX(version) AS v FROM candidate_cvs WHERE pipeline_id = ? AND kind = ?", [pid, kind]);
        const version = kind === "ORIGINAL" ? 1 : (Number(last?.v) || 0) + 1;
        await fs.promises.mkdir(dirFor(), { recursive: true, mode: 0o700 });
        const file = `p${pid}-${kind === "ORIGINAL" ? "o" : "c"}${version}-${crypto.randomBytes(12).toString("hex")}.${ext}${sealed ? ".enc" : ""}`;
        await fs.promises.writeFile(path.join(dirFor(), file), buffer, { mode: 0o600 });
        const name = String(part.filename || `cv.${ext}`).replace(/[^\w .()-]+/g, "_").slice(0, 200);
        try {
            const ins = await excuteQuery(
                `INSERT INTO candidate_cvs (pipeline_id, kind, version, file, original_name, size, note, uploaded_by, uploaded_by_name, uploaded_by_candidate, sealed)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [pid, kind, version, file, name, sealed ? Math.max(1, buffer.length - 28) : buffer.length, note || null, me.id || null, me.name || me.username || null, isCandidate(me) ? 1 : 0, sealed ? 1 : 0]
            );
            if (sealed) await E2E.saveFileKeys("cv", ins.insertId, wraps, [0, Number(isCandidate(me) ? me.id : await candidateUserOf(pid)) || -1]);
        } catch (e) {
            // Two uploads at the same moment: the unique key keeps the original single and the versions in order
            await fs.promises.unlink(path.join(dirFor(), file)).catch(() => { });
            if (e.code === "ER_DUP_ENTRY") return fail(reply, kind === "ORIGINAL" ? "The original CV is already saved. It cannot be changed." : "Someone uploaded a version at the same moment. Refresh and try again.");
            throw e;
        }
        const label = kind === "ORIGINAL" ? "Original CV" : `Company CV v${version}`;
        await excuteQuery("INSERT INTO pipeline_events (candidate_id, event, note, user_id, user_name) VALUES (?, 'NOTE', ?, ?, ?)",
            [pid, `${label} uploaded${note ? `: ${note}` : ""}`, me.id || null, me.name || me.username || "System"]).catch(() => { });
        return ok(reply, await listFor(pid), `${label} saved`);
    } catch (e) {
        console.error("[Cvs] upload", e.message);
        return fail(reply, "Could not save the CV");
    }
};

/** The CV row this person may open (staff with access, or the candidate for their own original / the current company CV). */
const cvFor = async (me, id) => {
    const [r] = await excuteQuery("SELECT * FROM candidate_cvs WHERE id = ?", [parseInt(id, 10) || 0]);
    if (!r) return null;
    if (r.kind === "ORIGINAL" && !isCandidate(me) && !seesOriginal(me)) return null; // the original: Admin / Sub Admin only
    if (!isCandidate(me) && !canWork(me) && (r.kind === "ORIGINAL" || !(await assignedTo(me, r.pipeline_id)))) return null;
    if (isCandidate(me)) {
        const own = await pipelineFor({}, me);
        const [latest] = await excuteQuery("SELECT MAX(version) AS v FROM candidate_cvs WHERE pipeline_id = ? AND kind = 'COMPANY'", [r.pipeline_id]);
        if (Number(own) !== Number(r.pipeline_id) || (r.kind === "COMPANY" && Number(latest?.v) !== Number(r.version))) return null;
    }
    return r;
};

/**
 * A locked CV's key for this person: { sealed, type, key: { wrapped, via } | null, hand_to }.
 * hand_to: the candidate's public key, when they may open this CV but its key is not locked for them yet (staff only:
 * the app that opens the CV locks the key for the candidate too).
 */
const CandidateCvKey = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const r = await cvFor(me, body(req).id);
        if (!r) return fail(reply, "Not found", 404);
        const out = { sealed: !!Number(r.sealed), type: extOf(r.file), key: null, hand_to: null };
        if (!out.sealed) return ok(reply, out);
        out.key = await E2E.fileKeyFor("cv", r.id, me);
        if (!isCandidate(me) && out.key) {
            const candId = await candidateUserOf(r.pipeline_id);
            if (candId && !(await E2E.hasFileKey("cv", r.id, candId))) out.hand_to = await E2E.userKey(candId);
        }
        return ok(reply, out);
    } catch (e) {
        console.error("[Cvs] key", e.message);
        return fail(reply, "Could not open the CV");
    }
};

/** Staff who opened a locked CV lock its key for the candidate too. { id, wraps: [{ user_id, key_id, wrapped }] } */
const SaveCandidateCvKey = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (isCandidate(me)) return fail(reply, "Not found", 404);
        const r = await cvFor(me, body(req).id);
        if (!r || !Number(r.sealed) || !(await E2E.fileKeyFor("cv", r.id, me))) return fail(reply, "Not found", 404);
        const candId = Number(await candidateUserOf(r.pipeline_id)) || -1;
        return ok(reply, { saved: (await E2E.saveFileKeys("cv", r.id, body(req).wraps, [candId])).length });
    } catch (e) {
        console.error("[Cvs] save key", e.message);
        return fail(reply, "Could not save the key");
    }
};

/** One CV file (staff with access, or the candidate for their own original / the current company CV). */
const CandidateCvFile = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const r = await cvFor(me, body(req).id);
        if (!r) return fail(reply, "Not found", 404);
        const p = safeFile(r.file);
        if (!p || !fs.existsSync(p)) return fail(reply, "Not found", 404);
        const ext = extOf(r.file);
        return reply.header("Content-Type", Number(r.sealed) ? "application/octet-stream" : (TYPES[ext] || "application/octet-stream")).header("Cache-Control", "private, no-store")
            .header("X-Content-Type-Options", "nosniff").send(fs.createReadStream(p));
    } catch (e) {
        console.error("[Cvs] file", e.message);
        return fail(reply, "Could not open the CV");
    }
};

module.exports = { ensureTables, GetCandidateCvs, UploadCandidateCv, CandidateCvFile, CandidateCvKey, SaveCandidateCvKey };
