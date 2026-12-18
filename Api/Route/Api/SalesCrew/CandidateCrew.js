/**
 * AI Sales Crew, Candidates mode: finds US IT professionals' resumes, reads them, scores them for the roles we place
 * and writes a first LinkedIn note, email and WhatsApp message. Nothing is sent from here: a person approves, edits or
 * skips each one, then moves the good ones into Sales (which starts their Pipeline record).
 *
 *   Agent 01 Candidate Finder  public resumes on the web (through a search API: Brave or Serper), Apollo.io people
 *                              search (title + US location), CV files (PDF / Word) or a CSV list exported from
 *                              Obra, Monster, Dice or Indeed
 *   Agent 02 Resume Reader     opens each resume (respecting robots.txt; never LinkedIn or any page behind a login),
 *                              skips pages that are not a resume before any AI is spent, finds the published contacts
 *   Agent 03 Scorer & Writer   Claude reads the resume once: the details, a fit score out of 100, and the messages
 *   Agent 06 CRM               found → read → drafted → approved → moved (into Sales) / skipped
 *
 * The AI is told never to guess or mention race, nationality, ethnicity, religion, age, gender or anything similar,
 * and there is no filter for them: who the company reaches is decided by its messages and channels, not by profiling.
 *
 *   cand_runs   one search: what was asked, where from, how far it got, what the AI cost
 *   cand_leads  the people found, what the resume says, the score and the drafts
 */
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { isManagement } = require("../../../Utils/Security");
const AI = require("../Agents/Agents");
const { shared: X } = require("./SalesCrew");
const { docxText, pdfText, cleanText } = require("../AutoApply/AutoApply");

const { body, ok, fail, clean, me, canUse, canSetUp, seal, unseal, claudeKey, getJson, safeUrl, visibleText, parseJson, hostOf } = X;

const STAGES = ["found", "read", "drafted", "approved", "moved", "skipped"];
const MAX = { web: 50, apollo: 100, file: 20, csv: 500 };
const PARALLEL = 3;
const MAX_FILE = 5 * 1024 * 1024;
const UA = "Mozilla/5.0 (compatible; GBT-Office-ResumeReader/1.0)";

const DEFAULT_PITCH = "Genius Bridge Technologies helps IT professionals in the US land their next job: we build a strong resume, market the profile directly to US recruiters and hiring managers, and prepare the candidate for interviews until they are placed.";
const DEFAULT_ROLES = "Java, Python, .NET, Full Stack, Data Engineering, Data Analyst, DevOps / Cloud, QA / Testing, Business Analyst, Salesforce, Project Manager";

/** Claude prices in $ per million tokens (input, output), for the estimate shown before a search and the cost after. */
const PRICE = (() => {
    try { const m = require("../Apply/AiAnswers").MODELS; return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { in: v.in, out: v.out }])); } catch { return {}; }
})();
const MODELS = Object.keys(PRICE).length ? Object.keys(PRICE) : X.MODELS;
const AVG = { in: 4800, out: 750 }; // tokens for one resume (system + resume in; details + three messages out)
const perResume = (model) => { const p = PRICE[model]; return p ? (AVG.in * p.in + AVG.out * p.out) / 1e6 : null; };
const costOf = (model, usage) => { const p = PRICE[model]; return p && usage ? ((usage.input_tokens || 0) * p.in + (usage.output_tokens || 0) * p.out) / 1e6 : 0; };

