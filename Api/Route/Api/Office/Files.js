const sanitizeHtml = require("sanitize-html");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { getAuthUser, body, ok, fail, emitTo, emitUser, parseJSON } = require("./common");
const E2E = require("../Chat/E2E");

/**
 * Sheets and Docs: files people own or that were shared with them (viewer / editor).
 * Live editing: everyone with the file open joins socket room office_file_<id>. Sheet cell edits are
 * sent as small patches that the server merges, so two people can type in different cells at once.
 *
 * End-to-end encryption: a file that is `sealed` holds its content locked ("e2e1:…") by the app, with the file's own
 * key. The server cannot read it, so it cannot merge patches or clean it: the app sends the whole locked content with
 * the version it was built on, and the locked patch is only passed on to the others who have the file open.
 * The file's key is kept in e2e_file_keys (scope "office"), locked for the owner, for each person the file is shared
 * with, and for the company when everyone can see the file. Titles are not locked (lists and search need them).
 */
const KINDS = ["sheet", "doc"];
const MAX_CONTENT = 20 * 1024 * 1024;
const MAX_SEALED = 28 * 1024 * 1024; // a locked copy is a third longer than what it holds
const SCOPE = "office";
const isSealedText = (c) => typeof c === "string" && c.startsWith(E2E.PREFIX) && c.length > 40;

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS office_files (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            kind ENUM('sheet','doc') NOT NULL,
            title VARCHAR(255) NOT NULL,
            content LONGTEXT NULL,
            version INT NOT NULL DEFAULT 1,
            owner_id INT NOT NULL,
            owner_name VARCHAR(100) NULL,
            is_trashed TINYINT(1) NOT NULL DEFAULT 0,
            updated_by_name VARCHAR(100) NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_of_owner (owner_id),
            INDEX idx_of_kind (kind)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS office_file_shares (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            file_id INT NOT NULL,
            user_id INT NOT NULL,
            role ENUM('viewer','editor') NOT NULL DEFAULT 'viewer',
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_ofs (file_id, user_id),
            INDEX idx_ofs_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS office_file_user (
            file_id INT NOT NULL,
            user_id INT NOT NULL,
            is_starred TINYINT(1) NOT NULL DEFAULT 0,
            last_opened DATETIME NULL,
            PRIMARY KEY (file_id, user_id),
            INDEX idx_ofu_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // Who can see a file: only the owner / the owner + people it is shared with / everyone in the workspace.
    // Files from before this column keep what they had: shared with someone → 'people', otherwise 'private'.
    const cols = await excuteQuery("SHOW COLUMNS FROM office_files LIKE 'visibility'");
    if (!cols?.length) {
        await excuteQuery("ALTER TABLE office_files ADD COLUMN visibility ENUM('private','people','everyone') NOT NULL DEFAULT 'private' AFTER owner_name");
        await excuteQuery("UPDATE office_files f SET visibility = 'people' WHERE EXISTS (SELECT 1 FROM office_file_shares s WHERE s.file_id = f.id)");
    }
    const sealed = await excuteQuery("SHOW COLUMNS FROM office_files LIKE 'sealed'");
    if (!sealed?.length) await excuteQuery("ALTER TABLE office_files ADD COLUMN sealed TINYINT(1) NOT NULL DEFAULT 0 AFTER content");
    await E2E.ensure();
});

const VISIBILITY = ["private", "people", "everyone"];
const CANDIDATE = 5; // candidates never see 'everyone' files unless shared with them by name
const ADMIN = 1;

/**
 * 'owner' | 'editor' | 'viewer' | null, following the file's visibility:
 * private → owner only · people → owner + shares · everyone → shares keep their role, all other staff can view.
 */
const roleOf = async (userId, fileId) => {
    await ensureTables();
    if (!userId || !fileId) return null;
    const rows = await excuteQuery(
        `SELECT f.owner_id, f.visibility, s.role, u.type AS user_type FROM office_files f
         LEFT JOIN office_file_shares s ON s.file_id = f.id AND s.user_id = ?
         LEFT JOIN user u ON u.id = ?
         WHERE f.id = ? LIMIT 1`,
        [userId, userId, parseInt(fileId, 10)]
    );
    if (!rows?.length) return null;
    const f = rows[0];
    if (Number(f.owner_id) === Number(userId)) return "owner";
    if (f.visibility === "private") return null;
    if (f.role) return f.role;
    if (f.visibility === "everyone" && Number(f.user_type) !== CANDIDATE) return "viewer";
    return null;
};
/** Owner, or an Admin who can already see the file, may change who can see it. */
const canManage = async (user, fileId) => {
    const role = await roleOf(user.id, fileId);
    return role === "owner" || (!!role && Number(user.type) === ADMIN);
};
const canEdit = (role) => role === "owner" || role === "editor";

const memberIds = async (fileId) => {
    const rows = await excuteQuery(
        "SELECT owner_id AS id FROM office_files WHERE id = ? UNION SELECT user_id AS id FROM office_file_shares WHERE file_id = ?",
        [fileId, fileId]
    );
    return (rows || []).map((r) => r.id);
};
const notifyList = async (fileId) => (await memberIds(fileId)).forEach((id) => emitUser(id, "office_files_changed", { id: fileId }));
/** After access shrinks: drop open sockets that may no longer see the file, and tell them. */
const kickLostAccess = async (fileId) => {
    if (!global.io) return;
    const sockets = await global.io.in(`office_file_${fileId}`).fetchSockets().catch(() => []);
    for (const s of sockets) {
        const uid = s.data?.user?.id;
        if (uid && !(await roleOf(uid, fileId))) {
            s.leave(`office_file_${fileId}`);
            s.emit("office_file_access", { id: fileId, user_id: uid, role: null });
        }
    }
};

// ---------- content ----------
// ---------- keys of locked files ----------
/** Who may hold a locked file's key: the owner, the people it is shared with, and the company (0) when everyone sees it. */
const keyHolders = async (fileId) => {
    const [f] = await excuteQuery("SELECT visibility FROM office_files WHERE id = ?", [fileId]);
    if (!f) return [];
    const ids = (await memberIds(fileId)).map(Number);
    if (f.visibility === "everyone") ids.push(0);
    return ids;
};
/** Holders who have a key pair but no lock of this file's key yet: [{ user_id, key_id, public_key }]. */
const keyNeeds = async (fileId) => {
    const have = await excuteQuery("SELECT user_id, key_id FROM e2e_file_keys WHERE scope = ? AND ref_id = ?", [SCOPE, fileId]);
    const out = [];
    for (const uid of await keyHolders(fileId)) {
        const k = uid === 0 ? await E2E.companyNow() : await E2E.userKey(uid);
        if (!k) continue;
        if (!have.some((h) => Number(h.user_id) === uid && h.key_id === k.key_id)) out.push({ user_id: uid, key_id: k.key_id, public_key: k.public_key });
    }
    return out;
};
/** The lock a person sends for themselves with a file they lock: it must be made for their current key pair. */
const ownWrap = async (user, wraps) => {
    const mine = (Array.isArray(wraps) ? wraps : []).find((w) => w && Number(w.user_id) === Number(user.id));
    const k = await E2E.userKey(user.id);
    return mine && k && String(mine.key_id) === k.key_id && typeof mine.wrapped === "string" && mine.wrapped.length >= 20 ? mine : null;
};
const dropKeys = (fileId, userId) => excuteQuery(
    `DELETE FROM e2e_file_keys WHERE scope = ? AND ref_id = ?${userId == null ? "" : " AND user_id = ?"}`,
    userId == null ? [SCOPE, fileId] : [SCOPE, fileId, userId]
).catch(() => { });

const cleanDocHtml = (html) => sanitizeHtml(String(html || ""), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2", "span", "u", "s", "del", "ins", "sub", "sup", "font", "mark", "hr", "colgroup", "col", "figure", "figcaption"]),
    allowedAttributes: {
        "*": ["style", "class", "align", "data-page-break", "colspan", "rowspan", "width", "height"],
        a: ["href", "target", "rel", "name"],
        img: ["src", "alt", "title", "width", "height", "style"],
        font: ["color", "face", "size"],
        ol: ["start", "type"],
        td: ["style", "colspan", "rowspan", "width"],
        th: ["style", "colspan", "rowspan", "width"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel", "data"],
    allowedSchemesByTag: { img: ["http", "https", "data"] },
    allowedStyles: {
        "*": {
            color: [/^[#a-z0-9(),.\s%]+$/i], "background-color": [/^[#a-z0-9(),.\s%]+$/i], "text-align": [/^(left|right|center|justify)$/],
            "font-size": [/^[\d.]+(px|pt|em|rem|%)$/], "font-family": [/^[\w\s,'"-]+$/], "font-weight": [/^(normal|bold|[1-9]00)$/],
            "font-style": [/^(normal|italic)$/], "text-decoration": [/^[\w\s-]+$/], "line-height": [/^[\d.]+(px|em|%)?$/],
            "margin-left": [/^[\d.]+(px|em|pt)$/], "padding-left": [/^[\d.]+(px|em|pt)$/], width: [/^[\d.]+(px|%)$/], height: [/^[\d.]+(px|%)$/],
            border: [/^[\w\s#().,-]+$/], "border-collapse": [/^collapse$/], "vertical-align": [/^(top|middle|bottom)$/], "page-break-after": [/^always$/],
        },
    },
    transformTags: { a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }) },
});

const blankContent = (kind) => (kind === "sheet"
    ? { sheets: [{ id: "s1", name: "Sheet1", cells: {}, colW: {}, rowH: {} }], active: "s1" }
    : { html: "<p><br></p>", page: { size: "A4", margin: 72 } });

const cleanContent = (kind, content) => {
    const c = parseJSON(content, null);
    if (!c || typeof c !== "object") return null;
    if (kind === "doc") return { ...c, html: cleanDocHtml(c.html) };
    if (!Array.isArray(c.sheets) || !c.sheets.length) return null;
    return c;
};

const CELL_KEY = /^[A-Z]{1,3}[1-9]\d{0,6}$/;
const applyPatch = (content, patch) => {
    const c = parseJSON(content, null) || blankContent("sheet");
    for (const op of patch?.ops || []) {
        const sh = c.sheets.find((s) => s.id === op.sheet);
        if (!sh) continue;
        sh.cells = sh.cells || {};
        for (const [k, v] of Object.entries(op.cells || {})) {
            if (!CELL_KEY.test(k)) continue;
            if (v == null) delete sh.cells[k];
            else sh.cells[k] = v;
        }
        if (op.colW) sh.colW = { ...(sh.colW || {}), ...op.colW };
        if (op.rowH) sh.rowH = { ...(sh.rowH || {}), ...op.rowH };
    }
    return c;
};

const fileRow = (f, userId) => ({
    id: f.id, kind: f.kind, title: f.title, version: f.version, owner_id: f.owner_id, owner_name: f.owner_name,
    is_trashed: !!f.is_trashed, updated_by_name: f.updated_by_name, date_created: f.date_created, date_updated: f.date_updated,
    role: Number(f.owner_id) === Number(userId) ? "owner" : f.role || null, is_starred: !!f.is_starred, last_opened: f.last_opened || null,
    share_count: Number(f.share_count || 0), visibility: f.visibility || "private", sealed: !!Number(f.sealed || 0),
});

// ---------- endpoints ----------
const ListOfficeFiles = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        const { kind, filter = "recent", q = "" } = body(req);
        if (!user.id) return fail(reply, "Please sign in");
        const uid = Number(user.id);
        const staff = Number(user.type) !== CANDIDATE;
        const where = [`(f.owner_id = ${uid} OR (f.visibility <> 'private' AND s.user_id IS NOT NULL)${staff ? " OR f.visibility = 'everyone'" : ""})`];
        const params = [uid, uid];
        if (KINDS.includes(kind)) { where.push("f.kind = ?"); params.push(kind); }
        if (filter === "trash") where.push(`f.is_trashed = 1 AND f.owner_id = ${uid}`);
        else where.push("f.is_trashed = 0");
        if (filter === "mine") where.push(`f.owner_id = ${uid}`);
        if (filter === "shared") where.push(`f.owner_id <> ${uid}`);
        if (filter === "starred") where.push("u.is_starred = 1");
        if (String(q).trim()) { where.push("f.title LIKE ?"); params.push(`%${String(q).trim().replace(/[%_\\]/g, "\\$&")}%`); }
        const list = await excuteQuery(
            `SELECT f.id, f.kind, f.title, f.version, f.owner_id, f.owner_name, f.visibility, f.sealed, f.is_trashed, f.updated_by_name, f.date_created, f.date_updated,
                    s.role, u.is_starred, u.last_opened,
                    (SELECT COUNT(*) FROM office_file_shares x WHERE x.file_id = f.id) AS share_count
             FROM office_files f
             LEFT JOIN office_file_shares s ON s.file_id = f.id AND s.user_id = ?
             LEFT JOIN office_file_user u ON u.file_id = f.id AND u.user_id = ?
             WHERE ${where.join(" AND ")}
             ORDER BY GREATEST(f.date_updated, COALESCE(u.last_opened, f.date_updated)) DESC
             LIMIT 500`,
            params
        );
        return ok(reply, (list || []).map((f) => fileRow({ ...f, role: f.role || (f.visibility === "everyone" ? "viewer" : null) }, user.id)));
    } catch (e) {
        console.error("[Office] ListOfficeFiles", e);
        return fail(reply, "Could not load files", { data: [] });
    }
};

const CreateOfficeFile = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        const { kind, title, content, visibility = "private", user_ids = [], e2e_keys } = body(req);
        if (!user.id) return fail(reply, "Please sign in");
        if (!KINDS.includes(kind)) return fail(reply, "kind must be sheet or doc");
        if (!VISIBILITY.includes(visibility)) return fail(reply, "visibility must be private, people or everyone");
        if (visibility === "everyone" && Number(user.type) === CANDIDATE) return fail(reply, "Candidates can't share with everyone");
        const name = String(title || "").trim().slice(0, 255) || (kind === "sheet" ? "Untitled spreadsheet" : "Untitled document");
        // content locked by the app is stored as it is, with its key locked for the person who made it
        const locked = isSealedText(content);
        const mine = locked ? await ownWrap(user, e2e_keys) : null;
        if (locked && !mine) return fail(reply, "The file's key did not arrive. Please try again.");
        const c = locked ? content : content ? cleanContent(kind, content) : blankContent(kind);
        if (!c) return fail(reply, "The file content is not valid");
        const json = locked ? c : JSON.stringify(c);
        if (json.length > (locked ? MAX_SEALED : MAX_CONTENT)) return fail(reply, "The file is too large (over 20 MB)");
        const r = await excuteQuery(
            "INSERT INTO office_files (kind, title, content, sealed, owner_id, owner_name, visibility, updated_by_name, date_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())",
            [kind, name, json, locked ? 1 : 0, user.id, user.name, visibility, user.name]
        );
        if (locked) await E2E.saveFileKeys(SCOPE, r.insertId, [mine], [Number(user.id)]);
        await excuteQuery("INSERT INTO office_file_user (file_id, user_id, last_opened) VALUES (?, ?, NOW())", [r.insertId, user.id]);
        const added = visibility === "people" ? await addShares(user, r.insertId, user_ids, "viewer") : [];
        return ok(reply, { id: r.insertId, kind, title: name, visibility, shared_with: added }, "File created");
    } catch (e) {
        console.error("[Office] CreateOfficeFile", e);
        return fail(reply, "Could not create the file");
    }
};

const GetOfficeFile = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const id = parseInt(body(req).id, 10);
        const role = await roleOf(user.id, id);
        if (!role) return fail(reply, "This file does not exist or was not shared with you", { code: "no_access" });
        const [f] = await excuteQuery("SELECT * FROM office_files WHERE id = ?", [id]);
        // an app from before encryption cannot open a locked file
        if (Number(f.sealed) && !body(req).e2e) return fail(reply, "Update the app to open this file", { code: "update" });
        await excuteQuery(
            "INSERT INTO office_file_user (file_id, user_id, last_opened) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE last_opened = NOW()",
            [id, user.id]
        );
        const [u] = await excuteQuery("SELECT is_starred FROM office_file_user WHERE file_id = ? AND user_id = ?", [id, user.id]);
        const sealed = !!Number(f.sealed);
        const key = sealed ? await E2E.fileKeyFor(SCOPE, id, user) : null;
        // locked and this person's key has not arrived: ask the apps of the people who hold it to hand it over
        if (sealed && !key && (await E2E.userKey(user.id))) {
            (await memberIds(id)).filter((m) => Number(m) !== Number(user.id)).forEach((m) => emitUser(m, "office_key_wanted", { id }));
        }
        return ok(reply, {
            ...fileRow({ ...f, role, is_starred: u?.is_starred }, user.id), role,
            content: sealed ? f.content : parseJSON(f.content, blankContent(f.kind)),
            e2e: sealed ? { key, need: key ? await keyNeeds(id) : [] } : null,
            // a plain file may be locked by the app now, unless everyone sees it and the company has no key yet
            can_seal: !sealed && (f.visibility !== "everyone" || !!(await E2E.companyNow())),
        });
    } catch (e) {
        console.error("[Office] GetOfficeFile", e);
        return fail(reply, "Could not open the file");
    }
};

