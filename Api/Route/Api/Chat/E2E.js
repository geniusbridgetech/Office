// End-to-end encryption for chat: the server keeps only what it cannot read.
//  - e2e_user_keys: each person's public key, and their private key locked with their backup code (the server never
//    sees the code, so it cannot open it).
//  - e2e_conversations: the chats that are encrypted.
//  - e2e_conversation_keys: the chat's key, locked once for every member with that member's public key.
// Messages of an encrypted chat arrive already locked ("e2e1:…") and are stored as they are.
//  - private_safe (in e2e_user_keys): a spare copy of the private key, locked with the server's own key
//    (E2E_SAFE_KEY in .env, or private/e2e-safe.key), so a new phone or computer of the same signed-in person gets
//    the key by itself: no backup code, no "allow it" on another device.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

const PREFIX = "e2e1:";
const isSealed = (text) => typeof text === "string" && text.startsWith(PREFIX);
// A private field of a record (a note, a reason, bank details) locked by the app with the company's data key:
// "e2c1:…". The server stores it as it is; staff apps open it. Plain values (old rows, old apps) keep working.
const FIELD_PREFIX = "e2c1:";
const FIELD_RE = /^e2c1:[A-Za-z0-9+/=]{24,16000}$/;
const isField = (v) => typeof v === "string" && v.startsWith(FIELD_PREFIX);
/** A field as it is stored: a locked value whole (cleaning or cutting would break it), anything else through `clean`. */
const field = (v, clean) => (isField(v) ? (FIELD_RE.test(v) ? v : "") : clean(v));
/** Columns that now also hold locked values need the room: a locked value is longer than what it holds. */
const widenToText = async (table, cols) => {
    for (const c of cols) {
        const r = await excuteQuery(`SHOW COLUMNS FROM ${table} LIKE ?`, [c]).catch(() => []);
        if (r.length && !/text/i.test(r[0].Type)) await excuteQuery(`ALTER TABLE ${table} MODIFY COLUMN ${c} TEXT NULL`).catch((e) => console.error("[E2E] widen", table, c, e.message));
    }
};
/** For texts the server writes itself (notifications, calendar): a locked value is left out. */
const say = (v, instead = "") => (isField(v) ? instead : v);
const ACTIVE_DAYS = 14;   // a member who has not opened the app for this long does not hold up turning encryption on
const KEY_ID = /^[A-Za-z0-9_-]{8,40}$/;

