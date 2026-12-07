/**
 * A workspace's own domain for its website (for example www.acmefoods.com), beside its <name>.<website domain> address.
 *
 * Kept in the main database:
 *   workspace_domains   domain (as typed, e.g. "www.acmefoods.com"), workspace_id (one domain per workspace), token,
 *                       status, also (the same domain with / without "www." when that one points here too), …
 *
 * How a domain becomes live:
 *   waiting    the Admin typed it. Two records must be added where the domain is managed:
 *                TXT    _gbt-site.<domain>   the workspace's code   (proves the Admin controls the domain)
 *                CNAME  <domain>             sites.<website domain> (sends visitors here)
 *   verified   both records were found. From here the API accepts the domain: it shows that workspace's site only.
 *              The secure certificate is then made: by Cloudflare, when CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID
 *              are set ("custom hostnames"), otherwise by hand on the web server.
 *   live       https://<domain> answered.
 *
 * Every domain is looked at again a few times a day. Records that stay wrong for 7 days put it back to "waiting"
 * (so a domain that was sold or pointed elsewhere cannot stay attached).
 *
 * `io` holds everything that reaches outside (DNS, Cloudflare, the https check) so tests can replace it.
 */
const dns = require("dns").promises;
const crypto = require("crypto");
const { mainQuery } = require("../../Database/db");
const host = require("./siteHost");

const DROP_AFTER_MS = 7 * 24 * 3600 * 1000;
const RECHECK_EVERY_MS = 6 * 3600 * 1000;
const PROOF_LABEL = "_gbt-site";

/** Where a customer's domain must point: sites.<website domain>, or SITE_DOMAIN_TARGET. */
const target = () => String(process.env.SITE_DOMAIN_TARGET || `sites.${host.base().host}`).toLowerCase().replace(/\.$/, "");
const cloudflare = () => {
    const token = String(process.env.CLOUDFLARE_API_TOKEN || "").trim(), zone = String(process.env.CLOUDFLARE_ZONE_ID || "").trim();
    return token && /^[a-f0-9]{32}$/i.test(zone) ? { token, zone } : null;
};

let ready = null;
const ensure = () => {
    if (!ready) {
        ready = mainQuery(`CREATE TABLE IF NOT EXISTS workspace_domains (domain VARCHAR(253) NOT NULL PRIMARY KEY, workspace_id INT NOT NULL,
            token VARCHAR(64) NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'waiting', also VARCHAR(253) NULL, cf_ids VARCHAR(200) NULL,
            last_problem VARCHAR(300) NULL, bad_since DATETIME NULL, verified_at DATETIME NULL, checked_at DATETIME NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_wd_ws (workspace_id), INDEX idx_wd_also (also)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)
            .catch((e) => { ready = null; throw e; });
    }
    return ready;
};

/** "https://WWW.Acme.com/about" → "www.acme.com"; "" when it is not a domain a website can be on. */
const cleanDomain = (v) => {
    let s = String(v ?? "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
    if (!s || s.length > 253 || !/^[a-z0-9.-]+$/.test(s)) return "";
    const labels = s.split(".");
    if (labels.length < 2 || labels.some((l) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return "";
    if (!/^[a-z]{2,}$/.test(labels[labels.length - 1]) && !/^xn--/.test(labels[labels.length - 1])) return ""; // also refuses IP addresses
    if (["localhost", "local", "test", "invalid", "example", "internal", "lan"].includes(labels[labels.length - 1])) return "";
    return s;
};
/** The same domain with "www." added or taken off. */
const twin = (d) => (d.startsWith("www.") ? d.slice(4) : `www.${d}`);
const ours = (d) => { const b = host.base().host; return d === b || d.endsWith(`.${b}`); };

/* ───────────── everything that reaches outside ───────────── */

const quiet = (p) => p.catch(() => []);
const io = {
    txt: async (name) => (await quiet(dns.resolveTxt(name))).map((parts) => parts.join("").trim()),
    cname: async (name) => (await quiet(dns.resolveCname(name))).map((c) => String(c).toLowerCase().replace(/\.$/, "")),
    ips: async (name) => [...(await quiet(dns.resolve4(name))), ...(await quiet(dns.resolve6(name)))],
    /** Does https://<domain>/ answer with a certificate browsers accept? */
    https: async (domain) => {
        try {
            const r = await fetch(`https://${domain}/`, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(8000) });
            return r.status < 500;
        } catch { return false; }
    },
    /** Cloudflare "custom hostnames": ask for a certificate for this domain. Returns { id } or { problem }. */
    cfAdd: async (domain) => {
        const cf = cloudflare();
        const call = async (method, path, payload) => {
            const r = await fetch(`https://api.cloudflare.com/client/v4/zones/${cf.zone}/custom_hostnames${path}`, {
                method, headers: { Authorization: `Bearer ${cf.token}`, "Content-Type": "application/json" },
                body: payload ? JSON.stringify(payload) : undefined, signal: AbortSignal.timeout(15000),
            });
            return r.json().catch(() => ({ success: false, errors: [{ message: `Cloudflare answered ${r.status}` }] }));
        };
        try {
            const have = await call("GET", `?hostname=${encodeURIComponent(domain)}`);
            if (have?.success && have.result?.[0]?.id) return { id: have.result[0].id };
            const made = await call("POST", "", { hostname: domain, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } });
            if (made?.success && made.result?.id) return { id: made.result.id };
            return { problem: String(made?.errors?.[0]?.message || have?.errors?.[0]?.message || "Cloudflare did not accept the domain").slice(0, 200) };
        } catch (e) { return { problem: "Cloudflare could not be reached" }; }
    },
    cfRemove: async (id) => {
        const cf = cloudflare();
        if (!cf || !/^[a-f0-9-]{8,64}$/i.test(String(id))) return;
        await fetch(`https://api.cloudflare.com/client/v4/zones/${cf.zone}/custom_hostnames/${id}`, {
            method: "DELETE", headers: { Authorization: `Bearer ${cf.token}` }, signal: AbortSignal.timeout(15000),
        }).catch(() => { });
    },
};

