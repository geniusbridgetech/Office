/**
 * Auto Apply: upload a CV (PDF, Word .docx or text) and get every detail out of it plus a short summary.
 *  - With an AI key (ANTHROPIC_API_KEY, or the key saved for Apply Assistant) Claude reads the CV and fills the details.
 *  - Without one, a built-in reader pulls out what it can (contacts, links, sections, skills) and writes a plain summary.
 * The files are kept in Api/private/autoapply (never in /public). Admin, HR and Managers see every CV; recruiters see their own.
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const Anthropic = require("@anthropic-ai/sdk").default || require("@anthropic-ai/sdk");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });

const DIR = path.join(__dirname, "../../../private/autoapply");
const MAX_BYTES = 10 * 1024 * 1024;
const OFFICE_TEAMS = ["IT", "SUPPORT", "SOCIAL", "BGC"];
const MODEL = process.env.AUTOAPPLY_MODEL || "claude-opus-5-5";

const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS autoapply_cvs (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            uploaded_by INT NOT NULL,
            uploaded_by_name VARCHAR(200) NULL,
            file_name VARCHAR(255) NOT NULL,
            file_key VARCHAR(80) NOT NULL,
            file_type VARCHAR(10) NOT NULL,
            file_bytes INT NOT NULL DEFAULT 0,
            person_name VARCHAR(200) NULL,
            headline VARCHAR(300) NULL,
            details LONGTEXT NULL,
            summary TEXT NULL,
            method VARCHAR(10) NOT NULL DEFAULT 'basic',
            cv_text MEDIUMTEXT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_aa_by (uploaded_by, date_created)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // step 3: the job websites where this candidate's applications are submitted
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS autoapply_sites (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            cv_id INT NOT NULL,
            name VARCHAR(120) NOT NULL,
            url VARCHAR(600) NOT NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'todo',
            added_by INT NULL,
            applied_at DATETIME NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_aas_cv (cv_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // one website once per CV, enforced by the database
    try { await excuteQuery("ALTER TABLE autoapply_sites ADD UNIQUE KEY uq_aas_cv_url (cv_id, url)"); } catch { /* already there */ }
    // step 2: the Gmail account the candidate signed in with (added later, so add the columns to older tables too)
    for (const col of ["rating_json TEXT NULL", "sites_seeded TINYINT NOT NULL DEFAULT 0", "gmail_email VARCHAR(200) NULL", "gmail_name VARCHAR(200) NULL", "gmail_sub VARCHAR(100) NULL", "gmail_linked_at DATETIME NULL", "candidate_id INT NULL"]) {
        await excuteQuery(`ALTER TABLE autoapply_cvs ADD COLUMN ${col}`).catch(() => { });
    }
});

const me = (req) => ({
    id: parseInt(req.userdata?.id, 10) || 0, type: parseInt(req.userdata?.type, 10) || 0,
    team: String(req.userdata?.team || "").toUpperCase(), name: req.userdata?.name || req.userdata?.username || "",
});
const mayUse = (u) => u.type === 1; // Auto Apply: Admin and Sub Admin only (a Sub Admin is an Admin account)
const mayCheckResume = (u) => [1, 2, 3].includes(u.type) || (u.type === 4 && !OFFICE_TEAMS.includes(u.team)); // Resume Check: unchanged
const seesAll = (u) => [1, 2, 3].includes(u.type);

// ---------- reading the file ----------
const kindOf = (name) => {
    const ext = path.extname(String(name || "")).toLowerCase();
    return ext === ".pdf" ? "pdf" : ext === ".docx" ? "docx" : ext === ".txt" ? "txt" : null;
};