const ensureTables = once(async () => {
    await X.ensureTables(); // crew_settings
    await excuteQuery(`CREATE TABLE IF NOT EXISTS cand_runs (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        query VARCHAR(300) NOT NULL,
        source VARCHAR(10) NOT NULL,
        status VARCHAR(12) NOT NULL DEFAULT 'running',
        found INT NOT NULL DEFAULT 0,
        cost DECIMAL(10,4) NOT NULL DEFAULT 0,
        error VARCHAR(400) NULL,
        created_by INT NOT NULL,
        created_by_name VARCHAR(120) NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_cdr_by (created_by)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS cand_leads (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        run_id INT NOT NULL,
        owner_id INT NOT NULL,
        dedupe VARCHAR(190) NOT NULL,
        source VARCHAR(10) NOT NULL,
        url VARCHAR(500) NULL,
        name VARCHAR(150) NULL,
        headline VARCHAR(250) NULL,
        location VARCHAR(200) NULL,
        email VARCHAR(200) NULL,
        phone VARCHAR(60) NULL,
        linkedin VARCHAR(300) NULL,
        years DECIMAL(4,1) NULL,
        current_title VARCHAR(200) NULL,
        current_company VARCHAR(200) NULL,
        current_since VARCHAR(20) NULL,
        visa VARCHAR(120) NULL,
        looking VARCHAR(300) NULL,
        skills TEXT NULL,
        profile MEDIUMTEXT NULL,
        resume MEDIUMTEXT NULL,
        stage VARCHAR(10) NOT NULL DEFAULT 'found',
        score INT NULL,
        reason VARCHAR(500) NULL,
        li_note VARCHAR(400) NULL,
        subject VARCHAR(200) NULL,
        email_body TEXT NULL,
        whatsapp VARCHAR(700) NULL,
        note VARCHAR(500) NULL,
        problem VARCHAR(300) NULL,
        sales_id INT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_cdl_owner_dedupe (owner_id, dedupe),
        INDEX idx_cdl_run (run_id),
        INDEX idx_cdl_stage (owner_id, stage)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/* ───────────────────────── settings ───────────────────────── */

const settings = async () => {
    const rows = Object.fromEntries(((await excuteQuery("SELECT k, v FROM crew_settings")) || []).map((r) => [r.k, r.v]));
    return {
        provider: rows.search_provider === "serper" ? "serper" : "brave",
        searchKey: unseal(rows.search_key),
        apolloKey: unseal(rows.apollo_key),
        pitch: rows.cand_pitch || DEFAULT_PITCH,
        roles: rows.cand_roles || DEFAULT_ROLES,
        sender: rows.cand_sender || rows.sender || "",
        model: MODELS.includes(rows.cand_model) ? rows.cand_model : (MODELS.includes("claude-haiku-5-5") ? "claude-haiku-5-5" : MODELS[0]),
        minScore: Math.min(100, Math.max(0, parseInt(rows.cand_min_score ?? "50", 10) || 0)),
    };
};

/* ───────────────────────── Agent 01: Candidate Finder ───────────────────────── */

/** Sites never read: job boards and networks that forbid it or need a login, and resume template / advice sites. */
const NEVER = [
    "linkedin.com", "indeed.com", "glassdoor.com", "ziprecruiter.com", "monster.com", "dice.com", "careerbuilder.com", "simplyhired.com",
    "facebook.com", "instagram.com", "x.com", "twitter.com", "youtube.com", "reddit.com", "quora.com", "pinterest.com", "tiktok.com",
    "scribd.com", "slideshare.net", "issuu.com", "wikipedia.org", "coursera.org", "udemy.com", "medium.com",
    "zety.com", "resumegenius.com", "livecareer.com", "myperfectresume.com", "resume.io", "novoresume.com", "kickresume.com",
    "beamjobs.com", "resumeworded.com", "enhancv.com", "hiration.com", "resumebuilder.com", "resume-now.com", "qwikresume.com",
    "velvetjobs.com", "resumecat.com", "resumelab.com", "jobhero.com", "resumekraft.com", "visualcv.com", "cvmaker.com", "resumake.io",
    "careerperfect.com", "thebalancemoney.com", "themuse.com", "indeed.co", "jobscan.co", "teal.com", "tealhq.com", "flexjobs.com",
];
const blocked = (u) => { const h = hostOf(u); return !h || NEVER.some((d) => h === d || h.endsWith(`.${d}`)) || /\/(jobs?|careers?|templates?|samples?|examples?)\//i.test(u); };

/** "Java Developer, Texas" → role "Java Developer", place "Texas". */
const split = (q) => {
    const [role, ...rest] = String(q).split(/,| in /i);
    return { role: clean(role, 120), place: clean(rest.join(" "), 120) };
};
const queriesFor = (q) => {
    const { role, place } = split(q);
    const where = place ? ` "${place}"` : ' "United States"';
    const not = " -template -sample -examples -jobs -hiring -salary";
    return [
        `"${role}" resume${where}${not}`,
        `intitle:resume "${role}"${where} filetype:pdf`,
        `"${role}" "work experience" "skills" resume${where}${not}`,
        `"${role}" "curriculum vitae"${where}${not}`,
    ];
};

const searchWeb = async (s, q) => {
    if (s.provider === "serper") {
        const r = await getJson("https://google.serper.dev/search", {
            method: "POST", headers: { "Content-Type": "application/json", "X-API-KEY": s.searchKey }, body: JSON.stringify({ q, gl: "us", hl: "en", num: 20 }),
        });
        return (r.organic || []).map((x) => ({ url: x.link, title: x.title, snippet: x.snippet }));
    }
    const r = await getJson(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=20&country=us&search_lang=en&safesearch=strict`, {
        headers: { Accept: "application/json", "X-Subscription-Token": s.searchKey },
    });
    return (r.web?.results || []).map((x) => ({ url: x.url, title: visibleText(x.title || ""), snippet: visibleText(x.description || "") }));
};

const findWeb = async (query, limit, s) => {
    if (!s.searchKey) throw new Error("Add a web search API key (Brave or Serper) in Crew settings first.");
    const out = [], seen = new Set();
    for (const q of queriesFor(query)) {
        if (out.length >= limit) break;
        let rows = [];
        try { rows = await searchWeb(s, q); } catch (e) { if (!out.length && q === queriesFor(query)[0]) throw e; continue; }
        for (const r of rows) {
            const key = String(r.url || "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
            if (!r.url || seen.has(key) || blocked(r.url)) continue;
            seen.add(key);
            out.push({ url: r.url, headline: clean(r.title, 250), facts: { snippet: clean(r.snippet, 400) } });
            if (out.length >= limit) break;
        }
    }
    return out;
};

const findApollo = async (query, limit, key) => {
    if (!key) throw new Error("Add your Apollo.io API key in Crew settings first.");
    const { role, place } = split(query);
    const out = [];
    for (let page = 1; out.length < limit && page <= 4; page++) {
        const r = await getJson("https://api.apollo.io/api/v1/mixed_people/search", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Cache-Control": "no-cache", "X-Api-Key": key },
            body: JSON.stringify({ q_keywords: role, person_locations: [place ? `${place}, United States` : "United States"], page, per_page: 25 }),
        });
        const people = r.people || [];
        for (const p of people) {
            const name = [p.first_name, p.last_name].filter(Boolean).join(" ") || p.name || "";
            if (!name) continue;
            const jobs = (p.employment_history || []).slice(0, 8).map((j) => ({ title: j.title || "", company: j.organization_name || "", start: j.start_date || "", end: j.current ? "Present" : (j.end_date || "") }));
            out.push({
                name, headline: p.headline || p.title || "", email: /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(p.email || "") ? p.email : "",
                linkedin: p.linkedin_url || "", location: [p.city, p.state, p.country].filter(Boolean).join(", "),
                current_title: p.title || "", current_company: p.organization?.name || p.organization_name || "",
                resume: [`${name}`, p.headline, p.title && `Current: ${p.title} at ${p.organization?.name || ""}`, [p.city, p.state].filter(Boolean).join(", "),
                    jobs.length ? `Jobs:\n${jobs.map((j) => `- ${j.title}, ${j.company} (${j.start} – ${j.end})`).join("\n")}` : ""].filter(Boolean).join("\n"),
            });
        }
        if (people.length < 25) break;
    }
    return out.slice(0, limit);
};

/* ───────────────────────── Agent 02: Resume Reader ───────────────────────── */

/** robots.txt: a site that asks robots not to read a page is left alone. */
const robotsCache = new Map();
const robotsOk = async (url) => {
    const origin = url.origin;
    if (!robotsCache.has(origin)) {
        let rules = [];
        try {
            const res = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": UA }, redirect: "follow" });
            if (res.ok) {
                let mine = false;
                for (const raw of (await res.text()).slice(0, 200000).split(/\r?\n/)) {
                    const line = raw.replace(/#.*/, "").trim();
                    const [k, ...v] = line.split(":"); const val = v.join(":").trim();
                    if (/^user-agent$/i.test(k)) mine = val === "*";
                    else if (mine && /^disallow$/i.test(k) && val) rules.push(val);
                }
            }
        } catch { rules = []; }
        if (robotsCache.size > 500) robotsCache.clear();
        robotsCache.set(origin, rules);
    }
    const path = url.pathname + url.search;
    return !robotsCache.get(origin).some((r) => path.startsWith(r.replace(/\*.*$/, "")));
};

/** Opens a public page or file (following redirects only to public addresses) and gives its text. */
const readUrl = async (link) => {
    let url = await safeUrl(link);
    if (!url) return { problem: "Not a public web address." };
    const gdoc = url.href.match(/docs\.google\.com\/document\/d\/([\w-]+)/);
    if (gdoc) url = new URL(`https://docs.google.com/document/d/${gdoc[1]}/export?format=txt`);
    if (blocked(url.href)) return { problem: "This site is not read (job board, network or template site)." };
    if (!(await robotsOk(url))) return { problem: "The site asks robots not to read this page." };
    let res;
    for (let hop = 0; hop < 4; hop++) {
        res = await fetch(url.href, { redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "User-Agent": UA, Accept: "text/html,application/pdf,*/*" } });
        if (![301, 302, 303, 307, 308].includes(res.status)) break;
        const next = await safeUrl(new URL(res.headers.get("location") || "", url).href);
        if (!next) return { problem: "The page sends visitors somewhere that is not public." };
        url = next;
    }
    if (!res.ok) return { problem: `The page answered ${res.status}.` };
    if (Number(res.headers.get("content-length") || 0) > MAX_FILE) return { problem: "The file is bigger than 5 MB." };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_FILE) return { problem: "The file is bigger than 5 MB." };
    return textOf(buf, res.headers.get("content-type") || "", url.pathname);
};