const ensure = once(async () => {
    await excuteQuery(`CREATE TABLE IF NOT EXISTS e2e_user_keys (
        user_id INT NOT NULL PRIMARY KEY,
        key_id VARCHAR(40) NOT NULL,
        public_key TEXT NOT NULL,
        private_wrapped TEXT NOT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS e2e_conversations (
        conversation_id INT NOT NULL PRIMARY KEY,
        created_by INT NOT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS e2e_conversation_keys (
        conversation_id INT NOT NULL,
        user_id INT NOT NULL,
        key_id VARCHAR(40) NOT NULL,
        wrapped TEXT NOT NULL,
        by_user_id INT NOT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (conversation_id, user_id),
        KEY idx_e2e_ck_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    // The company's own key pair, for files that belong to the company (CVs …). Anyone can lock a file for the company
    // with the public key; the private key is held by staff only, locked once for each of them.
    await excuteQuery(`CREATE TABLE IF NOT EXISTS e2e_company (
        id TINYINT NOT NULL PRIMARY KEY,
        key_id VARCHAR(40) NOT NULL,
        public_key TEXT NOT NULL,
        created_by INT NOT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS e2e_company_keys (
        user_id INT NOT NULL PRIMARY KEY,
        key_id VARCHAR(40) NOT NULL,
        company_key_id VARCHAR(40) NOT NULL,
        wrapped TEXT NOT NULL,
        by_user_id INT NOT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    // A locked file's key, locked for the company (user_id 0) and for each person who may open the file themselves
    await excuteQuery(`CREATE TABLE IF NOT EXISTS e2e_file_keys (
        scope VARCHAR(20) NOT NULL,
        ref_id INT NOT NULL,
        user_id INT NOT NULL,
        key_id VARCHAR(40) NOT NULL,
        wrapped TEXT NOT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (scope, ref_id, user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    // A new phone or computer asks for my key; one of my devices that has it approves and hands it over, locked for the
    // new device's own one-time key. The server only passes it on: it cannot open it.
    await excuteQuery(`CREATE TABLE IF NOT EXISTS e2e_device_requests (
        id VARCHAR(40) NOT NULL PRIMARY KEY,
        user_id INT NOT NULL,
        public_key TEXT NOT NULL,
        device VARCHAR(120) NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'PENDING',
        key_id VARCHAR(40) NULL,
        wrapped TEXT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        KEY idx_e2e_dr_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    // the company's data key (locks private fields of records), itself locked with the company's public key
    const dk = await excuteQuery("SHOW COLUMNS FROM e2e_company LIKE 'data_key'").catch(() => []);
    if (!dk.length) await excuteQuery("ALTER TABLE e2e_company ADD COLUMN data_key TEXT NULL").catch(() => { });
    // the spare copy of each person's private key (the key safe)
    const safe = await excuteQuery("SHOW COLUMNS FROM e2e_user_keys LIKE 'private_safe'").catch(() => []);
    if (!safe.length) await excuteQuery("ALTER TABLE e2e_user_keys ADD COLUMN private_safe TEXT NULL").catch(() => { });
    // who is mentioned in a message: the server cannot read an encrypted message to find the @names itself
    const col = await excuteQuery("SHOW COLUMNS FROM chat_messages LIKE 'mention_ids'").catch(() => []);
    if (!col.length) await excuteQuery("ALTER TABLE chat_messages ADD COLUMN mention_ids VARCHAR(500) DEFAULT NULL").catch(() => { });
    // a file's name is locked too, and a locked name is longer than the name
    const name = await excuteQuery("SHOW COLUMNS FROM chat_messages LIKE 'attachment_name'").catch(() => []);
    if (name.length && /varchar\((\d+)\)/i.test(name[0].Type) && Number(RegExp.$1) < 700) {
        await excuteQuery("ALTER TABLE chat_messages MODIFY COLUMN attachment_name VARCHAR(700) DEFAULT NULL").catch(() => { });
    }
});

/* ------------------------------------------------------------------ the key safe (server-side spare copy) */
const PRIVATE_ROOT = process.env.PRIVATE_DIR || path.join(__dirname, "..", "..", "..", "private");
let SAFE_KEY = null;
const safeKey = () => {
    if (SAFE_KEY) return SAFE_KEY;
    const fromEnv = String(process.env.E2E_SAFE_KEY || "").trim();
    if (/^[a-f0-9]{64}$/i.test(fromEnv)) { SAFE_KEY = Buffer.from(fromEnv, "hex"); return SAFE_KEY; }
    const file = path.join(PRIVATE_ROOT, "e2e-safe.key");
    if (fs.existsSync(file)) SAFE_KEY = Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex");
    else {
        fs.mkdirSync(PRIVATE_ROOT, { recursive: true, mode: 0o700 });
        SAFE_KEY = crypto.randomBytes(32);
        fs.writeFileSync(file, SAFE_KEY.toString("hex"), { mode: 0o600 });
    }
    return SAFE_KEY;
};
const lockSafe = (text, userId) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", safeKey(), iv);
    c.setAAD(Buffer.from(`e2e-safe:${userId}`));
    const enc = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
    return `s1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${enc.toString("base64")}`;
};
const openSafe = (blob, userId) => {
    const [v, iv, tag, enc] = String(blob || "").split(":");
    if (v !== "s1") return null;
    const d = crypto.createDecipheriv("aes-256-gcm", safeKey(), Buffer.from(iv, "base64"));
    d.setAAD(Buffer.from(`e2e-safe:${userId}`));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
};

/**
 * Does the key safe really hold this account's current key? A spare copy that no longer opens (locked with an older
 * server key) or that is for an older key pair counts as empty, so the next device that has the key saves a good one.
 * (Before, any stored copy counted: a broken safe was never mended, and every new device then lost the chats' keys.)
 */
const safeWorks = (row, userId) => {
    if (!row?.private_safe) return false;
    try {
        const jwk = JSON.parse(openSafe(row.private_safe, userId) || "null");
        const pub = JSON.parse(row.public_key || "null");
        return !!(jwk && pub && jwk.d && jwk.x === pub.x && jwk.y === pub.y);
    } catch (e) { return false; }
};

const me = (req) => {
    const u = req.userdata || {};
    return { id: u.id ? parseInt(u.id) : null, type: parseInt(u.type) || 0 };
};
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.status(200).send({ error: "False", status: 1, message, data });
const bad = (reply, message, extra = {}) => reply.status(200).send({ error: "True", status: 0, message, ...extra });
const tell = (userIds, payload = {}) => { if (global.io) [...new Set(userIds)].forEach((id) => global.io.to(`user_id_${id}`).emit("e2e_changed", payload)); };

/** People who share an encrypted-capable chat with this user (they may need to hand over or receive keys). */
const chatMates = async (userId) => {
    const rows = await excuteQuery(
        `SELECT DISTINCT o.user_id FROM chat_participants m
         JOIN chat_conversations c ON c.id = m.conversation_id AND c.type IN ('direct','group')
         JOIN chat_participants o ON o.conversation_id = m.conversation_id AND o.user_id <> m.user_id
         JOIN e2e_user_keys k ON k.user_id = o.user_id
         WHERE m.user_id = ?`, [userId]).catch(() => []);
    return rows.map((r) => r.user_id);
};

/** My own key record (null when this person has none yet). */
const GetE2EState = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id) return bad(reply, "Please sign in again.");
        const rows = await excuteQuery("SELECT key_id, public_key, private_wrapped, private_safe FROM e2e_user_keys WHERE user_id = ?", [user.id]);
        const row = rows[0];
        const key = row ? { key_id: row.key_id, public_key: row.public_key, private_wrapped: row.private_wrapped } : null;
        return ok(reply, { key, has_safe: safeWorks(row, user.id), allowed: true, staff: user.type !== 5 });
    } catch (err) {
        console.error("[E2E] GetE2EState:", err);
        return bad(reply, "Could not load your secure chat keys.");
    }
};

/**
 * Save my key pair: the public key, and the private key locked with my backup code.
 * `replace`: start again with a new pair (the old one is lost); my copies of the chat keys are dropped, and the other
 * members' apps hand them over again for the new pair.
 */
const SetE2EKey = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id) return bad(reply, "Please sign in again.");
        const { key_id, public_key, private_wrapped, replace } = body(req);
        if (!KEY_ID.test(String(key_id || "")) || typeof public_key !== "string" || public_key.length > 800 || typeof private_wrapped !== "string" || private_wrapped.length > 6000) {
            return bad(reply, "Invalid key.");
        }
        try { const j = JSON.parse(public_key); if (j.kty !== "EC" || j.crv !== "P-256" || j.d) throw new Error("bad"); } catch (e) { return bad(reply, "Invalid key."); }
        const have = await excuteQuery("SELECT key_id, public_key, private_wrapped FROM e2e_user_keys WHERE user_id = ?", [user.id]);
        if (have.length && !replace) return bad(reply, "This account already has a key.", { data: { key: have[0] } });
        if (have.length) {
            await excuteQuery("UPDATE e2e_user_keys SET key_id = ?, public_key = ?, private_wrapped = ?, private_safe = NULL WHERE user_id = ?", [key_id, public_key, private_wrapped, user.id]);
            await excuteQuery("DELETE FROM e2e_conversation_keys WHERE user_id = ?", [user.id]);
            await excuteQuery("DELETE FROM e2e_company_keys WHERE user_id = ?", [user.id]);
            await excuteQuery("DELETE FROM e2e_file_keys WHERE user_id = ?", [user.id]);
        } else {
            const made = await excuteQuery("INSERT IGNORE INTO e2e_user_keys (user_id, key_id, public_key, private_wrapped) VALUES (?, ?, ?, ?)", [user.id, key_id, public_key, private_wrapped]).catch(() => null);
            if (!made?.affectedRows) {
                // another of this person's devices was first
                const now = await excuteQuery("SELECT key_id, public_key, private_wrapped FROM e2e_user_keys WHERE user_id = ?", [user.id]);
                return bad(reply, "This account already has a key.", { data: { key: now[0] || null } });
            }
        }
        // staff who hold the company key hand it to a new member of staff
        const holders = user.type === 5 ? [] : (await excuteQuery("SELECT user_id FROM e2e_company_keys").catch(() => [])).map((r) => r.user_id);
        tell([user.id, ...(await chatMates(user.id)), ...holders], { user_id: user.id });
        return ok(reply, { key_id });
    } catch (err) {
        console.error("[E2E] SetE2EKey:", err);
        return bad(reply, "Could not save your secure chat key.");
    }
};

