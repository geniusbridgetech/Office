/**
 * Auto Apply Queue — job links waiting to be applied to, per candidate.
 * The Chrome extension's Auto Apply page takes the next link, fills it, submits it only when the
 * candidate has authorized auto-submit and nothing required is left, and reports the result here.
 */
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { isManagement } = require("../../../Utils/Security");
const A = require("./Apply");

// Sites where the extension may submit on its own (tested). Others are filled and left for a person.
const AUTO_SUBMIT_PORTALS = ["Greenhouse", "Lever", "Ashby"];
// Sites that do not allow automated applying — never queued
const BLOCKED_PORTALS = ["LinkedIn", "Indeed", "Glassdoor", "ZipRecruiter", "Monster"];
// Tests only: hosts treated like a supported site (e.g. APPLY_AUTO_SUBMIT_TEST_HOSTS=localhost). Unset in production.
const TEST_HOSTS = String(process.env.APPLY_AUTO_SUBMIT_TEST_HOSTS || "").split(",").map((h) => h.trim()).filter(Boolean);
const autoSubmitSite = (portal, url) => {
    if (AUTO_SUBMIT_PORTALS.includes(portal)) return true;
    try { return TEST_HOSTS.includes(new URL(url).hostname); } catch (e) { return false; }
};
const STATUSES = ["QUEUED", "RUNNING", "SUBMITTED", "NEEDS_YOU", "SKIPPED", "FAILED"];