const textOf = async (buf, type, name = "") => {
    try {
        if (/pdf/i.test(type) || /\.pdf$/i.test(name) || buf.slice(0, 4).toString() === "%PDF") return { text: cleanText(await pdfText(buf)) };
        if (/officedocument|msword/i.test(type) || /\.docx$/i.test(name) || buf.slice(0, 2).toString() === "PK") return { text: cleanText(docxText(buf)) };
        const raw = buf.toString("utf8");
        return { text: /<html|<body|<div|<p[\s>]/i.test(raw) ? visibleText(raw) : cleanText(raw) };
    } catch (e) {
        return { problem: `The file could not be read (${clean(e.message, 80)}).` };
    }
};

/** Cheap check before any AI is spent: does this read like one person's resume? */
const resumeLike = (t) => {
    const words = String(t || "").split(/\s+/).filter(Boolean).length;
    if (words < 80) return "Too little text to be a resume.";
    if (words > 9000) return "Too long to be one resume.";
    const hits = [/experience|employment|work history/i, /skills|technologies|technical/i, /education|degree|university|college|bachelor|master/i,
        /(19|20)\d\d\s*(-|–|to)\s*((19|20)\d\d|present|current|now)/i].filter((r) => r.test(t)).length;
    if (hits < 3) return "Does not read like a resume.";
    const ad = [/apply now/i, /we are hiring/i, /job description/i, /equal opportunity employer/i, /responsibilities include/i, /resume (template|example|sample)s?/i].filter((r) => r.test(t)).length;
    if (ad >= 2) return "Looks like a job ad or a resume guide, not a resume.";
    return "";
};

