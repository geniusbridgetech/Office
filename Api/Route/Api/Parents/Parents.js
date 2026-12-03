const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const once = require("../../../Utils/once");
const { isManagement } = require("../../../Utils/Security");

/**
 * Parents: consent from a parent or guardian before a staff member goes on a trip or other planned event.
 *
 *   1. Admin / HR / a Manager creates a plan (trip, event…) and picks the staff it applies to.
 *   2. Each picked person gets a private link to send to their parent or guardian. No account is needed.
 *   3. The parent records (or uploads) a short consent video AND signs: drawn signature, typed name, relationship.
 *      They can also decline.
 *   4. The person is "allowed to go" only when BOTH the video and the signature are in. Managers can watch the video,
 *      see the signature, and reject a submission and ask for it again.
 *
 *   parent_plans      one row per trip / event
 *   parent_consents   one row per person per plan (the link, what the parent sent, the decision)
 *
 * The video and signature are private personal data. They are stored OUTSIDE the public folder
 * (Api/private/parent_consent/…) and are only sent to the person concerned and to Admin / HR / Managers.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(String(s || "")) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanText = (s, max) => String(s ?? "").replace(/[<>]/g, "").trim().slice(0, max);

const KINDS = { TRIP: "Trip", EVENT: "Event", OTHER: "Other plan" };
const RELATIONS = ["Father", "Mother", "Guardian", "Other"];
const LINK_DAYS = 14;                        // a parent link works this long, then a new one must be made
const MAX_VIDEO = 25 * 1024 * 1024;          // 25 MB
const MAX_SIGNATURE = 400 * 1024;            // 400 KB PNG
const VIDEO_TYPES = { webm: "video/webm", mp4: "video/mp4", mov: "video/quicktime" };

const canManage = (user) => isManagement(user?.type);

/* ------------------------------------------------------------------ private files */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
const dirFor = () => path.join(PRIVATE_ROOT, "parent_consent", `w${parseInt(tenant.current().id, 10) || 1}`);
/** Stored names are made by this module only; anything else is refused so a path can never leave the folder. */
const safeFile = (name) => (/^[a-z0-9-]+\.(webm|mp4|mov|png)$/.test(String(name || "")) ? path.join(dirFor(), name) : null);
const saveFile = async (consentId, ext, buffer) => {
    await fs.promises.mkdir(dirFor(), { recursive: true, mode: 0o700 });
    const name = `c${consentId}-${crypto.randomBytes(12).toString("hex")}.${ext}`;
    await fs.promises.writeFile(path.join(dirFor(), name), buffer, { mode: 0o600 });
    return name;
};
const removeFile = async (name) => {
    const p = safeFile(name);
    if (p) await fs.promises.unlink(p).catch(() => { });
};

