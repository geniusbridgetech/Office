/**
 * Which workspace a public website request belongs to.
 *
 * Every workspace can have its own website at  <name>.<website domain>  (for example acme.geniusbridgetech.com).
 * The name is chosen by that workspace's Admin in GBT Office → Website → Design and kept in the main database:
 *
 *   workspace_sites   workspace_id, slug (the name in the address)
 *
 * The public site is one build served at every address. It calls this API from the visitor's browser, and the
 * browser says which address the page is on (the Origin header). That address decides the workspace:
 *
 *   geniusbridgetech.com, www.…             the website's own workspace (WEBSITE_WORKSPACE_ID, GBT by default),
 *                                            exactly as before workspaces had their own sites
 *   <name>.geniusbridgetech.com             the workspace that chose <name>; nobody chose it → no website there
 *   office. mail. meet. … (the Office apps)  never a workspace's website (the names cannot be chosen)
 *   a workspace's own domain (acmefoods.com)  that workspace, once the domain is verified (siteDomains.js)
 *   anything else, or no address sent        the website's own workspace (as before)
 *
 * The website domain is taken from WEBSITE_URL (default https://geniusbridgetech.com).
 */
const { mainQuery } = require("../../Database/db");
const tenant = require("../../Database/tenant");
const workspaces = require("../../Database/workspaces");

const DEFAULT_WORKSPACE_ID = parseInt(process.env.WEBSITE_WORKSPACE_ID) || tenant.MAIN_ID;

const siteUrl = () => String(process.env.WEBSITE_URL || "https://geniusbridgetech.com").replace(/\/$/, "");
/** { protocol: "https:", host: "geniusbridgetech.com" (no www), port: "" } of the main website. */
const base = () => {
    let u;
    try { u = new URL(siteUrl()); } catch { u = new URL("https://geniusbridgetech.com"); }
    return { protocol: u.protocol, host: u.hostname.toLowerCase().replace(/^www\./, ""), port: u.port };
};

// Names that are, or may become, part of GBT Office itself
const RESERVED = new Set(["www", "office", "mail", "email", "meet", "meeting", "docs", "doc", "excel", "sheets", "sheet", "attendance", "chat", "connect",
    "api", "app", "apps", "admin", "static", "assets", "cdn", "files", "uploads", "ftp", "smtp", "imap", "pop", "mx", "ns", "ns1", "ns2", "webmail", "cpanel",
    "panel", "status", "help", "support", "blog", "shop", "store", "dev", "test", "staging", "demo", "preview", "login", "signin", "signup", "account", "billing",
    "pay", "secure", "site", "sites", "website", "web", "gbt", "geniusbridge", "geniusbridgetech", "localhost"]);

/** The name as it would appear in an address, or "" when it cannot be used. 3 to 40 letters, digits and dashes. */
const cleanSlug = (v) => {
    const s = String(v ?? "").toLowerCase().trim();
    return /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(s) && !s.includes("--") ? s : "";
};
/** A name to offer, made from the workspace's name ("Acme Foods Pvt." → "acme-foods-pvt"). May be "". */
const suggest = (name) => { const s = suggestRaw(name); return RESERVED.has(s) ? "" : s; };
const suggestRaw = (name) => cleanSlug(String(name || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, ""));