/** The text of word/document.xml from a .docx (a zip file), without any extra library. */
const docxText = (buf) => {
    // find the end-of-central-directory record, then the entry for word/document.xml
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("This Word file could not be opened");
    const count = buf.readUInt16LE(eocd + 10);
    let p = buf.readUInt32LE(eocd + 16);
    for (let n = 0; n < count && p + 46 <= buf.length; n++) {
        if (buf.readUInt32LE(p) !== 0x02014b50) break;
        const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
        const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
        const local = buf.readUInt32LE(p + 42);
        const name = buf.slice(p + 46, p + 46 + nameLen).toString("utf8");
        if (name === "word/document.xml") {
            const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
            const raw = buf.slice(start, start + size);
            const xml = (method === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8");
            return xml
                .replace(/<w:tab\/>/g, "\t").replace(/<w:br[^>]*\/>/g, "\n").replace(/<\/w:p>/g, "\n")
                .replace(/<[^>]+>/g, "")
                .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
        }
        p += 46 + nameLen + extraLen + commentLen;
    }
    throw new Error("This Word file has no text");
};

const pdfText = async (buf) => {
    const { PDFParse } = require("pdf-parse");
    const parser = new PDFParse({ data: buf });
    try { return (await parser.getText()).text || ""; } finally { await parser.destroy().catch(() => { }); }
};

const cleanText = (t) => String(t || "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/-- \d+ of \d+ --/g, "").trim();

// ---------- the details we keep (the same shape from Claude and from the built-in reader) ----------
const S = { type: "string" };
const SA = { type: "array", items: S };
const obj = (props) => ({ type: "object", properties: props, required: Object.keys(props), additionalProperties: false });
const SCHEMA = obj({
    name: S, headline: S, email: S, phone: S, location: S,
    linkedin: S, github: S, website: S,
    total_experience_years: { type: "number" },
    current_title: S, current_company: S,
    work_authorization: S, notice_period: S, expected_salary: S,
    skills: SA, tools: SA, languages: SA,
    experience: { type: "array", items: obj({ title: S, company: S, location: S, start: S, end: S, highlights: SA }) },
    education: { type: "array", items: obj({ degree: S, field: S, school: S, year: S }) },
    certifications: SA,
    projects: { type: "array", items: obj({ name: S, description: S }) },
    strengths: SA,
    summary: S,
});
const blank = () => ({
    name: "", headline: "", email: "", phone: "", location: "", linkedin: "", github: "", website: "",
    total_experience_years: 0, current_title: "", current_company: "", work_authorization: "", notice_period: "", expected_salary: "",
    skills: [], tools: [], languages: [], experience: [], education: [], certifications: [], projects: [], strengths: [], summary: "",
});

// ---------- with AI ----------
// the same Claude key as the rest of GBT Office: server setting, Applications → AI, or AI Hub → Claude
const aiKey = async () => {
    if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
    const rows = await excuteQuery("SELECT v FROM apply_settings WHERE k = 'ai_api_key'").catch(() => []);
    if (rows?.[0]?.v) return rows[0].v;
    try { return (await require("../Agents/Agents").settingsOf())?.claude?.key || ""; } catch { return ""; }
};
let client = { key: null, c: null };
const SYSTEM = `You read CVs (resumes) for a recruiting company and return every detail in the JSON shape given.
Rules:
- Use only what the CV says. Never invent. A detail the CV does not give is "" (or 0 for total_experience_years, [] for lists).
- experience: newest first; start/end as written (e.g. "Jan 2021", "Present"); highlights are short bullet points in the CV's own meaning.
- total_experience_years: the total years of work, worked out from the dates when the CV does not state it; one decimal at most.
- skills: technical and professional skills; tools: software, platforms and tools; languages: spoken languages.
- strengths: 3 to 6 short points a recruiter would pitch.
- summary: 4 to 6 plain sentences a recruiter can read in 20 seconds: who the person is, years and kind of experience,
  main skills, best achievements, education, and the roles they suit.`;

const withAi = async (key, kind, buf, text) => {
    if (client.key !== key) client = { key, c: new Anthropic({ apiKey: key, maxRetries: 2, timeout: 120 * 1000 }) };
    const content = kind === "pdf"
        ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } }, { type: "text", text: "Read this CV and return its details." }]
        : [{ type: "text", text: `Read this CV and return its details.\n\n<cv>\n${text}\n</cv>` }];
    const params = {
        model: MODEL, max_tokens: 16000, system: SYSTEM,
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        messages: [{ role: "user", content }],
    };
    let res;
    try {
        // if the model declines, the API retries on a fallback model in the same call
        res = await client.c.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
    } catch (e) {
        if (!(e instanceof Anthropic.BadRequestError)) throw e;
        res = await client.c.messages.create(params);   // fallbacks not accepted here: plain request
    }
    if (res.stop_reason === "refusal") throw new Error("The AI would not read this CV");
    if (res.stop_reason === "max_tokens") throw new Error("This CV is too long for one read");
    const t = res.content.find((b) => b.type === "text")?.text || "";
    return { ...blank(), ...JSON.parse(t) };
};

// ---------- without AI: a built-in reader ----------
const HEADS = {
    summary: /^(professional\s+)?(summary|profile|objective|about\s+me|career\s+(summary|objective))\b/i,
    skills: /^(technical\s+|key\s+|core\s+)?(skills|competencies|expertise|skill\s*set|technologies)\b/i,
    experience: /^(professional\s+|work\s+)?(experience|employment|work\s+history|career\s+history)\b/i,
    education: /^(education|academics?|qualifications?)\b/i,
    certifications: /^(certifications?|licen[cs]es?|courses?)\b/i,
    projects: /^(projects?|key\s+projects?)\b/i,
    languages: /^languages?\b/i,
};
const DATE_RANGE = /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*\d{4}|\d{1,2}\/\d{4}|\d{4})\s*(?:-|–|—|to)\s*(present|current|now|till date|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*\d{4}|\d{1,2}\/\d{4}|\d{4})/i;
const splitList = (lines) => [...new Set(lines.join("\n").split(/[,|•·●▪\n;]+/).map((s) => s.replace(/^[\s\-*:]+|[\s.]+$/g, "")).filter((s) => s.length > 1 && s.length < 60 && !/:$/.test(s)))];
const yearOf = (s) => {
    if (/present|current|now|till/i.test(s)) return new Date().getFullYear() + new Date().getMonth() / 12;
    const y = (s.match(/\d{4}/) || [])[0]; if (!y) return null;
    const m = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(String(s).slice(0, 3).toLowerCase());
    return Number(y) + (m > 0 ? m / 12 : 0);
};