/* ───────────── which domains the API accepts (remembered, refreshed every minute) ───────────── */

let accepted = new Map(); // domain → workspace id, for verified and live domains (and their www twin when it points here)
let loadedAt = 0, loading = null;
const reload = () => {
    if (!loading) {
        loading = (async () => {
            await ensure();
            const rows = await mainQuery("SELECT domain, also, workspace_id FROM workspace_domains WHERE status IN ('verified','live')");
            const next = new Map();
            for (const r of rows || []) { next.set(r.domain, Number(r.workspace_id)); if (r.also) next.set(r.also, Number(r.workspace_id)); }
            accepted = next; loadedAt = Date.now();
        })().catch((e) => { console.error("[site domains] could not load:", e.message); }).finally(() => { loading = null; });
    }
    return loading;
};
const fresh = async () => { if (Date.now() - loadedAt > 60 * 1000) await reload(); };
/** The workspace id whose own domain this is (0 when it is nobody's). */
const workspaceIdOf = async (domain) => { await fresh(); return accepted.get(String(domain).toLowerCase()) || 0; };
/** For the browser-origin check, which cannot wait: answers from memory, and refreshes in the background. */
const allows = (domain) => {
    if (Date.now() - loadedAt > 60 * 1000) reload();
    return accepted.has(String(domain || "").toLowerCase());
};

/* ───────────── the workspace's side ───────────── */

const rowOf = async (workspaceId) => { await ensure(); return (await mainQuery("SELECT * FROM workspace_domains WHERE workspace_id = ?", [Number(workspaceId)]))?.[0] || null; };

/** What Office shows: the domain, where it stands, and the records to add. */
const view = (r, found = null) => {
    if (!r) return { domain: "", status: "", records: [], target: target(), automatic: !!cloudflare() };
    return {
        domain: r.domain, status: r.status, url: `https://${r.domain}`, also: r.also || "", problem: r.last_problem || "",
        checked: r.checked_at, target: target(), automatic: !!cloudflare(),
        records: [
            { key: "proof", type: "TXT", name: `${PROOF_LABEL}.${r.domain}`, value: r.token, found: found ? found.proof : r.status !== "waiting" },
            { key: "point", type: "CNAME", name: r.domain, value: target(), found: found ? found.point : r.status !== "waiting" },
        ],
    };
};

/** Start with a domain (or change to another one). Returns { domain: view } or { problem }. */
const setDomain = async (workspaceId, wanted) => {
    await ensure();
    const id = Number(workspaceId);
    const domain = cleanDomain(wanted);
    if (!domain) return { problem: "That does not look like a domain. Type it like www.yourcompany.com." };
    if (ours(domain)) return { problem: `Addresses ending in ${host.base().host} are chosen in the box above, not here.` };
    const old = await rowOf(id);
    if (old && old.domain === domain) return { domain: view(old) };
    const taken = "That domain is already connected to another workspace.";
    const holder = (await mainQuery("SELECT workspace_id FROM workspace_domains WHERE domain IN (?, ?) OR also IN (?, ?)", [domain, twin(domain), domain, twin(domain)]))?.[0];
    if (holder && Number(holder.workspace_id) !== id) return { problem: taken };
    if (old) await removeDomain(id);
    try {
        await mainQuery("INSERT INTO workspace_domains (domain, workspace_id, token) VALUES (?, ?, ?)", [domain, id, `gbt-site-${crypto.randomBytes(16).toString("hex")}`]);
    } catch (e) {
        if (e && e.code === "ER_DUP_ENTRY") return { problem: taken };
        throw e;
    }
    return { domain: view(await rowOf(id)) };
};