const ensureQueueTable = once(async () => {
    await A.ensureApplyTables();
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS apply_queue (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            candidate_id INT NOT NULL,
            job_url VARCHAR(2000) NOT NULL,
            portal VARCHAR(100) NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
            reason VARCHAR(500) NULL,
            application_id INT NULL,
            attempts INT DEFAULT 0,
            added_by INT NULL,
            added_by_name VARCHAR(255) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_aq_candidate (candidate_id, status),
            INDEX idx_aq_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
});

const ok = (reply, message, data = {}) => reply.send({ error: "False", message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", message });
const body = (req) => req.body?.data || req.body || {};
const clip = (v, n) => (v === null || v === undefined ? null : String(v).slice(0, n));

const cleanUrl = (u) => {
    try {
        const url = new URL(String(u).trim());
        if (!/^https?:$/.test(url.protocol)) return null;
        url.hash = "";
        ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gh_src", "lever-source"].forEach((k) => url.searchParams.delete(k));
        return url.toString();
    } catch (e) { return null; }
};

const loadAllowed = async (user, candidateId) => {
    const c = await A.loadCandidate(candidateId);
    return A.canApplyFor(user, c) ? c : null;
};

/** Add job links (one per line or an array) to a candidate's queue. Skips duplicates and blocked sites. */
const AddToQueue = async (req, reply) => {
    try {
        await ensureQueueTable();
        const user = req.userdata;
        const d = body(req);
        const c = await loadAllowed(user, d.candidate_id);
        if (!c) return fail(reply, "Candidate not found or not assigned to you", 404);
        const raw = Array.isArray(d.urls) ? d.urls : String(d.urls || "").split(/[\s,]+/);
        const urls = [...new Set(raw.map(cleanUrl).filter(Boolean))].slice(0, 300);
        if (!urls.length) return fail(reply, "Paste at least one job link (starting with https://).");

        const applied = new Set((await excuteQuery("SELECT job_url FROM job_applications WHERE candidate_id = ? AND status = 'SUBMITTED'", [c.id]) || []).map((r) => r.job_url));
        const queued = new Set((await excuteQuery("SELECT job_url FROM apply_queue WHERE candidate_id = ? AND status IN ('QUEUED','RUNNING','SUBMITTED')", [c.id]) || []).map((r) => r.job_url));
        const result = { added: 0, already_applied: 0, already_queued: 0, not_allowed: [] };
        for (const url of urls) {
            const portal = A.portalFromUrl(url);
            if (BLOCKED_PORTALS.includes(portal)) { result.not_allowed.push(url); continue; }
            if (applied.has(url)) { result.already_applied++; continue; }
            if (queued.has(url)) { result.already_queued++; continue; }
            await excuteQuery("INSERT INTO apply_queue (candidate_id, job_url, portal, added_by, added_by_name) VALUES (?, ?, ?, ?, ?)",
                [c.id, url, portal, user.id, user.name || user.username]);
            queued.add(url);
            result.added++;
        }
        const parts = [`${result.added} added`];
        if (result.already_applied) parts.push(`${result.already_applied} already applied`);
        if (result.already_queued) parts.push(`${result.already_queued} already in the queue`);
        if (result.not_allowed.length) parts.push(`${result.not_allowed.length} skipped (LinkedIn/Indeed/Glassdoor/ZipRecruiter/Monster do not allow automatic applying)`);
        return ok(reply, parts.join(", "), result);
    } catch (err) {
        console.error("AddToQueue error:", err);
        return fail(reply, "Failed to add to the queue.");
    }
};

/** Queue items (recruiters see only their candidates') + counts per status. */
const GetQueue = async (req, reply) => {
    try {
        await ensureQueueTable();
        const user = req.userdata;
        const { candidate_id, status } = body(req);
        const where = ["1=1"]; const params = [];
        if (!isManagement(user.type)) { where.push("c.recruiter_id = ?"); params.push(user.id); }
        if (candidate_id) { where.push("q.candidate_id = ?"); params.push(parseInt(candidate_id)); }
        const counts = await excuteQuery(`SELECT q.status, COUNT(*) n FROM apply_queue q JOIN pipeline_candidates c ON c.id = q.candidate_id WHERE ${where.join(" AND ")} GROUP BY q.status`, params);
        if (status && STATUSES.includes(String(status).toUpperCase())) { where.push("q.status = ?"); params.push(String(status).toUpperCase()); }
        const rows = await excuteQuery(`
            SELECT q.*, c.name AS candidate_name FROM apply_queue q JOIN pipeline_candidates c ON c.id = q.candidate_id
            WHERE ${where.join(" AND ")} ORDER BY FIELD(q.status,'RUNNING','QUEUED','NEEDS_YOU','FAILED','SUBMITTED','SKIPPED'), q.id ASC LIMIT 500`, params);
        return ok(reply, "Queue loaded", {
            items: rows || [],
            counts: Object.fromEntries(STATUSES.map((s) => [s, Number((counts || []).find((r) => r.status === s)?.n || 0)])),
            auto_submit_portals: AUTO_SUBMIT_PORTALS,
        });
    } catch (err) {
        console.error("GetQueue error:", err);
        return fail(reply, "Failed to load the queue.");
    }
};

/** Take the next queued link for a candidate (marks it RUNNING). Stale RUNNING items (>15 min) are retried. */
const NextQueueItem = async (req, reply) => {
    try {
        await ensureQueueTable();
        const user = req.userdata;
        const c = await loadAllowed(user, body(req).candidate_id);
        if (!c) return fail(reply, "Candidate not found or not assigned to you", 404);
        await excuteQuery("UPDATE apply_queue SET status = 'QUEUED' WHERE candidate_id = ? AND status = 'RUNNING' AND date_updated < DATE_SUB(NOW(), INTERVAL 15 MINUTE)", [c.id]);
        const rows = await excuteQuery("SELECT * FROM apply_queue WHERE candidate_id = ? AND status = 'QUEUED' ORDER BY id ASC LIMIT 1", [c.id]);
        const item = rows?.[0];
        if (!item) return ok(reply, "Queue is empty", { item: null });
        const res = await excuteQuery("UPDATE apply_queue SET status = 'RUNNING', attempts = attempts + 1 WHERE id = ? AND status = 'QUEUED'", [item.id]);
        if (!res.affectedRows) return ok(reply, "Try again", { item: null, retry: true });
        const profile = A.buildProfile(c, A.parseJSON((await excuteQuery("SELECT data FROM apply_profiles WHERE candidate_id = ?", [c.id]))?.[0]?.data, {}));
        return ok(reply, "Next item", {
            item: { ...item, status: "RUNNING" },
            auto_submit_allowed: profile.auto_submit_consent === "Yes" && autoSubmitSite(item.portal, item.job_url),
            candidate_authorized: profile.auto_submit_consent === "Yes",
        });
    } catch (err) {
        console.error("NextQueueItem error:", err);
        return fail(reply, "Failed to get the next job.");
    }
};

/** Report what happened with one queue item. */
const UpdateQueueItem = async (req, reply) => {
    try {
        await ensureQueueTable();
        const user = req.userdata;
        const d = body(req);
        const rows = await excuteQuery("SELECT q.*, c.recruiter_id FROM apply_queue q JOIN pipeline_candidates c ON c.id = q.candidate_id WHERE q.id = ?", [parseInt(d.id)]);
        const item = rows?.[0];
        if (!item || !(isManagement(user.type) || Number(item.recruiter_id) === Number(user.id))) return fail(reply, "Queue item not found", 404);
        const status = String(d.status || "").toUpperCase();
        if (!STATUSES.includes(status)) return fail(reply, "Unknown status");
        await excuteQuery("UPDATE apply_queue SET status = ?, reason = ?, application_id = COALESCE(?, application_id) WHERE id = ?",
            [status, clip(d.reason, 500), d.application_id ? parseInt(d.application_id) : null, item.id]);
        return ok(reply, "Updated");
    } catch (err) {
        console.error("UpdateQueueItem error:", err);
        return fail(reply, "Failed to update the queue.");
    }
};

/** Put items back in the queue, or remove them. action: 'retry' | 'remove' | 'clear_done' */
const ManageQueue = async (req, reply) => {
    try {
        await ensureQueueTable();
        const user = req.userdata;
        const d = body(req);
        const c = await loadAllowed(user, d.candidate_id);
        if (!c) return fail(reply, "Candidate not found or not assigned to you", 404);
        const ids = (Array.isArray(d.ids) ? d.ids : []).map((x) => parseInt(x)).filter(Boolean);
        let res;
        if (d.action === "retry") {
            res = await excuteQuery(`UPDATE apply_queue SET status = 'QUEUED', reason = NULL WHERE candidate_id = ? AND status IN ('NEEDS_YOU','FAILED','SKIPPED')${ids.length ? " AND id IN (?)" : ""}`, ids.length ? [c.id, ids] : [c.id]);
        } else if (d.action === "remove" && ids.length) {
            res = await excuteQuery("DELETE FROM apply_queue WHERE candidate_id = ? AND id IN (?) AND status <> 'SUBMITTED'", [c.id, ids]);
        } else if (d.action === "clear_done") {
            res = await excuteQuery("DELETE FROM apply_queue WHERE candidate_id = ? AND status IN ('SUBMITTED','SKIPPED')", [c.id]);
        } else return fail(reply, "Unknown action");
        return ok(reply, `${res.affectedRows || 0} updated`);
    } catch (err) {
        console.error("ManageQueue error:", err);
        return fail(reply, "Failed to update the queue.");
    }
};

module.exports = { AUTO_SUBMIT_PORTALS, BLOCKED_PORTALS, ensureQueueTable, AddToQueue, GetQueue, NextQueueItem, UpdateQueueItem, ManageQueue };