/**
 * Save. Either `patch` (sheet cell edits, merged on top of whatever is stored now) or full `content`
 * with the `base_version` it was built on; a full save over a newer version is refused with the latest copy.
 */
const SaveOfficeFile = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { id: rawId, content, patch, base_version, client_id, relay, e2e_keys } = body(req);
        const id = parseInt(rawId, 10);
        const role = await roleOf(user.id, id);
        if (!role) return fail(reply, "This file was not shared with you", { code: "no_access" });
        if (!canEdit(role)) return fail(reply, "You can only view this file", { code: "read_only" });

        for (let attempt = 0; attempt < 5; attempt++) {
            const [f] = await excuteQuery("SELECT kind, content, version, is_trashed, sealed FROM office_files WHERE id = ?", [id]);
            if (f.is_trashed) return fail(reply, "This file is in the trash");
            const wasSealed = !!Number(f.sealed);
            if (wasSealed || isSealedText(content)) {
                // Locked content: the whole file, built on the version stored now. A locked file never goes back to plain.
                if (!isSealedText(content)) return fail(reply, "This file is encrypted now. It is loading again.", { code: "sealed" });
                if (base_version == null || Number(base_version) !== Number(f.version)) {
                    return fail(reply, "Someone else changed this file", { code: "conflict", data: { version: f.version, sealed: wasSealed, content: wasSealed ? f.content : parseJSON(f.content, null) } });
                }
                if (content.length > MAX_SEALED) return fail(reply, "The file is too large (over 20 MB)");
                // locking a file for the first time: its key comes with it, locked for the person who locks it
                const mine = wasSealed ? null : await ownWrap(user, e2e_keys);
                if (!wasSealed && !mine) return fail(reply, "The file's key did not arrive. Please try again.");
                const r = await excuteQuery(
                    "UPDATE office_files SET content = ?, sealed = 1, version = version + 1, updated_by_name = ?, date_updated = NOW() WHERE id = ? AND version = ? AND sealed = ?",
                    [content, user.name, id, f.version, wasSealed ? 1 : 0]
                );
                if (!r.affectedRows) continue;
                if (!wasSealed) { await dropKeys(id); await E2E.saveFileKeys(SCOPE, id, [mine], [Number(user.id)]); }
                const version = Number(f.version) + 1;
                emitTo(`office_file_${id}`, "office_file_changed", {
                    id, version, client_id: client_id || null, by_id: user.id, by_name: user.name, sealed: true, first: !wasSealed,
                    ...(isSealedText(relay) && relay.length < MAX_SEALED ? { relay } : { content }),
                });
                return ok(reply, { version, sealed: true }, "Saved");
            }
            let next;
            if (patch) {
                if (f.kind !== "sheet") return fail(reply, "Patches are only for spreadsheets");
                next = applyPatch(f.content, patch);
            } else {
                if (base_version != null && Number(base_version) !== Number(f.version)) {
                    return fail(reply, "Someone else changed this file", { code: "conflict", data: { version: f.version, content: parseJSON(f.content, null) } });
                }
                next = cleanContent(f.kind, content);
                if (!next) return fail(reply, "The file content is not valid");
            }
            const json = JSON.stringify(next);
            if (json.length > MAX_CONTENT) return fail(reply, "The file is too large (over 20 MB)");
            const r = await excuteQuery(
                "UPDATE office_files SET content = ?, version = version + 1, updated_by_name = ?, date_updated = NOW() WHERE id = ? AND version = ?",
                [json, user.name, id, f.version]
            );
            if (!r.affectedRows) continue; // someone saved in between: merge again on top of theirs
            const version = Number(f.version) + 1;
            emitTo(`office_file_${id}`, "office_file_changed", {
                id, version, client_id: client_id || null, by_id: user.id, by_name: user.name,
                ...(patch ? { patch } : { content: next }),
            });
            return ok(reply, { version, ...(patch ? {} : { content: f.kind === "doc" ? next : undefined }) }, "Saved");
        }
        return fail(reply, "The file is busy, please try again", { code: "busy" });
    } catch (e) {
        console.error("[Office] SaveOfficeFile", e);
        return fail(reply, "Could not save");
    }
};