/** A new backup code: the same private key, locked again with the new code. */
const SetE2EBackup = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { key_id, private_wrapped } = body(req);
        if (!user.id || !KEY_ID.test(String(key_id || "")) || typeof private_wrapped !== "string" || private_wrapped.length > 6000) return bad(reply, "Invalid key.");
        const res = await excuteQuery("UPDATE e2e_user_keys SET private_wrapped = ? WHERE user_id = ? AND key_id = ?", [private_wrapped, user.id, key_id]);
        if (!res.affectedRows) return bad(reply, "This device no longer has the current key.");
        return ok(reply, { key_id });
    } catch (err) {
        console.error("[E2E] SetE2EBackup:", err);
        return bad(reply, "Could not save the backup code.");
    }
};

/** A device that has my key puts the spare copy in the key safe (only the account's current key is taken). */
const SaveE2ESafe = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { key_id, jwk } = body(req);
        if (!user.id || !KEY_ID.test(String(key_id || "")) || typeof jwk !== "string" || jwk.length > 2000) return bad(reply, "Invalid key.");
        let j, pub;
        try { j = JSON.parse(jwk); } catch (e) { return bad(reply, "Invalid key."); }
        const rows = await excuteQuery("SELECT key_id, public_key FROM e2e_user_keys WHERE user_id = ?", [user.id]);
        if (!rows.length || rows[0].key_id !== key_id) return bad(reply, "This device no longer has the current key.");
        try { pub = JSON.parse(rows[0].public_key); } catch (e) { return bad(reply, "Invalid key."); }
        // it must be the private half of the account's public key
        if (j.kty !== "EC" || j.crv !== "P-256" || !j.d || j.x !== pub.x || j.y !== pub.y) return bad(reply, "Invalid key.");
        const clean = JSON.stringify({ kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d, ext: true, key_ops: ["deriveBits"] });
        await excuteQuery("UPDATE e2e_user_keys SET private_safe = ? WHERE user_id = ? AND key_id = ?", [lockSafe(clean, user.id), user.id, key_id]);
        return ok(reply, { key_id });
    } catch (err) {
        console.error("[E2E] SaveE2ESafe:", err);
        return bad(reply, "Could not save the key.");
    }
};

/** A new phone or computer of the signed-in person: their key from the key safe. */
const GetE2ESafe = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id) return bad(reply, "Please sign in again.");
        const rows = await excuteQuery("SELECT key_id, private_safe FROM e2e_user_keys WHERE user_id = ?", [user.id]);
        if (!rows.length || !rows[0].private_safe) return ok(reply, null);
        let jwk = null;
        try { jwk = openSafe(rows[0].private_safe, user.id); } catch (e) { jwk = null; }
        if (!jwk) return ok(reply, null);
        return ok(reply, { key_id: rows[0].key_id, jwk });
    } catch (err) {
        console.error("[E2E] GetE2ESafe:", err);
        return bad(reply, "Could not load the key.");
    }
};

