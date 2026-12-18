/**
 * AI Sales Crew (CRM): finds businesses, checks them and writes a personal first email for each, all in the
 * background. Nothing is sent from here: a person reads every draft and approves, edits or skips it.
 *
 *   Agent 01 Lead Finder   Google Places (local businesses), Apollo.io (people by title and company) or a CSV list
 *   Agent 02 Lead Checker  opens each website (is there one? https? mobile? emails, Instagram, LinkedIn on it) and,
 *                          when an Instagram business account is connected in Social, reads the lead's public
 *                          Instagram numbers through Instagram's own business_discovery lookup
 *   Agent 03 DM Writer     Claude scores the lead out of 100 and writes a short email built on what was found
 *   Agent 06 CRM           every lead moves through stages: found → checked → drafted → approved / skipped
 *
 *   crew_settings   k / v: Apollo key (encrypted), what we offer, sender name, Claude model, lowest score to write for
 *   crew_runs       one search: what was asked, where from, how far it got
 *   crew_leads      the businesses found, what the checks saw, the score and the draft
 */
const crypto = require("crypto");
const dns = require("dns").promises;
const net = require("net");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { hasTeamAccess, isManagement } = require("../../../Utils/Security");
const AI = require("../Agents/Agents");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const me = (req) => ({ id: parseInt(req.userdata?.id, 10) || 0, type: parseInt(req.userdata?.type, 10) || 0, team: String(req.userdata?.team || "").toUpperCase(), name: clean(req.userdata?.name || req.userdata?.username || "User", 120) });
const canUse = (u) => hasTeamAccess(u, "SALES");
const canSetUp = (u) => isManagement(u.type);

const GRAPH = "https://graph.facebook.com/v21.0";
const STAGES = ["found", "checked", "drafted", "approved", "skipped"];
const MAX = { places: 60, apollo: 100, csv: 500 };
const PARALLEL = 3;
const DEFAULT_PITCH = "Genius Bridge Technologies is an IT staffing company. We place pre-screened IT professionals (Java, Data Engineering, DevOps, QA, Business Analysis) with US companies, on contract or full time, usually within a week.";