const RenameOfficeFile = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { id: rawId, title } = body(req);
        const id = parseInt(rawId, 10);
        if (!canEdit(await roleOf(user.id, id))) return fail(reply, "Only editors can rename this file");
        const name = String(title || "").trim().slice(0, 255);
        if (!name) return fail(reply, "Name can't be empty");
        await excuteQuery("UPDATE office_files SET title = ?, date_updated = NOW(), updated_by_name = ? WHERE id = ?", [name, user.name, id]);
        emitTo(`office_file_${id}`, "office_file_renamed", { id, title: name });
        await notifyList(id);
        return ok(reply, { id, title: name }, "Renamed");
    } catch (e) {
        return fail(reply, "Could not rename");
    }
};

const StarOfficeFile = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { id: rawId, starred } = body(req);
        const id = parseInt(rawId, 10);
        if (!(await roleOf(user.id, id))) return fail(reply, "No access");
        await excuteQuery(
            "INSERT INTO office_file_user (file_id, user_id, is_starred) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE is_starred = VALUES(is_starred)",
            [id, user.id, starred ? 1 : 0]
        );
        return ok(reply, { id, is_starred: !!starred });
    } catch (e) {
        return fail(reply, "Could not update");
    }
};

const TrashOfficeFile = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { id: rawId, trashed } = body(req);
        const id = parseInt(rawId, 10);
        const role = await roleOf(user.id, id);
        if (role !== "owner") {
            if (!role) return fail(reply, "No access");
            const [v] = await excuteQuery("SELECT 1 FROM office_file_shares WHERE file_id = ? AND user_id = ?", [id, user.id]);
            if (!v) return fail(reply, "This file is shared with everyone; only its owner can remove it");
            // Someone it was shared with: "remove" just takes it off their list
            await excuteQuery("DELETE FROM office_file_shares WHERE file_id = ? AND user_id = ?", [id, user.id]);
            return ok(reply, { id, removed: true }, "Removed from your files");
        }
        await excuteQuery("UPDATE office_files SET is_trashed = ? WHERE id = ?", [trashed ? 1 : 0, id]);
        await notifyList(id);
        return ok(reply, { id, is_trashed: !!trashed }, trashed ? "Moved to trash" : "Restored");
    } catch (e) {
        return fail(reply, "Could not update");
    }
};

