/**
 * Website builder (GBT Office → Website → Design). Admin only.
 *
 * Each workspace designs its own site. The site is JSON (see siteSchema.js), kept in two tables of the
 * workspace's own database, made on first use:
 *   site_builder    one row: the draft being edited, and which saved version is live
 *   site_versions   every version that was made live (the newest 40 are kept), so the Admin can go back
 *
 * Draft and live are separate: editing only changes the draft; "Make live" copies the draft into a new version.
 *
 * Each workspace's website has its own address, <name>.geniusbridgetech.com, where <name> is chosen by its Admin
 * (siteHost.js). The main address stays with the website's own workspace (WEBSITE_WORKSPACE_ID).
 *
 * Public side (no login, rate-limited, see Route.js):
 *   sitePublished   the live site of the workspace whose address the visitor is on, or nothing
 *   sitePreview     a draft, for the holder of that workspace's preview key (the editor's preview window)
 */
const crypto = require("crypto");
const { excuteQuery } = require("../../Database/db");
const tenant = require("../../Database/tenant");
const workspaces = require("../../Database/workspaces");
const { cleanSite, editorSchema, MAX_BYTES } = require("./siteSchema");
const templates = require("./siteTemplates");
const library = require("./siteLibrary");
const host = require("./siteHost");
const domains = require("./siteDomains");
const own = require("./siteOwn");

