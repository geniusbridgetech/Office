const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const crypto = require("crypto");
const tenant = require("../../../Database/tenant");
const { isManagement } = require("../../../Utils/Security");

/**
 * ID cards (Admin, HR and Managers): the people who can get a card, the photo and job title printed on each card,
 * and the workspace's chosen card design, lanyard band and the company details on the back.
 *
 *   id_card_people    one row per person: photo (a small JPEG as a data URL), a job title for the card, and the
 *                     secret code in the card's QR link (scanning it opens that person's ID page, no login)
 *   id_card_settings  one row: the saved choices, as JSON
 *
 * The cards themselves are drawn and printed in the browser (Web/src/Components/Screen/IdCards).
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const isAdmin = (req) => isManagement(req.userdata?.type); // Admin, HR and Managers make ID cards
const denied = (reply) => fail(reply, "Only Admin, HR and Managers can make ID cards.", 403);

const MAX_PHOTO = 400 * 1024; // characters of the data URL (the browser shrinks photos to about 60 KB)
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS id_card_people (
            user_id INT NOT NULL PRIMARY KEY,
            photo MEDIUMTEXT NULL,
            title VARCHAR(80) NULL,
            blood_group VARCHAR(8) NULL,
            updated_by INT NULL,
            updated_on DATETIME NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    const col = await excuteQuery("SHOW COLUMNS FROM id_card_people LIKE 'token'");
    if (!col?.length) await excuteQuery("ALTER TABLE id_card_people ADD COLUMN token VARCHAR(32) NULL, ADD UNIQUE KEY uq_id_card_token (token)");
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS id_card_settings (
            id TINYINT NOT NULL PRIMARY KEY,
            settings TEXT NULL,
            updated_by INT NULL,
            updated_on DATETIME NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
});

const readSettings = async () => {
    const rows = await excuteQuery("SELECT settings FROM id_card_settings WHERE id = 1");
    try { return JSON.parse(rows?.[0]?.settings || "{}") || {}; } catch { return {}; }
};

/** Gives every listed person a scan code if they have none yet. */
const ensureTokens = async (userIds) => {
    for (const id of userIds) {
        await excuteQuery("INSERT IGNORE INTO id_card_people (user_id) VALUES (?)", [id]);
        await excuteQuery("UPDATE id_card_people SET token = ? WHERE user_id = ? AND (token IS NULL OR token = '')", [crypto.randomBytes(8).toString("hex"), id]);
    }
};
/** The chosen company signature (saved for agreements) as a data address, or "". */
const signatureData = async (id) => {
    const n = parseInt(id, 10);
    if (!n) return "";
    const [r] = await excuteQuery("SELECT mime, image FROM company_signatures WHERE id = ?", [n]).catch(() => []);
    return r ? `data:${r.mime};base64,${Buffer.from(r.image).toString("base64")}` : "";
};
const PERSON_COLS = `u.id, u.username, u.name, u.type, u.team, u.department, u.status, u.date_created,
                   COALESCE(p.title, '') AS title, COALESCE(p.blood_group, '') AS blood_group`;

/** Everyone who can get a card (all roles, deleted accounts left out), and the saved choices. */
const GetIdCardPeople = async (req, reply) => {
    try {
        if (!isAdmin(req)) return denied(reply);
        await ensureTables();
        const missing = await excuteQuery(`SELECT u.id FROM user u LEFT JOIN id_card_people p ON p.user_id = u.id
            WHERE (u.status <> 2 OR u.status IS NULL) AND (p.token IS NULL OR p.token = '')`);
        if (missing?.length) await ensureTokens(missing.map((r) => r.id));
        const people = await excuteQuery(`
            SELECT u.id, u.username, u.name, u.type, u.team, u.department, u.email, u.mobile, u.status, u.date_created,
                   COALESCE(p.title, '') AS title, COALESCE(p.blood_group, '') AS blood_group, p.token,
                   (p.photo IS NOT NULL AND p.photo <> '') AS has_photo
            FROM user u
            LEFT JOIN id_card_people p ON p.user_id = u.id
            WHERE (u.status <> 2 OR u.status IS NULL)
            ORDER BY u.type, COALESCE(NULLIF(u.name, ''), u.username)`);
        return ok(reply, {
            people: (people || []).map((u) => ({ ...u, has_photo: Number(u.has_photo) === 1 })),
            settings: await readSettings(),
            workspace_id: tenant.current().id,
        });
    } catch (err) {
        console.error("GetIdCardPeople error:", err);
        return fail(reply, "Could not load the people for ID cards.", 500);
    }
};