const DeleteOfficeFile = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const id = parseInt(body(req).id, 10);
        if ((await roleOf(user.id, id)) !== "owner") return fail(reply, "Only the owner can delete this file");
        const [f] = await excuteQuery("SELECT is_trashed FROM office_files WHERE id = ?", [id]);
        if (!f?.is_trashed) return fail(reply, "Move the file to the trash first");
        const members = await memberIds(id);
        await excuteQuery("DELETE FROM office_file_shares WHERE file_id = ?", [id]);
        await excuteQuery("DELETE FROM office_file_user WHERE file_id = ?", [id]);
        await excuteQuery("DELETE FROM office_files WHERE id = ?", [id]);
        await dropKeys(id);
        members.forEach((m) => emitUser(m, "office_files_changed", { id }));
        return ok(reply, { id }, "Deleted forever");
    } catch (e) {
        return fail(reply, "Could not delete");
    }
};

const CopyOfficeFile = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const id = parseInt(body(req).id, 10);
        if (!(await roleOf(user.id, id))) return fail(reply, "No access");
        const [f] = await excuteQuery("SELECT kind, title, content, sealed FROM office_files WHERE id = ?", [id]);
        // a locked file is copied by the app, which can open it and lock the copy with a key of its own
        if (Number(f.sealed)) return fail(reply, "This file is encrypted: the app makes the copy", { code: "sealed" });
        const r = await excuteQuery(
            "INSERT INTO office_files (kind, title, content, owner_id, owner_name, updated_by_name, date_updated) VALUES (?, ?, ?, ?, ?, ?, NOW())",
            [f.kind, `Copy of ${f.title}`.slice(0, 255), f.content, user.id, user.name, user.name]
        );
        await excuteQuery("INSERT INTO office_file_user (file_id, user_id, last_opened) VALUES (?, ?, NOW())", [r.insertId, user.id]);
        return ok(reply, { id: r.insertId, kind: f.kind, title: `Copy of ${f.title}` }, "Copy made");
    } catch (e) {
        return fail(reply, "Could not copy");
    }
};

