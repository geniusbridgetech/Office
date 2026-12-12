/**
 * "Your own website" (GBT Office → Website → Design). Admin only.
 *
 * A workspace that made its website somewhere else can show that one at its address instead of a design from the
 * designer. Two ways:
 *   files   the Admin uploads the website's files (a folder, a .zip unpacked in the app, or one .html file).
 *           They are kept in public/own_sites/<folder>/ and the public website shows them full screen.
 *   link    the website is already online somewhere; visitors to the address are sent there.
 *
 * Kept in the workspace's site_builder row (SiteBuilder.js makes the table): own_kind, own_url, own_dir, own_files,
 * own_bytes, own_updated, own_by, and own_live (1 = visitors see it instead of the designer's design).
 *
 * Uploaded pages are served with a sandbox (see index.js): they run as a page of no site at all, so their scripts
 * can never read or act on anything of GBT Office or of its API.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { excuteQuery } = require("../../Database/db");
const tenant = require("../../Database/tenant");

const ROOT = path.join(__dirname, "..", "..", "public", "own_sites");
const URL_PREFIX = "/public/own_sites";
const MAX_FILES = 1500;
const MAX_TOTAL = 150 * 1024 * 1024;
const MAX_FILE = 30 * 1024 * 1024;
// What a website is made of. Anything else (server code, programs) is left out.
const ALLOWED = new Set(["html", "htm", "css", "js", "mjs", "json", "map", "txt", "xml", "webmanifest", "csv", "pdf",
    "png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "bmp",
    "woff", "woff2", "ttf", "otf", "eot",
    "mp4", "webm", "ogg", "ogv", "mp3", "wav", "m4a", "aac", "glb", "gltf", "bin", "wasm"]);

const ok = (reply, message, data = {}) => reply.send({ error: "False", message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", message });
const isAdmin = (req) => Number(req.userdata?.type) === 1;
const denied = (reply) => fail(reply, "You do not have permission to perform this action.", 403);
const who = (req) => String(req.userdata?.name || req.userdata?.username || "Admin").slice(0, 120);
const body = (req) => req.body?.data || {};

const COLUMNS = [
    ["own_kind", "VARCHAR(10) NULL"], ["own_url", "VARCHAR(600) NULL"], ["own_dir", "VARCHAR(80) NULL"], ["own_files", "INT NULL"],
    ["own_bytes", "BIGINT NULL"], ["own_updated", "DATETIME NULL"], ["own_by", "VARCHAR(120) NULL"], ["own_live", "TINYINT NOT NULL DEFAULT 0"],
];
const ready = new Set();
/** Adds the columns to site_builder the first time. The table and its one row are made by SiteBuilder.js (siteBuilderInit). */
const ensure = async () => {
    const id = tenant.current().id;
    if (ready.has(id)) return;
    const have = new Set(((await excuteQuery("SHOW COLUMNS FROM site_builder")) || []).map((c) => c.Field));
    for (const [name, type] of COLUMNS) {
        if (have.has(name)) continue;
        try { await excuteQuery(`ALTER TABLE site_builder ADD COLUMN ${name} ${type}`); } catch (e) { if (e?.code !== "ER_DUP_FIELDNAME") throw e; }
    }
    ready.add(id);
};

// What visitors are shown, per workspace: { kind, url } or null. Dropped whenever it changes.
const liveCache = new Map();
const forget = () => liveCache.delete(tenant.current().id);

const rowOf = async () => (await excuteQuery("SELECT own_kind, own_url, own_dir, own_files, own_bytes, own_updated, own_by, own_live FROM site_builder WHERE id = 1"))?.[0] || null;

/** Where the uploaded files open, as a path on the API ("/public/own_sites/<dir>/index.html"). */
const filesPath = (dir) => `${URL_PREFIX}/${dir}/index.html`;

/** For GBT Office. */
const view = (r) => (!r?.own_kind ? { kind: "", live: false } : {
    kind: r.own_kind, live: !!r.own_live, url: r.own_kind === "link" ? r.own_url : filesPath(r.own_dir),
    files: Number(r.own_files) || 0, bytes: Number(r.own_bytes) || 0, updated: r.own_updated, by: r.own_by || "",
});