/** What kind of video the bytes really are (not what the sender says): webm, mp4 / mov, or null. */
const videoKind = (buf) => {
    if (!buf || buf.length < 1024) return null;
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return "webm";
    if (buf.toString("latin1", 4, 8) === "ftyp") return buf.toString("latin1", 8, 12).trim() === "qt" ? "mov" : "mp4";
    return null;
};
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/* ------------------------------------------------------------------ tables */
const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS parent_plans (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            title VARCHAR(150) NOT NULL,
            kind VARCHAR(10) NOT NULL DEFAULT 'TRIP',
            place VARCHAR(200) NULL,
            start_date DATE NOT NULL,
            end_date DATE NOT NULL,
            details TEXT NULL,
            created_by INT NOT NULL,
            created_by_name VARCHAR(100) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_pp_start (start_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS parent_consents (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            plan_id INT NOT NULL,
            user_id INT NOT NULL,
            user_name VARCHAR(100) NULL,
            token VARCHAR(80) NOT NULL,
            token_expires DATETIME NOT NULL,
            status VARCHAR(10) NOT NULL DEFAULT 'PENDING',
            parent_name VARCHAR(100) NULL,
            relationship VARCHAR(20) NULL,
            parent_phone VARCHAR(30) NULL,
            video_file VARCHAR(120) NULL,
            video_size INT NULL,
            video_at DATETIME NULL,
            signature_file VARCHAR(120) NULL,
            signed_at DATETIME NULL,
            signed_ip VARCHAR(60) NULL,
            signed_device VARCHAR(250) NULL,
            decline_reason VARCHAR(500) NULL,
            declined_at DATETIME NULL,
            reject_reason VARCHAR(500) NULL,
            rejected_by_name VARCHAR(100) NULL,
            rejected_at DATETIME NULL,
            rounds INT NOT NULL DEFAULT 1,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_pc_plan_user (plan_id, user_id),
            UNIQUE KEY uq_pc_token (token),
            INDEX idx_pc_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/* ------------------------------------------------------------------ shapes */
const PLAN_COLS = `p.id, p.title, p.kind, p.place, DATE_FORMAT(p.start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(p.end_date, '%Y-%m-%d') AS end_date, p.details, p.created_by, p.created_by_name, p.date_created`;
const planRow = (p) => ({
    id: p.id, title: p.title, kind: p.kind, kind_label: KINDS[p.kind] || KINDS.OTHER, place: p.place || "", start_date: p.start_date, end_date: p.end_date,
    details: p.details || "", created_by: p.created_by, created_by_name: p.created_by_name || "", date_created: p.date_created,
});

/**
 * The one rule of this feature: a person is allowed to go only when the parent has sent BOTH the video and the signature.
 *   ALLOWED    video + signature are in
 *   DECLINED   the parent said no
 *   WAITING    anything else (nothing yet, only the video, only the signature, or asked again after a rejection)
 */
const stateOf = (c) => {
    if (c.status === "DECLINED") return "DECLINED";
    if (c.status === "COMPLETE" && c.video_file && c.signature_file) return "ALLOWED";
    return "WAITING";
};
const newToken = () => `${parseInt(tenant.current().id, 10) || 1}.${crypto.randomBytes(24).toString("hex")}`;
const newExpiry = () => new Date(Date.now() + LINK_DAYS * 86400000);

/** A consent as the app shows it. `withLink` adds the private parent link token (the person concerned and managers). */
const consentRow = (c, { withLink = false } = {}) => {
    const state = stateOf(c);
    const out = {
        id: c.id, plan_id: c.plan_id, user_id: c.user_id, user_name: c.user_name || "", state, allowed: state === "ALLOWED",
        has_video: !!c.video_file, has_signature: !!c.signature_file, video_at: c.video_at, video_size: c.video_size || 0, signed_at: c.signed_at,
        parent_name: c.parent_name || "", relationship: c.relationship || "", parent_phone: c.parent_phone || "",
        decline_reason: c.decline_reason || "", declined_at: c.declined_at,
        reject_reason: c.reject_reason || "", rejected_by_name: c.rejected_by_name || "", rejected_at: c.rejected_at, rounds: c.rounds,
        link_expires: c.token_expires, link_expired: state === "WAITING" && new Date(c.token_expires).getTime() < Date.now(),
    };
    if (withLink && state === "WAITING") out.token = c.token;
    return out;
};

const changed = (userIds = []) => {
    try {
        if (!global.io) return;
        ["admin", "super", "master", ...userIds.map((id) => `user_id_${id}`)].forEach((room) => global.io.to(room).emit("parents_changed", {}));
    } catch { /* live refresh is a nicety */ }
};

/* ------------------------------------------------------------------ signed-in: lists */
/** The Parents screen: my own requests, and (Admin / HR / Managers) every plan with its counts. */
const GetParentPlans = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const manage = canManage(me);
        const mineRows = await excuteQuery(
            `SELECT c.*, ${PLAN_COLS.replace(/p\.id,/, "p.id AS p_id,")} FROM parent_consents c JOIN parent_plans p ON p.id = c.plan_id WHERE c.user_id = ? ORDER BY p.start_date DESC, c.id DESC LIMIT 100`, [me.id]);
        const mine = (mineRows || []).map((r) => ({ ...consentRow(r, { withLink: true }), plan: planRow({ ...r, id: r.p_id }) }));
        const data = { can_manage: manage, mine, kinds: KINDS, relations: RELATIONS, link_days: LINK_DAYS, max_video_mb: MAX_VIDEO / 1048576 };
        if (manage) {
            const plans = await excuteQuery(`SELECT ${PLAN_COLS} FROM parent_plans p ORDER BY p.start_date DESC, p.id DESC LIMIT 200`);
            const cs = plans.length ? await excuteQuery("SELECT plan_id, status, video_file, signature_file FROM parent_consents WHERE plan_id IN (?)", [plans.map((p) => p.id)]) : [];
            data.plans = plans.map((p) => {
                const list = cs.filter((c) => c.plan_id === p.id).map(stateOf);
                return { ...planRow(p), total: list.length, allowed: list.filter((s) => s === "ALLOWED").length, declined: list.filter((s) => s === "DECLINED").length, waiting: list.filter((s) => s === "WAITING").length };
            });
            const people = await excuteQuery("SELECT id, name, username, type, team FROM user WHERE status = 1 AND type IN (2, 3, 4) ORDER BY name");
            data.people = (people || []).map((u) => ({ id: u.id, name: u.name || u.username, type: Number(u.type), team: u.team || "" }));
        }
        return ok(reply, data);
    } catch (e) {
        console.error("[Parents] list", e.message);
        return fail(reply, "Could not load the plans");
    }
};

/** One plan with everyone's status (Admin / HR / Managers). */
const GetParentPlan = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Admin, HR and Managers can see everyone's status", 403);
        const id = parseInt(body(req).id, 10);
        const [p] = await excuteQuery(`SELECT ${PLAN_COLS} FROM parent_plans p WHERE p.id = ?`, [id]);
        if (!p) return fail(reply, "This plan was not found");
        const cs = await excuteQuery("SELECT * FROM parent_consents WHERE plan_id = ? ORDER BY user_name", [id]);
        return ok(reply, { plan: planRow(p), people: (cs || []).map((c) => consentRow(c, { withLink: true })) });
    } catch (e) {
        console.error("[Parents] plan", e.message);
        return fail(reply, "Could not load the plan");
    }
};