/** The contacts the person published on their own resume. */
const contactsIn = (t) => {
    const email = (String(t).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map((e) => e.toLowerCase()).find((e) => !/example\.|domain\.com|sentry|\.(png|jpe?g)$/.test(e)) || "";
    const phone = (String(t).match(/(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/) || [])[0] || "";
    const li = (String(t).match(/linkedin\.com\/in\/[A-Za-z0-9_\-%]+/i) || [])[0] || "";
    return { email, phone: phone.trim(), linkedin: li ? `https://www.${li}` : "" };
};

/* ───────────────────────── Agent 03: Scorer & Writer (Claude) ───────────────────────── */

const READER = (s) => `You work for a US IT job placement company. What we offer to job seekers:
${s.pitch}
The IT roles we place people in: ${s.roles}

You get the text of ONE web page or file that may be a person's resume, or a short profile. Answer with JSON only.

1. Decide if it is the real resume or profile of ONE person who works in IT. A resume template, a sample, a resume guide, a job ad, a company page or a list of many people is NOT.
2. Decide if the person lives or works in the United States, from the resume only (true, false, or null if it does not say).
3. Take out the details written in it. Never invent anything: leave a field empty ("" or []) when the text does not say it.
4. Score 0 to 100 how good a lead the person is for our service: an IT professional in the US whose skills match the roles we place, with signs they may want a new job (open to work, available, contract ending, short time in the current job, looking for opportunities). 80+ is a hot lead. Not a resume, or not in the US: score below 20.
5. Only if the score is ${s.minScore} or more, write three first messages from a recruiter of our company, each built on ONE specific true detail from the resume (a skill, a project, a past job). No hype, no emojis, no false promises of a job:
   - linkedin_note: a LinkedIn connection note, at most 280 characters.
   - email_subject (under 8 words) and email_body (60 to 110 words, plain text, ends with ${s.sender ? `"${s.sender}"` : "[Your name]"}).
   - whatsapp: at most 300 characters.
   Otherwise leave the four message fields as "".

Never guess, mention or use anyone's race, ethnicity, nationality, national origin, religion, age, gender, marital status, health or disability, even if the resume hints at it. Work authorization (visa status) only if the resume states it in words.

JSON shape:
{"is_resume": true, "in_us": true, "name": "", "headline": "", "location": "", "email": "", "phone": "", "linkedin": "",
 "years": 0, "current_title": "", "current_company": "", "current_since": "YYYY-MM or ''", "work_authorization": "",
 "looking": "<signs they may want a new job, quoted or summed up from the resume, or ''>",
 "skills": ["up to 15"], "jobs": [{"title": "", "company": "", "start": "", "end": ""}], "education": [{"degree": "", "school": "", "year": ""}],
 "score": 0, "reason": "<one short sentence: why this score>",
 "linkedin_note": "", "email_subject": "", "email_body": "", "whatsapp": ""}`;

const askReader = async (key, s, lead, text) => {
    const client = AI.claudeClient(key);
    const head = [lead.url && `Found at: ${lead.url}`, lead.headline && `Title of the page: ${lead.headline}`].filter(Boolean).join("\n");
    const res = await client.messages.create({
        model: s.model, max_tokens: 2000, system: READER(s),
        messages: [{ role: "user", content: `${head}\n\nTEXT:\n${String(text).slice(0, 14000)}` }],
    });
    if (res.stop_reason === "refusal") throw new Error("Claude declined to read this one.");
    const out = parseJson((res.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n"));
    if (!out || out.score === undefined) throw new Error("Claude's answer could not be read.");
    return { out, cost: costOf(s.model, res.usage) };
};

/* ───────────────────────── the crew at work ───────────────────────── */

const digits = (p) => String(p || "").replace(/\D/g, "").slice(-10);
/** Is this person already in Sales (same email or phone)? */
const inSales = async (email, phone) => {
    try {
        const d = digits(phone);
        if (!email && d.length < 10) return null;
        const rows = await excuteQuery(
            `SELECT id, candidate_name FROM sales_lead WHERE ${[email && "LOWER(email) = ?", d.length === 10 && "RIGHT(REGEXP_REPLACE(contact_number, '[^0-9]', ''), 10) = ?"].filter(Boolean).join(" OR ")} LIMIT 1`,
            [email && email.toLowerCase(), d.length === 10 && d].filter(Boolean));
        return rows?.[0] || null;
    } catch { return null; }
};

const stopped = async (runId) => (await excuteQuery("SELECT status FROM cand_runs WHERE id = ?", [runId]))?.[0]?.status !== "running";
const addCost = (runId, c) => (c ? excuteQuery("UPDATE cand_runs SET cost = cost + ? WHERE id = ?", [c, runId]) : null);
const json = (v) => JSON.stringify(v ?? null);
const list = (a, n, max) => (Array.isArray(a) ? a : []).slice(0, n).map((x) => (typeof x === "string" ? clean(x, max) : x));

const workOne = async (lead, ctx) => {
    // Agent 02: the resume text
    let text = lead.resume || "";
    if (!text && lead.url) {
        const r = await readUrl(lead.url);
        if (r.problem) { await excuteQuery("UPDATE cand_leads SET stage = 'skipped', problem = ? WHERE id = ?", [r.problem, lead.id]); return; }
        text = r.text;
    }
    const short = lead.source === "apollo" || lead.source === "csv"; // a profile, not a resume: no resume test
    if (!short) {
        const why = resumeLike(text);
        if (why) { await excuteQuery("UPDATE cand_leads SET stage = 'skipped', problem = ?, resume = NULL WHERE id = ?", [why, lead.id]); return; }
    }
    const found = contactsIn(text);
    const email = lead.email || found.email, phone = lead.phone || found.phone, linkedin = lead.linkedin || found.linkedin;
    await excuteQuery("UPDATE cand_leads SET stage = 'read', resume = ?, email = ?, phone = ?, linkedin = ?, problem = NULL WHERE id = ?",
        [String(text).slice(0, 20000), email || null, phone || null, linkedin || null, lead.id]);
    const dup = await inSales(email, phone);
    if (dup) { await excuteQuery("UPDATE cand_leads SET stage = 'skipped', problem = ? WHERE id = ?", [clean(`Already in Sales (${dup.candidate_name}).`, 290), lead.id]); return; }

    // Agent 03
    if (!ctx.key) {
        const first = String(text).split(/\n/).map((x) => x.trim()).find((x) => x && x.length <= 60 && !/@|\d{3}/.test(x)) || "";
        await excuteQuery("UPDATE cand_leads SET problem = ?, name = COALESCE(name, NULLIF(?, '')) WHERE id = ?", ["Claude is not set up in AI Hub, so no score or messages.", clean(first, 150), lead.id]);
        return;
    }
    const { out: o, cost } = await askReader(ctx.key, ctx.s, lead, text);
    await addCost(lead.run_id, cost);
    const score = Math.max(0, Math.min(100, Math.round(Number(o.score) || 0)));
    const notOne = o.is_resume === false ? "Not a resume of one IT professional." : o.in_us === false ? "Not in the United States." : "";
    const write = !notOne && score >= ctx.s.minScore && o.email_body;
    await excuteQuery(
        `UPDATE cand_leads SET stage = ?, score = ?, reason = ?, problem = ?, name = COALESCE(NULLIF(?, ''), name), headline = COALESCE(NULLIF(?, ''), headline),
           location = COALESCE(NULLIF(?, ''), location), email = COALESCE(email, NULLIF(?, '')), phone = COALESCE(phone, NULLIF(?, '')), linkedin = COALESCE(linkedin, NULLIF(?, '')),
           years = ?, current_title = ?, current_company = ?, current_since = ?, visa = ?, looking = ?, skills = ?, profile = ?,
           li_note = ?, subject = ?, email_body = ?, whatsapp = ? WHERE id = ?`,
        [notOne ? "skipped" : write ? "drafted" : "read", score, clean(o.reason, 490), notOne || null,
            clean(o.name, 150), clean(o.headline, 250), clean(o.location, 200), clean(o.email, 200), clean(o.phone, 60), clean(o.linkedin, 300),
            Number.isFinite(Number(o.years)) && Number(o.years) > 0 ? Math.min(60, Number(o.years)) : null,
            clean(o.current_title, 200) || null, clean(o.current_company, 200) || null, clean(o.current_since, 20) || null,
            clean(o.work_authorization, 120) || null, clean(o.looking, 300) || null, json(list(o.skills, 15, 60)),
            json({ jobs: list(o.jobs, 10).map((j) => ({ title: clean(j?.title, 120), company: clean(j?.company, 120), start: clean(j?.start, 20), end: clean(j?.end, 20) })),
                education: list(o.education, 5).map((e) => ({ degree: clean(e?.degree, 150), school: clean(e?.school, 150), year: clean(e?.year, 20) })) }),
            write ? clean(o.linkedin_note, 380) : null, write ? clean(o.email_subject, 190) : null,
            write ? String(o.email_body).replace(/\r/g, "").trim().slice(0, 3000) : null, write ? clean(o.whatsapp, 650) : null, lead.id]);
};

const runCrew = async (runId, ownerId, found) => {
    try {
        let added = 0;
        for (const f of found) {
            const r = await excuteQuery(
                `INSERT IGNORE INTO cand_leads (run_id, owner_id, dedupe, source, url, name, headline, location, email, phone, linkedin, current_title, current_company, resume, note)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [runId, ownerId, dedupeOf(f), f.source, clean(f.url, 500) || null, clean(f.name, 150) || null, clean(f.headline, 250) || null, clean(f.location, 200) || null,
                    clean(f.email, 200) || null, clean(f.phone, 60) || null, clean(f.linkedin, 300) || null, clean(f.current_title, 200) || null,
                    clean(f.current_company, 200) || null, f.resume ? String(f.resume).slice(0, 20000) : null, f.facts?.snippet ? clean(`Search result: ${f.facts.snippet}`, 490) : null]);
            added += r?.affectedRows ? 1 : 0;
        }
        await excuteQuery("UPDATE cand_runs SET found = ? WHERE id = ?", [added, runId]);
        const ctx = { s: await settings(), key: await claudeKey() };
        const leads = await excuteQuery("SELECT * FROM cand_leads WHERE run_id = ? AND stage = 'found' ORDER BY id", [runId]);
        let i = 0;
        const worker = async () => {
            while (i < leads.length) {
                const lead = leads[i++]; // take it before any wait, so two workers never share (or overrun) one
                if (await stopped(runId)) return;
                try { await workOne(lead, ctx); }
                catch (e) {
                    const m = String(e?.message || e);
                    await excuteQuery("UPDATE cand_leads SET problem = ? WHERE id = ?", [clean(m, 290), lead.id]).catch(() => {});
                    if (/api[_ -]?key|authentication|credit balance|permission/i.test(m)) {
                        await excuteQuery("UPDATE cand_runs SET status = 'failed', error = ? WHERE id = ?", [clean(`Claude: ${m}`, 390), runId]);
                        return;
                    }
                }
            }
        };
        await Promise.all(Array.from({ length: PARALLEL }, worker));
        await excuteQuery("UPDATE cand_runs SET status = 'done' WHERE id = ? AND status = 'running'", [runId]);
    } catch (e) {
        await excuteQuery("UPDATE cand_runs SET status = 'failed', error = ? WHERE id = ?", [clean(e?.message || e, 390), runId]).catch(() => {});
    }
};

const dedupeOf = (f) => {
    const li = String(f.linkedin || "").match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1];
    return String(f.email ? `e:${f.email}` : li ? `l:${li}` : f.url ? `u:${String(f.url).replace(/^https?:\/\/(www\.)?/i, "").replace(/[#?].*$/, "").replace(/\/$/, "")}`
        : f.file ? `f:${f.file}|${f.size || 0}` : `n:${f.name}|${f.location || ""}`).toLowerCase().slice(0, 190);
};

/* ───────────────────────── what the screen asks ───────────────────────── */

const scope = (u) => (isManagement(u.type) ? { sql: "1 = 1", args: [] } : { sql: "owner_id = ?", args: [u.id] });
const runScope = (u) => (isManagement(u.type) ? { sql: "1 = 1", args: [] } : { sql: "created_by = ?", args: [u.id] });
const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

const runView = async (r) => {
    const c = Object.fromEntries(((await excuteQuery("SELECT stage, COUNT(*) n FROM cand_leads WHERE run_id = ? GROUP BY stage", [r.id])) || []).map((x) => [x.stage, Number(x.n)]));
    const hot = Number((await excuteQuery("SELECT COUNT(*) n FROM cand_leads WHERE run_id = ? AND score >= 80 AND stage <> 'skipped'", [r.id]))?.[0]?.n || 0);
    const total = STAGES.reduce((n, k) => n + (c[k] || 0), 0);
    return {
        id: r.id, query: r.query, source: r.source, status: r.status, error: r.error, by: r.created_by_name, at: r.created_at, cost: Number(r.cost) || 0,
        found: total, read: total - (c.found || 0), skipped: c.skipped || 0, drafted: (c.drafted || 0) + (c.approved || 0) + (c.moved || 0), hot,
    };
};
const leadView = (l) => ({
    id: l.id, run_id: l.run_id, source: l.source, url: l.url, name: l.name, headline: l.headline, location: l.location, email: l.email, phone: l.phone,
    linkedin: l.linkedin, years: l.years == null ? null : Number(l.years), current_title: l.current_title, current_company: l.current_company,
    current_since: l.current_since, visa: l.visa, looking: l.looking, skills: parse(l.skills, []), profile: parse(l.profile, { jobs: [], education: [] }),
    stage: l.stage, score: l.score, reason: l.reason, li_note: l.li_note, subject: l.subject, email_body: l.email_body, whatsapp: l.whatsapp,
    note: l.note, problem: l.problem, sales_id: l.sales_id, at: l.created_at,
});

const CandInit = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "AI Sales Crew is for the Sales team and management.", 403);
    await ensureTables();
    await excuteQuery("UPDATE cand_runs SET status = 'stopped' WHERE status = 'running' AND updated_at < (NOW() - INTERVAL 20 MINUTE)");
    const s = await settings();
    const rs = runScope(u), ls = scope(u);
    const runs = await Promise.all(((await excuteQuery(`SELECT * FROM cand_runs WHERE ${rs.sql} ORDER BY id DESC LIMIT 15`, rs.args)) || []).map(runView));
    const stages = Object.fromEntries(((await excuteQuery(`SELECT stage, COUNT(*) n FROM cand_leads WHERE ${ls.sql} GROUP BY stage`, ls.args)) || []).map((x) => [x.stage, Number(x.n)]));
    return ok(reply, {
        runs, stages, canSetUp: canSetUp(u),
        ready: { search: !!s.searchKey, apollo: !!s.apolloKey, claude: !!(await claudeKey()) },
        estimate: { model: s.model, perResume: perResume(s.model) },
        settings: canSetUp(u)
            ? { provider: s.provider, searchKey: s.searchKey ? `…${s.searchKey.slice(-4)}` : "", pitch: s.pitch, roles: s.roles, sender: s.sender, model: s.model, minScore: s.minScore }
            : { sender: s.sender },
        models: MODELS.map((m) => ({ id: m, perResume: perResume(m) })),
    });
};

const CandSaveSettings = async (req, reply) => {
    const u = me(req);
    if (!canSetUp(u)) return fail(reply, "Only Admin, HR and Managers can change the crew settings.", 403);
    await ensureTables();
    const d = body(req);
    const put = (k, v) => excuteQuery("INSERT INTO crew_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, v]);
    if (d.provider !== undefined) await put("search_provider", d.provider === "serper" ? "serper" : "brave");
    if (d.searchKey !== undefined && !String(d.searchKey).startsWith("…")) await put("search_key", String(d.searchKey).trim() ? seal(String(d.searchKey).trim().slice(0, 200)) : "");
    if (d.pitch !== undefined) await put("cand_pitch", String(d.pitch || "").trim().slice(0, 2000) || DEFAULT_PITCH);
    if (d.roles !== undefined) await put("cand_roles", clean(d.roles, 600) || DEFAULT_ROLES);
    if (d.sender !== undefined) await put("cand_sender", clean(d.sender, 200));
    if (d.model !== undefined && MODELS.includes(d.model)) await put("cand_model", d.model);
    if (d.minScore !== undefined) await put("cand_min_score", String(Math.min(100, Math.max(0, parseInt(d.minScore, 10) || 0))));
    return ok(reply, {}, "Candidate crew settings saved.");
};

const busyRun = async (u) => (await excuteQuery("SELECT id FROM cand_runs WHERE created_by = ? AND status = 'running' AND updated_at > (NOW() - INTERVAL 20 MINUTE) LIMIT 1", [u.id]))?.[0];
const startRun = async (u, query, source) => (await excuteQuery("INSERT INTO cand_runs (query, source, created_by, created_by_name) VALUES (?, ?, ?, ?)", [query, source, u.id, u.name])).insertId;

const CandStart = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    const query = clean(d.query, 300);
    const source = d.source === "apollo" ? "apollo" : "web";
    const limit = Math.min(MAX[source], Math.max(1, parseInt(d.limit, 10) || 20));
    if (query.length < 3) return fail(reply, "Type the role and the place, for example \"Java Developer, Texas\".");
    if (await busyRun(u)) return fail(reply, "Your crew is still working on the last search. Wait for it, or stop it.");
    const s = await settings();
    let found;
    try { found = source === "apollo" ? await findApollo(query, limit, s.apolloKey) : await findWeb(query, limit, s); }
    catch (e) { return fail(reply, `${source === "apollo" ? "Apollo" : "Web search"}: ${e.message}`); }
    if (!found.length) return fail(reply, "Nothing was found for that. Try another role name or a bigger area.");
    const runId = await startRun(u, query, source);
    runCrew(runId, u.id, found.map((f) => ({ ...f, source })));
    return ok(reply, { id: runId }, `Found ${found.length}. The crew is reading them now.`);
};

/** CV files (PDF / Word / text, as base64) or rows from a CSV list. */
const CandUpload = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    if (await busyRun(u)) return fail(reply, "Your crew is still working on the last search. Wait for it, or stop it.");
    if (Array.isArray(d.files) && d.files.length) {
        if (d.files.length > MAX.file) return fail(reply, `Up to ${MAX.file} CV files at a time.`);
        const found = [], problems = [];
        for (const f of d.files) {
            const name = clean(f?.name, 150);
            const buf = Buffer.from(String(f?.data || "").replace(/^data:[^,]*,/, ""), "base64");
            if (!buf.length || buf.length > MAX_FILE) { problems.push(`${name}: empty or bigger than 5 MB`); continue; }
            const t = await textOf(buf, "", name);
            if (t.problem || !t.text) { problems.push(`${name}: ${t.problem || "no text"}`); continue; }
            found.push({ source: "file", file: name, size: buf.length, headline: name, resume: t.text });
        }
        if (!found.length) return fail(reply, problems.join("; ") || "No CV could be read.");
        const runId = await startRun(u, clean(d.name || `${found.length} CV files`, 300), "file");
        runCrew(runId, u.id, found);
        return ok(reply, { id: runId }, `${found.length} CVs read${problems.length ? ` (${problems.length} could not be)` : ""}. The crew is scoring them now.`);
    }
    const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, MAX.csv).map((x) => {
        const r = { name: clean(x.name, 150), headline: clean(x.title, 250), current_title: clean(x.title, 200), current_company: clean(x.company, 200), email: clean(x.email, 200),
            phone: clean(x.phone, 60), linkedin: clean(x.linkedin, 300), location: clean(x.location, 200), url: clean(x.url, 500), source: "csv" };
        r.resume = [r.name, r.headline, r.current_company && `Company: ${r.current_company}`, r.location, clean(x.skills, 600) && `Skills: ${clean(x.skills, 600)}`,
            clean(x.experience, 40) && `Experience: ${clean(x.experience, 40)}`].filter(Boolean).join("\n");
        return r;
    }).filter((x) => x.name);
    if (!rows.length) return fail(reply, "No rows with a name were found in the file.");
    const runId = await startRun(u, clean(d.name || "Imported candidates", 300), "csv");
    runCrew(runId, u.id, rows);
    return ok(reply, { id: runId }, `${rows.length} imported. The crew is scoring them now.`);
};

const CandRun = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const rs = runScope(u);
    const r = (await excuteQuery(`SELECT * FROM cand_runs WHERE id = ? AND ${rs.sql}`, [parseInt(body(req).id, 10) || 0, ...rs.args]))?.[0];
    return r ? ok(reply, await runView(r)) : fail(reply, "Search not found");
};

const CandStop = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const rs = runScope(u);
    await excuteQuery(`UPDATE cand_runs SET status = 'stopped' WHERE id = ? AND status = 'running' AND ${rs.sql}`, [parseInt(body(req).id, 10) || 0, ...rs.args]);
    return ok(reply, {}, "Stopped. What was already read stays.");
};

const CandLeads = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    const ls = scope(u);
    const where = [ls.sql], args = [...ls.args];
    if (parseInt(d.run, 10)) { where.push("run_id = ?"); args.push(parseInt(d.run, 10)); }
    if (STAGES.includes(d.stage)) { where.push("stage = ?"); args.push(d.stage); }
    if (d.hot) where.push("score >= 80 AND stage <> 'skipped'");
    if (clean(d.q, 80)) {
        where.push("(name LIKE ? OR headline LIKE ? OR current_title LIKE ? OR location LIKE ? OR email LIKE ? OR skills LIKE ?)");
        const q = `%${clean(d.q, 80)}%`; args.push(q, q, q, q, q, q);
    }
    const rows = await excuteQuery(`SELECT * FROM cand_leads WHERE ${where.join(" AND ")} ORDER BY (stage = 'skipped'), (score IS NULL), score DESC, id DESC LIMIT 500`, args);
    return ok(reply, { leads: (rows || []).map(leadView) });
};

const myLead = async (u, id) => {
    const ls = scope(u);
    return (await excuteQuery(`SELECT * FROM cand_leads WHERE id = ? AND ${ls.sql}`, [parseInt(id, 10) || 0, ...ls.args]))?.[0] || null;
};

const CandLeadSave = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    const l = await myLead(u, d.id);
    if (!l) return fail(reply, "Candidate not found");
    if (l.stage === "moved") return fail(reply, "This candidate is already in Sales. Change them there.");
    const stage = ["drafted", "approved", "skipped"].includes(d.stage) ? d.stage : l.stage;
    const v = (k, max) => (d[k] !== undefined ? clean(d[k], max) || null : l[k]);
    const next = {
        name: v("name", 150), email: v("email", 200), phone: v("phone", 60), linkedin: v("linkedin", 300), li_note: v("li_note", 380), subject: v("subject", 190),
        email_body: d.email_body !== undefined ? String(d.email_body || "").replace(/\r/g, "").trim().slice(0, 3000) || null : l.email_body,
        whatsapp: v("whatsapp", 650), note: v("note", 490),
    };
    if (stage === "approved" && !(next.li_note || next.email_body || next.whatsapp)) return fail(reply, "Write at least one message first.");
    await excuteQuery("UPDATE cand_leads SET stage = ?, name = ?, email = ?, phone = ?, linkedin = ?, li_note = ?, subject = ?, email_body = ?, whatsapp = ?, note = ? WHERE id = ?",
        [stage, next.name, next.email, next.phone, next.linkedin, next.li_note, next.subject, next.email_body, next.whatsapp, next.note, l.id]);
    return ok(reply, leadView({ ...l, ...next, stage }), stage === "approved" ? "Approved." : stage === "skipped" ? "Skipped." : "Saved.");
};

const CandLeadRedo = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const l = await myLead(u, body(req).id);
    if (!l) return fail(reply, "Candidate not found");
    if (l.stage === "moved") return fail(reply, "This candidate is already in Sales.");
    const ctx = { s: await settings(), key: await claudeKey() };
    if (!ctx.key) return fail(reply, "Install Claude in AI Hub first.");
    try {
        await excuteQuery("UPDATE cand_leads SET stage = 'found', problem = NULL WHERE id = ?", [l.id]);
        await workOne({ ...l, stage: "found" }, { ...ctx, s: { ...ctx.s, minScore: 0 } }); // asked for by a person: always write
    } catch (e) {
        await excuteQuery("UPDATE cand_leads SET problem = ? WHERE id = ?", [clean(e?.message || e, 290), l.id]).catch(() => {});
        return fail(reply, `Could not redo it: ${e.message}`);
    }
    return ok(reply, leadView(await myLead(u, l.id)), "Read again and rewritten.");
};