const basicRead = (text) => {
    const d = { ...blank() };
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    d.email = (text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/) || [""])[0];
    d.phone = ((text.match(/(\+?\d[\d\s().-]{8,}\d)/) || [""])[0]).replace(/\s+/g, " ").trim();
    d.linkedin = (text.match(/(https?:\/\/)?(www\.)?linkedin\.com\/[^\s,|)]+/i) || [""])[0];
    d.github = (text.match(/(https?:\/\/)?(www\.)?github\.com\/[^\s,|)]+/i) || [""])[0];
    // location: the part of the contact line that is not an email, phone or link ("Ahmedabad, Gujarat | me@x.com | +91…")
    const contact = lines.slice(0, 8).find((l) => /@|\+?\d[\d\s-]{8,}/.test(l) && /[|,•]/.test(l));
    if (contact) d.location = (contact.split(/\s*[|•]\s*/).find((x) => x && !/@|\d{5}|https?:|linkedin|github|www\./i.test(x) && /[A-Za-z]{3}/.test(x) && x.length < 60) || "").trim();
    d.name = lines.find((l) => /^[A-Za-z][A-Za-z.'-]+(\s+[A-Za-z][A-Za-z.'-]+){1,3}$/.test(l) && !HEADS.summary.test(l) && l.length < 40) || "";
    const ni = lines.indexOf(d.name);
    const next = ni >= 0 ? lines[ni + 1] : "";
    if (next && !/@|\d{5}|linkedin/i.test(next) && next.length < 90 && !Object.values(HEADS).some((r) => r.test(next))) d.headline = next;
    // sections
    const sec = {}; let cur = null;
    for (const l of lines) {
        const key = l.length < 45 ? Object.keys(HEADS).find((k) => HEADS[k].test(l.replace(/[:\-–]+$/, ""))) : null;
        if (key) { cur = key; sec[key] = sec[key] || []; const rest = l.replace(HEADS[key], "").replace(/^[\s:–-]+/, ""); if (rest) sec[key].push(rest); continue; }
        if (cur) sec[cur].push(l);
    }
    d.skills = splitList(sec.skills || []).slice(0, 60);
    d.languages = splitList(sec.languages || []).slice(0, 10);
    d.certifications = (sec.certifications || []).map((l) => l.replace(/^[•\-*●▪\s]+/, "")).filter((l) => l.length > 3).slice(0, 20);
    // experience: a line with a date range starts a job; the line before it (or the line itself) names it
    const ex = sec.experience || [];
    for (let i = 0; i < ex.length; i++) {
        const m = ex[i].match(DATE_RANGE);
        if (!m) { if (d.experience.length && /^[•\-*●▪]/.test(ex[i])) d.experience[d.experience.length - 1].highlights.push(ex[i].replace(/^[•\-*●▪\s]+/, "")); continue; }
        const head = ex[i].replace(DATE_RANGE, "").replace(/[|,–—\-\s]+$/, "").trim() || ex[i - 1] || "";
        const [title, company] = head.split(/\s+(?:at|@|\||,|–|—|-)\s+/);
        d.experience.push({ title: (title || "").trim(), company: (company || "").trim(), location: "", start: m[1], end: m[2], highlights: [] });
    }
    // education: lines with a degree word
    (sec.education || []).forEach((l) => {
        if (/(b\.?\s?tech|b\.?e\b|m\.?\s?tech|bachelor|master|mba|bsc|msc|b\.?com|m\.?com|phd|diploma|degree|b\.?a\b|m\.?a\b|bca|mca)/i.test(l)) {
            const year = (l.match(/\d{4}/g) || []).pop() || "";
            const parts = l.replace(/\(?\d{4}\s*(?:-|–|to)?\s*\d{0,4}\)?/g, "").split(/\s*[,|–—]\s*/).map((x) => x.trim()).filter(Boolean);
            const [degree, field] = (parts[0] || "").split(/\s+in\s+/i);
            d.education.push({ degree: (degree || l).slice(0, 150), field: (field || "").slice(0, 150), school: (parts[1] || "").slice(0, 200), year });
        }
    });
    const stated = text.match(/(\d{1,2}(?:\.\d)?)\+?\s*(?:years|yrs)/i);
    if (stated) d.total_experience_years = Number(stated[1]);
    else if (d.experience.length) {
        const s = Math.min(...d.experience.map((e) => yearOf(e.start) || 9999)), e = Math.max(...d.experience.map((x) => yearOf(x.end) || 0));
        if (s < 9999 && e > s) d.total_experience_years = Math.round((e - s) * 10) / 10;
    }
    if (d.experience[0]) { d.current_title = d.experience[0].title; d.current_company = d.experience[0].company; }
    // summary: the CV's own summary, or one made from what was found
    const own = (sec.summary || []).join(" ").replace(/\s+/g, " ").trim();
    const made = [
        `${d.name || "This candidate"}${d.headline ? `, ${d.headline},` : ""} has ${d.total_experience_years ? `about ${d.total_experience_years} years of` : ""} experience${d.current_title ? ` and works as ${d.current_title}${d.current_company ? ` at ${d.current_company}` : ""}` : ""}.`,
        d.skills.length ? `Main skills: ${d.skills.slice(0, 10).join(", ")}.` : "",
        d.education[0] ? `Education: ${d.education[0].degree}.` : "",
        d.certifications.length ? `Certifications: ${d.certifications.slice(0, 3).join("; ")}.` : "",
    ].filter(Boolean).join(" ").replace(/\s+/g, " ");
    d.summary = own ? `${own.slice(0, 700)}${own.length > 700 ? "…" : ""}` : made;
    return d;
};

// ---------- handlers ----------
// ---------- the CV score (0-100): weighted the way recruiters and ATS systems read a resume ----------
const ACTION = new Set(("led lead managed manage built build created create designed design developed develop launched launch delivered deliver drove drive grew grow increased increase reduced reduce cut improved improve achieved achieve " +
    "implemented implement established establish streamlined streamline spearheaded spearhead conducted conduct performed perform analyzed analyse analyze investigated investigate reviewed review " +
    "identified identify resolved resolve negotiated negotiate coordinated coordinate directed direct supervised supervise trained train mentored mentor owned own oversaw oversee prepared prepare " +
    "executed execute monitored monitor assessed assess evaluated evaluate audited audit ensured ensure produced produce wrote write authored author automated automate migrated migrate " +
    "optimized optimised optimize optimise reorganized restructured revamped won secured generated generate saved save expanded expand partnered partner collaborated collaborate presented present " +
    "processed process verified verify screened screen escalated escalate documented document maintained maintain administered administer handled handle supported support recruited recruit sourced source " +
    "closed close sold sell acquired acquire scaled scale architected engineered engineer deployed deploy tested test configured configure integrated integrate modernized pioneered initiated initiate").split(" "));
