const { mainQuery, serverQuery, excuteQuery, MAIN_DB } = require("./db");
const tenant = require("./tenant");

/**
 * Workspace directory (kept in the main database):
 *   workspaces          one row per workspace (GBT is id 1, using the main database)
 *   workspace_accounts  every sign-in for workspaces other than GBT (GBT's own users are read from its user table),
 *                       plus the Google / Apple ids linked to any account
 */
let ready = null;
const ensure = () => {
    if (!ready) {
        ready = (async () => {
            await mainQuery(`
                CREATE TABLE IF NOT EXISTS workspaces (
                    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    kind ENUM('business','personal') NOT NULL DEFAULT 'business',
                    name VARCHAR(120) NOT NULL,
                    db_name VARCHAR(64) NULL,
                    owner_email VARCHAR(320) NULL,
                    status TINYINT(1) NOT NULL DEFAULT 1,
                    date_created DATETIME DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
            // The main database is only the directory and the table template for workspaces; it is not a workspace itself,
            // so no "GeniusBridgeTech" (id 1) row is created any more.
            await mainQuery(`
                CREATE TABLE IF NOT EXISTS workspace_accounts (
                    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    workspace_id INT NOT NULL,
                    user_id INT NOT NULL,
                    username VARCHAR(100) NOT NULL,
                    email VARCHAR(320) NULL,
                    name VARCHAR(150) NULL,
                    google_sub VARCHAR(255) NULL,
                    apple_sub VARCHAR(255) NULL,
                    date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_wa_user (workspace_id, user_id),
                    UNIQUE KEY uq_wa_username (username),
                    UNIQUE KEY uq_wa_google (google_sub),
                    UNIQUE KEY uq_wa_apple (apple_sub),
                    INDEX idx_wa_email (email)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
            // A person's Google account email (when different from their official email), used to find them at Google sign-in
            await mainQuery("ALTER TABLE workspace_accounts ADD COLUMN google_email VARCHAR(320) NULL").catch(() => { });
            await mainQuery("ALTER TABLE user ADD COLUMN google_email VARCHAR(320) NULL").catch(() => { });
            // Emails typed into a form are not proven; Google / Apple only link to verified ones
            await mainQuery("ALTER TABLE workspace_accounts ADD COLUMN email_verified TINYINT(1) NOT NULL DEFAULT 0").catch(() => { });
            await mainQuery("UPDATE workspace_accounts SET email_verified = 1 WHERE email_verified = 0 AND (google_sub IS NOT NULL OR apple_sub IS NOT NULL)");
            // What the workspace is for (Hotel, Restaurant, CRM…): a comma list of category ids; NULL = everything (older workspaces)
            await mainQuery("ALTER TABLE workspaces ADD COLUMN categories VARCHAR(255) NULL").catch(() => { });
            // Accounts of one person in two workspaces (an Admin and the workspaces they created): switch with one click
            await mainQuery(`
                CREATE TABLE IF NOT EXISTS workspace_links (
                    from_ws INT NOT NULL,
                    from_user INT NOT NULL,
                    to_ws INT NOT NULL,
                    to_user INT NOT NULL,
                    date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (from_ws, from_user, to_ws)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
            // Mail scheduled in any workspace (so the scheduler doesn't have to visit every database)
            await mainQuery(`
                CREATE TABLE IF NOT EXISTS workspace_mail_due (
                    workspace_id INT NOT NULL,
                    due_at DATETIME NOT NULL,
                    INDEX idx_wmd (due_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
        })().catch((e) => { ready = null; throw e; });
    }
    return ready;
};

const cache = new Map();
/** The categories a workspace can be for; each one turns on its own screens in the app. */
const CATEGORIES = ["hotel", "restaurant", "crm", "erp", "hr", "hiring", "billing", "chat"];
const cleanCategories = (list) => [...new Set((Array.isArray(list) ? list : String(list || "").split(",")).map((c) => String(c).trim().toLowerCase()).filter((c) => CATEGORIES.includes(c)))];
const toWs = (r) => ({ id: Number(r.id), kind: r.kind, name: r.name, db: Number(r.id) === tenant.MAIN_ID ? MAIN_DB : r.db_name, status: Number(r.status),
    categories: r.categories ? cleanCategories(r.categories) : [] });

/** Workspace by id (cached), or null. */
const byId = async (id) => {
    const n = Number(id) || tenant.MAIN_ID;
    if (n === tenant.MAIN_ID) return { ...tenant.main(), status: 1 }; // GBT never depends on the directory table
    if (cache.has(n)) return cache.get(n);
    await ensure();
    const [r] = await mainQuery("SELECT * FROM workspaces WHERE id = ?", [n]);
    if (!r) return null;
    const ws = toWs(r);
    cache.set(n, ws);
    return ws;
};

/**
 * Every account that matches an email address or username, across all workspaces:
 * [{ workspace, user: { id, username, name, email, status, has_password } }]
 */
const findAccounts = async (identifier) => {
    await ensure();
    const v = String(identifier || "").trim();
    if (!v) return [];
    const isEmail = v.includes("@");
    const out = [];
    const mainRows = await mainQuery(
        `SELECT id, username, name, email, status, password FROM user WHERE ${isEmail ? "(LOWER(email) = LOWER(?) OR LOWER(google_email) = LOWER(?))" : "username = ?"} AND (status IS NULL OR status <> 2)`,
        isEmail ? [v, v] : [v]
    );
    const main = await byId(tenant.MAIN_ID);
    // GBT's own accounts were added by its Admins and HR, so their emails count as verified
    mainRows.forEach((u) => out.push({ workspace: main, user: { ...u, has_password: !!u.password }, email_verified: true }));
    const others = await mainQuery(
        `SELECT workspace_id, user_id, email_verified FROM workspace_accounts WHERE ${isEmail ? "(LOWER(email) = LOWER(?) OR LOWER(google_email) = LOWER(?))" : "username = ?"} AND workspace_id <> 1`,
        isEmail ? [v, v] : [v]
    );
    for (const a of others) {
        const ws = await byId(a.workspace_id);
        if (!ws || ws.status !== 1) continue;
        const [u] = await tenant.run(ws, () => excuteQuery("SELECT id, username, name, email, status, password FROM user WHERE id = ? AND (status IS NULL OR status <> 2)", [a.user_id]));
        if (u) out.push({ workspace: ws, user: { ...u, has_password: !!u.password }, email_verified: !!a.email_verified });
    }
    return out;
};

/** The account a Google / Apple id is linked to, or null. */
const findBySocial = async (provider, sub) => {
    await ensure();
    const col = provider === "apple" ? "apple_sub" : "google_sub";
    const [a] = await mainQuery(`SELECT workspace_id, user_id FROM workspace_accounts WHERE ${col} = ? LIMIT 1`, [sub]);
    if (!a) return null;
    return { workspace: await byId(a.workspace_id), user_id: a.user_id };
};

/** Records (or updates) an account in the directory; GBT accounts are only stored here when they link Google/Apple. */
const register = async (ws, user, extra = {}) => {
    await ensure();
    await mainQuery(
        `INSERT INTO workspace_accounts (workspace_id, user_id, username, email, name, google_sub, apple_sub, email_verified, google_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE username = VALUES(username), name = VALUES(name), google_email = VALUES(google_email),
           email_verified = IF(VALUES(email_verified) = 1, 1, IF(LOWER(email) <=> LOWER(VALUES(email)), email_verified, 0)),
           email = VALUES(email),
           google_sub = COALESCE(VALUES(google_sub), google_sub), apple_sub = COALESCE(VALUES(apple_sub), apple_sub)`,
        [ws.id, user.id, user.username, user.email ? String(user.email).toLowerCase() : null, user.name || null, extra.google_sub || null, extra.apple_sub || null,
            extra.google_sub || extra.apple_sub || extra.verified ? 1 : 0, user.google_email ? String(user.google_email).toLowerCase() : null]
    );
};
const unregister = async (ws, userId) => { await ensure(); await mainQuery("DELETE FROM workspace_accounts WHERE workspace_id = ? AND user_id = ?", [ws.id, userId]); };

/** True when no account in any workspace uses this username (usernames are also mail addresses). */
const usernameFree = async (username, except = null) => {
    await ensure();
    const u = String(username);
    const m = await mainQuery("SELECT id FROM user WHERE username = ? LIMIT 1", [u]);
    if (m.length && !(except && except.workspace === tenant.MAIN_ID && Number(m[0].id) === Number(except.user_id))) return false;
    const o = await mainQuery("SELECT workspace_id, user_id FROM workspace_accounts WHERE username = ? AND workspace_id <> 1 LIMIT 1", [u]);
    if (o.length && !(except && Number(o[0].workspace_id) === Number(except.workspace) && Number(o[0].user_id) === Number(except.user_id))) return false;
    return true;
};
/** A free username based on an email or name: asha.r → ASHA_R, ASHA_R2… */
const makeUsername = async (seed) => {
    const base = String(seed || "user").split("@")[0].replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase().slice(0, 24) || "USER";
    for (let i = 0; i < 500; i++) {
        const u = i ? `${base}${i + 1}` : base;
        if (await usernameFree(u)) return u;
    }
    return `${base}_${Date.now().toString(36).toUpperCase()}`;
};

/** Workspace that owns a username (for mail between workspaces), or null. */
const workspaceOfUsername = async (username) => {
    await ensure();
    const m = await mainQuery("SELECT id FROM user WHERE username = ? AND (status IS NULL OR status <> 2) LIMIT 1", [username]);
    if (m.length) return byId(tenant.MAIN_ID);
    const [o] = await mainQuery("SELECT workspace_id FROM workspace_accounts WHERE username = ? LIMIT 1", [username]);
    return o ? byId(o.workspace_id) : null;
};

/**
 * Creates a workspace with its own database (same tables as GBT's, no data) and its first user (an Admin).
 * Returns { workspace, user }.
 */
const create = async ({ kind, name, owner, categories, creator }) => {
    await ensure();
    const cats = cleanCategories(categories);
    const r = await mainQuery("INSERT INTO workspaces (kind, name, owner_email, categories) VALUES (?, ?, ?, ?)", [kind, String(name).slice(0, 120), owner.email || null, cats.length ? cats.join(",") : null]);
    const id = r.insertId;
    const db = `${MAIN_DB}_w${id}`;
    try {
        await serverQuery(`CREATE DATABASE \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        const tables = await mainQuery("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'", [MAIN_DB]);
        const skip = new Set(["workspaces", "workspace_accounts", "workspace_mail_due"]);
        for (const { t } of tables) {
            if (skip.has(t)) continue;
            await serverQuery(`CREATE TABLE \`${db}\`.\`${t}\` LIKE \`${MAIN_DB}\`.\`${t}\``);
        }
        await mainQuery("UPDATE workspaces SET db_name = ? WHERE id = ?", [db, id]);
    } catch (e) {
        await mainQuery("DELETE FROM workspaces WHERE id = ?", [id]).catch(() => { });
        await serverQuery(`DROP DATABASE IF EXISTS \`${db}\``).catch(() => { });
        throw e;
    }
    const ws = await byId(id);
    const username = await makeUsername(owner.email || owner.name);
    const ins = await tenant.run(ws, () => excuteQuery(
        `INSERT INTO user (name, username, password, email, mobile, type, status, department, date_created) VALUES (?, ?, ?, ?, '', 1, 1, ?, NOW())`,
        [String(owner.name || username).slice(0, 100), username, owner.passwordHash || "", owner.email || "", kind === "personal" ? "Personal" : "Management"]
    ));
    const user = { id: ins.insertId, username, name: owner.name || username, email: owner.email || "" };
    await register(ws, user, owner.link || {});
    await addCreator(ws, user, creator).catch((e) => console.error("[workspaces] creator account:", e.message));
    return { workspace: ws, user };
};

/** Links two accounts of the same person (both ways). */
const link = async (a, b) => {
    await ensure();
    const sql = "INSERT IGNORE INTO workspace_links (from_ws, from_user, to_ws, to_user) VALUES (?, ?, ?, ?)";
    await mainQuery(sql, [a.ws, a.user, b.ws, b.user]);
    await mainQuery(sql, [b.ws, b.user, a.ws, a.user]);
};
/** The other workspaces this account can switch to: [{ workspace, user_id }] (active workspaces only). */
const linked = async (wsId, userId) => {
    await ensure();
    const rows = await mainQuery("SELECT to_ws, to_user FROM workspace_links WHERE from_ws = ? AND from_user = ? ORDER BY date_created", [wsId, userId]);
    const out = [];
    for (const r of rows) {
        const ws = await byId(r.to_ws);
        if (ws && ws.status === 1) out.push({ workspace: ws, user_id: Number(r.to_user) });
    }
    return out;
};

/**
 * The Admin who creates a workspace also gets an Admin account in it (same name, email and password), linked to
 * theirs, so the new workspace shows in their workspace menu. When they are the owner too, only the link is made.
 */
const addCreator = async (ws, owner, creator) => {
    if (!creator?.workspace || !creator.user_id) return;
    const [c] = await tenant.run(creator.workspace, () => excuteQuery("SELECT id, name, email, password, mobile FROM user WHERE id = ?", [creator.user_id]));
    if (!c) return;
    let toUser = owner.id;
    if (String(c.email || "").toLowerCase() !== String(owner.email || "").toLowerCase()) {
        const username = await makeUsername(c.email || c.name);
        const ins = await tenant.run(ws, () => excuteQuery(
            "INSERT INTO user (name, username, password, email, mobile, type, status, department, date_created) VALUES (?, ?, ?, ?, ?, 1, 1, 'Management', NOW())",
            [String(c.name || username).slice(0, 100), username, c.password || "", c.email || "", c.mobile || ""]));
        toUser = ins.insertId;
        await register(ws, { id: toUser, username, name: c.name || username, email: c.email || "" });
    }
    await link({ ws: creator.workspace.id, user: Number(c.id) }, { ws: ws.id, user: toUser });
};

/** Every active workspace (for background jobs). */
const all = async () => { await ensure(); return (await mainQuery("SELECT * FROM workspaces WHERE status = 1")).map(toWs); };

module.exports = { CATEGORIES, cleanCategories, link, linked, addCreator, ensure, byId, findAccounts, findBySocial, register, unregister, usernameFree, makeUsername, workspaceOfUsername, create, all };