/* ------------------------------------------------------------------ a new device asks my other device for the key */
const REQUEST_MINUTES = 15;
const tellDevices = (userId, payload = {}) => { if (global.io) global.io.to(`user_id_${userId}`).emit("e2e_device", payload); };
const freshRequests = (userId) => excuteQuery(
    `SELECT id, public_key, device, status, date_created FROM e2e_device_requests
     WHERE user_id = ? AND status = 'PENDING' AND date_created >= DATE_SUB(NOW(), INTERVAL ${REQUEST_MINUTES} MINUTE) ORDER BY date_created DESC LIMIT 5`, [userId]);

/** This device has no key: ask my other devices for it. { id, public_key (a one-time key of this device), device } */
const AskE2EDevice = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { id, public_key, device } = body(req);
        if (!user.id || !KEY_ID.test(String(id || "")) || typeof public_key !== "string" || public_key.length > 800) return bad(reply, "Invalid request.");
        try { const j = JSON.parse(public_key); if (j.kty !== "EC" || j.crv !== "P-256" || j.d) throw new Error("bad"); } catch (e) { return bad(reply, "Invalid request."); }
        if (!(await excuteQuery("SELECT 1 FROM e2e_user_keys WHERE user_id = ?", [user.id])).length) return bad(reply, "This account has no key yet.");
        await excuteQuery(`DELETE FROM e2e_device_requests WHERE date_created < DATE_SUB(NOW(), INTERVAL 1 DAY)`).catch(() => { });
        if ((await freshRequests(user.id)).length >= 5) return bad(reply, "Too many requests. Wait a few minutes and try again.");
        await excuteQuery("INSERT INTO e2e_device_requests (id, user_id, public_key, device) VALUES (?, ?, ?, ?)",
            [String(id), user.id, public_key, String(device || "").replace(/[<>]/g, "").slice(0, 120) || null]);
        tellDevices(user.id, { id: String(id) });
        return ok(reply, { id: String(id), minutes: REQUEST_MINUTES });
    } catch (err) {
        console.error("[E2E] AskE2EDevice:", err);
        return bad(reply, "Could not ask your other device.");
    }
};

/** The devices of mine that wait for the key (shown on a device that has it). */
const ListE2EDevices = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id) return bad(reply, "Please sign in again.");
        return ok(reply, { requests: await freshRequests(user.id) });
    } catch (err) {
        console.error("[E2E] ListE2EDevices:", err);
        return bad(reply, "Could not load the requests.");
    }
};

/** A device that has my key answers: { id, approve, key_id, wrapped } (wrapped: my private key locked for the asking device). */
const AnswerE2EDevice = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { id, approve, key_id, wrapped } = body(req);
        if (!user.id || !KEY_ID.test(String(id || ""))) return bad(reply, "Invalid request.");
        if (approve) {
            const mine = (await excuteQuery("SELECT key_id FROM e2e_user_keys WHERE user_id = ?", [user.id]))[0];
            if (!mine || mine.key_id !== String(key_id)) return bad(reply, "This device no longer has the current key.");
            if (typeof wrapped !== "string" || wrapped.length < 20 || wrapped.length > 3000) return bad(reply, "Invalid request.");
            const res = await excuteQuery(
                `UPDATE e2e_device_requests SET status = 'APPROVED', key_id = ?, wrapped = ? WHERE id = ? AND user_id = ? AND status = 'PENDING'
                 AND date_created >= DATE_SUB(NOW(), INTERVAL ${REQUEST_MINUTES} MINUTE)`, [mine.key_id, wrapped, String(id), user.id]);
            if (!res.affectedRows) return bad(reply, "This request is no longer waiting.");
        } else {
            await excuteQuery("UPDATE e2e_device_requests SET status = 'DENIED' WHERE id = ? AND user_id = ? AND status = 'PENDING'", [String(id), user.id]);
        }
        tellDevices(user.id, { id: String(id), answered: 1 });
        return ok(reply, { id: String(id) });
    } catch (err) {
        console.error("[E2E] AnswerE2EDevice:", err);
        return bad(reply, "Could not save the answer.");
    }
};

/** The asking device looks for its answer: { status, key_id, wrapped }. The key is handed out once, then removed. */
const GetE2EDevice = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { id } = body(req);
        if (!user.id || !KEY_ID.test(String(id || ""))) return bad(reply, "Invalid request.");
        const r = (await excuteQuery(
            `SELECT status, key_id, wrapped, date_created >= DATE_SUB(NOW(), INTERVAL ${REQUEST_MINUTES} MINUTE) AS fresh FROM e2e_device_requests WHERE id = ? AND user_id = ?`, [String(id), user.id]))[0];
        if (!r) return ok(reply, { status: "GONE" });
        if (r.status === "PENDING" && !Number(r.fresh)) return ok(reply, { status: "EXPIRED" });
        if (r.status === "APPROVED" && r.wrapped) await excuteQuery("UPDATE e2e_device_requests SET status = 'DONE', wrapped = NULL WHERE id = ? AND user_id = ?", [String(id), user.id]);
        return ok(reply, { status: r.status, key_id: r.key_id, wrapped: r.wrapped });
    } catch (err) {
        console.error("[E2E] GetE2EDevice:", err);
        return bad(reply, "Could not check the request.");
    }
};