const removeDomain = async (workspaceId) => {
    const r = await rowOf(workspaceId);
    if (!r) return;
    await mainQuery("DELETE FROM workspace_domains WHERE workspace_id = ?", [Number(workspaceId)]);
    for (const cfId of String(r.cf_ids || "").split(",").filter(Boolean)) await io.cfRemove(cfId);
    await reload();
};

/** Does this name point at our website server? (CNAME to the target, or the same IP addresses as the target.) */
const pointsHere = async (name, targetIps) => {
    if ((await io.cname(name)).includes(target())) return true;
    const ips = await io.ips(name);
    return ips.length > 0 && ips.every((ip) => targetIps.includes(ip));
};

/**
 * Looks the records up and moves the domain along: waiting → verified → live, or back when the records stay wrong.
 * Returns the view Office shows.
 */
const check = async (r) => {
    const targetIps = await io.ips(target());
    const proof = (await io.txt(`${PROOF_LABEL}.${r.domain}`)).includes(r.token);
    const point = await pointsHere(r.domain, targetIps);
    const found = { proof, point };
    const set = async (fields) => {
        const keys = Object.keys(fields);
        await mainQuery(`UPDATE workspace_domains SET ${keys.map((k) => `${k} = ?`).join(", ")}, checked_at = NOW() WHERE workspace_id = ?`, [...keys.map((k) => fields[k]), r.workspace_id]);
        Object.assign(r, fields, { checked_at: new Date() });
    };

    if (!proof || !point) {
        const problem = !proof && !point ? "Neither record was found yet." : !proof ? "The TXT record (the proof) was not found yet." : "The domain does not point to the website yet.";
        if (r.status === "waiting") { await set({ last_problem: problem }); return view(r, found); }
        // Was working: give the owner 7 days to put the records back before the domain is let go
        const since = r.bad_since ? new Date(r.bad_since).getTime() : Date.now();
        if (Date.now() - since >= DROP_AFTER_MS) {
            for (const cfId of String(r.cf_ids || "").split(",").filter(Boolean)) await io.cfRemove(cfId);
            await set({ status: "waiting", also: null, cf_ids: null, bad_since: null, verified_at: null, last_problem: `${problem} The domain was disconnected because its records were missing for 7 days.` });
            await reload();
        } else {
            await set({ bad_since: r.bad_since || new Date(), last_problem: `${problem} The domain keeps working for now; it is disconnected if this is not fixed within 7 days.` });
        }
        return view(r, found);
    }

    // Both records are right. The same domain with / without "www." is served too when it points here and nobody else has it.
    let also = null;
    const other = twin(r.domain);
    if (await pointsHere(other, targetIps)) {
        const clash = (await mainQuery("SELECT workspace_id FROM workspace_domains WHERE (domain = ? OR also = ?) AND workspace_id <> ?", [other, other, r.workspace_id]))?.[0];
        if (!clash) also = other;
    }
    const fields = { also, bad_since: null, last_problem: null };
    if (r.status === "waiting") { fields.status = "verified"; fields.verified_at = new Date(); }

    // The secure certificate
    if (cloudflare()) {
        const ids = [];
        for (const d of [r.domain, also].filter(Boolean)) {
            const made = await io.cfAdd(d);
            if (made.id) ids.push(made.id); else fields.last_problem = `The secure certificate could not be requested yet: ${made.problem}`;
        }
        fields.cf_ids = ids.join(",") || null;
    }
    const secure = await io.https(r.domain);
    fields.status = secure ? "live" : "verified";
    await set(fields);
    await reload();
    return view(r, found);
};

const checkWorkspace = async (workspaceId) => { const r = await rowOf(workspaceId); return r ? check(r) : view(null); };

/** A few times a day: look at every domain again. Several API processes may run this; the claim keeps it to one. */
const recheckAll = async () => {
    try {
        await ensure();
        const rows = await mainQuery("SELECT * FROM workspace_domains WHERE checked_at IS NULL OR checked_at < DATE_SUB(NOW(), INTERVAL 5 HOUR) LIMIT 200");
        for (const r of rows || []) {
            const claim = await mainQuery("UPDATE workspace_domains SET checked_at = NOW() WHERE workspace_id = ? AND (checked_at IS NULL OR checked_at < DATE_SUB(NOW(), INTERVAL 5 HOUR))", [r.workspace_id]);
            if (claim?.affectedRows) await check(r).catch((e) => console.error("[site domains] check failed:", r.domain, e.message));
        }
    } catch (e) { console.error("[site domains] recheck failed:", e.message); }
};

let started = false;
const start = () => {
    if (started) return;
    started = true;
    reload();
    setTimeout(recheckAll, 2 * 60 * 1000).unref();
    setInterval(recheckAll, RECHECK_EVERY_MS).unref();
};

module.exports = { io, cleanDomain, twin, target, rowOf, view, setDomain, removeDomain, check, checkWorkspace, workspaceIdOf, allows, recheckAll, start, reload };