/* ------------------------------------------------------------------ signed-in: manage */
/** Create or change a plan and the people it applies to (Admin / HR / Managers). */
const SaveParentPlan = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canManage(me)) return fail(reply, "Only Admin, HR and Managers can create a plan", 403);
        const d = body(req);
        const id = parseInt(d.id, 10) || null;
        const title = clean(d.title, 150);
        if (title.length < 3) return fail(reply, "Give the plan a name, for example “Goa team trip”");
        const kind = KINDS[String(d.kind || "").toUpperCase()] ? String(d.kind).toUpperCase() : "TRIP";
        if (!validDate(d.start_date)) return fail(reply, "Pick the start date");
        const end = validDate(d.end_date) ? d.end_date : d.start_date;
        if (end < d.start_date) return fail(reply, "The end date is before the start date");
        const place = clean(d.place, 200);
        const details = cleanText(d.details, 3000);
        const ids = [...new Set((Array.isArray(d.user_ids) ? d.user_ids : []).map((x) => parseInt(x, 10)).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 500);
        if (!ids.length) return fail(reply, "Pick at least one person this plan applies to");
        const users = await excuteQuery("SELECT id, name, username FROM user WHERE status = 1 AND type IN (2, 3, 4) AND id IN (?)", [ids]);
        if (users.length !== ids.length) return fail(reply, "One of the people picked is no longer an active staff account. Reload and try again.");

        let planId = id;
        if (id) {
            const [p] = await excuteQuery("SELECT id FROM parent_plans WHERE id = ?", [id]);
            if (!p) return fail(reply, "This plan was not found");
            await excuteQuery("UPDATE parent_plans SET title = ?, kind = ?, place = ?, start_date = ?, end_date = ?, details = ? WHERE id = ?", [title, kind, place, d.start_date, end, details, id]);
        } else {
            const r = await excuteQuery("INSERT INTO parent_plans (title, kind, place, start_date, end_date, details, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                [title, kind, place, d.start_date, end, details, me.id, me.name || me.username]);
            planId = r.insertId;
        }
        const existing = await excuteQuery("SELECT id, user_id, video_file, signature_file FROM parent_consents WHERE plan_id = ?", [planId]);
        const have = new Set(existing.map((c) => Number(c.user_id)));
        for (const u of users) {
            if (have.has(Number(u.id))) continue;
            await excuteQuery("INSERT INTO parent_consents (plan_id, user_id, user_name, token, token_expires) VALUES (?, ?, ?, ?, ?)", [planId, u.id, u.name || u.username, newToken(), newExpiry()]);
        }
        // People taken off the plan: their request and anything their parent sent is removed
        const keep = new Set(ids);
        for (const c of existing) {
            if (keep.has(Number(c.user_id))) continue;
            await removeFile(c.video_file); await removeFile(c.signature_file);
            await excuteQuery("DELETE FROM parent_consents WHERE id = ?", [c.id]);
        }
        changed([...ids, ...existing.map((c) => c.user_id)]);
        return ok(reply, { id: planId }, id ? "Plan saved" : "Plan created. Each person now has a link to send to their parent.");
    } catch (e) {
        console.error("[Parents] save", e.message);
        return fail(reply, "Could not save the plan");
    }
};