const GetOfficeFileShares = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const id = parseInt(body(req).id, 10);
        if (!(await roleOf(user.id, id))) return fail(reply, "No access");
        const [f] = await excuteQuery("SELECT owner_id, owner_name, visibility FROM office_files WHERE id = ?", [id]);
        const rows = await excuteQuery(
            `SELECT s.user_id, s.role, u.name, u.username, u.email FROM office_file_shares s JOIN user u ON u.id = s.user_id WHERE s.file_id = ? ORDER BY u.name`,
            [id]
        );
        return ok(reply, { owner: { user_id: f.owner_id, name: f.owner_name }, visibility: f.visibility, can_manage: await canManage(user, id), shares: rows || [] });
    } catch (e) {
        return fail(reply, "Could not load sharing", { data: { shares: [] } });
    }
};

/** Owner adds, changes or removes someone (role null removes). */
const ShareOfficeFile = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { id: rawId, user_id, role } = body(req);
        const id = parseInt(rawId, 10);
        const target = parseInt(user_id, 10);
        if (!(await canManage(user, id))) return fail(reply, "Only the owner can change sharing");
        if (!target || target === user.id) return fail(reply, "Choose someone else to share with");
        const [t] = await excuteQuery("SELECT id, name, type FROM user WHERE id = ? AND status = 1", [target]);
        if (!t) return fail(reply, "That person was not found");
        // Candidates share only with the staff on their application; staff share with candidates assigned to them
        if (!(await require("../Portal/Portal").canDirectChat(user, t))) return fail(reply, "You can't share with that person");
        const [own] = await excuteQuery("SELECT owner_id FROM office_files WHERE id = ?", [id]);
        if (Number(own?.owner_id) === target) return fail(reply, "That person owns this file");
        if (role == null || role === "remove") {
            await excuteQuery("DELETE FROM office_file_shares WHERE file_id = ? AND user_id = ?", [id, target]);
            await dropKeys(id, target);
            if (global.io) global.io.in(`user_id_${target}`).socketsLeave(`office_file_${id}`);
        } else {
            if (!["viewer", "editor"].includes(role)) return fail(reply, "role must be viewer or editor");
            // Adding someone to a private file makes it "specific people"
            await excuteQuery("UPDATE office_files SET visibility = 'people' WHERE id = ? AND visibility = 'private'", [id]);
            await excuteQuery(
                "INSERT INTO office_file_shares (file_id, user_id, role) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role = VALUES(role)",
                [id, target, role]
            );
            const [f] = await excuteQuery("SELECT kind, title FROM office_files WHERE id = ?", [id]);
            emitUser(target, "office_file_shared", { id, kind: f.kind, title: f.title, by_name: user.name, role });
        }
        emitUser(target, "office_files_changed", { id });
        emitTo(`office_file_${id}`, "office_file_access", { id, user_id: target, role: role || null });
        return ok(reply, { id, user_id: target, role: role || null }, "Sharing updated");
    } catch (e) {
        console.error("[Office] ShareOfficeFile", e);
        return fail(reply, "Could not update sharing");
    }
};