/**
 * Everything my app needs for my direct chats and groups:
 *   users:  { user_id: { key_id, public_key } }  public keys of the members who have one
 *   chats:  [{ id, on, wrapped, by, need: [user_id…], ready, members: [user_id…] }]
 *     on       the chat is encrypted
 *     wrapped  the chat's key locked for me (null: nobody has handed it to me yet)
 *     need     members who have a key pair but not this chat's key (only when I hold the key: my app hands it over)
 *     ready    not encrypted yet and it can be turned on: everyone who used the app lately has a key pair
 *     members  the members with a key pair (the chat's key is locked for each of them when it is turned on)
 */
const GetE2EChatKeys = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id) return bad(reply, "Please sign in again.");
        const rows = await excuteQuery(
            `SELECT cp.conversation_id, cp.user_id, u.type AS user_type, u.status,
                    GREATEST(IFNULL(u.last_seen_at, '1970-01-01'), IFNULL(u.last_login_date, '1970-01-01')) >= DATE_SUB(NOW(), INTERVAL ${ACTIVE_DAYS} DAY) AS active,
                    k.key_id, k.public_key, w.key_id AS wrap_key_id, w.wrapped, w.by_user_id,
                    (ec.conversation_id IS NOT NULL) AS is_on
             FROM chat_participants mine
             JOIN chat_conversations c ON c.id = mine.conversation_id AND c.type IN ('direct','group')
             JOIN chat_participants cp ON cp.conversation_id = mine.conversation_id
             LEFT JOIN user u ON u.id = cp.user_id
             LEFT JOIN e2e_user_keys k ON k.user_id = cp.user_id
             LEFT JOIN e2e_conversation_keys w ON w.conversation_id = cp.conversation_id AND w.user_id = cp.user_id
             LEFT JOIN e2e_conversations ec ON ec.conversation_id = cp.conversation_id
             WHERE mine.user_id = ?`, [user.id]);
        const users = {};
        const chats = new Map();
        rows.forEach((r) => {
            if (r.key_id) users[r.user_id] = { key_id: r.key_id, public_key: r.public_key };
            if (!chats.has(r.conversation_id)) chats.set(r.conversation_id, { id: r.conversation_id, on: !!Number(r.is_on), wrapped: null, by: null, need: [], ready: true, members: [], mine: false });
            const c = chats.get(r.conversation_id);
            const holds = !!r.key_id && r.wrap_key_id === r.key_id;
            if (Number(r.user_id) === user.id) { c.mine = !!r.key_id; if (holds) { c.wrapped = r.wrapped; c.by = r.by_user_id; } }
            if (r.key_id) { c.members.push(r.user_id); if (!holds) c.need.push(r.user_id); }
            // candidates use the portal without keys; a member who is active but has no key pair yet still has the old app
            if (Number(r.user_type) === 5 || (!r.key_id && Number(r.active) === 1 && Number(r.status) !== 0)) c.ready = false;
        });
        // chats that stay unencrypted because the server posts into them (Capture → Website alerts)
        const plain = await excuteQuery("SELECT conversation_id FROM chat_plain_conversations").catch(() => []);
        plain.forEach((r) => { const c = chats.get(Number(r.conversation_id)); if (c) c.ready = false; });
        const list = [...chats.values()].map((c) => ({
            id: c.id, on: c.on, wrapped: c.wrapped, by: c.by,
            need: c.on && c.wrapped ? c.need : [],
            ready: !c.on && c.mine && c.ready,
            members: !c.on && c.mine && c.ready ? c.members : [],
        }));
        return ok(reply, { users, chats: list });
    } catch (err) {
        console.error("[E2E] GetE2EChatKeys:", err);
        return bad(reply, "Could not load the chat keys.");
    }
};

/**
 * Store a chat's key, locked for members.
 *   create: true   turn encryption on for this chat (the first app to ask wins; the others then receive that key)
 *   create: false  hand the key to members who do not have it yet (only a member who holds the key may)
 * wraps: [{ user_id, key_id, wrapped }]  key_id is the member's key pair the lock was made for
 */
