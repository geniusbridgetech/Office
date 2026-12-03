const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const { hashPassword } = require("../../../Utils/Security");

/**
 * When a Sales entry is marked "Deal Closed / Signed", the person becomes a candidate: they get a Candidate
 * login (type 5), linked to their pipeline record, made from the Sales entry's details. Nobody has to type
 * the person in again on the Users screen.
 *
 * Safe to call more than once: a person who already has a login (linked, or with the same email) is linked,
 * never given a second one.
 */
const DEAL_CLOSED = "Deal Closed / Signed";
const isDealClosed = (feedback) => String(feedback || "").trim().toLowerCase() === DEAL_CLOSED.toLowerCase();
const DOMAIN = () => String(process.env.MAIL_DOMAIN || "geniusbridgetech.com").toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Easy to read out over the phone: no 0/O or 1/l/I. */
const tempPassword = () => {
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    const b = crypto.randomBytes(10);
    return Array.from(b, (x) => abc[x % abc.length]).join("");
};

const usernameTaken = async (u) =>
    (await excuteQuery("SELECT id FROM user WHERE username = ? AND (status != 2 OR status IS NULL) LIMIT 1", [u]))?.length > 0
    || !(await workspaces.usernameFree(u));

const freeUsername = async (name) => {
    const base = String(name || "candidate").replace(/[^A-Za-z0-9]+/g, "").toUpperCase().slice(0, 20) || "CANDIDATE";
    for (let i = 0; i < 300; i++) {
        const u = i ? `${base}${i + 1}` : base;
        if (!(await usernameTaken(u))) return u;
    }
    return `${base}${Date.now().toString(36).toUpperCase()}`;
};

/**
 * Returns what happened, for the Sales screen to show:
 *   { status: "created", user_id, username, password }  — show the password once to the sales person
 *   { status: "linked" | "exists", user_id, username }
 *   { status: "skipped", reason }
 */
const ensureForLead = async (leadId, actor) => {
    const [lead] = await excuteQuery("SELECT * FROM sales_lead WHERE id = ? LIMIT 1", [leadId]);
    if (!lead || lead.status === "DELETED" || !isDealClosed(lead.feedback)) return { status: "skipped", reason: "not closed" };

    await require("../Pipeline/Pipeline").ensurePipelineTables();
    const Link = require("../Pipeline/Link");
    const Portal = require("../Portal/Portal");
    const pipelineId = await Link.createForLead(lead.id, actor);
    if (!pipelineId) return { status: "skipped", reason: "No pipeline record" };

    // 1. This pipeline record already has a login
    await Portal.linkedPipelineId(0); // creates candidate_portal if needed
    const [owner] = await excuteQuery(
        `SELECT u.id, u.username FROM candidate_portal cp JOIN user u ON u.id = cp.user_id
         WHERE cp.pipeline_id = ? AND (u.status != 2 OR u.status IS NULL) LIMIT 1`, [pipelineId]);
    if (owner) return { status: "exists", user_id: owner.id, username: owner.username };

    // 2. Someone already has this email
    const email = EMAIL_RE.test(String(lead.email || "").trim()) ? String(lead.email).trim().toLowerCase() : "";
    if (email) {
        const [same] = await excuteQuery("SELECT id, username, type FROM user WHERE LOWER(email) = ? AND (status != 2 OR status IS NULL) LIMIT 1", [email]);
        if (same && Number(same.type) === 5) {
            const linked = await excuteQuery("SELECT pipeline_id FROM candidate_portal WHERE user_id = ?", [same.id]);
            if (!linked?.[0]?.pipeline_id) {
                await Portal.linkLogin({ userId: same.id, pipelineId, createdBy: actor?.id });
                return { status: "linked", user_id: same.id, username: same.username };
            }
            return { status: "skipped", reason: `@${same.username} already has this email and is linked to another candidate` };
        }
        if (same) return { status: "skipped", reason: `This email belongs to staff login @${same.username}` };
    }

    // 3. New Candidate login from the Sales entry
    const username = await freeUsername(lead.candidate_name);
    const password = tempPassword();
    const name = String(lead.candidate_name || username).trim().replace(/\s+/g, " ")
        .toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 255);
    const mobile = String(lead.contact_number || "").replace(/\D/g, "").slice(-10);
    const res = await excuteQuery(
        `INSERT INTO user SET name = ?, username = ?, mobile = ?, email = ?, password = ?, cpassword = '', type = 5, status = 1,
            department = 'Candidate', team = NULL, linked_accounts = NULL, date_created = NOW()`,
        [name, username, mobile, email || `${username.toLowerCase()}@${DOMAIN()}`, await hashPassword(password)]
    );
    await Portal.linkLogin({ userId: res.insertId, pipelineId, createdBy: actor?.id });
    if (!tenant.isMain()) {
        await workspaces.register(tenant.current(), { id: res.insertId, username, email: email || `${username.toLowerCase()}@${DOMAIN()}`, name }, { verified: true })
            .catch((e) => console.error("[CandidateLogin] register", e.message));
    }
    await excuteQuery(
        "INSERT INTO pipeline_events (candidate_id, event, to_stage, note, user_id, user_name) VALUES (?, 'NOTE', NULL, ?, ?, ?)",
        [pipelineId, `Candidate login @${username} made automatically (deal closed)`, actor?.id || null, actor?.name || actor?.username || "System"]
    ).catch(() => { });
    return { status: "created", user_id: res.insertId, username, password };
};

/** Never lets a login problem break saving the Sales entry. */
const safeEnsureForLead = (leadId, actor) =>
    ensureForLead(leadId, actor).catch((e) => { console.error("[CandidateLogin]", e.message); return { status: "skipped", reason: "Could not make the login" }; });

module.exports = { DEAL_CLOSED, isDealClosed, ensureForLead: safeEnsureForLead };