/** Adds people (that this user may share with) to a file; returns the ids added. */
const addShares = async (user, fileId, ids, role) => {
    const Portal = require("../Portal/Portal");
    const added = [];
    const [f] = await excuteQuery("SELECT kind, title, owner_id FROM office_files WHERE id = ?", [fileId]);
    for (const raw of (Array.isArray(ids) ? ids : []).slice(0, 200)) {
        const target = parseInt(raw, 10);
        if (!target || target === Number(f.owner_id) || added.includes(target)) continue;
        const [t] = await excuteQuery("SELECT id, name, type FROM user WHERE id = ? AND status = 1", [target]);
        if (!t || !(await Portal.canDirectChat(user, t))) continue;
        await excuteQuery(
            "INSERT INTO office_file_shares (file_id, user_id, role) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role = role",
            [fileId, target, role]
        );
        emitUser(target, "office_file_shared", { id: fileId, kind: f.kind, title: f.title, by_name: user.name, role });
        emitUser(target, "office_files_changed", { id: fileId });
        added.push(target);
    }
    return added;
};

/**
 * Owner (or Admin) sets who can see the file: 'private' | 'people' | 'everyone'.
 * Optional user_ids (with 'people') are added as viewers. The share list is kept when going private,
 * so switching back to 'people' brings the same people back.
 */