const ok = (reply, message, data = {}) => reply.send({ error: "False", message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", message });
const body = (req) => req.body?.data || {};
const isAdmin = (req) => Number(req.userdata?.type) === 1;
const denied = (reply) => fail(reply, "You do not have permission to perform this action.", 403);
const KEEP_VERSIONS = 40;

const ready = new Set(); // workspace ids whose tables exist
const ensureTables = async () => {
    const id = tenant.current().id;
    if (ready.has(id)) return;
    await excuteQuery(`CREATE TABLE IF NOT EXISTS site_builder (id TINYINT PRIMARY KEY, draft LONGTEXT NULL, draft_updated DATETIME NULL,
        draft_by VARCHAR(120) NULL, live_version INT NULL, preview_key VARCHAR(64) NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS site_versions (id INT AUTO_INCREMENT PRIMARY KEY, site LONGTEXT NOT NULL, note VARCHAR(200) NULL,
        made_by VARCHAR(120) NULL, date_created DATETIME DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    ready.add(id);
};

const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const who = (req) => String(req.userdata?.name || req.userdata?.username || "Admin").slice(0, 120);
// The main website's workspace starts from GBT's own wording; every other workspace from plain wording with its own name
const wording = (req) => (host.isDefault() ? null : { name: tenant.current().name, email: req?.userdata?.email || "" });

/** The builder row of the current workspace. The first time, the draft starts as the original design. */
const row = async (req) => {
    await ensureTables();
    let r = (await excuteQuery("SELECT * FROM site_builder WHERE id = 1"))?.[0];
    if (!r) {
        await excuteQuery("INSERT IGNORE INTO site_builder (id, draft, draft_updated, preview_key) VALUES (1, ?, NOW(), ?)",
            [JSON.stringify(templates.template(templates.DEFAULT_ID, wording(req))), crypto.randomBytes(24).toString("hex")]);
        r = (await excuteQuery("SELECT * FROM site_builder WHERE id = 1"))[0];
    }
    return r;
};
const versionList = async (live) => ((await excuteQuery("SELECT id, note, made_by, date_created FROM site_versions ORDER BY id DESC LIMIT ?", [KEEP_VERSIONS])) || [])
    .map((v) => ({ ...v, live: v.id === live }));

// Live sites, per workspace: { version, site }. Dropped whenever that workspace changes what is live.
const liveCache = new Map();
const liveSite = async () => {
    const id = tenant.current().id;
    if (liveCache.has(id)) return liveCache.get(id);
    await ensureTables();
    const r = (await excuteQuery("SELECT v.id, v.site FROM site_builder b JOIN site_versions v ON v.id = b.live_version WHERE b.id = 1"))?.[0];
    const parsed = r ? parse(r.site) : null;
    // Cleaned again on the way out, so a row edited by hand in the database still cannot carry anything unsafe
    const out = parsed ? { version: r.id, site: cleanSite(parsed) } : { version: 0, site: null };
    liveCache.set(id, out);
    return out;
};

/* ───────────────────────── GBT Office (Admin) ───────────────────────── */

const SiteBuilderInit = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    const r = await row(req);
    const ws = tenant.current();
    const slug = await host.slugOf(ws.id);
    return ok(reply, "Website builder", {
        site: cleanSite(parse(r.draft)), updated: r.draft_updated, updated_by: r.draft_by,
        live_version: r.live_version || 0, versions: await versionList(r.live_version),
        schema: editorSchema(), templates: templates.summaries(), starters: templates.starters(wording(req)),
        // Ready-made templates: business types and colour styles; the gallery pairs them up
        library: library.catalog(),
        // The preview window opens the public site with this key; it only ever shows this workspace's draft
        preview_key: `${ws.id}.${r.preview_key}`,
        site_url: host.siteUrl(),
        // Where visitors find this workspace's website
        address: addressOf(ws, slug),
        // The workspace's own domain, if it uses one (siteDomains.js)
        own_domain: domains.view(await domains.rowOf(ws.id)),
        // A website made somewhere else, shown instead of the design (siteOwn.js)
        own: await own.ensure().then(own.rowOf).then(own.view),
    });
};

/** main: this workspace is the one at the main website address. url: its own address, "" until a name is chosen. */
const addressOf = (ws, slug) => ({
    main: host.isDefault(ws), main_url: host.isDefault(ws) ? host.siteUrl() : "", slug, url: host.urlOf(slug),
    domain: host.base().host, suggestion: slug ? "" : host.suggest(ws.name),
});

/** Choose (or with an empty name, give up) the name in this workspace's website address. */
const SiteBuilderAddress = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    const ws = tenant.current();
    const r = await host.setSlug(ws.id, body(req).slug);
    if (r.problem) return fail(reply, r.problem);
    return ok(reply, r.slug ? "Your website address is saved." : "The website address was removed.", { address: addressOf(ws, r.slug) });
};

/** Use the workspace's own domain: start with one (domain), look its records up again (check), or stop using it (remove). */
const SiteDomainSet = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    const r = await domains.setDomain(tenant.current().id, body(req).domain);
    if (r.problem) return fail(reply, r.problem);
    return ok(reply, "Add the two records below where your domain is managed, then press Check now.", { own_domain: r.domain });
};
const SiteDomainCheck = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    const v = await domains.checkWorkspace(tenant.current().id);
    if (!v.domain) return fail(reply, "No domain has been added yet.");
    const message = v.status === "live" ? "Your domain is live." : v.status === "verified"
        ? "Both records were found. The secure connection is being set up; this can take a few minutes." : (v.problem || "The records were not found yet.");
    return ok(reply, message, { own_domain: v });
};
const SiteDomainRemove = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    await domains.removeDomain(tenant.current().id);
    return ok(reply, "The domain was removed. Your website no longer opens there.", { own_domain: domains.view(null) });
};

/**
 * A ready-made template (siteLibrary.js) for this workspace. The business keeps what it already entered:
 * its name, logo and contact details come from the current draft, the rest from the template.
 */
const libraryTemplate = async (req, id) => {
    const draft = cleanSite(parse((await row(req)).draft));
    const name = draft?.settings?.brand?.name || tenant.current().name;
    const site = library.template(id, { name, email: req?.userdata?.email || "" });
    if (!site) return null;
    if (draft?.settings) {
        const keep = draft.settings, st = site.settings;
        st.brand = { ...st.brand, ...keep.brand };
        // Details the business has filled in stay; empty ones keep the template's value
        st.contact = { ...st.contact, ...Object.fromEntries(Object.entries(keep.contact || {}).filter(([, v]) => v !== "" && v !== null && v !== undefined)) };
    }
    return cleanSite(site);
};

const SiteBuilderTemplate = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    const id = String(body(req).id || "");
    const site = library.isLibraryId(id) ? await libraryTemplate(req, id) : templates.template(id, wording(req));
    if (!site) return fail(reply, "That design was not found");
    return ok(reply, "Design", { site });
};

const SiteBuilderSave = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    const input = body(req).site;
    if (!input || typeof input !== "object" || Array.isArray(input)) return fail(reply, "Invalid request", 400);
    const json = JSON.stringify(cleanSite(input));
    if (Buffer.byteLength(json) > MAX_BYTES) return fail(reply, "The site is too large to save. Remove some sections or text and try again.");
    await row(req);
    await excuteQuery("UPDATE site_builder SET draft = ?, draft_updated = NOW(), draft_by = ? WHERE id = 1", [json, who(req)]);
    return ok(reply, "Draft saved", { updated: new Date().toISOString() });
};

const SiteBuilderPublish = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    const r = await row(req);
    const site = cleanSite(parse(r.draft));
    if (!site.pages[0].sections.some((s) => !s.hidden)) return fail(reply, "The home page has no sections to show. Add a section first.");
    const ins = await excuteQuery("INSERT INTO site_versions (site, note, made_by) VALUES (?, ?, ?)",
        [JSON.stringify(site), String(body(req).note || "").replace(/[\u0000-\u001F]/g, " ").trim().slice(0, 200), who(req)]);
    await excuteQuery("UPDATE site_builder SET live_version = ? WHERE id = 1", [ins.insertId]);
    await own.switchOff(); // a design made live is what visitors see, not the website made elsewhere
    // Keep the newest versions only (never the live one, which is the newest here)
    const old = await excuteQuery("SELECT id FROM site_versions ORDER BY id DESC LIMIT 1 OFFSET ?", [KEEP_VERSIONS]);
    if (old?.[0]) await excuteQuery("DELETE FROM site_versions WHERE id <= ?", [old[0].id]);
    liveCache.delete(tenant.current().id);
    return ok(reply, "Your website is live with this design.", { live_version: ins.insertId, versions: await versionList(ins.insertId) });
};

/** Go back to an earlier version: make it live again (mode "live"), or copy it into the draft to edit (mode "draft"). */
const SiteBuilderRestore = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    const d = body(req);
    const id = parseInt(d.id);
    if (!Number.isInteger(id)) return fail(reply, "Invalid request", 400);
    const r = await row(req);
    const v = (await excuteQuery("SELECT id, site FROM site_versions WHERE id = ?", [id]))?.[0];
    if (!v) return fail(reply, "That version is no longer kept");
    const site = cleanSite(parse(v.site));
    if (d.mode === "draft") {
        await excuteQuery("UPDATE site_builder SET draft = ?, draft_updated = NOW(), draft_by = ? WHERE id = 1", [JSON.stringify(site), who(req)]);
        return ok(reply, "That version is now your draft. Nothing on the live website changed.", { site });
    }
    await excuteQuery("UPDATE site_builder SET live_version = ? WHERE id = 1", [id]);
    await own.switchOff();
    liveCache.delete(tenant.current().id);
    return ok(reply, "The website is back on that version.", { live_version: id, versions: await versionList(id), was: r.live_version || 0 });
};

/** Take the design off the public address: visitors see the built-in website again. Versions are kept. */
const SiteBuilderUnpublish = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await host.defaultWorkspace();
    await row(req);
    await excuteQuery("UPDATE site_builder SET live_version = NULL WHERE id = 1");
    await own.switchOff();
    liveCache.delete(tenant.current().id);
    return ok(reply, host.isDefault() ? "The website is showing its built-in design again." : "Your website is offline. Visitors see a short \"coming soon\" page.", { live_version: 0, versions: await versionList(0) });
};

/* ───────────────────────── public website ───────────────────────── */

/** The live site. `have` is the version the visitor's browser already keeps, so an unchanged site is not sent again. */
const SitePublished = async (req, reply) => {
    const live = await liveSite(); // Route.js already put this request inside the website's workspace
    // main: the workspace at the main address, which shows the built-in design until something is made live.
    // Any other workspace with nothing live shows a short "coming soon" page with its name.
    const about = { main: host.isDefault(), name: String(tenant.current().name || "") };
    // The workspace shows a website it made somewhere else (siteOwn.js)
    const mine = await own.shown();
    if (mine) return ok(reply, "Website", { version: 0, site: null, own: mine, ...about });
    if (live.version && Number(body(req).have) === live.version) return ok(reply, "Website", { version: live.version, same: true, ...about });
    return ok(reply, "Website", { ...live, ...about });
};

/** A workspace's draft, for whoever holds its preview key ("<workspace id>.<key>"). */
const SitePreview = async (req, reply) => {
    const m = String(body(req).key || "").match(/^(\d{1,9})\.([a-f0-9]{48})$/);
    if (!m) return fail(reply, "This preview link is not valid", 404);
    const ws = await workspaces.byId(Number(m[1])).catch(() => null);
    if (!host.active(ws)) return fail(reply, "This preview link is not valid", 404);
    await host.defaultWorkspace();
    const r = await tenant.run(ws, async () => { await ensureTables(); return (await excuteQuery("SELECT draft, preview_key FROM site_builder WHERE id = 1"))?.[0]; });
    const a = Buffer.from(String(r?.preview_key || "")), b = Buffer.from(m[2]);
    if (!r || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return fail(reply, "This preview link is not valid", 404);
    return ok(reply, "Preview", { site: cleanSite(parse(r.draft)), main: host.isDefault(ws), name: String(ws.name || "") });
};

module.exports = { SiteOwnUpload: own.SiteOwnUpload, SiteOwnLink: own.SiteOwnLink, SiteOwnLive: own.SiteOwnLive, SiteOwnRemove: own.SiteOwnRemove, SiteBuilderInit, SiteBuilderTemplate, SiteBuilderSave, SiteBuilderPublish, SiteBuilderRestore, SiteBuilderUnpublish, SiteBuilderAddress, SiteDomainSet, SiteDomainCheck, SiteDomainRemove, SitePublished, SitePreview, liveSite };