const CandLeadRemove = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const l = await myLead(u, body(req).id);
    if (!l) return fail(reply, "Candidate not found");
    await excuteQuery("DELETE FROM cand_leads WHERE id = ?", [l.id]);
    return ok(reply, {}, "Removed.");
};

/** The visa words a resume uses → the short codes the Sales sheet uses. */
const visaCode = (v) => {
    const s = String(v || "");
    if (/citizen|usc\b/i.test(s)) return "USC";
    if (/green\s*card|\bgc\b|permanent resident/i.test(s)) return "GC";
    if (/h-?1b?/i.test(s)) return "H1B";
    if (/\bstem\b.*opt|opt\b/i.test(s)) return "OPT";
    if (/\bcpt\b/i.test(s)) return "CPT";
    if (/\bead\b/i.test(s)) return "EAD";
    if (/\btn\b/i.test(s)) return "TN";
    return "Other";
};

/** Agent 06: the candidate becomes a Sales entry (which starts their Pipeline record), through the Sales screen's own code. */
const CandMove = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Not allowed", 403);
    await ensureTables();
    const d = body(req);
    const l = await myLead(u, d.id);
    if (!l) return fail(reply, "Candidate not found");
    if (l.stage === "moved") return fail(reply, "Already in Sales.");
    if (!l.name) return fail(reply, "Add the candidate's name first.");
    let answer = null;
    const fake = { code() { return this; }, send(x) { answer = x; return x; } };
    await require("../Sales/Sales").CreateSale({
        body: { data: {
            candidateName: l.name, jobRole: l.current_title || l.headline || "IT", visa: visaCode(l.visa), contactNumber: l.phone || "", email: l.email || "",
            linkedInUrl: l.linkedin || "", linkedInId: "Candidate Finder", leadBy: u.name, callBy: u.name,
            notes: clean([`From Candidate Finder${l.score != null ? ` (score ${l.score})` : ""}.`, l.reason, l.url && `Resume: ${l.url}`, l.note].filter(Boolean).join(" "), 1000),
            allowDuplicate: !!d.allowDuplicate,
        } },
        headers: { id: u.id }, userdata: req.userdata,
    }, fake);
    if (answer?.error !== "False") return reply.send({ error: "True", status: 0, duplicate: !!answer?.duplicate, message: answer?.message || "Could not add to Sales." });
    await excuteQuery("UPDATE cand_leads SET stage = 'moved', sales_id = ? WHERE id = ?", [answer.data?.id || null, l.id]);
    return ok(reply, leadView({ ...l, stage: "moved", sales_id: answer.data?.id || null }), `${l.name} is now in Sales and the Pipeline.`);
};

module.exports = { CandInit, CandSaveSettings, CandStart, CandUpload, CandRun, CandStop, CandLeads, CandLeadSave, CandLeadRedo, CandLeadRemove, CandMove };