const SetOfficeFileVisibility = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { id: rawId, visibility, user_ids } = body(req);
        const id = parseInt(rawId, 10);
        if (!VISIBILITY.includes(visibility)) return fail(reply, "visibility must be private, people or everyone");
        if (visibility === "everyone" && Number(user.type) === CANDIDATE) return fail(reply, "Candidates can't share with everyone");
        if (!(await canManage(user, id))) return fail(reply, "Only the owner can change who can see this file");
        const [before] = await excuteQuery("SELECT visibility FROM office_files WHERE id = ?", [id]);
        const before_ids = await memberIds(id);
        await excuteQuery("UPDATE office_files SET visibility = ? WHERE id = ?", [visibility, id]);
        if (visibility !== "everyone") await dropKeys(id, 0); // the company no longer opens it
        if (visibility === "people" && user_ids) await addShares(user, id, user_ids, "viewer");
        await kickLostAccess(id);
        // Lists change for the people who gained or lost it; 'everyone' changes every list
        if (visibility === "everyone" || before?.visibility === "everyone") emitTo("broadcast_channel", "office_files_changed", { id });
        else new Set([...before_ids, ...(await memberIds(id))]).forEach((m) => emitUser(m, "office_files_changed", { id }));
        emitTo(`office_file_${id}`, "office_file_visibility", { id, visibility });
        return ok(reply, { id, visibility }, visibility === "private" ? "Only you can see this now" : visibility === "everyone" ? "Everyone can see this now" : "Only the people you chose can see this");
    } catch (e) {
        console.error("[Office] SetOfficeFileVisibility", e);
        return fail(reply, "Could not change who can see this");
    }
};