let ready = null;
const ensure = () => {
    if (!ready) {
        ready = mainQuery(`CREATE TABLE IF NOT EXISTS workspace_sites (workspace_id INT NOT NULL PRIMARY KEY, slug VARCHAR(63) NOT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_ws_slug (slug)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
            .catch((e) => { ready = null; throw e; });
    }
    return ready;
};

// slug → workspace id (0 = nobody has it), remembered for a minute so a busy site does not ask the database each time
const TTL = 60 * 1000;
const bySlugCache = new Map();
const idOfSlug = async (slug) => {
    const hit = bySlugCache.get(slug);
    if (hit && Date.now() - hit.at < TTL) return hit.id;
    await ensure();
    const id = Number((await mainQuery("SELECT workspace_id FROM workspace_sites WHERE slug = ?", [slug]))?.[0]?.workspace_id) || 0;
    if (bySlugCache.size > 5000) bySlugCache.clear();
    bySlugCache.set(slug, { id, at: Date.now() });
    return id;
};

/** The name a workspace chose, or "". */
const slugOf = async (workspaceId) => {
    await ensure();
    return String((await mainQuery("SELECT slug FROM workspace_sites WHERE workspace_id = ?", [Number(workspaceId)]))?.[0]?.slug || "");
};

/**
 * Sets (or with "" removes) a workspace's name. Returns { slug } or { problem: "why not" }.
 * A name belongs to one workspace only.
 */
const setSlug = async (workspaceId, wanted) => {
    await ensure();
    const id = Number(workspaceId);
    const old = await slugOf(id);
    if (!String(wanted ?? "").trim()) {
        await mainQuery("DELETE FROM workspace_sites WHERE workspace_id = ?", [id]);
        if (old) bySlugCache.delete(old);
        return { slug: "" };
    }
    const slug = cleanSlug(wanted);
    if (!slug) return { problem: "Use 3 to 40 small letters, numbers or dashes. It must start and end with a letter or number." };
    if (RESERVED.has(slug)) return { problem: "That name is kept for GBT Office itself. Please choose another." };
    if (slug === old) return { slug };
    const taken = "Another workspace already uses that name. Please choose another.";
    const holder = Number((await mainQuery("SELECT workspace_id FROM workspace_sites WHERE slug = ?", [slug]))?.[0]?.workspace_id) || 0;
    if (holder && holder !== id) return { problem: taken };
    try {
        // Two plain statements (not "insert or update"): that would quietly overwrite the row of the workspace holding the name
        if (old) await mainQuery("UPDATE workspace_sites SET slug = ? WHERE workspace_id = ?", [slug, id]);
        else await mainQuery("INSERT INTO workspace_sites (workspace_id, slug) VALUES (?, ?)", [id, slug]);
    } catch (e) {
        if (e && e.code === "ER_DUP_ENTRY") return { problem: taken }; // two Admins chose it at the same moment
        throw e;
    }
    if (old) bySlugCache.delete(old);
    bySlugCache.delete(slug);
    return { slug };
};

/** The public address of a workspace's website for a name ("https://acme.geniusbridgetech.com"). */
const urlOf = (slug) => { const b = base(); return slug ? `${b.protocol}//${slug}.${b.host}${b.port ? `:${b.port}` : ""}` : ""; };

const hostOf = (value) => { try { return new URL(String(value)).hostname.toLowerCase(); } catch { return ""; } };
/** The address the visitor's page is on, as their browser reports it ("" when it was not sent). */
const pageHost = (req) => hostOf(req.headers.origin) || hostOf(req.headers.referer);

/** A workspace that exists and is switched on. One with no status recorded counts as on, as it always has for the main website. */
const active = (ws) => !!ws && (ws.status === undefined || ws.status === null || Number(ws.status) === 1);

// The workspace at the main website address. WEBSITE_WORKSPACE_ID chooses it; when that setting names a workspace that
// does not exist or is switched off, GBT's own workspace (1) is used instead, so the website and its forms keep working.
let defaultId = DEFAULT_WORKSPACE_ID, settled = null, settledAt = 0;
const defaultWorkspace = async () => {
    if (settled && Date.now() - settledAt < TTL) return settled;
    let ws = DEFAULT_WORKSPACE_ID === tenant.MAIN_ID ? null : await workspaces.byId(DEFAULT_WORKSPACE_ID).catch(() => null);
    if (!active(ws)) {
        if (DEFAULT_WORKSPACE_ID !== tenant.MAIN_ID && !settled) console.warn(`[website] WEBSITE_WORKSPACE_ID=${DEFAULT_WORKSPACE_ID} is not an active workspace; using workspace ${tenant.MAIN_ID}`);
        ws = { ...tenant.main(), status: 1 };
    }
    defaultId = Number(ws.id); settled = ws; settledAt = Date.now();
    return ws;
};

/** The workspace whose website this public request is for, or null when there is no website at that address. */
const resolve = async (req) => {
    const host = pageHost(req), b = base();
    const main = await defaultWorkspace(); // also settles which workspace is the main one, for isDefault()
    if (host && host !== b.host && host.endsWith(`.${b.host}`)) {
        const label = host.slice(0, -(b.host.length + 1));
        if (label === "www") return main;
        if (label.includes(".") || RESERVED.has(label) || !cleanSlug(label)) return null;
        const id = await idOfSlug(label);
        if (!id) return null;
        const ws = await workspaces.byId(id).catch(() => null);
        return active(ws) ? ws : null;
    }
    // A workspace's own domain (siteDomains.js): only once its Admin has proved it and pointed it here
    if (host && host !== b.host) {
        const id = await require("./siteDomains").workspaceIdOf(host);
        if (id) {
            const ws = await workspaces.byId(id).catch(() => null);
            return active(ws) ? ws : null;
        }
    }
    return main;
};

/** Is this the workspace at the main website address? (Call defaultWorkspace() once before, so a wrong setting is already sorted out.) */
const isDefault = (ws = tenant.current()) => Number(ws.id) === defaultId;

module.exports = { DEFAULT_WORKSPACE_ID, siteUrl, base, cleanSlug, suggest, slugOf, setSlug, urlOf, resolve, isDefault, defaultWorkspace, active };