const ensureTables = once(async () => {
    await excuteQuery(`CREATE TABLE IF NOT EXISTS crew_settings (k VARCHAR(40) NOT NULL PRIMARY KEY, v TEXT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS crew_runs (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        query VARCHAR(300) NOT NULL,
        source VARCHAR(10) NOT NULL,
        status VARCHAR(12) NOT NULL DEFAULT 'running',
        found INT NOT NULL DEFAULT 0,
        error VARCHAR(400) NULL,
        created_by INT NOT NULL,
        created_by_name VARCHAR(120) NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_cr_by (created_by)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS crew_leads (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        run_id INT NOT NULL,
        owner_id INT NOT NULL,
        dedupe VARCHAR(190) NOT NULL,
        company VARCHAR(200) NOT NULL,
        person VARCHAR(150) NULL,
        title VARCHAR(200) NULL,
        email VARCHAR(200) NULL,
        phone VARCHAR(60) NULL,
        website VARCHAR(300) NULL,
        address VARCHAR(300) NULL,
        linkedin VARCHAR(300) NULL,
        instagram VARCHAR(100) NULL,
        source VARCHAR(10) NOT NULL,
        stage VARCHAR(10) NOT NULL DEFAULT 'found',
        score INT NULL,
        reason VARCHAR(500) NULL,
        facts MEDIUMTEXT NULL,
        subject VARCHAR(200) NULL,
        draft TEXT NULL,
        note VARCHAR(500) NULL,
        problem VARCHAR(300) NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_cl_owner_dedupe (owner_id, dedupe),
        INDEX idx_cl_run (run_id),
        INDEX idx_cl_stage (owner_id, stage)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/* ───────────────────────── settings ───────────────────────── */

const secret = () => crypto.createHash("sha256").update(`gbt-crew:${process.env.JWT_KEY || ""}`).digest();
const seal = (plain) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", secret(), iv);
    const data = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
    return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
};
const unseal = (stored) => {
    try {
        const [v, iv, tag, data] = String(stored || "").split(":");
        if (v !== "v1") return "";
        const d = crypto.createDecipheriv("aes-256-gcm", secret(), Buffer.from(iv, "base64"));
        d.setAuthTag(Buffer.from(tag, "base64"));
        return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
    } catch { return ""; }
};
const MODELS = ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"];
const settings = async () => {
    const rows = Object.fromEntries(((await excuteQuery("SELECT k, v FROM crew_settings")) || []).map((r) => [r.k, r.v]));
    return {
        apolloKey: unseal(rows.apollo_key),
        pitch: rows.pitch || DEFAULT_PITCH,
        sender: rows.sender || "",
        model: MODELS.includes(rows.model) ? rows.model : "claude-sonnet-5-5",
        minScore: Math.min(100, Math.max(0, parseInt(rows.min_score ?? "50", 10) || 0)),
    };
};
const claudeKey = async () => { try { return (await AI.settingsOf())?.claude?.key || ""; } catch { return ""; } };

/** The Instagram business account connected in Social (its id and token), if any. */
const instagramAccount = async () => {
    try { return await require("../Social/Social").instagramCreds(); } catch { return null; }
};

/* ───────────────────────── small helpers ───────────────────────── */

const TIMEOUT = 12000;
const getJson = async (url, opt = {}) => {
    const res = await fetch(url, { ...opt, signal: AbortSignal.timeout(opt.timeout || TIMEOUT) });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 200) }; }
    if (!res.ok || data.error) {
        const m = data.error?.message || data.error_description || data.message || data.error || data.raw || `answered ${res.status}`;
        const e = new Error(String(typeof m === "string" ? m : JSON.stringify(m)).slice(0, 300)); e.status = res.status; throw e;
    }
    return data;
};
const hostOf = (u) => { try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const dedupeOf = (l) => (hostOf(l.website) || `${String(l.company).toLowerCase()}|${String(l.address || l.person || "").toLowerCase()}`).slice(0, 190);
const igHandle = (v) => {
    const m = String(v || "").match(/instagram\.com\/([A-Za-z0-9._]{1,30})/i);
    const h = (m ? m[1] : String(v || "").replace(/^@/, "")).trim();
    return /^[A-Za-z0-9._]{1,30}$/.test(h) && !["p", "reel", "explore", "accounts", "stories"].includes(h.toLowerCase()) ? h : "";
};

/** Only public internet addresses: never this server or the office network. */
const privateIp = (ip) => {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split(".").map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
    }
    const s = ip.toLowerCase();
    return s === "::1" || s === "::" || s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe80") || s.startsWith("::ffff:127.") || s.startsWith("::ffff:10.") || s.startsWith("::ffff:192.168.");
};
const safeUrl = async (u) => {
    let url;
    try { url = new URL(/^https?:/i.test(u) ? u : `https://${u}`); } catch { return null; }
    if (!/^https?:$/.test(url.protocol)) return null;
    try {
        const all = await dns.lookup(url.hostname, { all: true });
        if (!all.length || all.some((a) => privateIp(a.address))) return null;
    } catch { return null; }
    return url;
};

/* ───────────────────────── Agent 01: Lead Finder ───────────────────────── */

/** Google adds ?utm_source=… to many website links: keep the plain address. */
const noTracking = (u) => {
    try {
        const url = new URL(u);
        [...url.searchParams.keys()].filter((k) => /^(utm_|gclid|fbclid)/i.test(k)).forEach((k) => url.searchParams.delete(k));
        return url.href.replace(/\?$/, "");
    } catch { return u || ""; }
};

const findPlaces = async (query, limit) => {
    const key = process.env.GOOGLE_PLACES_API_KEY;
    if (!key) throw new Error("Google Places is not set up on the server (GOOGLE_PLACES_API_KEY).");
    const out = [];
    let pageToken = "";
    for (let page = 0; page < 3 && out.length < limit; page++) {
        const r = await getJson("https://places.googleapis.com/v1/places:searchText", {
            method: "POST",
            headers: {
                "Content-Type": "application/json", "X-Goog-Api-Key": key,
                "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.websiteUri,places.internationalPhoneNumber,places.rating,places.userRatingCount,places.businessStatus,places.primaryTypeDisplayName,nextPageToken",
            },
            body: JSON.stringify({ textQuery: query, pageSize: 20, languageCode: "en", ...(pageToken ? { pageToken } : {}) }),
        });
        for (const p of r.places || []) {
            if (p.businessStatus && p.businessStatus !== "OPERATIONAL") continue;
            out.push({
                company: p.displayName?.text || "", website: noTracking(p.websiteUri), phone: p.internationalPhoneNumber || "", address: p.formattedAddress || "",
                facts: { google: { rating: p.rating ?? null, reviews: p.userRatingCount ?? 0, type: p.primaryTypeDisplayName?.text || "" } },
            });
        }
        pageToken = r.nextPageToken || "";
        if (!pageToken) break;
        await new Promise((res) => setTimeout(res, 1500)); // Google needs a moment before the next page is ready
    }
    return out.slice(0, limit);
};

const findApollo = async (query, limit, apiKey) => {
    if (!apiKey) throw new Error("Add your Apollo.io API key in Crew settings first.");
    const out = [];
    for (let page = 1; out.length < limit && page <= 4; page++) {
        const r = await getJson("https://api.apollo.io/api/v1/mixed_people/search", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Cache-Control": "no-cache", "X-Api-Key": apiKey },
            body: JSON.stringify({ q_keywords: query, page, per_page: 25 }),
        });
        const people = r.people || [];
        for (const p of people) {
            const o = p.organization || {};
            const email = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(p.email || "") ? p.email : "";
            out.push({
                company: o.name || p.organization_name || "", person: [p.first_name, p.last_name].filter(Boolean).join(" ") || p.name || "",
                title: p.title || "", email, website: o.website_url || "", linkedin: p.linkedin_url || "",
                address: [p.city, p.state, p.country].filter(Boolean).join(", "),
                facts: { apollo: { industry: o.industry || "", employees: o.estimated_num_employees || null, company_linkedin: o.linkedin_url || "", seniority: p.seniority || "" } },
            });
        }
        if (people.length < 25) break;
    }
    return out.filter((x) => x.company).slice(0, limit);
};

/* ───────────────────────── Agent 02: Lead Checker ───────────────────────── */

const visibleText = (html) => html
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

const checkWebsite = async (site) => {
    if (!site) return { has: false };
    const url = await safeUrl(site);
    if (!url) return { has: true, opens: false, problem: "The address is not a public website." };
    try {
        const t0 = Date.now();
        const res = await fetch(url.href, { redirect: "follow", signal: AbortSignal.timeout(10000), headers: { "User-Agent": "Mozilla/5.0 (compatible; GBT-Office-LeadCheck/1.0)", Accept: "text/html" } });
        const ms = Date.now() - t0;
        const html = (await res.text()).slice(0, 600000);
        const finalUrl = res.url || url.href;
        const pick = (re) => (html.match(re) || [])[1] || "";
        const emails = [...new Set((html.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])
            .map((e) => e.toLowerCase()).filter((e) => !/\.(png|jpe?g|gif|svg|webp)$/.test(e) && !/example\.|sentry|wixpress|domain\.com/.test(e)))].slice(0, 5);
        const ig = [...new Set((html.match(/instagram\.com\/[A-Za-z0-9._]{1,30}/gi) || []).map(igHandle).filter(Boolean))][0] || "";
        const li = (html.match(/https?:\/\/(?:[a-z]+\.)?linkedin\.com\/(?:company|in)\/[A-Za-z0-9_\-%.]+/i) || [])[0] || "";
        const years = (html.match(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(20\d\d)/i) || [])[1] || "";
        const text = visibleText(html);
        return {
            has: true, opens: res.ok, status: res.status, https: finalUrl.startsWith("https:"), ms,
            title: clean(visibleText(pick(/<title[^>]*>([\s\S]*?)<\/title>/i)), 150),
            description: clean(pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i), 300),
            mobile: /<meta[^>]+name=["']viewport["']/i.test(html),
            booking: /book (now|online|an? appointment)|appointment|reserve|order online|add to cart|checkout/i.test(text),
            contactForm: /<form[\s\S]{0,4000}(email|phone|message)/i.test(html),
            copyright: years ? Number(years) : null,
            words: text.split(" ").length,
            emails, instagram: ig, linkedin: li,
            sample: text.slice(0, 1200),
        };
    } catch (e) {
        return { has: true, opens: false, problem: /timeout|aborted/i.test(String(e?.message)) ? "The website did not answer in 10 seconds." : "The website could not be opened." };
    }
};