/** A locked file's key as this person can open it, and who still waits for it: { key, need }. */
const GetOfficeFileKeys = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const id = parseInt(body(req).id, 10);
        if (!(await roleOf(user.id, id))) return fail(reply, "No access");
        const [f] = await excuteQuery("SELECT sealed FROM office_files WHERE id = ?", [id]);
        if (!Number(f?.sealed)) return ok(reply, { key: null, need: [] });
        const key = await E2E.fileKeyFor(SCOPE, id, user);
        return ok(reply, { key, need: key ? await keyNeeds(id) : [] });
    } catch (e) {
        return fail(reply, "Could not load the file's key", { data: { key: null, need: [] } });
    }
};

/**
 * Someone who can open a locked file hands its key to the people who still wait for it.
 * keys: [{ user_id (0 = the company), key_id, wrapped }]. A lock that already works is never replaced.
 */
const SaveOfficeFileKeys = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { id: rawId, keys } = body(req);
        const id = parseInt(rawId, 10);
        if (!(await roleOf(user.id, id))) return fail(reply, "No access");
        const [f] = await excuteQuery("SELECT sealed FROM office_files WHERE id = ?", [id]);
        if (!Number(f?.sealed)) return fail(reply, "This file is not encrypted");
        if (!(await E2E.fileKeyFor(SCOPE, id, user))) return fail(reply, "This device does not hold the file's key");
        const saved = await E2E.saveFileKeys(SCOPE, id, keys, (await keyNeeds(id)).map((n) => n.user_id));
        saved.filter(Boolean).forEach((uid) => emitUser(uid, "office_file_key", { id }));
        if (saved.includes(0)) emitTo(`office_file_${id}`, "office_file_key", { id });
        return ok(reply, { saved });
    } catch (e) {
        console.error("[Office] SaveOfficeFileKeys", e);
        return fail(reply, "Could not save the file's key");
    }
};

/** Locked files this person can open where someone with access still waits for the key: [file id…]. */
const OfficeKeyNeeds = async (req, reply) => {
    try {
        await ensureTables();
        const user = getAuthUser(req);
        if (!user.id) return fail(reply, "Please sign in", { data: [] });
        const uid = Number(user.id);
        const staff = Number(user.type) !== CANDIDATE;
        const access = `(f.owner_id = ${uid} OR (f.visibility <> 'private' AND EXISTS (SELECT 1 FROM office_file_shares a WHERE a.file_id = f.id AND a.user_id = ${uid}))${staff ? " OR f.visibility = 'everyone'" : ""})`;
        const people = await excuteQuery(
            `SELECT DISTINCT f.id FROM office_files f
             JOIN (SELECT id AS file_id, owner_id AS user_id FROM office_files WHERE sealed = 1
                   UNION SELECT file_id, user_id FROM office_file_shares) m ON m.file_id = f.id
             JOIN e2e_user_keys k ON k.user_id = m.user_id
             LEFT JOIN e2e_file_keys w ON w.scope = ? AND w.ref_id = f.id AND w.user_id = m.user_id AND w.key_id = k.key_id
             WHERE f.sealed = 1 AND f.is_trashed = 0 AND w.user_id IS NULL AND ${access} LIMIT 40`, [SCOPE]);
        const company = await E2E.companyNow();
        const forAll = company ? await excuteQuery(
            `SELECT f.id FROM office_files f
             LEFT JOIN e2e_file_keys w ON w.scope = ? AND w.ref_id = f.id AND w.user_id = 0 AND w.key_id = ?
             WHERE f.sealed = 1 AND f.is_trashed = 0 AND f.visibility = 'everyone' AND w.user_id IS NULL AND ${access} LIMIT 40`, [SCOPE, company.key_id]) : [];
        const ids = [];
        for (const id of new Set([...people, ...forAll].map((r) => r.id))) {
            if (await E2E.fileKeyFor(SCOPE, id, user)) ids.push(id);
            if (ids.length >= 30) break;
        }
        return ok(reply, ids);
    } catch (e) {
        console.error("[Office] OfficeKeyNeeds", e);
        return fail(reply, "Could not check the files' keys", { data: [] });
    }
};

module.exports = {
    GetOfficeFileKeys, SaveOfficeFileKeys, OfficeKeyNeeds,
    ensureTables, roleOf, applyPatch, cleanDocHtml,
    ListOfficeFiles, CreateOfficeFile, GetOfficeFile, SaveOfficeFile, RenameOfficeFile, StarOfficeFile,
    TrashOfficeFile, DeleteOfficeFile, CopyOfficeFile, GetOfficeFileShares, ShareOfficeFile, SetOfficeFileVisibility,
};