/** The photos of the chosen people: { [user_id]: dataUrl }. */
const GetIdCardPhotos = async (req, reply) => {
    try {
        if (!isAdmin(req)) return denied(reply);
        await ensureTables();
        const ids = [...new Set((Array.isArray(body(req).ids) ? body(req).ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
        if (!ids.length) return ok(reply, {});
        const rows = await excuteQuery(
            `SELECT user_id, photo FROM id_card_people WHERE photo IS NOT NULL AND photo <> '' AND user_id IN (${ids.map(() => "?").join(",")})`, ids);
        const out = {};
        for (const r of rows || []) out[r.user_id] = r.photo;
        return ok(reply, out);
    } catch (err) {
        console.error("GetIdCardPhotos error:", err);
        return fail(reply, "Could not load the photos.", 500);
    }
};

/** Save one person's card photo, job title or blood group (only the fields that are sent change). */
const SaveIdCardPerson = async (req, reply) => {
    try {
        if (!isAdmin(req)) return denied(reply);
        await ensureTables();
        const d = body(req);
        const userId = Number(d.user_id);
        if (!Number.isInteger(userId) || userId <= 0) return fail(reply, "Choose a person first.");
        const found = await excuteQuery("SELECT id FROM user WHERE id = ? AND (status <> 2 OR status IS NULL) LIMIT 1", [userId]);
        if (!found?.length) return fail(reply, "That person was not found.");

        const sets = [];
        const params = [];
        if (d.photo !== undefined) {
            const photo = d.photo ? String(d.photo) : "";
            if (photo && (!PHOTO_RE.test(photo) || photo.length > MAX_PHOTO)) return fail(reply, "That photo could not be used. Choose a JPG or PNG picture.");
            sets.push("photo = ?"); params.push(photo || null);
        }
        if (d.title !== undefined) { sets.push("title = ?"); params.push(String(d.title || "").trim().slice(0, 80) || null); }
        if (d.blood_group !== undefined) { sets.push("blood_group = ?"); params.push(String(d.blood_group || "").trim().slice(0, 8) || null); }
        if (!sets.length) return fail(reply, "Nothing to save.");

        await excuteQuery("INSERT IGNORE INTO id_card_people (user_id) VALUES (?)", [userId]);
        await excuteQuery(`UPDATE id_card_people SET ${sets.join(", ")}, updated_by = ?, updated_on = NOW() WHERE user_id = ?`, [...params, req.userdata.id, userId]);
        return ok(reply, { user_id: userId }, "Saved");
    } catch (err) {
        console.error("SaveIdCardPerson error:", err);
        return fail(reply, "Could not save.", 500);
    }
};

/** Remember the chosen card design, band and the company details for the back of the card. */
const SaveIdCardSettings = async (req, reply) => {
    try {
        if (!isAdmin(req)) return denied(reply);
        await ensureTables();
        const s = body(req).settings;
        if (!s || typeof s !== "object" || Array.isArray(s)) return fail(reply, "Nothing to save.");
        const clean = {};
        for (const [k, v] of Object.entries(s).slice(0, 40)) {
            if (!/^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(k)) continue;
            if (typeof v === "string") clean[k] = v.slice(0, 300);
            else if (typeof v === "number" && Number.isFinite(v)) clean[k] = v;
            else if (typeof v === "boolean") clean[k] = v;
        }
        const merged = { ...(await readSettings()), ...clean };
        await excuteQuery(
            `INSERT INTO id_card_settings (id, settings, updated_by, updated_on) VALUES (1, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE settings = VALUES(settings), updated_by = VALUES(updated_by), updated_on = NOW()`,
            [JSON.stringify(merged), req.userdata.id]);
        return ok(reply, merged, "Saved");
    } catch (err) {
        console.error("SaveIdCardSettings error:", err);
        return fail(reply, "Could not save the ID card settings.", 500);
    }
};

/** Your own ID card (everyone): shown in Profile as a digital card. */
const GetMyIdCard = async (req, reply) => {
    try {
        if (req.userdata?.guest) return fail(reply, "Not available.", 403);
        await ensureTables();
        const id = req.userdata.id;
        await ensureTokens([id]);
        const [me] = await excuteQuery(
            `SELECT ${PERSON_COLS}, u.mobile, p.token, p.photo FROM user u LEFT JOIN id_card_people p ON p.user_id = u.id WHERE u.id = ?`, [id]);
        if (!me) return fail(reply, "Not found.");
        const settings = await readSettings();
        return ok(reply, { person: me, settings, signature: await signatureData(settings.signatureId), workspace_id: tenant.current().id });
    } catch (err) {
        console.error("GetMyIdCard error:", err);
        return fail(reply, "Could not load your ID card.", 500);
    }
};

/**
 * The page a card's QR code opens (no login): who the card belongs to and whether it is still good.
 * The link is "<workspace id>.<16 letters and digits>"; only the card details are given, never phone, email or address.
 */
const PublicIdCard = async (req, reply) => {
    const GONE = "This ID card was not found. It may have been replaced.";
    try {
        const m = /^(\d{1,9})\.([a-f0-9]{16})$/.exec(String(body(req).token || ""));
        if (!m) return fail(reply, GONE);
        const ws = await require("../../../Database/workspaces").byId(parseInt(m[1], 10)).catch(() => null);
        if (!ws || ws.status !== 1) return fail(reply, GONE);
        return await tenant.run(ws, async () => {
            await ensureTables();
            const [u] = await excuteQuery(
                `SELECT ${PERSON_COLS}, p.photo FROM id_card_people p JOIN user u ON u.id = p.user_id WHERE p.token = ? AND (u.status <> 2 OR u.status IS NULL)`, [m[2]]);
            if (!u) return fail(reply, GONE);
            const s = await readSettings();
            const { username, ...person } = u; // the sign-in name is not shown to people who scan
            return ok(reply, {
                person: { ...person, username: "" },
                settings: { design: s.design, idPrefix: s.idPrefix, companyName: s.companyName, tagline: s.tagline, website: s.website, validity: s.validity, validUntil: s.validUntil },
                workspace_id: ws.id,
            });
        });
    } catch (err) {
        console.error("PublicIdCard error:", err);
        return fail(reply, "Could not open this ID card. Please try again.", 500);
    }
};

module.exports = { GetMyIdCard, PublicIdCard, GetIdCardPeople, GetIdCardPhotos, SaveIdCardPerson, SaveIdCardSettings };