const SaveE2EChatKeys = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { conversation_id, create, wraps } = body(req);
        const convId = parseInt(conversation_id);
        if (!user.id || !convId || !Array.isArray(wraps) || !wraps.length || wraps.length > 2000) return bad(reply, "Invalid request.");
        const conv = await excuteQuery(
            `SELECT c.type FROM chat_conversations c JOIN chat_participants p ON p.conversation_id = c.id AND p.user_id = ? WHERE c.id = ?`, [user.id, convId]);
        if (!conv.length || !["direct", "group"].includes(conv[0].type)) return bad(reply, "You are not a member of this conversation.");
        const members = await excuteQuery(
            `SELECT p.user_id, k.key_id FROM chat_participants p JOIN e2e_user_keys k ON k.user_id = p.user_id WHERE p.conversation_id = ?`, [convId]);
        const keyOf = new Map(members.map((m) => [Number(m.user_id), m.key_id]));
        const good = wraps.filter((w) => w && keyOf.get(Number(w.user_id)) === String(w.key_id) && typeof w.wrapped === "string" && w.wrapped.length > 20 && w.wrapped.length < 1200);
        if (create) {
            if (!good.some((w) => Number(w.user_id) === user.id)) return bad(reply, "Invalid request.");
            // another member's app was first (or this app had an old view): a normal answer, not a database error
            const made = await excuteQuery("INSERT IGNORE INTO e2e_conversations (conversation_id, created_by) VALUES (?, ?)", [convId, user.id]).catch(() => null);
            if (!made?.affectedRows) return bad(reply, "This chat is already encrypted.", { exists: true });
        } else {
            const mine = await excuteQuery("SELECT key_id FROM e2e_conversation_keys WHERE conversation_id = ? AND user_id = ?", [convId, user.id]);
            if (!mine.length || mine[0].key_id !== keyOf.get(user.id)) return bad(reply, "You do not hold this chat's key.");
        }
        const got = [];
        for (const w of good) {
            // never replaces a key the member can already open: only a missing one, or one made for a key pair they no longer have
            const res = await excuteQuery(
                `INSERT INTO e2e_conversation_keys (conversation_id, user_id, key_id, wrapped, by_user_id) VALUES (?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE wrapped = IF(key_id <> VALUES(key_id), VALUES(wrapped), wrapped),
                                         by_user_id = IF(key_id <> VALUES(key_id), VALUES(by_user_id), by_user_id),
                                         key_id = VALUES(key_id)`,
                [convId, parseInt(w.user_id), String(w.key_id), w.wrapped, user.id]).catch(() => null);
            if (res && res.affectedRows) got.push(parseInt(w.user_id));
        }
        tell(create ? [...keyOf.keys()] : got, { conversation_id: convId });
        return ok(reply, { saved: got.length });
    } catch (err) {
        console.error("[E2E] SaveE2EChatKeys:", err);
        return bad(reply, "Could not save the chat key.");
    }
};

/* ------------------------------------------------------------------ the company key */
const companyNow = async () => (await excuteQuery("SELECT key_id, public_key, data_key FROM e2e_company WHERE id = 1").catch(() => []))[0] || null;

/**
 * { company: { key_id, public_key } | null, mine: wrapped | null, can_create, need: [user_id…], users: { id: { key_id, public_key } } }
 *   mine        the company's private key locked for me (staff only)
 *   can_create  there is no company key yet and I am an Admin: my app makes it
 *   need        staff who have a key pair but not the company key (only when I hold it: my app hands it over)
 */
const GetE2ECompany = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id) return bad(reply, "Please sign in again.");
        const company = await companyNow();
        const out = { company, mine: null, can_create: !company && user.type === 1, need: [], users: {} };
        if (!company || user.type === 5) return ok(reply, out);
        const mine = (await excuteQuery(
            `SELECT w.wrapped FROM e2e_company_keys w JOIN e2e_user_keys k ON k.user_id = w.user_id AND k.key_id = w.key_id
             WHERE w.user_id = ? AND w.company_key_id = ?`, [user.id, company.key_id]))[0];
        if (!mine) return ok(reply, out);
        out.mine = mine.wrapped;
        const rows = await excuteQuery(
            `SELECT k.user_id, k.key_id, k.public_key FROM e2e_user_keys k JOIN user u ON u.id = k.user_id AND u.type <> 5 AND IFNULL(u.status, 1) <> 0
             LEFT JOIN e2e_company_keys w ON w.user_id = k.user_id AND w.key_id = k.key_id AND w.company_key_id = ?
             WHERE w.user_id IS NULL LIMIT 200`, [company.key_id]);
        rows.forEach((r) => { out.need.push(r.user_id); out.users[r.user_id] = { key_id: r.key_id, public_key: r.public_key }; });
        return ok(reply, out);
    } catch (err) {
        console.error("[E2E] GetE2ECompany:", err);
        return bad(reply, "Could not load the company key.");
    }
};

/** An Admin's app makes the company key pair once: the public key, and the private key locked for that Admin. */
const SetE2ECompany = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { key_id, public_key, wrapped } = body(req);
        if (!user.id || user.type !== 1) return bad(reply, "Only an Admin can set up the company key.");
        if (!KEY_ID.test(String(key_id || "")) || typeof public_key !== "string" || public_key.length > 800 || typeof wrapped !== "string" || wrapped.length < 20 || wrapped.length > 3000) return bad(reply, "Invalid key.");
        try { const j = JSON.parse(public_key); if (j.kty !== "EC" || j.crv !== "P-256" || j.d) throw new Error("bad"); } catch (e) { return bad(reply, "Invalid key."); }
        const mine = (await excuteQuery("SELECT key_id FROM e2e_user_keys WHERE user_id = ?", [user.id]))[0];
        if (!mine) return bad(reply, "Set up your own key first.");
        try { await excuteQuery("INSERT INTO e2e_company (id, key_id, public_key, created_by) VALUES (1, ?, ?, ?)", [key_id, public_key, user.id]); }
        catch (e) { return bad(reply, "The company key already exists.", { exists: true }); }
        await excuteQuery("REPLACE INTO e2e_company_keys (user_id, key_id, company_key_id, wrapped, by_user_id) VALUES (?, ?, ?, ?, ?)", [user.id, mine.key_id, key_id, wrapped, user.id]);
        const staff = (await excuteQuery("SELECT k.user_id FROM e2e_user_keys k JOIN user u ON u.id = k.user_id AND u.type <> 5").catch(() => [])).map((r) => r.user_id);
        tell(staff, { company: 1 });
        return ok(reply, { key_id });
    } catch (err) {
        console.error("[E2E] SetE2ECompany:", err);
        return bad(reply, "Could not save the company key.");
    }
};