const checkInstagram = async (handle, acct) => {
    if (!handle || !acct?.account || !acct?.token) return null;
    const fields = `business_discovery.username(${handle}){username,name,biography,website,followers_count,follows_count,media_count,media.limit(6){caption,like_count,comments_count,timestamp,media_type,permalink}}`;
    try {
        const r = await getJson(`${GRAPH}/${encodeURIComponent(acct.account)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(acct.token)}`);
        const b = r.business_discovery || {};
        const posts = (b.media?.data || []).map((m) => ({ caption: clean(m.caption, 220), likes: m.like_count ?? null, comments: m.comments_count ?? null, at: m.timestamp, type: m.media_type, link: m.permalink }));
        const last = posts[0]?.at ? Math.round((Date.now() - new Date(posts[0].at).getTime()) / 86400000) : null;
        return { username: b.username, name: b.name, bio: clean(b.biography, 300), website: b.website || "", followers: b.followers_count ?? null, following: b.follows_count ?? null, posts: b.media_count ?? null, days_since_last_post: last, recent: posts };
    } catch (e) {
        // personal accounts and private accounts cannot be read: that is an answer too
        return { username: handle, unreadable: /expired|access token|OAuth/i.test(e.message) ? "The Instagram login in Social has expired: reconnect it" : /not.*business|cannot be found|does not exist|Invalid user/i.test(e.message) ? "Not a business account, or not found" : "Could not be read" };
    }
};