const WEAK = new Set("responsible duties duty worked work helped help assisted assist involved participated tasked was were did".split(" "));
const FILLER = [/\bresponsible for\b/gi, /\bduties (included|include)\b/gi, /\bworked on\b/gi, /\bhelped (to )?\b/gi, /\bvarious\b/gi, /\betc\.?/gi, /\bteam player\b/gi, /\bhard[- ]working\b/gi,
    /\bgo-getter\b/gi, /\bthink outside the box\b/gi, /\bsynergy\b/gi, /\bdetail[- ]oriented\b/gi, /\bself[- ]motivated\b/gi, /\bbest of (my|the) (knowledge|ability)\b/gi, /\breferences available\b/gi];
const DATE_RE = /\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d{2}|\d{1,2}\/(?:19|20)\d{2}|(?:19|20)\d{2}\s*[-–—]\s*(?:(?:19|20)\d{2}|present|current|now)|present|current)\b/gi;
const r1 = (n) => Math.round(n * 10) / 10;

const scoreCv = (d, rawText) => {
    const text = String(rawText || "");
    const has = (v) => String(v || "").trim().length > 0;
    const parts = [];
    const add = (label, got, max, detail, tip) => {
        const g = r1(Math.max(0, Math.min(max, got)));
        parts.push({ label, got: g, max, detail, tip: g >= max * 0.85 ? "" : tip });
    };
    const jobs = d.experience || [];
    // the statements: each job's points, or the bullet lines of the CV text
    let lines = jobs.flatMap((j) => j.highlights || []).map((x) => String(x).trim()).filter((x) => x.length > 15);
    if (lines.length < 3) lines = text.split(/\n/).map((x) => x.trim()).filter((x) => /^[•\-*▪●◦·➢►]\s*\S/.test(x)).map((x) => x.replace(/^[•\-*▪●◦·➢►]\s*/, "")).filter((x) => x.length > 15);
    const n = lines.length;

    const withFig = lines.filter((x) => /\d|%|\$|£|€|₹/.test(x)).length;
    add("Figures and results", n ? 16 * Math.min(1, withFig / n / 0.6) : 0, 16,
        n ? `${withFig} of ${n} statements include a figure` : "No work statements found",
        "Add numbers to the work points: amounts, %, counts, time saved");

    const firstWord = (x) => (x.match(/[A-Za-z]+/) || [""])[0].toLowerCase();
    const action = lines.filter((x) => { const w = firstWord(x); return !WEAK.has(w) && (ACTION.has(w) || /ed$/.test(w)); }).length;
    add("Action-led bullets", n ? 16 * (action / n) : 0, 16,
        n ? `About ${Math.round((action / n) * 100)}% of statements open with a strong action verb` : "No work statements found",
        "Start each point with a strong action verb: Led, Built, Reduced, Delivered");

    const words = (text.match(/[A-Za-z][A-Za-z'’-]*/g) || []);
    const wc = words.length;
    const filler = FILLER.reduce((k, re) => k + (text.match(re) || []).length, 0);
    const firstPerson = (text.match(/\b(I|me|my|myself)\b/g) || []).length;
    const sentences = text.split(/[.!?\n]+/).map((x) => x.trim().split(/\s+/).length).filter((k) => k > 3);
    const longOnes = sentences.filter((k) => k > 35).length;
    const wordingPenalty = filler * 0.8 + firstPerson * 0.4 + longOnes * 0.6;
    add("Professional wording", wc ? 12 - Math.min(12, wordingPenalty) : 0, 12,
        wc ? `Register, concision and filler, judged on the whole document${filler ? ` · ${filler} filler phrase${filler > 1 ? "s" : ""}` : ""}${firstPerson ? ` · ${firstPerson} first-person word${firstPerson > 1 ? "s" : ""}` : ""}` : "No text found",
        "Cut filler like \"responsible for\" and \"worked on\", drop I/my, keep sentences short");

    const datedJobs = jobs.filter((j) => has(j.start) || has(j.end)).length;
    const titled = jobs.filter((j) => has(j.title) && has(j.company)).length;
    const expGot = jobs.length ? 6 + 3 * (titled / jobs.length) + 3 * Math.min(1, (n ? withFig / n : 0) / 0.3) : 0;
    add("Experience section", expGot, 12,
        jobs.length ? `Detected · ${n && withFig / n >= 0.3 ? "results clearly shown" : "results not clearly shown"}` : "Not detected",
        jobs.length ? "Give every job a title, company and results" : "Add a work experience section");

    const skillCount = (d.skills || []).length + (d.tools || []).length;
    const skillSection = /^\s*(skills|technical skills|core competencies|key skills|tools|technologies)\b/im.test(text) || skillCount > 0;
    add("Skills and tools", (skillSection ? 3 : 0) + 7 * Math.min(1, skillCount / 15), 10,
        `${skillSection ? "Section present" : "No skills section"} · ${skillCount} recognisable tool${skillCount === 1 ? "" : "s"}`,
        "List 15 or more skills and tools in their own section");

    const sum = String(d.summary || "");
    const sumOwn = /^\s*(summary|professional summary|profile|objective|about me|career summary)\b/im.test(text);
    const sumGot = has(sum) ? (sumOwn ? 4 : 3) + (sum.length >= 200 && sum.length <= 900 ? 2 : 1) + (/\d+\+?\s*years?/i.test(sum) ? 1 : 0) + (has(d.headline) || has(d.current_title) ? 1 : 0) : 0;
    add("Professional summary", sumGot, 8,
        has(sum) ? "Present; judged on how well it pitches you" : "Missing",
        "Open with a 3-4 line summary: role, years, main skills, best result");

    const lenGot = wc >= 400 && wc <= 800 ? 8 : wc > 800 && wc <= 1100 ? 5.2 : wc > 1100 ? 3.5 : wc >= 250 ? 5 : wc >= 120 ? 2.5 : 0;
    add("Length", lenGot, 8,
        `${wc} words · ${wc > 800 ? "longer than recruiters expect" : wc < 400 ? "shorter than recruiters expect" : "a good length"}`,
        wc > 800 ? "Trim to about 1-2 pages (400-800 words)" : "Add more detail: aim for 400-800 words");

    const got = [["email", d.email], ["phone", d.phone], ["location", d.location], ["LinkedIn", d.linkedin]].filter(([, v]) => has(v));
    const conGot = (has(d.email) ? 2 : 0) + (has(d.phone) ? 2 : 0) + (has(d.location) ? 1 : 0) + (has(d.linkedin) ? 1 : 0);
    add("Contact details", conGot, 6, got.length ? got.map(([k]) => k).join(" · ") : "None found", "Show email, phone, city and a LinkedIn link at the top");

    const edu = d.education || [];
    add("Education section", edu.length ? 4 + (edu.some((e) => has(e.degree)) ? 1 : 0) + (edu.some((e) => has(e.year)) ? 1 : 0) : 0, 6,
        edu.length ? "Detected" : "Not detected", "Add education with the degree, school and year");

    const dates = (text.match(DATE_RE) || []).length;
    add("Dates and timeline", jobs.length ? 6 * (datedJobs / jobs.length) * (dates >= jobs.length ? 1 : 0.8) : (dates ? 2 : 0), 6,
        `${dates} date${dates === 1 ? "" : "s"} found`, "Give every job a start and end month and year");

    const score = Math.round(parts.reduce((k, x) => k + x.got, 0));
    return { v: 2, score, level: score >= 75 ? "good" : score >= 50 ? "fair" : "low", parts };
};
const parseDetails = (r) => { try { return { ...blank(), ...JSON.parse(r.details || "{}") }; } catch { return blank(); } };

// the saved score, or worked out now and saved (a CV from before the score, or after the criteria changed)
const ratingOf = (r) => {
    try { const x = JSON.parse(r.rating_json || "null"); if (x?.v === 2) return x; } catch { /* worked out again */ }
    const x = scoreCv(parseDetails(r), r.cv_text);
    if (r.id) excuteQuery("UPDATE autoapply_cvs SET rating_json = ? WHERE id = ?", [JSON.stringify(x), r.id]).catch(() => {});
    return x;
};
const rowOut = (r, full) => ({
    id: r.id, candidate_id: r.candidate_id || null, file_name: r.file_name, file_type: r.file_type, file_bytes: r.file_bytes, uploaded_by: r.uploaded_by_name,
    name: r.person_name || "", headline: r.headline || "", summary: r.summary || "", method: r.method, date: r.date_created,
    gmail: r.gmail_email ? { email: r.gmail_email, name: r.gmail_name || "", at: r.gmail_linked_at } : null,
    rating: ratingOf(r),
    ...(full ? { details: parseDetails(r) } : {}),
});

const dupMsg = (r) => `${r.person_name || "This candidate"}'s CV is already uploaded${r.uploaded_by_name ? ` by ${r.uploaded_by_name}` : ""}. Remove the old one first to upload a new CV.`;

const UploadCv = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    try {
        await ensureTables();
        const { name, data_url } = body(req);
        const candidateId = parseInt(body(req).candidate_id, 10) || 0;
        let old = null; // this candidate's CV, replaced by the new file
        if (candidateId) {
            const [cand] = await excuteQuery("SELECT id FROM pipeline_candidates WHERE id = ?", [candidateId]);
            if (!cand) return fail(reply, "Candidate not found");
            [old] = await excuteQuery("SELECT id, file_key, uploaded_by FROM autoapply_cvs WHERE candidate_id = ? LIMIT 1", [candidateId]);
            if (old && !seesAll(u) && Number(old.uploaded_by) !== u.id) return fail(reply, "Another recruiter added this candidate's CV. Ask your Manager to replace it.");
        }
        const notOld = old ? ` AND id <> ${Number(old.id)}` : "";
        const kind = kindOf(name);
        if (!kind) return fail(reply, "Upload a PDF, Word (.docx) or text file");
        const b64 = String(data_url || "").replace(/^data:[^,]*,/, "");
        const buf = Buffer.from(b64, "base64");
        if (!buf.length) return fail(reply, "The file is empty");
        if (buf.length > MAX_BYTES) return fail(reply, "The file is larger than 10 MB");
        if (kind === "pdf" && buf.slice(0, 5).toString() !== "%PDF-") return fail(reply, "This is not a PDF file");

        let text = "";
        try { text = cleanText(kind === "pdf" ? await pdfText(buf) : kind === "docx" ? docxText(buf) : buf.toString("utf8")); }
        catch (e) { return fail(reply, e.message || "Could not read this file"); }

        // the same CV again (same text) is refused before any reading is paid for
        if (text.length >= 40) {
            const [same] = await excuteQuery(`SELECT id, person_name, uploaded_by_name FROM autoapply_cvs WHERE file_bytes = ? AND cv_text = ?${notOld} LIMIT 1`, [buf.length, text.slice(0, 200000)]);
            if (same) return fail(reply, dupMsg(same));
        }

        const key = await aiKey();
        let details, method = "basic", note = "";
        if (key) {
            try { details = await withAi(key, kind, buf, text); method = "ai"; }
            catch (e) { console.error("[AutoApply] AI read", e.message); note = "The AI could not read it, so the built-in reader was used."; }
        }
        if (!details) {
            if (text.length < 40) return fail(reply, "No text found in this file. It may be a scanned image: upload a PDF with real text, or set an AI key.");
            details = basicRead(text);
        }

        // the same candidate again (same email, or same name when there is no email)
        const email = String(details.email || "").trim().toLowerCase();
        const person = String(details.name || "").trim().toLowerCase();
        if (email || person) {
            const [same] = await excuteQuery(
                `SELECT id, person_name, uploaded_by_name FROM autoapply_cvs
                 WHERE ${email ? "JSON_VALID(details) AND LOWER(JSON_UNQUOTE(JSON_EXTRACT(details, '$.email'))) = ?" : "LOWER(TRIM(person_name)) = ?"}${notOld} LIMIT 1`, [email || person]);
            if (same) return fail(reply, dupMsg(same));
        }

        if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
        const fileKey = `${Date.now()}_${crypto.randomBytes(8).toString("hex")}.${kind}`;
        fs.writeFileSync(path.join(DIR, fileKey), buf);
        const vals = [u.id, u.name, path.basename(String(name)).slice(0, 255), fileKey, kind, buf.length, String(details.name || "").slice(0, 200),
            String(details.headline || details.current_title || "").slice(0, 300), JSON.stringify(details), details.summary || "", method, text.slice(0, 200000)];
        let id;
        if (old) {
            await excuteQuery(`UPDATE autoapply_cvs SET uploaded_by = ?, uploaded_by_name = ?, file_name = ?, file_key = ?, file_type = ?, file_bytes = ?, person_name = ?,
                headline = ?, details = ?, summary = ?, method = ?, cv_text = ?, rating_json = NULL WHERE id = ?`, [...vals, old.id]);
            await excuteQuery("DELETE FROM autoapply_briefs WHERE cv_id = ?", [old.id]).catch(() => {}); // a new CV gets a new brief
            fs.rm(path.join(DIR, path.basename(old.file_key)), { force: true }, () => { });
            id = old.id;
        } else {
            const r = await excuteQuery(
                `INSERT INTO autoapply_cvs (uploaded_by, uploaded_by_name, file_name, file_key, file_type, file_bytes, person_name, headline, details, summary, method, cv_text, candidate_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...vals, candidateId || null]);
            id = r.insertId;
        }
        const [row] = await excuteQuery("SELECT * FROM autoapply_cvs WHERE id = ?", [id]);
        return ok(reply, { ...rowOut(row, true), note }, method === "ai" ? "CV read" : "CV read with the built-in reader");
    } catch (e) {
        console.error("[AutoApply] upload", e);
        return fail(reply, "Could not read this CV");
    }
};

const ListCvs = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const rows = await excuteQuery(
        `SELECT id, candidate_id, uploaded_by, uploaded_by_name, file_name, file_type, file_bytes, person_name, headline, summary, method, date_created, gmail_email, gmail_name, gmail_linked_at, details, rating_json, CASE WHEN rating_json IS NULL OR rating_json NOT LIKE '{"v":2,%' THEN cv_text END cv_text
         FROM autoapply_cvs ${seesAll(u) ? "" : "WHERE uploaded_by = ?"} ORDER BY id DESC LIMIT 300`, seesAll(u) ? [] : [u.id]);
    return ok(reply, { rows: rows.map((r) => rowOut(r)), ai: !!(await aiKey()), google_client_id: process.env.GOOGLE_CLIENT_ID || null });
};

const mine = async (u, id) => {
    const [r] = await excuteQuery("SELECT * FROM autoapply_cvs WHERE id = ?", [parseInt(id, 10) || 0]);
    return r && (seesAll(u) || Number(r.uploaded_by) === u.id) ? r : null;
};

const GetCv = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const r = await mine(u, body(req).id);
    return r ? ok(reply, rowOut(r, true)) : fail(reply, "CV not found");
};

const CvFile = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const r = await mine(u, body(req).id);
    const p = r && path.join(DIR, path.basename(r.file_key));
    if (!p || !fs.existsSync(p)) return fail(reply, "File not found");
    const type = r.file_type === "pdf" ? "application/pdf" : r.file_type === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/plain";
    return ok(reply, { name: r.file_name, data_url: `data:${type};base64,${fs.readFileSync(p).toString("base64")}` });
};

/** A CV row's file as a data URL (callers check who may see it first) */
const fileOf = (r) => {
    const p = r && r.file_key && path.join(DIR, path.basename(r.file_key));
    if (!p || !fs.existsSync(p)) return null;
    const type = r.file_type === "pdf" ? "application/pdf" : r.file_type === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/plain";
    return { name: r.file_name, data_url: `data:${type};base64,${fs.readFileSync(p).toString("base64")}` };
};

const DeleteCv = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const r = await mine(u, body(req).id);
    if (!r) return fail(reply, "CV not found");
    await excuteQuery("DELETE FROM autoapply_cvs WHERE id = ?", [r.id]);
    await excuteQuery("DELETE FROM autoapply_briefs WHERE cv_id = ?", [r.id]).catch(() => {}); // its job-search brief
    await excuteQuery("DELETE FROM autoapply_hunt WHERE cv_id = ?", [r.id]).catch(() => {}); // its job tracker
    fs.readdir(DIR, (err, list) => { for (const f of err ? [] : list) if (f.startsWith(`tailor-${r.id}-`)) fs.rm(path.join(DIR, f), { force: true }, () => { }); }); // the CVs and letters made for its jobs
    await excuteQuery("DELETE FROM autoapply_runs WHERE cv_id = ?", [r.id]).catch(() => {}); // its run history
    await excuteQuery("DELETE FROM autoapply_sites WHERE cv_id = ?", [r.id]);
    fs.rm(path.join(DIR, path.basename(r.file_key)), { force: true }, () => { });
    return ok(reply, {}, "CV deleted");
};

/**
 * Step 2: sign in with Gmail. The web page sends Google's id_token; the desktop app finishes the sign-in in the browser
 * and sends the short-lived pick_token it got back. Either way Google has proven the address before it is saved.
 */
const LinkGmail = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const { id, id_token, pick_token } = body(req);
    const r = await mine(u, id);
    if (!r) return fail(reply, "CV not found");
    let who;
    try {
        if (id_token) who = await require("../../Login/Auth/Auth").verifyIdToken("google", String(id_token));
        else if (pick_token) {
            const t = require("jsonwebtoken").verify(String(pick_token), process.env.JWT_KEY);
            if (t.purpose !== "pick" || t.provider !== "google" || !t.email) throw new Error("Sign in with a Google account");
            who = { sub: String(t.sub), email: String(t.email).toLowerCase(), name: t.name || "" };
        } else return fail(reply, "Sign-in details are missing");
    } catch (e) { return fail(reply, /verified|set up|Sign in with/.test(e.message || "") ? e.message : "Could not verify the Google sign-in. Please try again."); }
    await excuteQuery("UPDATE autoapply_cvs SET gmail_email = ?, gmail_name = ?, gmail_sub = ?, gmail_linked_at = NOW() WHERE id = ?",
        [who.email.slice(0, 200), String(who.name || "").slice(0, 200), who.sub.slice(0, 100), r.id]);
    const [row] = await excuteQuery("SELECT * FROM autoapply_cvs WHERE id = ?", [r.id]);
    return ok(reply, rowOut(row, true), `Signed in as ${who.email}`);
};

/** The Gmail address made for the candidate in their browser profile (typed in after signing up). */
const SetGmail = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const r = await mine(u, body(req).id);
    if (!r) return fail(reply, "CV not found");
    const email = String(body(req).email || "").trim().toLowerCase();
    if (!/^[^\s@<>(),;:"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) || email.length > 200) return fail(reply, "Type a full email address, like name@gmail.com");
    await excuteQuery("UPDATE autoapply_cvs SET gmail_email = ?, gmail_name = ?, gmail_sub = NULL, gmail_linked_at = NOW() WHERE id = ?", [email, r.person_name || "", r.id]);
    const [row] = await excuteQuery("SELECT * FROM autoapply_cvs WHERE id = ?", [r.id]);
    return ok(reply, rowOut(row, true), "Gmail saved");
};

const UnlinkGmail = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const r = await mine(u, body(req).id);
    if (!r) return fail(reply, "CV not found");
    await excuteQuery("UPDATE autoapply_cvs SET gmail_email = NULL, gmail_name = NULL, gmail_sub = NULL, gmail_linked_at = NULL WHERE id = ?", [r.id]);
    const [row] = await excuteQuery("SELECT * FROM autoapply_cvs WHERE id = ?", [r.id]);
    return ok(reply, rowOut(row, true), "Gmail removed");
};

// ---------- step 3: the websites where applications are submitted ----------
// Every CV starts with these application sites (added once; a removed one stays removed, and can be added back)
const DEFAULT_SITES = [
    { name: "Workday", url: "https://www.myworkdayjobs.com/" },
    { name: "Greenhouse", url: "https://my.greenhouse.io/" },
    { name: "ADP", url: "https://workforcenow.adp.com/" },
    { name: "Rippling", url: "https://www.rippling.com/" },
    { name: "Workable", url: "https://jobs.workable.com/" },
    { name: "iCIMS", url: "https://careers.icims.com/" },
    { name: "Dayforce", url: "https://jobs.dayforcehcm.com/" },
    { name: "Ashby", url: "https://jobs.ashbyhq.com/" },
    { name: "ClearCompany", url: "https://www.clearcompany.com/" },
    { name: "ApplyToJob", url: "https://www.applytojob.com/" },
    { name: "UKG", url: "https://www.ukg.com/" },
    { name: "iSolved Hire", url: "https://www.isolvedhire.com/" },
    { name: "SmartRecruiters", url: "https://jobs.smartrecruiters.com/" },
];
const seedSites = async (r, userId) => {
    if (Number(r.sites_seeded)) return;
    // claim the CV first, so two lists loading at once add the defaults only once
    const claim = await excuteQuery("UPDATE autoapply_cvs SET sites_seeded = 1 WHERE id = ? AND sites_seeded = 0", [r.id]);
    if (!claim?.affectedRows) return;
    const have = new Set((await excuteQuery("SELECT url FROM autoapply_sites WHERE cv_id = ?", [r.id])).map((x) => x.url));
    for (const d of DEFAULT_SITES) if (!have.has(d.url)) await excuteQuery("INSERT IGNORE INTO autoapply_sites (cv_id, name, url, added_by) VALUES (?, ?, ?, ?)", [r.id, d.name, d.url, userId]);
};
const siteOut = (x) => ({ id: x.id, name: x.name, url: x.url, status: x.status, applied_at: x.applied_at, date: x.date_created });
const sitesOf = async (cvId) => (await excuteQuery("SELECT * FROM autoapply_sites WHERE cv_id = ? ORDER BY id", [cvId])).map(siteOut);
const cleanUrl = (v) => {
    let t = String(v || "").trim();
    if (t && !/^https?:\/\//i.test(t)) t = `https://${t}`;
    try { const u = new URL(t); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.href.slice(0, 600) : ""; } catch { return ""; }
};

const ListSites = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const r = await mine(u, body(req).cv_id);
    if (!r) return fail(reply, "CV not found");
    await seedSites(r, u.id);
    return ok(reply, { sites: await sitesOf(r.id), defaults: DEFAULT_SITES });
};

const AddSite = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const { cv_id, name, url } = body(req);
    const r = await mine(u, cv_id);
    if (!r) return fail(reply, "CV not found");
    const href = cleanUrl(url);
    if (!href) return fail(reply, "Type a website address, like linkedin.com/jobs");
    const [{ n }] = await excuteQuery("SELECT COUNT(*) n FROM autoapply_sites WHERE cv_id = ?", [r.id]);
    if (n >= 100) return fail(reply, "This CV already has 100 websites");
    const [same] = await excuteQuery("SELECT id FROM autoapply_sites WHERE cv_id = ? AND url = ?", [r.id, href]);
    if (same) return fail(reply, "This website is already in the list");
    const label = String(name || "").trim().slice(0, 120) || new URL(href).hostname.replace(/^www\./, "");
    await excuteQuery("INSERT INTO autoapply_sites (cv_id, name, url, added_by) VALUES (?, ?, ?, ?)", [r.id, label, href, u.id]);
    return ok(reply, { sites: await sitesOf(r.id), defaults: DEFAULT_SITES }, `${label} added`);
};

const UpdateSite = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const { id, status, remove } = body(req);
    const [site] = await excuteQuery("SELECT * FROM autoapply_sites WHERE id = ?", [parseInt(id, 10) || 0]);
    const r = site && await mine(u, site.cv_id);
    if (!r) return fail(reply, "Website not found");
    if (remove) await excuteQuery("DELETE FROM autoapply_sites WHERE id = ?", [site.id]);
    else if (["todo", "applied"].includes(status)) await excuteQuery("UPDATE autoapply_sites SET status = ?, applied_at = ? WHERE id = ?", [status, status === "applied" ? new Date() : null, site.id]);
    else return fail(reply, "Nothing to change");
    return ok(reply, { sites: await sitesOf(r.id), defaults: DEFAULT_SITES }, remove ? "Website removed" : status === "applied" ? "Marked as applied" : "Marked as not applied");
};

// ---------- find US jobs for a CV ----------
const FindJobs = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    await ensureTables();
    const { cv_id, title, titles, modes, h1b, similar } = body(req);
    const r = await mine(u, cv_id);
    if (!r) return fail(reply, "CV not found");
    const list = [...new Set((Array.isArray(titles) ? titles : [title]).map((x) => String(x || "").trim().slice(0, 120)).filter((x) => x.length >= 2))].slice(0, 5);
    if (!list.length) return fail(reply, "Type a job title");
    const ok_modes = (Array.isArray(modes) ? modes : []).filter((m) => ["remote", "hybrid", "onsite", "relocation"].includes(m));
    if (!ok_modes.length) return fail(reply, "Pick at least one job position");
    try {
        const res = await require("./Jobs").findJobs({ titles: list, modes: ok_modes, h1b: !!h1b, similar: similar !== false, cv: parseDetails(r), keys: await jobKeys() });
        return ok(reply, res, `${res.jobs.length} job${res.jobs.length === 1 ? "" : "s"} found`);
    } catch (e) {
        return fail(reply, "Could not search jobs right now. Try again in a minute.");
    }
};

// ---------- job-search service keys (Admin). Saved in apply_settings; never sent back. ----------
const JOB_KEYS = ["adzuna_id", "adzuna_key", "jsearch_key", "usajobs_key", "usajobs_email", "jooble_key", "careerjet_affid", "findwork_key", "apijobs_key"];
const jobKeys = async () => {
    const rows = await excuteQuery("SELECT k, v FROM apply_settings WHERE k IN ('jobs_adzuna_id','jobs_adzuna_key','jobs_jsearch_key','jobs_usajobs_key','jobs_usajobs_email','jobs_jooble_key','jobs_careerjet_affid','jobs_findwork_key','jobs_apijobs_key')").catch(() => []);
    const out = {};
    for (const r of rows || []) if (r.v) out[r.k.replace(/^jobs_/, "")] = r.v;
    if (!out.adzuna_id && process.env.ADZUNA_APP_ID) out.adzuna_id = process.env.ADZUNA_APP_ID;
    if (!out.adzuna_key && process.env.ADZUNA_APP_KEY) out.adzuna_key = process.env.ADZUNA_APP_KEY;
    if (!out.jsearch_key && process.env.JSEARCH_KEY) out.jsearch_key = process.env.JSEARCH_KEY;
    return out;
};
const GetJobSources = async (req, reply) => {
    const u = me(req);
    if (!mayUse(u)) return fail(reply, "Not allowed");
    const k = await jobKeys();
    return ok(reply, { admin: Number(u.type) === 1, adzuna: !!(k.adzuna_id && k.adzuna_key), jsearch: !!k.jsearch_key, usajobs: !!(k.usajobs_key && k.usajobs_email), jooble: !!k.jooble_key, careerjet: !!k.careerjet_affid, findwork: !!k.findwork_key, apijobs: !!k.apijobs_key });
};
const SaveJobSources = async (req, reply) => {
    const u = me(req);
    if (Number(u.type) !== 1) return fail(reply, "Only the Admin can change job sources.", 403);
    const d = body(req);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS apply_settings (k VARCHAR(50) PRIMARY KEY, v TEXT NULL, updated_by INT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);
    for (const k of JOB_KEYS) {
        if (d[`remove_${k.split("_")[0]}`]) await excuteQuery("REPLACE INTO apply_settings (k, v, updated_by) VALUES (?, '', ?)", [`jobs_${k}`, u.id]);
        const v = d[k] === undefined ? "" : String(d[k]).trim();
        if (!v) continue;
        if (k === "usajobs_email" ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 120 : !/^[A-Za-z0-9_+/=-]{6,200}$/.test(v)) return fail(reply, k === "usajobs_email" ? "Type the email you used for USAJOBS." : "That key does not look right.");
        await excuteQuery("REPLACE INTO apply_settings (k, v, updated_by) VALUES (?, ?, ?)", [`jobs_${k}`, v, u.id]);
    }
    return ok(reply, null, "Job sources saved");
};

module.exports = { mayCheckResume, fileOf, ensureTables, me, mayUse, seesAll, GetJobSources, SaveJobSources, FindJobs, ListSites, AddSite, UpdateSite, SetGmail, LinkGmail, UnlinkGmail, UploadCv, ListCvs, GetCv, CvFile, DeleteCv, basicRead, docxText, pdfText, cleanText };