/** Remove a plan with every video and signature that came in for it (Admin / HR / Managers). */
const DeleteParentPlan = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Admin, HR and Managers can delete a plan", 403);
        const id = parseInt(body(req).id, 10);
        const [p] = await excuteQuery("SELECT id FROM parent_plans WHERE id = ?", [id]);
        if (!p) return fail(reply, "This plan was not found");
        const cs = await excuteQuery("SELECT id, user_id, video_file, signature_file FROM parent_consents WHERE plan_id = ?", [id]);
        for (const c of cs) { await removeFile(c.video_file); await removeFile(c.signature_file); }
        await excuteQuery("DELETE FROM parent_consents WHERE plan_id = ?", [id]);
        await excuteQuery("DELETE FROM parent_plans WHERE id = ?", [id]);
        changed(cs.map((c) => c.user_id));
        return ok(reply, {}, "Plan deleted, with its videos and signatures");
    } catch (e) {
        console.error("[Parents] delete", e.message);
        return fail(reply, "Could not delete the plan");
    }
};

/**
 * Reject what a parent sent (or reopen a decline) and ask for it again (Admin / HR / Managers).
 * The old video and signature are deleted, the person goes back to "not allowed", and a fresh link is made.
 */
const ResetParentConsent = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!canManage(me)) return fail(reply, "Only Admin, HR and Managers can reject a consent", 403);
        const d = body(req);
        const reason = cleanText(d.reason, 500);
        if (reason.length < 5) return fail(reply, "Write a short reason, so the parent knows what to do differently");
        const [c] = await excuteQuery("SELECT * FROM parent_consents WHERE id = ?", [parseInt(d.id, 10)]);
        if (!c) return fail(reply, "This request was not found");
        if (!c.video_file && !c.signature_file && c.status === "PENDING") return fail(reply, "Nothing has been sent for this person yet");
        await removeFile(c.video_file); await removeFile(c.signature_file);
        await excuteQuery(
            `UPDATE parent_consents SET status = 'PENDING', video_file = NULL, video_size = NULL, video_at = NULL, signature_file = NULL, signed_at = NULL, signed_ip = NULL, signed_device = NULL,
                parent_name = NULL, relationship = NULL, parent_phone = NULL, decline_reason = NULL, declined_at = NULL,
                reject_reason = ?, rejected_by_name = ?, rejected_at = NOW(), rounds = rounds + 1, token = ?, token_expires = ? WHERE id = ?`,
            [reason, me.name || me.username, newToken(), newExpiry(), c.id]);
        changed([c.user_id]);
        return ok(reply, {}, `Rejected. ${c.user_name || "The person"} is not allowed to go until their parent sends it again.`);
    } catch (e) {
        console.error("[Parents] reset", e.message);
        return fail(reply, "Could not reject this consent");
    }
};

/** Make a new parent link (the old one stops working). The person concerned, or Admin / HR / Managers. */
const RenewParentLink = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const [c] = await excuteQuery("SELECT * FROM parent_consents WHERE id = ?", [parseInt(body(req).id, 10)]);
        if (!c || (!canManage(me) && Number(c.user_id) !== Number(me.id))) return fail(reply, "This request was not found");
        if (stateOf(c) !== "WAITING") return fail(reply, "This request is already answered");
        const token = newToken(); const expires = newExpiry();
        await excuteQuery("UPDATE parent_consents SET token = ?, token_expires = ? WHERE id = ?", [token, expires, c.id]);
        return ok(reply, { token, link_expires: expires }, `New link made. It works for ${LINK_DAYS} days; the old link no longer works.`);
    } catch (e) {
        console.error("[Parents] renew", e.message);
        return fail(reply, "Could not make a new link");
    }
};