/* ───────────────────────── Agent 03: scorer and writer (Claude) ───────────────────────── */

const WRITER = (s) => `You are the research and writing assistant of a B2B sales team.
What our company offers:
${s.pitch}

You get what our checks found about ONE business. Do two things:
1. Score from 0 to 100 how good a lead it is for what we offer, from the facts only. 80+ is a hot lead.
2. Write the first cold email to them.

Rules for the email:
- 70 to 120 words, plain text, friendly and direct, no hype, no emojis, no bullet lists.
- Open with ONE specific, true observation taken from the facts (their website, Instagram, reviews, a recent post). Never invent facts, numbers or names that are not in the facts.
- Link that observation to how we can help, then ask one simple question or suggest a short 15-minute call.
- Use the person's first name if we have it, otherwise "Hi there".
- End with: ${s.sender ? `"${s.sender}"` : "the sender's name left as [Your name]"}.
- Subject: under 8 words, specific to them, no clickbait.

Answer with JSON only, no other text:
{"score": <0-100>, "reason": "<one short sentence: why this score>", "subject": "<subject>", "email": "<the email, with \\n between paragraphs>"}`;

const parseJson = (text) => {
    const m = String(text || "").match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { return JSON.parse(m[0]); } catch { return null; }
};
const askWriter = async (key, s, lead, facts) => {
    const client = AI.claudeClient(key);
    const brief = { business: lead.company, person: lead.person || null, title: lead.title || null, location: lead.address || null, has_email: !!lead.email, ...facts };
    const res = await client.messages.create({
        model: s.model, max_tokens: 1200, system: WRITER(s),
        messages: [{ role: "user", content: `Facts about the business (JSON):\n${JSON.stringify(brief).slice(0, 9000)}` }],
    });
    if (res.stop_reason === "refusal") throw new Error("Claude declined to write for this lead.");
    const out = parseJson((res.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n"));
    if (!out || out.score === undefined) throw new Error("Claude's answer could not be read.");
    return {
        score: Math.max(0, Math.min(100, Math.round(Number(out.score) || 0))),
        reason: clean(out.reason, 480),
        subject: clean(out.subject, 190),
        email: String(out.email || "").replace(/\r/g, "").trim().slice(0, 4000),
    };
};

/* ───────────────────────── the crew at work ───────────────────────── */

const stopped = async (runId) => (await excuteQuery("SELECT status FROM crew_runs WHERE id = ?", [runId]))?.[0]?.status !== "running";

const workOne = async (lead, ctx) => {
    let facts = {};
    try { facts = JSON.parse(lead.facts || "{}"); } catch { facts = {}; }
    // Agent 02
    const web = await checkWebsite(lead.website);
    facts.website = web;
    const handle = igHandle(lead.instagram) || web.instagram || "";
    const ig = await checkInstagram(handle, ctx.ig);
    if (ig) facts.instagram = ig;
    const email = lead.email || web.emails?.[0] || "";
    await excuteQuery("UPDATE crew_leads SET stage = 'checked', facts = ?, email = ?, instagram = ?, linkedin = COALESCE(NULLIF(linkedin, ''), ?), problem = NULL WHERE id = ?",
        [JSON.stringify(facts), email || null, handle || null, web.linkedin || null, lead.id]);
    // Agent 03
    if (!ctx.key) { await excuteQuery("UPDATE crew_leads SET problem = ? WHERE id = ?", ["Claude is not set up in AI Hub, so no score or email.", lead.id]); return; }
    const w = await askWriter(ctx.key, ctx.s, { ...lead, email }, facts);
    const write = w.score >= ctx.s.minScore;
    await excuteQuery("UPDATE crew_leads SET stage = ?, score = ?, reason = ?, subject = ?, draft = ? WHERE id = ?",
        [write ? "drafted" : "checked", w.score, w.reason, write ? w.subject : null, write ? w.email : null, lead.id]);
};

const runCrew = async (runId, ownerId, found) => {
    try {
        const s = await settings();
        // Agent 01: save what was found (a business already in this person's list is not added again)
        let added = 0;
        for (const f of found) {
            const r = await excuteQuery(
                `INSERT IGNORE INTO crew_leads (run_id, owner_id, dedupe, company, person, title, email, phone, website, address, linkedin, instagram, source, facts)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [runId, ownerId, dedupeOf(f), clean(f.company, 200), clean(f.person, 150) || null, clean(f.title, 200) || null, clean(f.email, 200) || null,
                    clean(f.phone, 60) || null, clean(f.website, 300) || null, clean(f.address, 300) || null, clean(f.linkedin, 300) || null,
                    igHandle(f.instagram) || null, f.source, JSON.stringify(f.facts || {})]);
            added += r?.affectedRows ? 1 : 0;
        }
        await excuteQuery("UPDATE crew_runs SET found = ? WHERE id = ?", [added, runId]);
        const ctx = { s, key: await claudeKey(), ig: await instagramAccount() };
        const leads = await excuteQuery("SELECT * FROM crew_leads WHERE run_id = ? AND stage = 'found' ORDER BY id", [runId]);
        // Agents 02 and 03, a few at a time
        let i = 0;
        const worker = async () => {
            while (i < leads.length) {
                const lead = leads[i++]; // take it before any wait, so two workers never share (or overrun) one
                if (await stopped(runId)) return;
                try { await workOne(lead, ctx); }
                catch (e) {
                    const m = String(e?.message || e);
                    await excuteQuery("UPDATE crew_leads SET problem = ? WHERE id = ?", [clean(m, 290), lead.id]).catch(() => {});
                    // a key problem stops everything: no point trying the rest
                    if (/api[_ -]?key|authentication|credit balance|permission/i.test(m)) {
                        await excuteQuery("UPDATE crew_runs SET status = 'failed', error = ? WHERE id = ?", [clean(`Claude: ${m}`, 390), runId]);
                        return;
                    }
                }
            }
        };
        await Promise.all(Array.from({ length: PARALLEL }, worker));
        await excuteQuery("UPDATE crew_runs SET status = 'done' WHERE id = ? AND status IN ('running', 'stopping')", [runId]);
    } catch (e) {
        await excuteQuery("UPDATE crew_runs SET status = 'failed', error = ? WHERE id = ?", [clean(e?.message || e, 390), runId]).catch(() => {});
    }
};

/* ───────────────────────── what the screen asks ───────────────────────── */

const scope = (u) => (isManagement(u.type) ? { sql: "1 = 1", args: [] } : { sql: "owner_id = ?", args: [u.id] });
const runScope = (u) => (isManagement(u.type) ? { sql: "1 = 1", args: [] } : { sql: "created_by = ?", args: [u.id] });

const runView = async (r) => {
    const c = Object.fromEntries(((await excuteQuery("SELECT stage, COUNT(*) n FROM crew_leads WHERE run_id = ? GROUP BY stage", [r.id])) || []).map((x) => [x.stage, Number(x.n)]));
    const hot = Number((await excuteQuery("SELECT COUNT(*) n FROM crew_leads WHERE run_id = ? AND score >= 80", [r.id]))?.[0]?.n || 0);
    const total = STAGES.reduce((n, k) => n + (c[k] || 0), 0);
    return {
        id: r.id, query: r.query, source: r.source, status: r.status, error: r.error, by: r.created_by_name, at: r.created_at,
        found: total, checked: total - (c.found || 0), drafted: (c.drafted || 0) + (c.approved || 0) + (c.skipped || 0), hot,
    };
};
const leadView = (l) => {
    let facts = {};
    try { facts = JSON.parse(l.facts || "{}"); } catch { facts = {}; }
    return {
        id: l.id, run_id: l.run_id, company: l.company, person: l.person, title: l.title, email: l.email, phone: l.phone, website: l.website,
        address: l.address, linkedin: l.linkedin, instagram: l.instagram, source: l.source, stage: l.stage, score: l.score, reason: l.reason,
        subject: l.subject, draft: l.draft, note: l.note, problem: l.problem, at: l.created_at,
        web: facts.website ? { has: facts.website.has, opens: facts.website.opens, https: facts.website.https, mobile: facts.website.mobile, booking: facts.website.booking, title: facts.website.title, problem: facts.website.problem } : null,
        ig: facts.instagram ? { username: facts.instagram.username, followers: facts.instagram.followers, posts: facts.instagram.posts, days: facts.instagram.days_since_last_post, unreadable: facts.instagram.unreadable } : null,
        google: facts.google || null, apollo: facts.apollo || null,
    };
};

const CrewInit = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "AI Sales Crew is for the Sales team and management.", 403);
    await ensureTables();
    // a server restart in the middle of a search leaves it "running": close it
    await excuteQuery("UPDATE crew_runs SET status = 'stopped' WHERE status IN ('running', 'stopping') AND updated_at < (NOW() - INTERVAL 20 MINUTE)");
    const s = await settings();
    const rs = runScope(u), ls = scope(u);
    const runs = await Promise.all(((await excuteQuery(`SELECT * FROM crew_runs WHERE ${rs.sql} ORDER BY id DESC LIMIT 15`, rs.args)) || []).map(runView));
    const stages = Object.fromEntries(((await excuteQuery(`SELECT stage, COUNT(*) n FROM crew_leads WHERE ${ls.sql} GROUP BY stage`, ls.args)) || []).map((x) => [x.stage, Number(x.n)]));
    const ig = await instagramAccount();
    return ok(reply, {
        runs, stages, canSetUp: canSetUp(u),
        ready: { places: !!process.env.GOOGLE_PLACES_API_KEY, apollo: !!s.apolloKey, claude: !!(await claudeKey()), instagram: !!ig?.account },
        settings: canSetUp(u) ? { pitch: s.pitch, sender: s.sender, model: s.model, minScore: s.minScore, apollo: s.apolloKey ? `…${s.apolloKey.slice(-4)}` : "" } : { sender: s.sender },
        models: MODELS,
    });
};

const CrewSaveSettings = async (req, reply) => {
    const u = me(req);
    if (!canSetUp(u)) return fail(reply, "Only Admin, HR and Managers can change the crew settings.", 403);
    await ensureTables();
    const d = body(req);
    const put = (k, v) => excuteQuery("INSERT INTO crew_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, v]);
    if (d.pitch !== undefined) await put("pitch", String(d.pitch || "").trim().slice(0, 2000) || DEFAULT_PITCH);
    if (d.sender !== undefined) await put("sender", clean(d.sender, 200));
    if (d.model !== undefined && MODELS.includes(d.model)) await put("model", d.model);
    if (d.minScore !== undefined) await put("min_score", String(Math.min(100, Math.max(0, parseInt(d.minScore, 10) || 0))));
    if (d.apollo !== undefined && !String(d.apollo).startsWith("…")) await put("apollo_key", String(d.apollo).trim() ? seal(String(d.apollo).trim().slice(0, 200)) : "");
    return ok(reply, {}, "Crew settings saved.");
};

const startRun = async (u, query, source) => {
    const r = await excuteQuery("INSERT INTO crew_runs (query, source, created_by, created_by_name) VALUES (?, ?, ?, ?)", [query, source, u.id, u.name]);
    return r.insertId;
};

const CrewStart = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    const query = clean(d.query, 300);
    const source = d.source === "apollo" ? "apollo" : "places";
    const limit = Math.min(MAX[source], Math.max(1, parseInt(d.limit, 10) || 20));
    if (query.length < 3) return fail(reply, "Type who to look for, for example \"dentists in Dallas TX\".");
    const busy = (await excuteQuery("SELECT id FROM crew_runs WHERE created_by = ? AND status = 'running' AND updated_at > (NOW() - INTERVAL 20 MINUTE) LIMIT 1", [u.id]))?.[0];
    if (busy) return fail(reply, "Your crew is still working on the last search. Wait for it, or stop it.");
    const s = await settings();
    let found;
    try { found = source === "apollo" ? await findApollo(query, limit, s.apolloKey) : await findPlaces(query, limit); }
    catch (e) { return fail(reply, `${source === "apollo" ? "Apollo" : "Google Places"}: ${e.message}`); }
    if (!found.length) return fail(reply, "Nothing was found for that. Try other words or a bigger area.");
    const runId = await startRun(u, query, source);
    runCrew(runId, u.id, found.map((f) => ({ ...f, source })));
    return ok(reply, { id: runId }, `Found ${found.length}. The crew is checking them now.`);
};

const CrewImport = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, MAX.csv).map((x) => ({
        company: clean(x.company, 200), person: clean(x.person, 150), title: clean(x.title, 200), email: clean(x.email, 200), phone: clean(x.phone, 60),
        website: clean(x.website, 300), address: clean(x.address, 300), linkedin: clean(x.linkedin, 300), instagram: clean(x.instagram, 100), source: "csv",
    })).filter((x) => x.company);
    if (!rows.length) return fail(reply, "No rows with a company name were found in the file.");
    const runId = await startRun(u, clean(d.name || "Imported list", 300), "csv");
    runCrew(runId, u.id, rows);
    return ok(reply, { id: runId }, `${rows.length} imported. The crew is checking them now.`);
};

const CrewRun = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const rs = runScope(u);
    const r = (await excuteQuery(`SELECT * FROM crew_runs WHERE id = ? AND ${rs.sql}`, [parseInt(body(req).id, 10) || 0, ...rs.args]))?.[0];
    return r ? ok(reply, await runView(r)) : fail(reply, "Search not found");
};

const CrewStop = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const rs = runScope(u);
    await excuteQuery(`UPDATE crew_runs SET status = 'stopped' WHERE id = ? AND status = 'running' AND ${rs.sql}`, [parseInt(body(req).id, 10) || 0, ...rs.args]);
    return ok(reply, {}, "Stopped. What was already checked stays.");
};

const CrewLeads = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    const ls = scope(u);
    const where = [ls.sql], args = [...ls.args];
    if (parseInt(d.run, 10)) { where.push("run_id = ?"); args.push(parseInt(d.run, 10)); }
    if (STAGES.includes(d.stage)) { where.push("stage = ?"); args.push(d.stage); }
    if (d.hot) where.push("score >= 80");
    if (clean(d.q, 80)) { where.push("(company LIKE ? OR person LIKE ? OR email LIKE ? OR address LIKE ?)"); const q = `%${clean(d.q, 80)}%`; args.push(q, q, q, q); }
    const rows = await excuteQuery(`SELECT * FROM crew_leads WHERE ${where.join(" AND ")} ORDER BY (score IS NULL), score DESC, id DESC LIMIT 500`, args);
    return ok(reply, { leads: (rows || []).map(leadView) });
};

const myLead = async (u, id) => {
    const ls = scope(u);
    return (await excuteQuery(`SELECT * FROM crew_leads WHERE id = ? AND ${ls.sql}`, [parseInt(id, 10) || 0, ...ls.args]))?.[0] || null;
};

const CrewLeadSave = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    const l = await myLead(u, d.id);
    if (!l) return fail(reply, "Lead not found");
    const stage = ["drafted", "approved", "skipped"].includes(d.stage) ? d.stage : l.stage;
    const subject = d.subject !== undefined ? clean(d.subject, 190) : l.subject;
    const draft = d.draft !== undefined ? String(d.draft || "").replace(/\r/g, "").trim().slice(0, 4000) : l.draft;
    const email = d.email !== undefined ? clean(d.email, 200) : l.email;
    if (stage === "approved" && !(subject && draft)) return fail(reply, "Write a subject and the email first.");
    await excuteQuery("UPDATE crew_leads SET stage = ?, subject = ?, draft = ?, email = ?, note = ? WHERE id = ?",
        [stage, subject || null, draft || null, email || null, d.note !== undefined ? clean(d.note, 490) : l.note, l.id]);
    return ok(reply, leadView({ ...l, stage, subject, draft, email }), stage === "approved" ? "Approved." : stage === "skipped" ? "Skipped." : "Saved.");
};

const CrewLeadRedo = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const l = await myLead(u, body(req).id);
    if (!l) return fail(reply, "Lead not found");
    const ctx = { s: await settings(), key: await claudeKey(), ig: await instagramAccount() };
    if (!ctx.key) return fail(reply, "Install Claude in AI Hub first.");
    try {
        await excuteQuery("UPDATE crew_leads SET stage = 'found', problem = NULL WHERE id = ?", [l.id]);
        await workOne({ ...l, stage: "found" }, { ...ctx, s: { ...ctx.s, minScore: 0 } }); // asked for by a person: always write
    } catch (e) {
        await excuteQuery("UPDATE crew_leads SET problem = ? WHERE id = ?", [clean(e?.message || e, 290), l.id]).catch(() => {});
        return fail(reply, `Could not redo it: ${e.message}`);
    }
    const fresh = await myLead(u, l.id);
    return ok(reply, leadView(fresh), "Checked again and rewritten.");
};

const CrewLeadRemove = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const l = await myLead(u, body(req).id);
    if (!l) return fail(reply, "Lead not found");
    await excuteQuery("DELETE FROM crew_leads WHERE id = ?", [l.id]);
    return ok(reply, {}, "Removed.");
};

module.exports = {
    CrewInit, CrewSaveSettings, CrewStart, CrewImport, CrewRun, CrewStop, CrewLeads, CrewLeadSave, CrewLeadRedo, CrewLeadRemove,
    // shared with the candidate crew (CandidateCrew.js)
    shared: { body, ok, fail, clean, me, canUse, canSetUp, ensureTables, seal, unseal, claudeKey, getJson, safeUrl, visibleText, parseJson, hostOf, MODELS },
};