/** The company's data key, made once by the app of the first member of staff who holds the company key. */
const SetE2ECompanyData = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { key_id, wrapped } = body(req);
        const company = await companyNow();
        if (!user.id || user.type === 5 || !company || company.key_id !== String(key_id) || typeof wrapped !== "string" || wrapped.length < 20 || wrapped.length > 1200) return bad(reply, "Invalid request.");
        const mine = (await excuteQuery(
            `SELECT 1 FROM e2e_company_keys w JOIN e2e_user_keys k ON k.user_id = w.user_id AND k.key_id = w.key_id WHERE w.user_id = ? AND w.company_key_id = ?`, [user.id, company.key_id]))[0];
        if (!mine) return bad(reply, "You do not hold the company key.");
        await excuteQuery("UPDATE e2e_company SET data_key = ? WHERE id = 1 AND data_key IS NULL", [wrapped]);   // the first one stays
        return ok(reply, { data_key: (await companyNow()).data_key });
    } catch (err) {
        console.error("[E2E] SetE2ECompanyData:", err);
        return bad(reply, "Could not save the data key.");
    }
};

/** A member of staff who holds the company key hands it to other staff. wraps: [{ user_id, key_id, wrapped }] */
const SaveE2ECompanyKeys = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const { wraps } = body(req);
        const company = await companyNow();
        if (!user.id || user.type === 5 || !company || !Array.isArray(wraps) || !wraps.length || wraps.length > 500) return bad(reply, "Invalid request.");
        const mine = (await excuteQuery(
            `SELECT 1 FROM e2e_company_keys w JOIN e2e_user_keys k ON k.user_id = w.user_id AND k.key_id = w.key_id WHERE w.user_id = ? AND w.company_key_id = ?`, [user.id, company.key_id]))[0];
        if (!mine) return bad(reply, "You do not hold the company key.");
        const got = [];
        for (const w of wraps) {
            const uid = parseInt(w && w.user_id);
            if (!uid || typeof w.wrapped !== "string" || w.wrapped.length < 20 || w.wrapped.length > 3000) continue;
            const target = (await excuteQuery("SELECT k.key_id FROM e2e_user_keys k JOIN user u ON u.id = k.user_id AND u.type <> 5 AND IFNULL(u.status, 1) <> 0 WHERE k.user_id = ?", [uid]))[0];
            if (!target || target.key_id !== String(w.key_id)) continue;
            await excuteQuery("REPLACE INTO e2e_company_keys (user_id, key_id, company_key_id, wrapped, by_user_id) VALUES (?, ?, ?, ?, ?)", [uid, target.key_id, company.key_id, w.wrapped, user.id]);
            got.push(uid);
        }
        tell(got, { company: 1 });
        return ok(reply, { saved: got.length });
    } catch (err) {
        console.error("[E2E] SaveE2ECompanyKeys:", err);
        return bad(reply, "Could not hand over the company key.");
    }
};

/* ------------------------------------------------------------------ keys of locked files (used by the file modules) */
/** A person's public key: { user_id, key_id, public_key } or null. */
const userKey = async (userId) => {
    if (!userId) return null;
    const r = (await excuteQuery("SELECT user_id, key_id, public_key FROM e2e_user_keys WHERE user_id = ?", [parseInt(userId)]).catch(() => []))[0];
    return r || null;
};
/**
 * Store a locked file's key. wraps: [{ user_id (0 = the company), key_id, wrapped }]; `allowed` lists the user ids
 * that may receive one. Only locks made for the current key of the company / the person are kept. Returns the ids saved.
 */
const saveFileKeys = async (scope, refId, wraps, allowed) => {
    const company = await companyNow();
    const saved = [];
    for (const w of Array.isArray(wraps) ? wraps.slice(0, 20) : []) {
        const uid = parseInt(w && w.user_id) || 0;
        if (!allowed.includes(uid) || typeof w.wrapped !== "string" || w.wrapped.length < 20 || w.wrapped.length > 1200) continue;
        const current = uid === 0 ? company?.key_id : (await userKey(uid))?.key_id;
        if (!current || current !== String(w.key_id)) continue;
        await excuteQuery("REPLACE INTO e2e_file_keys (scope, ref_id, user_id, key_id, wrapped) VALUES (?, ?, ?, ?, ?)", [scope, refId, uid, current, w.wrapped]);
        saved.push(uid);
    }
    return saved;
};
/** The key of a locked file as this person can open it: { wrapped, via: "me" | "company" } or null. */
const fileKeyFor = async (scope, refId, user) => {
    const rows = await excuteQuery("SELECT user_id, key_id, wrapped FROM e2e_file_keys WHERE scope = ? AND ref_id = ? AND user_id IN (0, ?)", [scope, refId, user.id]);
    const own = rows.find((r) => Number(r.user_id) === Number(user.id));
    if (own && own.key_id === (await userKey(user.id))?.key_id) return { wrapped: own.wrapped, via: "me" };
    const co = rows.find((r) => Number(r.user_id) === 0);
    if (co && Number(user.type) !== 5 && co.key_id === (await companyNow())?.key_id) return { wrapped: co.wrapped, via: "company" };
    return null;
};
const hasFileKey = async (scope, refId, userId) => {
    const k = await userKey(userId);
    if (!k) return false;
    return (await excuteQuery("SELECT 1 FROM e2e_file_keys WHERE scope = ? AND ref_id = ? AND user_id = ? AND key_id = ?", [scope, refId, userId, k.key_id])).length > 0;
};