/** The consent video or the signature picture. Only the person concerned and Admin / HR / Managers. */
const ParentConsentFile = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const d = body(req);
        const [c] = await excuteQuery("SELECT user_id, video_file, signature_file FROM parent_consents WHERE id = ?", [parseInt(d.id, 10)]);
        if (!c || (!canManage(me) && Number(c.user_id) !== Number(me.id))) return fail(reply, "Not found", 404);
        const name = d.kind === "signature" ? c.signature_file : c.video_file;
        const p = safeFile(name);
        if (!p || !fs.existsSync(p)) return fail(reply, "Not found", 404);
        const ext = name.split(".").pop();
        return reply
            .header("Content-Type", ext === "png" ? "image/png" : VIDEO_TYPES[ext] || "application/octet-stream")
            .header("Cache-Control", "private, no-store")
            .header("X-Content-Type-Options", "nosniff")
            .send(fs.createReadStream(p));
    } catch (e) {
        console.error("[Parents] file", e.message);
        return fail(reply, "Could not open the file");
    }
};

/* ------------------------------------------------------------------ the parent's link (no login) */
const GONE = "This link does not work. Ask for a new link.";

/** Checks a parent link. Gives { message } when it cannot be used, else { c, p, ws } (consent, plan, workspace). */
const findLink = async (token, { allowDone = false } = {}) => {
    const t = String(token || "");
    const m = /^(\d{1,9})\.([a-f0-9]{48})$/.exec(t);
    if (!m) return { message: GONE };
    const ws = await require("../../../Database/workspaces").byId(parseInt(m[1], 10)).catch(() => null);
    if (!ws || ws.status !== 1) return { message: GONE };
    return tenant.run(ws, async () => {
        await ensureTables();
        const [c] = await excuteQuery("SELECT * FROM parent_consents WHERE token = ?", [t]);
        if (!c) return { message: GONE };
        const [p] = await excuteQuery(`SELECT ${PLAN_COLS} FROM parent_plans p WHERE p.id = ?`, [c.plan_id]);
        if (!p) return { message: GONE };
        const state = stateOf(c);
        if (state === "WAITING" && new Date(c.token_expires).getTime() < Date.now()) return { message: `This link has expired. Ask ${c.user_name || "the staff member"} to send a new one.` };
        if (state !== "WAITING" && !allowDone) return { message: state === "ALLOWED" ? "Consent was already given with this link. Nothing more is needed." : "This request was already declined with this link." };
        return { c, p, ws };
    });
};
/** Runs `fn(consent, plan, workspace)` inside the workspace the link belongs to, after checking the link. */
const withLink = async (token, reply, fn, opts) => {
    const found = await findLink(token, opts);
    if (found.message) return fail(reply, found.message);
    return tenant.run(found.ws, () => fn(found.c, found.p, found.ws));
};

/** What the parent sees when they open the link. */
const ParentConsentInfo = async (req, reply) => {
    try {
        return await withLink(body(req).token, reply, async (c, p, ws) => ok(reply, {
            workspace_name: ws.name, staff_name: c.user_name, plan: { title: p.title, kind_label: KINDS[p.kind] || KINDS.OTHER, place: p.place || "", start_date: p.start_date, end_date: p.end_date, details: p.details || "", organiser: p.created_by_name || "" },
            state: stateOf(c), has_video: !!c.video_file, has_signature: !!c.signature_file, reject_reason: c.reject_reason || "",
            parent_name: c.parent_name || "", relationship: c.relationship || "", signed_at: c.signed_at, declined_at: c.declined_at,
            relations: RELATIONS, max_video_mb: MAX_VIDEO / 1048576, link_expires: c.token_expires,
        }), { allowDone: true });
    } catch (e) {
        console.error("[Parents] info", e.message);
        return fail(reply, "Could not open this link");
    }
};

/** The parent's consent video (multipart: field `token`, then the file). Replaces an earlier video. */
const ParentConsentVideo = async (req, reply) => {
    try {
        if (!req.isMultipart || !req.isMultipart()) return fail(reply, "Send the video as a file", 400);
        const part = await req.file({ limits: { fileSize: MAX_VIDEO, files: 1 } });
        if (!part) return fail(reply, "No video was sent", 400);
        const token = part.fields?.token?.value;
        // The link is checked before the upload is read, so a wrong link cannot make the server take in a big file
        const link = await findLink(token);
        if (link.message) { part.file.resume(); return fail(reply, link.message); }
        let buffer;
        try { buffer = await part.toBuffer(); } catch { return fail(reply, `The video is larger than ${MAX_VIDEO / 1048576} MB. Record a shorter one (under a minute is enough).`); }
        if (part.file?.truncated) return fail(reply, `The video is larger than ${MAX_VIDEO / 1048576} MB. Record a shorter one (under a minute is enough).`);
        const kind = videoKind(buffer);
        if (!kind) return fail(reply, "This file is not a video we can accept. Record it here, or upload an MP4, MOV or WebM video.");
        return await withLink(token, reply, async (c) => {
            const name = await saveFile(c.id, kind, buffer);
            const old = c.video_file;
            const done = !!c.signature_file;
            await excuteQuery("UPDATE parent_consents SET video_file = ?, video_size = ?, video_at = NOW(), status = ? WHERE id = ?", [name, buffer.length, done ? "COMPLETE" : "PENDING", c.id]);
            await removeFile(old);
            changed([c.user_id]);
            return ok(reply, { has_video: true, state: done ? "ALLOWED" : "WAITING" }, "Video received");
        });
    } catch (e) {
        console.error("[Parents] video", e.message);
        return fail(reply, "Could not save the video. Please try again.");
    }
};