/** For the public website: { kind, url } when the workspace shows its own website, otherwise null. */
const shown = async () => {
    const id = tenant.current().id;
    if (liveCache.has(id)) return liveCache.get(id);
    let out = null;
    try {
        await ensure();
        const r = await rowOf();
        if (r?.own_live && r.own_kind === "link" && r.own_url) out = { kind: "link", url: r.own_url };
        if (r?.own_live && r.own_kind === "files" && r.own_dir) out = { kind: "files", url: filesPath(r.own_dir) };
    } catch { out = null; } // no builder table yet: nothing of its own
    liveCache.set(id, out);
    return out;
};

/** Called when a designer design is made live or the website is taken offline: the own website stops showing. */
const switchOff = async () => {
    await ensure();
    await excuteQuery("UPDATE site_builder SET own_live = 0 WHERE id = 1");
    forget();
};

/* ───────────────────────── checking the files ───────────────────────── */

/** "pages/About Us.html" stays; "../x", "/etc/x", "a\\b", hidden files and odd names are refused (""). */
const cleanPath = (p) => {
    const s = String(p || "").replace(/\\/g, "/").replace(/^\.\/+/, "");
    if (!s || s.length > 300 || s.startsWith("/") || /[\u0000-\u001F<>:"|?*]/.test(s)) return "";
    const parts = s.split("/");
    if (parts.some((x) => !x || x === "." || x === ".." || x.startsWith(".") || x.length > 120)) return "";
    if (parts.length > 12) return "";
    return parts.join("/");
};
const extOf = (p) => (p.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";

/**
 * Root-relative addresses ("/assets/app.js") would point at the API's own root, so they are made relative to the
 * website's folder. Only plain attribute values and CSS url(...) are changed; "//cdn…" and full addresses stay.
 */
const relativise = (text, file, kind) => {
    const up = "../".repeat(file.split("/").length - 1) || "./";
    if (kind === "css") return text.replace(/url\(\s*(["']?)\/(?!\/)/gi, (m, q) => `url(${q}${up}`);
    return text
        .replace(/(\s(?:src|href|action|poster|data-src)\s*=\s*)(["'])\/(?!\/)/gi, (m, a, q) => `${a}${q}${up}`)
        .replace(/url\(\s*(["']?)\/(?!\/)/gi, (m, q) => `url(${q}${up}`);
};

const rmrf = (dir) => fs.promises.rm(dir, { recursive: true, force: true }).catch(() => { });

/* ───────────────────────── GBT Office (Admin) ───────────────────────── */

/**
 * POST multipart: one part per file. The part's field name is "f:<path inside the website>", for example
 * "f:index.html" or "f:assets/logo.png". index.html must be at the top. The new files replace the old ones only
 * once all of them arrived and passed the checks. Field "live" = "1" shows them to visitors straight away.
 */
const SiteOwnUpload = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    if (!req.isMultipart || !req.isMultipart()) return fail(reply, "Send the website's files.");
    await ensure();
    const ws = tenant.current();
    const dir = `${Number(ws.id)}-${crypto.randomBytes(10).toString("hex")}`;
    const target = path.join(ROOT, dir);
    let count = 0, total = 0, live = false, problem = "";
    const seen = new Set();
    try {
        await fs.promises.mkdir(target, { recursive: true });
        for await (const part of req.parts({ limits: { files: MAX_FILES + 1, fileSize: MAX_FILE, parts: MAX_FILES + 20 } })) {
            if (part.type !== "file") { if (part.fieldname === "live") live = String(part.value) === "1"; continue; }
            const rel = String(part.fieldname || "").startsWith("f:") ? cleanPath(part.fieldname.slice(2)) : "";
            const ext = extOf(rel);
            if (problem || !rel || !ALLOWED.has(ext) || seen.has(rel.toLowerCase())) { part.file.resume(); continue; } // left out
            if (++count > MAX_FILES) { problem = `A website can have up to ${MAX_FILES} files.`; part.file.resume(); continue; }
            let buf = await part.toBuffer();
            if (part.file.truncated) { problem = `${rel} is larger than 30 MB.`; continue; }
            total += buf.length;
            if (total > MAX_TOTAL) { problem = "The website is larger than 150 MB. Make the pictures and videos smaller and try again."; continue; }
            if (ext === "html" || ext === "htm" || ext === "css") buf = Buffer.from(relativise(buf.toString("utf8"), rel, ext === "css" ? "css" : "html"), "utf8");
            const out = path.join(target, rel);
            if (!out.startsWith(target + path.sep)) { part.file.resume(); continue; }
            await fs.promises.mkdir(path.dirname(out), { recursive: true });
            await fs.promises.writeFile(out, buf);
            seen.add(rel.toLowerCase());
        }
    } catch (e) {
        await rmrf(target);
        console.error("[siteOwn] upload", e.message);
        return fail(reply, e.code === "FST_FILES_LIMIT" || e.code === "FST_PARTS_LIMIT" ? `A website can have up to ${MAX_FILES} files.`
            : e.code === "FST_REQ_FILE_TOO_LARGE" ? "One of the files is larger than 30 MB. Make it smaller and try again." : "The upload did not finish. Try again.");
    }
    if (!problem && !count) problem = "None of the files could be used. A website is made of .html, .css, .js, pictures and fonts.";
    if (!problem && !seen.has("index.html")) problem = "There is no index.html at the top of the website. That is the page visitors see first.";
    if (problem) { await rmrf(target); return fail(reply, problem); }

    const old = await rowOf();
    await excuteQuery("UPDATE site_builder SET own_kind = 'files', own_url = NULL, own_dir = ?, own_files = ?, own_bytes = ?, own_updated = NOW(), own_by = ?, own_live = ? WHERE id = 1",
        [dir, seen.size, total, who(req), live || old?.own_live ? 1 : 0]);
    if (old?.own_dir && old.own_dir !== dir && /^\d+-[a-f0-9]{20}$/.test(old.own_dir)) await rmrf(path.join(ROOT, old.own_dir));
    forget();
    const now = await rowOf();
    return ok(reply, now.own_live ? `Your website is uploaded and live (${seen.size} files).` : `Your website is uploaded (${seen.size} files). Visitors do not see it until you show it.`, { own: view(now) });
};

/** POST { url, live } — a website that is already online. Visitors to the address are sent there. */
const SiteOwnLink = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await ensure();
    let u;
    const raw = String(body(req).url || "").trim();
    try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { u = null; }
    if (!u || !/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || u.username || u.password || u.href.length > 600) return fail(reply, "Enter the full address of your website, for example https://www.yourcompany.com");
    const old = await rowOf();
    await excuteQuery("UPDATE site_builder SET own_kind = 'link', own_url = ?, own_dir = NULL, own_files = NULL, own_bytes = NULL, own_updated = NOW(), own_by = ?, own_live = ? WHERE id = 1",
        [u.href, who(req), body(req).live || old?.own_live ? 1 : 0]);
    if (old?.own_dir && /^\d+-[a-f0-9]{20}$/.test(old.own_dir)) await rmrf(path.join(ROOT, old.own_dir));
    forget();
    const now = await rowOf();
    return ok(reply, now.own_live ? "Visitors to your address now go to that website." : "The link is saved. Visitors do not go there until you show it.", { own: view(now) });
};

/** POST { on } — show the own website to visitors (on) or go back to the designer's design (off). */
const SiteOwnLive = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await ensure();
    const r = await rowOf();
    const on = !!body(req).on;
    if (on && !r?.own_kind) return fail(reply, "Upload your website or add its link first.");
    await excuteQuery("UPDATE site_builder SET own_live = ? WHERE id = 1", [on ? 1 : 0]);
    forget();
    return ok(reply, on ? "Visitors now see your own website." : "Visitors now see the design from the designer again.", { own: view(await rowOf()) });
};

/** Forget the own website: its files are deleted, and visitors see the designer's design again. */
const SiteOwnRemove = async (req, reply) => {
    if (!isAdmin(req)) return denied(reply);
    await ensure();
    const r = await rowOf();
    await excuteQuery("UPDATE site_builder SET own_kind = NULL, own_url = NULL, own_dir = NULL, own_files = NULL, own_bytes = NULL, own_updated = NULL, own_by = NULL, own_live = 0 WHERE id = 1");
    if (r?.own_dir && /^\d+-[a-f0-9]{20}$/.test(r.own_dir)) await rmrf(path.join(ROOT, r.own_dir));
    forget();
    return ok(reply, "Your own website was removed. Visitors see the design from the designer again.", { own: view(null) });
};

module.exports = { ensure, view, rowOf, shown, switchOff, SiteOwnUpload, SiteOwnLink, SiteOwnLive, SiteOwnRemove, URL_PREFIX };