/** Is this chat encrypted? (messages sent to it must then arrive locked) */
const isOn = async (convId) => {
    await ensure();
    const r = await excuteQuery("SELECT 1 FROM e2e_conversations WHERE conversation_id = ? LIMIT 1", [convId]).catch(() => []);
    return r.length > 0;
};

/* --------------------------------------------- phone notifications (the server opens a chat only for this) */
// A chat's key, opened with the spare copy of a member's private key in the key safe: only so a phone notification
// can show the message, its picture, and send a reply typed in the notification. Kept for 10 minutes.
const serverChatKeys = new Map();
const unwrapOnServer = (wrapped, jwk, tag) => {
    const [v, e, i, c] = String(wrapped).split(".");
    if (v !== "1") throw new Error("unknown key format");
    const ephRaw = Buffer.from(e, "base64");
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(jwk.d, "base64url"));
    const shared = ecdh.computeSecret(ephRaw);
    const aes = Buffer.from(crypto.hkdfSync("sha256", shared, ephRaw, Buffer.from("gbt-e2e-chat-key"), 32));
    const all = Buffer.from(c, "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", aes, Buffer.from(i, "base64"));
    d.setAAD(Buffer.from(tag));
    d.setAuthTag(all.subarray(all.length - 16));
    return Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()]);
};
const chatKeyOnServer = async (convId, fresh = false) => {
    const id = Number(convId);
    const k = `${require("../../../Database/tenant").current().id}:${id}`;
    const hit = serverChatKeys.get(k);
    if (!fresh && hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.key;
    await ensure();
    const rows = await excuteQuery(
        `SELECT w.wrapped, u.user_id, u.private_safe FROM e2e_conversation_keys w
           JOIN e2e_user_keys u ON u.user_id = w.user_id AND u.key_id = w.key_id AND u.private_safe IS NOT NULL
          WHERE w.conversation_id = ? ORDER BY w.date_created DESC LIMIT 6`, [id]).catch(() => []);
    for (const r of rows) {
        try {
            const jwk = JSON.parse(openSafe(r.private_safe, r.user_id) || "null");
            if (!jwk?.d) continue;
            const key = unwrapOnServer(r.wrapped, jwk, `chat-key:${id}`);
            serverChatKeys.set(k, { key, at: Date.now() });
            return key;
        } catch (e) { /* this member's copy does not open: try the next */ }
    }
    return null;
};
const openWith = (key, aad, buf) => {
    const d = crypto.createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(buf.subarray(buf.length - 16));
    return Buffer.concat([d.update(buf.subarray(12, buf.length - 16)), d.final()]);
};
/** The text of a locked message of this chat, or null when the server cannot open it. Plain text comes back as it is. */
const openOnServer = async (convId, text) => {
    if (!isSealed(text)) return text;
    const buf = Buffer.from(String(text).slice(PREFIX.length), "base64");
    for (const fresh of [false, true]) {
        const key = await chatKeyOnServer(convId, fresh);
        if (!key) return null;
        try { return openWith(key, `chat:${Number(convId)}`, buf).toString("utf8"); } catch (e) { /* the chat got a new key: try once more */ }
    }
    return null;
};
/** A locked file of this chat (Buffer), or null. */
const openFileOnServer = async (convId, buf) => {
    for (const fresh of [false, true]) {
        const key = await chatKeyOnServer(convId, fresh);
        if (!key) return null;
        try { return openWith(key, `file:${Number(convId)}`, buf); } catch (e) { /* try once more */ }
    }
    return null;
};
/** Lock text for this chat the way the apps do ("e2e1:…"), or null when the server has no key for it. */
const sealOnServer = async (convId, text) => {
    const key = await chatKeyOnServer(convId);
    if (!key) return null;
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", key, iv);
    c.setAAD(Buffer.from(`chat:${Number(convId)}`));
    const enc = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
    return PREFIX + Buffer.concat([iv, enc, c.getAuthTag()]).toString("base64");
};
/** A secret of this server for signing links (made from the key safe's key, so nothing new to set up). */
const serverSecret = (label) => crypto.createHmac("sha256", safeKey()).update(`gbt-server-secret:${label}`).digest();

module.exports = {
    PREFIX, isSealed, isOn, ensure, GetE2EState, SetE2EKey, SetE2EBackup, GetE2EChatKeys, SaveE2EChatKeys,
    AskE2EDevice, ListE2EDevices, AnswerE2EDevice, GetE2EDevice, SaveE2ESafe, GetE2ESafe,
    GetE2ECompany, SetE2ECompany, SetE2ECompanyData, SaveE2ECompanyKeys, isField, field, say, widenToText, companyNow, userKey, saveFileKeys, fileKeyFor, hasFileKey,
    openOnServer, openFileOnServer, sealOnServer, serverSecret,
};