/** The parent's digital signature: drawn signature (PNG), typed name, relationship and the "I agree" tick. */
const ParentConsentSign = async (req, reply) => {
    try {
        const d = body(req);
        const name = clean(d.parent_name, 100);
        if (name.length < 3) return fail(reply, "Type your full name");
        const relationship = RELATIONS.includes(d.relationship) ? d.relationship : null;
        if (!relationship) return fail(reply, "Choose how you are related");
        if (d.agree !== true) return fail(reply, "Tick the box to say you give your permission");
        const phone = String(d.parent_phone || "").replace(/[^\d+ ()-]/g, "").trim().slice(0, 30);
        const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(d.signature || ""));
        const png = m ? Buffer.from(m[1], "base64") : null;
        if (!png || png.length < 200 || png.length > MAX_SIGNATURE || !png.subarray(0, 8).equals(PNG_HEAD)) return fail(reply, "Draw your signature in the box");
        return await withLink(d.token, reply, async (c) => {
            const file = await saveFile(c.id, "png", png);
            const old = c.signature_file;
            const done = !!c.video_file;
            await excuteQuery(
                "UPDATE parent_consents SET signature_file = ?, signed_at = NOW(), signed_ip = ?, signed_device = ?, parent_name = ?, relationship = ?, parent_phone = ?, status = ? WHERE id = ?",
                [file, String(req.ip || "").slice(0, 60), String(req.headers["user-agent"] || "").slice(0, 250), name, relationship, phone || null, done ? "COMPLETE" : "PENDING", c.id]);
            await removeFile(old);
            changed([c.user_id]);
            return ok(reply, { has_signature: true, state: done ? "ALLOWED" : "WAITING" }, done ? "Thank you. Your consent has been recorded." : "Signature received. The consent video is still needed.");
        });
    } catch (e) {
        console.error("[Parents] sign", e.message);
        return fail(reply, "Could not save your signature. Please try again.");
    }
};

/** The parent says no. Anything already sent with this link is deleted. */
const ParentConsentDecline = async (req, reply) => {
    try {
        const d = body(req);
        const name = clean(d.parent_name, 100);
        if (name.length < 3) return fail(reply, "Type your full name");
        const relationship = RELATIONS.includes(d.relationship) ? d.relationship : null;
        if (!relationship) return fail(reply, "Choose how you are related");
        const reason = cleanText(d.reason, 500);
        return await withLink(d.token, reply, async (c) => {
            await removeFile(c.video_file); await removeFile(c.signature_file);
            await excuteQuery(
                `UPDATE parent_consents SET status = 'DECLINED', video_file = NULL, video_size = NULL, video_at = NULL, signature_file = NULL, signed_at = NULL,
                    parent_name = ?, relationship = ?, decline_reason = ?, declined_at = NOW(), signed_ip = ?, signed_device = ? WHERE id = ?`,
                [name, relationship, reason || null, String(req.ip || "").slice(0, 60), String(req.headers["user-agent"] || "").slice(0, 250), c.id]);
            changed([c.user_id]);
            return ok(reply, { state: "DECLINED" }, "Your answer has been recorded.");
        });
    } catch (e) {
        console.error("[Parents] decline", e.message);
        return fail(reply, "Could not save your answer. Please try again.");
    }
};

module.exports = {
    ensureTables, stateOf, KINDS, RELATIONS, MAX_VIDEO,
    GetParentPlans, GetParentPlan, SaveParentPlan, DeleteParentPlan, ResetParentConsent, RenewParentLink, ParentConsentFile,
    ParentConsentInfo, ParentConsentVideo, ParentConsentSign, ParentConsentDecline,
};
