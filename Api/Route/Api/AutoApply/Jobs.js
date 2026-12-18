// Auto Apply: find US jobs for a CV.
// Jobs are read from the public job boards (Greenhouse, Lever, Ashby) of US companies that are known
// H-1B sponsors, filtered by title, work type (remote / hybrid / on-site / relocation) and sponsorship,
// then matched to the CV (experience level, skills, title).

// every company here has filed H-1B petitions in past years (public USCIS / DOL data)
const BOARDS = [
    ...["stripe", "figma", "robinhood", "chime", "lyft", "instacart", "reddit", "dropbox", "coinbase", "pinterest", "gusto", "airbnb",
        "affirm", "okta", "discord", "brex", "cloudflare", "twilio", "elastic", "squarespace", "carta", "duolingo", "asana", "airtable",
        "flexport", "betterment", "toast", "samsara", "sofi", "scaleai", "checkr", "databricks", "datadog", "mongodb", "gitlab"].map((s) => ({ ats: "gh", slug: s })),
    ...["linear", "plaid", "notion", "vanta", "ramp", "openai"].map((s) => ({ ats: "ab", slug: s })),
    ...["palantir", "zoox"].map((s) => ({ ats: "lv", slug: s })),
    // more US-hiring companies on the same public boards (fintech and compliance first)
    ...["mercury", "payoneer", "wise", "anthropic", "adyen", "n26", "blend", "monzo", "upstart", "oportun", "current", "gemini", "public", "lithic", "consensys",
        "bitgo", "alpaca", "ripple", "highnote", "fireblocks", "treasuryprime", "hummingbirdregtech", "veriff", "complyadvantage", "jumio", "alloy", "coalition",
        "clear", "idme", "onetrust", "rubrik", "zscaler", "netskope", "fivetran", "cockroachlabs", "singlestore", "starburst", "tanium", "bitwarden", "doximity",
        "modernhealth", "zocdoc", "oscar", "nuro", "netlify", "vercel", "waymo", "intercom", "attentive", "stockx", "faire", "klaviyo", "braze", "yotpo", "mixpanel",
        "tripadvisor", "peloton", "via", "nextdoor", "shipmonk", "doordashusa", "carvana"].map((s) => ({ ats: "gh", slug: s })),
    ...["binance", "tala", "wealthfront", "outreach", "matchgroup"].map((s) => ({ ats: "lv", slug: s })),
    ...["writer", "replit", "elevenlabs", "modal", "decagon", "supabase", "baseten", "perplexity", "sierra", "cohere", "harvey", "suno", "persona", "middesk",
        "sardine", "semgrep", "column", "socket"].map((s) => ({ ats: "ab", slug: s })),
];
// companies with many H-1B filings in past years (public USCIS / DOL data); others show "check H-1B" unless the post says
const SPONSOR_SLUGS = new Set(["stripe", "figma", "robinhood", "chime", "lyft", "instacart", "reddit", "dropbox", "coinbase", "pinterest", "gusto", "airbnb", "affirm",
    "okta", "discord", "brex", "cloudflare", "twilio", "elastic", "squarespace", "carta", "duolingo", "asana", "airtable", "flexport", "betterment", "toast", "samsara",
    "sofi", "scaleai", "checkr", "databricks", "datadog", "mongodb", "gitlab", "linear", "plaid", "notion", "vanta", "ramp", "openai", "palantir", "zoox",
    "mercury", "payoneer", "wise", "anthropic", "adyen", "upstart", "ripple", "alpaca", "fireblocks", "onetrust", "rubrik", "zscaler", "netskope", "fivetran",
    "cockroachlabs", "tanium", "zocdoc", "oscar", "nuro", "waymo", "intercom", "faire", "klaviyo", "braze", "mixpanel", "tripadvisor", "peloton", "doordashusa",
    "carvana", "binance", "wealthfront", "outreach", "matchgroup", "perplexity", "cohere", "harvey", "elevenlabs", "replit", "vercel", "bitgo", "gemini", "consensys"]);
// big US employers that sponsor H-1B often (for jobs from job-search services)
const SPONSOR_NAMES = /\b(amazon|google|alphabet|microsoft|meta|facebook|apple|netflix|nvidia|intel|qualcomm|cisco|oracle|salesforce|adobe|ibm|vmware|broadcom|dell|hp|servicenow|workday|intuit|paypal|visa|mastercard|american express|capital one|jpmorgan|chase|goldman sachs|morgan stanley|citi|citigroup|citibank|bank of america|wells fargo|barclays|hsbc|deutsche bank|ubs|bny|state street|northern trust|charles schwab|fidelity|blackrock|vanguard|pnc|u\.?s\.? bank|truist|td bank|discover|synchrony|ally|fiserv|fis|global payments|deloitte|pwc|pricewaterhouse|ernst|ey|kpmg|accenture|cognizant|infosys|tata|tcs|wipro|hcl|tech mahindra|capgemini|ltimindtree|mphasis|genpact|uber|lyft|airbnb|doordash|walmart|target|costco|home depot|cvs|unitedhealth|optum|humana|elevance|anthem|verizon|at&t|t-mobile|comcast|bloomberg|moody|s&p global|experian|equifax|transunion|nasdaq|ice|cme)\b/i;
const NAMES = { scaleai: "Scale AI", sofi: "SoFi", gitlab: "GitLab", mongodb: "MongoDB", openai: "OpenAI", zoox: "Zoox" };
// [what the company does, sector for the Industry filter, stage]
const ABOUT = {
    stripe: ["Fintech · Payments", "Fintech", "Late Stage"], figma: ["Design Software", "Software", "Public"], robinhood: ["Fintech · Investing", "Fintech", "Public"],
    chime: ["Fintech · Banking", "Fintech", "Public"], lyft: ["Transportation · Ride Sharing", "Transport & Logistics", "Public"], instacart: ["E-commerce · Grocery", "Consumer", "Public"],
    reddit: ["Social Media", "Consumer", "Public"], dropbox: ["Cloud Storage", "Software", "Public"], coinbase: ["Crypto · Fintech", "Fintech", "Public"],
    pinterest: ["Social Media", "Consumer", "Public"], gusto: ["HR · Payroll Software", "Software", "Late Stage"], airbnb: ["Travel · Marketplace", "Consumer", "Public"],
    affirm: ["Fintech · Lending", "Fintech", "Public"], okta: ["Cybersecurity · Identity", "Cybersecurity", "Public"], discord: ["Social · Communication", "Consumer", "Late Stage"],
    brex: ["Fintech · Corporate Cards", "Fintech", "Late Stage"], cloudflare: ["Cloud · Cybersecurity", "Cybersecurity", "Public"], twilio: ["Cloud Communications", "Software", "Public"],
    elastic: ["Search · Big Data", "AI & Data", "Public"], squarespace: ["Website Builder", "Software", "Private"], carta: ["Fintech · Equity Management", "Fintech", "Late Stage"],
    duolingo: ["Education Technology", "Consumer", "Public"], asana: ["Productivity Software", "Software", "Public"], airtable: ["Productivity Software", "Software", "Late Stage"],
    flexport: ["Logistics · Supply Chain", "Transport & Logistics", "Late Stage"], betterment: ["Fintech · Investing", "Fintech", "Late Stage"], toast: ["Restaurant Technology", "Software", "Public"],
    samsara: ["IoT · Fleet Operations", "Transport & Logistics", "Public"], sofi: ["Fintech · Banking", "Fintech", "Public"], scaleai: ["Artificial Intelligence (AI) · Data", "AI & Data", "Late Stage"],
    checkr: ["HR · Background Checks", "Software", "Late Stage"], databricks: ["Big Data · Artificial Intelligence (AI)", "AI & Data", "Late Stage"], datadog: ["Cloud Monitoring", "Software", "Public"],
    mongodb: ["Databases", "AI & Data", "Public"], gitlab: ["Developer Tools", "Software", "Public"], linear: ["Developer Tools", "Software", "Growth Stage"],
    plaid: ["Fintech · Banking APIs", "Fintech", "Late Stage"], notion: ["Productivity Software", "Software", "Late Stage"], vanta: ["Cybersecurity · Compliance", "Cybersecurity", "Growth Stage"],
    ramp: ["Fintech · Corporate Cards", "Fintech", "Late Stage"], openai: ["Artificial Intelligence (AI)", "AI & Data", "Late Stage"], palantir: ["Big Data · Analytics", "AI & Data", "Public"],
    zoox: ["Autonomous Vehicles", "Transport & Logistics", "Part of Amazon"],
};
Object.assign(ABOUT, {
    mercury: ["Fintech · Banking", "Fintech", "Late Stage"], payoneer: ["Fintech · Payments", "Fintech", "Public"], wise: ["Fintech · Money Transfer", "Fintech", "Public"],
    anthropic: ["Artificial Intelligence (AI)", "AI & Data", "Late Stage"], adyen: ["Fintech · Payments", "Fintech", "Public"], n26: ["Fintech · Banking", "Fintech", "Late Stage"],
    blend: ["Fintech · Lending Software", "Fintech", "Public"], monzo: ["Fintech · Banking", "Fintech", "Late Stage"], upstart: ["Fintech · Lending", "Fintech", "Public"],
    oportun: ["Fintech · Lending", "Fintech", "Public"], current: ["Fintech · Banking", "Fintech", "Growth Stage"], gemini: ["Crypto · Exchange", "Fintech", "Late Stage"],
    public: ["Fintech · Investing", "Fintech", "Growth Stage"], lithic: ["Fintech · Card Issuing", "Fintech", "Growth Stage"], consensys: ["Crypto · Blockchain", "Fintech", "Late Stage"],
    bitgo: ["Crypto · Custody", "Fintech", "Late Stage"], alpaca: ["Fintech · Brokerage APIs", "Fintech", "Growth Stage"], ripple: ["Crypto · Payments", "Fintech", "Late Stage"],
    highnote: ["Fintech · Card Issuing", "Fintech", "Growth Stage"], fireblocks: ["Crypto · Security", "Fintech", "Late Stage"], treasuryprime: ["Fintech · Banking APIs", "Fintech", "Growth Stage"],
    hummingbirdregtech: ["RegTech · AML Case Management", "Fintech", "Growth Stage"], veriff: ["Identity Verification (KYC)", "Fintech", "Growth Stage"],
    complyadvantage: ["RegTech · AML Screening", "Fintech", "Growth Stage"], jumio: ["Identity Verification (KYC)", "Fintech", "Late Stage"], alloy: ["RegTech · Identity & Fraud", "Fintech", "Late Stage"],
    coalition: ["Cyber Insurance", "Cybersecurity", "Late Stage"], clear: ["Identity · Security", "Cybersecurity", "Public"], idme: ["Digital Identity", "Cybersecurity", "Late Stage"],
    onetrust: ["Privacy · Compliance Software", "Cybersecurity", "Late Stage"], rubrik: ["Data Security", "Cybersecurity", "Public"], zscaler: ["Cloud Security", "Cybersecurity", "Public"],
    netskope: ["Cloud Security", "Cybersecurity", "Late Stage"], fivetran: ["Data Integration", "AI & Data", "Late Stage"], cockroachlabs: ["Databases", "AI & Data", "Late Stage"],
    singlestore: ["Databases", "AI & Data", "Late Stage"], starburst: ["Data Analytics", "AI & Data", "Late Stage"], tanium: ["Endpoint Security", "Cybersecurity", "Late Stage"],
    bitwarden: ["Password Security", "Cybersecurity", "Growth Stage"], doximity: ["Health Technology", "Healthcare", "Public"], modernhealth: ["Mental Health", "Healthcare", "Late Stage"],
    zocdoc: ["Health Technology", "Healthcare", "Late Stage"], oscar: ["Health Insurance", "Healthcare", "Public"], nuro: ["Autonomous Vehicles", "Transport & Logistics", "Late Stage"],
    netlify: ["Developer Tools", "Software", "Late Stage"], vercel: ["Developer Tools", "Software", "Late Stage"], waymo: ["Autonomous Vehicles", "Transport & Logistics", "Part of Alphabet"],
    intercom: ["Customer Support Software", "Software", "Late Stage"], attentive: ["Marketing Software", "Software", "Late Stage"], stockx: ["E-commerce · Marketplace", "Consumer", "Late Stage"],
    faire: ["E-commerce · Wholesale", "Consumer", "Late Stage"], klaviyo: ["Marketing Software", "Software", "Public"], braze: ["Customer Engagement Software", "Software", "Public"],
    yotpo: ["E-commerce Marketing", "Software", "Late Stage"], mixpanel: ["Product Analytics", "AI & Data", "Late Stage"], tripadvisor: ["Travel", "Consumer", "Public"],
    peloton: ["Fitness", "Consumer", "Public"], via: ["Transit Technology", "Transport & Logistics", "Late Stage"], nextdoor: ["Social Network", "Consumer", "Public"],
    shipmonk: ["E-commerce Logistics", "Transport & Logistics", "Growth Stage"], doordashusa: ["Food Delivery", "Consumer", "Public"], carvana: ["E-commerce · Cars", "Consumer", "Public"],
    binance: ["Crypto · Exchange", "Fintech", "Late Stage"], tala: ["Fintech · Lending", "Fintech", "Late Stage"], wealthfront: ["Fintech · Investing", "Fintech", "Late Stage"],
    outreach: ["Sales Software", "Software", "Late Stage"], matchgroup: ["Online Dating", "Consumer", "Public"], writer: ["Artificial Intelligence (AI)", "AI & Data", "Late Stage"],
    replit: ["Developer Tools · AI", "Software", "Late Stage"], elevenlabs: ["Artificial Intelligence (AI) · Voice", "AI & Data", "Late Stage"], modal: ["AI Infrastructure", "AI & Data", "Growth Stage"],
    decagon: ["Artificial Intelligence (AI)", "AI & Data", "Growth Stage"], supabase: ["Developer Tools · Databases", "Software", "Late Stage"], baseten: ["AI Infrastructure", "AI & Data", "Growth Stage"],
    perplexity: ["Artificial Intelligence (AI) · Search", "AI & Data", "Late Stage"], sierra: ["Artificial Intelligence (AI)", "AI & Data", "Late Stage"], cohere: ["Artificial Intelligence (AI)", "AI & Data", "Late Stage"],
    harvey: ["Artificial Intelligence (AI) · Legal", "AI & Data", "Late Stage"], suno: ["Artificial Intelligence (AI) · Music", "AI & Data", "Growth Stage"], persona: ["Identity Verification (KYC)", "Fintech", "Late Stage"],
    middesk: ["Business Verification (KYB)", "Fintech", "Growth Stage"], sardine: ["Fraud & AML Platform", "Fintech", "Growth Stage"], semgrep: ["Application Security", "Cybersecurity", "Growth Stage"],
    column: ["Fintech · Bank", "Fintech", "Growth Stage"], socket: ["Supply Chain Security", "Cybersecurity", "Growth Stage"],
});
Object.assign(NAMES, { n26: "N26", idme: "ID.me", oportun: "Oportun", hummingbirdregtech: "Hummingbird", complyadvantage: "ComplyAdvantage", cockroachlabs: "Cockroach Labs",
    singlestore: "SingleStore", treasuryprime: "Treasury Prime", onetrust: "OneTrust", doordashusa: "DoorDash", modernhealth: "Modern Health", stockx: "StockX",
    bitgo: "BitGo", elevenlabs: "ElevenLabs", matchgroup: "Match Group", tripadvisor: "Tripadvisor", shipmonk: "ShipMonk", clear: "CLEAR", public: "Public.com", current: "Current" });
const nameOf = (slug) => NAMES[slug] || slug.charAt(0).toUpperCase() + slug.slice(1);

const TTL = 30 * 60 * 1000;
const cache = new Map(); // board key -> { at, jobs }
const detailCache = new Map(); // greenhouse job url -> text
// job id -> the post as found, kept a few hours so the AI Job Hunter can read the full text of a job shown on screen
const postCache = new Map();
const keepPost = (j) => {
    postCache.set(j.id, { at: Date.now(), title: j.title, company: j.company, location: j.location, url: j.url, salary: j.salary || "", text: String(j.text || "").slice(0, 12000) });
    if (postCache.size > 20000) for (const [k, v] of postCache) { if (Date.now() - v.at > 6 * 3600 * 1000 || postCache.size > 15000) postCache.delete(k); else break; }
};
const postOf = (id) => { const p = postCache.get(String(id)); return p && Date.now() - p.at < 6 * 3600 * 1000 ? p : null; };

const get = (url) => fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": "GBT-Office-JobSearch/1.0" } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
const plain = (html) => String(html || "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/<(br|\/p|\/li|\/h\d)\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").replace(/\n\s+/g, "\n").trim();

// one shape for every board: { id, company, title, location, url, posted, text, workplace }
const loadBoard = async ({ ats, slug }) => {
    const key = `${ats}:${slug}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.jobs;
    let jobs = [];
    if (ats === "gh") {
        const j = await get(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`);
        jobs = (j?.jobs || []).map((x) => ({
            id: `gh-${slug}-${x.id}`, slug, company: nameOf(slug), title: x.title, location: x.location?.name || "", url: x.absolute_url,
            posted: x.first_published || x.updated_at, text: "", detail: `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${x.id}`, workplace: "",
        }));
    } else if (ats === "lv") {
        const j = await get(`https://api.lever.co/v0/postings/${slug}?mode=json`);
        jobs = (Array.isArray(j) ? j : []).map((x) => ({
            id: `lv-${slug}-${x.id}`, slug, kind: x.categories?.commitment || "", company: nameOf(slug), title: x.text, location: [x.categories?.location, ...(x.categories?.allLocations || [])].filter(Boolean).join("; "),
            url: x.hostedUrl, posted: x.createdAt ? new Date(x.createdAt).toISOString() : null,
            text: [x.descriptionPlain, ...(x.lists || []).map((l) => `${l.text}\n${plain(l.content)}`), x.additionalPlain].filter(Boolean).join("\n"),
            workplace: String(x.workplaceType || "").toLowerCase(),
            salary: x.salaryRange ? `$${Math.round(x.salaryRange.min / 1000)}K - $${Math.round(x.salaryRange.max / 1000)}K` : "",
        }));
    } else if (ats === "ab") {
        const j = await get(`https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`);
        jobs = (j?.jobs || []).filter((x) => x.isListed !== false).map((x) => ({
            id: `ab-${slug}-${x.id}`, slug, kind: x.employmentType || "", company: nameOf(slug), title: x.title,
            location: [x.location, ...(x.secondaryLocations || []).map((l) => l.location)].filter(Boolean).join("; "),
            url: x.jobUrl, posted: x.publishedAt, text: x.descriptionPlain || plain(x.descriptionHtml),
            workplace: String(x.workplaceType || (x.isRemote ? "remote" : "")).toLowerCase(),
            salary: x.compensation?.compensationTierSummary || "",
        }));
    }
    cache.set(key, { at: Date.now(), jobs });
    return jobs;
};

// ---------- filters ----------
const STATES = { AL: "alabama", AK: "alaska", AZ: "arizona", AR: "arkansas", CA: "california", CO: "colorado", CT: "connecticut", DE: "delaware", FL: "florida", GA: "georgia",
    HI: "hawaii", ID: "idaho", IL: "illinois", IN: "indiana", IA: "iowa", KS: "kansas", KY: "kentucky", LA: "louisiana", ME: "maine", MD: "maryland", MA: "massachusetts",
    MI: "michigan", MN: "minnesota", MS: "mississippi", MO: "missouri", MT: "montana", NE: "nebraska", NV: "nevada", NH: "new hampshire", NJ: "new jersey", NM: "new mexico",
    NY: "new york", NC: "north carolina", ND: "north dakota", OH: "ohio", OK: "oklahoma", OR: "oregon", PA: "pennsylvania", RI: "rhode island", SC: "south carolina",
    SD: "south dakota", TN: "tennessee", TX: "texas", UT: "utah", VT: "vermont", VA: "virginia", WA: "washington", WV: "west virginia", WI: "wisconsin", WY: "wyoming", DC: "district of columbia" };
const US_CITIES = /\b(san francisco|new york|nyc|seattle|austin|boston|chicago|los angeles|denver|atlanta|miami|dallas|houston|washington|palo alto|mountain view|sunnyvale|san jose|san mateo|menlo park|redmond|bellevue|portland|salt lake|phoenix|philadelphia|pittsburgh|raleigh|charlotte|nashville|minneapolis|detroit|columbus|san diego|irvine|oakland|brooklyn|jersey city|bay area|silicon valley)\b/i;
const statesIn = (loc) => {
    const out = new Set();
    for (const [code, name] of Object.entries(STATES)) {
        if (new RegExp(`(,|\\s|^)${code}(\\b|$)`).test(loc) || new RegExp(`\\b${name}\\b`, "i").test(loc)) out.add(code);
    }
    return out;
};
const isUS = (loc) => /\b(united states|usa|u\.s\.|us-?remote|remote[\s,-]*(us|usa|united states)|(us|usa)[\s,-]*remote|north america|americas)\b/i.test(loc)
    || /(^|[\s,(;-])US($|[\s,);-])/.test(loc) || US_CITIES.test(loc) || statesIn(loc).size > 0;

const modeOf = (job) => {
    const w = job.workplace;
    const loc = job.location.toLowerCase();
    const txt = job.text.slice(0, 4000).toLowerCase();
    if (w === "remote" || /\bremote\b/.test(loc)) return "remote";
    if (w === "hybrid" || /\bhybrid\b/.test(loc) || /\bhybrid\b/.test(txt)) return "hybrid";
    if (w === "onsite" || w === "on-site") return "onsite";
    if (/\b(fully remote|100% remote|remote-first)\b/.test(txt)) return "remote";
    return "onsite";
};

const NO_SPONSOR = /(not (be )?(able|eligible) to sponsor|unable to (provide |offer )?sponsor|(does|do|will|can|is) not (offer|provide|support|sponsor)[^.]{0,40}(visa|sponsorship|h-?1b)|no (visa )?sponsorship|without (the need for )?(current or future )?(visa )?sponsorship|sponsorship (is )?not (available|offered|provided)|must be (a )?(us|u\.s\.) citizen|us citizenship (is )?required|security clearance)/i;
const SPONSOR = /(visa sponsorship (is )?(available|offered|provided)|will sponsor|sponsorship available|h-?1b (transfer|sponsorship) (is )?(available|welcome|supported))/i;

// title words, with what they also go by
const STOP = new Set("a an and the of for to in at with i ii iii iv sr jr senior junior lead staff principal associate entry level mid remote hybrid".split(" "));
const ALSO = {
    aml: ["anti-money laundering", "anti money laundering", "financial crime", "financial crimes", "bsa", "fincrime"],
    kyc: ["know your customer", "kyb", "customer due diligence", "cdd", "onboarding"],
    developer: ["engineer"], engineer: ["developer"], swe: ["software engineer"],
    analyst: ["analyst", "specialist", "investigator"], investigator: ["analyst", "investigator"],
    compliance: ["compliance", "risk", "regulatory"], frontend: ["front-end", "front end", "ui"], backend: ["back-end", "back end"],
    fullstack: ["full-stack", "full stack"], devops: ["sre", "site reliability", "platform"], ml: ["machine learning"], ai: ["machine learning", "ml"],
};
const ROLE = new Set("analyst analysts specialist engineer developer manager associate investigator officer coordinator consultant administrator representative assistant lead director".split(" "));
const titleWords = (t) => String(t || "").toLowerCase().replace(/[|/,()&-]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
const titleMatch = (query, title) => {
    const words = titleWords(query);
    if (!words.length) return 0;
    const t = ` ${String(title).toLowerCase().replace(/[|/,()&]/g, " ")} `;
    const has = (w) => t.includes(` ${w} `) || t.includes(` ${w}s `) || (ALSO[w] || []).some((a) => t.includes(a));
    // the main words (AML, KYC, Software, Data…) must match, not only a role word like Analyst or Engineer
    const main = words.filter((w) => !ROLE.has(w));
    if (main.length && !main.some(has)) return 0;
    return words.filter(has).length / words.length;
};

// ---------- the match to the CV ----------
const levelOf = (title) => {
    const t = title.toLowerCase();
    if (/\b(intern|internship|new grad|graduate|co-?op)\b/.test(t)) return { min: 0, max: 1, word: "Intern / New Grad" };
    if (/\b(entry|junior|jr\.?|associate|i)\b/.test(t) && !/\b(ii|iii|iv)\b/.test(t)) return { min: 0, max: 3, word: "Entry level" };
    if (/\b(principal|staff|director|head of|vp|distinguished)\b/.test(t)) return { min: 8, max: 40, word: "Staff / principal" };
    if (/\b(senior|sr\.?|lead|manager|iii|iv)\b/.test(t)) return { min: 5, max: 40, word: "Senior" };
    return { min: 2, max: 8, word: "Mid level" };
};
const yearsAsked = (text) => {
    const m = String(text).match(/(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?years?(?:'|’)?\s*(?:of\s*)?(?:relevant\s*|professional\s*|related\s*|industry\s*)?experience/i);
    return m ? Number(m[1]) : null;
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const matchJob = (job, cv, fit) => {
    const years = Number(cv.total_experience_years) || 0;
    const lvl = levelOf(job.title);
    const asked = yearsAsked(job.text);
    const need = asked ?? lvl.min;
    const exp = years >= need ? (years <= Math.max(lvl.max, need + 6) ? 1 : 0.7) : Math.max(0, 1 - (need - years) * 0.2);
    const skills = [...new Set([...(cv.skills || []), ...(cv.tools || [])].map((s) => String(s).trim()).filter((s) => s.length > 1 && s.length < 40))];
    const hay = `${job.title}\n${job.text}`.toLowerCase();
    const found = job.text ? skills.filter((s) => new RegExp(`(^|[^a-z0-9])${esc(s.toLowerCase())}([^a-z0-9]|$)`).test(hay)) : [];
    const skill = job.text ? Math.min(1, found.length / 6) : 0.4;
    const title = Math.max(fit(job.title), titleMatch(cv.current_title || cv.headline || "", job.title));
    const score = Math.round((exp * 0.35 + skill * 0.4 + Math.min(1, title) * 0.25) * 100);
    return { score, level: score >= 75 ? "strong" : score >= 50 ? "fair" : "low", experience: Math.round(exp * 100), skill: Math.round(skill * 100), title: Math.round(Math.min(1, title) * 100), skills_found: found.slice(0, 12), seniority: lvl.word, years_asked: asked };
};
const jobTypeOf = (job) => {
    const k = `${job.kind || ""} ${job.title}`.toLowerCase();
    if (/intern(ship)?\b|co-?op\b/.test(k)) return "Internship";
    if (/contract|contractor|temporary|temp\b|freelance/.test(k)) return "Contract";
    if (/part[\s-]?time|parttime/.test(k)) return "Part-time";
    return "Full-time";
};
const salaryOf = (job) => {
    if (job.salary) return job.salary;
    const m = job.text.match(/\$\s?(\d{2,3}(?:,\d{3})+|\d{2,3}(?:\.\d)?\s?[kK])\s*(?:-|–|—|to)\s*\$?\s?(\d{2,3}(?:,\d{3})+|\d{2,3}(?:\.\d)?\s?[kK])/);
    if (!m) return "";
    const k = (v) => (/k/i.test(v) ? Math.round(parseFloat(v)) : Math.round(Number(v.replace(/,/g, "")) / 1000));
    const a = k(m[1]); const b = k(m[2]);
    return a >= 20 && b >= a ? `$${a}K/yr - $${b}K/yr` : "";
};

/**
 * Find jobs. opts: { title, modes: ["remote","hybrid","onsite","relocation"], h1b: bool, cv: details }
 * On-site means the CV's own state; Relocation means on-site anywhere in the US.
 */
// ---------- similar titles: one search also finds the jobs the same person does under other names ----------
const FAMILIES = [
    { keys: ["aml", "kyc", "bsa", "financial crime", "fincrime", "sanctions", "transaction monitoring", "anti-money", "anti money", "cdd", "edd", "due diligence"],
        titles: ["AML Analyst", "KYC Analyst", "BSA Analyst", "Financial Crimes Analyst", "Financial Crime Analyst", "Sanctions Analyst", "Transaction Monitoring Analyst",
            "AML Investigator", "Financial Crimes Investigator", "Due Diligence Analyst", "Compliance Analyst", "BSA/AML Compliance", "Fraud Analyst", "Risk Analyst",
            "AML Specialist", "KYC Specialist", "Compliance Specialist", "Financial Crimes Specialist", "Onboarding Analyst", "Risk Operations"] },
    { keys: ["fraud", "risk operations", "trust and safety", "trust & safety"], titles: ["Fraud Analyst", "Fraud Investigator", "Risk Analyst", "Risk Operations", "Trust and Safety", "Disputes Analyst", "Chargeback Analyst"] },
    { keys: ["compliance"], titles: ["Compliance Analyst", "Compliance Specialist", "Compliance Officer", "Regulatory Compliance", "Compliance Associate", "Compliance Manager"] },
    { keys: ["software", "developer", "full stack", "fullstack", "backend", "back end", "frontend", "front end", "swe"],
        titles: ["Software Engineer", "Software Developer", "Full Stack Engineer", "Backend Engineer", "Frontend Engineer", "Application Engineer", "Product Engineer", "Web Developer"] },
    { keys: ["java", "python", "react", "node", ".net", "golang", "ruby"], titles: ["Software Engineer", "Backend Engineer", "Full Stack Engineer"] },
    { keys: ["data analyst", "business analyst", "bi analyst", "analytics", "reporting analyst", "business intelligence"],
        titles: ["Data Analyst", "Business Analyst", "Analytics Engineer", "BI Analyst", "Business Intelligence", "Reporting Analyst", "Operations Analyst", "Product Analyst"] },
    { keys: ["data scientist", "machine learning", "ml engineer", "ai engineer", "applied scientist"], titles: ["Data Scientist", "Machine Learning Engineer", "ML Engineer", "AI Engineer", "Applied Scientist", "Research Engineer"] },
    { keys: ["data engineer", "etl"], titles: ["Data Engineer", "Analytics Engineer", "Data Platform Engineer", "Big Data Engineer"] },
    { keys: ["devops", "sre", "site reliability", "cloud engineer", "platform engineer", "infrastructure"], titles: ["DevOps Engineer", "Site Reliability Engineer", "Cloud Engineer", "Platform Engineer", "Infrastructure Engineer", "Production Engineer"] },
    { keys: ["qa", "quality assurance", "test engineer", "sdet", "automation"], titles: ["QA Engineer", "Quality Assurance", "Test Engineer", "SDET", "Software Engineer in Test", "Automation Engineer"] },
    { keys: ["security", "cyber", "soc", "infosec"], titles: ["Security Engineer", "Security Analyst", "Cybersecurity Analyst", "SOC Analyst", "Detection Engineer", "Application Security"] },
    { keys: ["product manager", "program manager", "project manager", "scrum"], titles: ["Product Manager", "Program Manager", "Project Manager", "Technical Program Manager", "Product Owner"] },
];
const expandTitles = (titles) => {
    const out = new Set(titles);
    for (const t of titles) {
        const lt = ` ${t.toLowerCase()} `;
        for (const f of FAMILIES) if (f.keys.some((k) => lt.includes(k))) f.titles.forEach((x) => out.add(x));
    }
    return [...out].slice(0, 30);
};

// ---------- job-search services (more companies than the boards) ----------
const usState = (txt) => { const s = statesIn(String(txt || "")); return s.size > 0; };
const remotiveJobs = async (q) => {
    const key = `rm:${q.toLowerCase()}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.jobs;
    const j = await get(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(q)}&limit=100`);
    const jobs = (j?.jobs || []).filter((x) => /usa|united states|\bus\b|americas|north america|worldwide|anywhere/i.test(x.candidate_required_location || "")).map((x) => ({
        id: `rm-${x.id}`, source: "Remotive", company: x.company_name, title: x.title, location: `Remote (${x.candidate_required_location || "US"})`, url: x.url,
        posted: x.publication_date, text: plain(x.description), workplace: "remote", salary: x.salary || "", kind: x.job_type || "",
    }));
    cache.set(key, { at: Date.now(), jobs });
    return jobs;
};
const adzunaJobs = async (q, keys) => {
    if (!keys.adzuna_id || !keys.adzuna_key) return [];
    const key = `az:${q.toLowerCase()}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.jobs;
    const pages = await Promise.all([1, 2].map((p) => get(`https://api.adzuna.com/v1/api/jobs/us/search/${p}?app_id=${encodeURIComponent(keys.adzuna_id)}&app_key=${encodeURIComponent(keys.adzuna_key)}&results_per_page=50&max_days_old=45&what_phrase=${encodeURIComponent(q)}&content-type=application/json`)));
    const jobs = pages.flatMap((j) => j?.results || []).map((x) => ({
        id: `az-${x.id}`, source: "Adzuna", company: x.company?.display_name || "Company", title: plain(x.title), location: x.location?.display_name || "United States",
        // Adzuna's own pages only open from the US, so the link searches for the employer's own posting instead
        url: `https://www.google.com/search?q=${encodeURIComponent(`${x.company?.display_name || ""} "${plain(x.title)}" careers apply`)}`, url_note: "Search", posted: x.created, text: plain(x.description), workplace: /remote/i.test(`${x.title} ${x.description}`) ? "remote" : "",
        salary: x.salary_min && x.salary_max && !x.salary_is_predicted ? `$${Math.round(x.salary_min / 1000)}K/yr - $${Math.round(x.salary_max / 1000)}K/yr` : "",
        kind: [x.contract_time, x.contract_type].filter(Boolean).join(" ").replace("_", "-"),
    }));
    cache.set(key, { at: Date.now(), jobs });
    return jobs;
};
const jsearchJobs = async (q, keys, remoteOnly) => {
    if (!keys.jsearch_key) return [];
    const key = `js:${q.toLowerCase()}:${remoteOnly ? 1 : 0}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.jobs;
    const url = `https://jsearch.p.rapidapi.com/search?query=${encodeURIComponent(`${q} in USA`)}&page=1&num_pages=3&country=us&date_posted=month${remoteOnly ? "&work_from_home=true" : ""}`;
    const j = await fetch(url, { headers: { "X-RapidAPI-Key": keys.jsearch_key, "X-RapidAPI-Host": "jsearch.p.rapidapi.com" }, signal: AbortSignal.timeout(25000) })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const jobs = (j?.data || []).map((x) => ({
        id: `js-${x.job_id}`, source: x.job_publisher || "JSearch", company: x.employer_name || "Company", title: x.job_title,
        location: x.job_is_remote ? "Remote US" : [x.job_city, x.job_state, "US"].filter(Boolean).join(", "), url: x.job_apply_link || x.job_google_link,
        posted: x.job_posted_at_datetime_utc, text: String(x.job_description || ""), workplace: x.job_is_remote ? "remote" : "",
        salary: x.job_min_salary && x.job_max_salary ? `$${Math.round(x.job_min_salary / 1000)}K/yr - $${Math.round(x.job_max_salary / 1000)}K/yr` : "",
        kind: String(x.job_employment_type || "").toLowerCase().replace("fulltime", "full-time").replace("parttime", "part-time").replace("contractor", "contract"),
    }));
    cache.set(key, { at: Date.now(), jobs });
    return jobs;
};

// a small helper: one cached service call
const cached = async (key, fn) => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.jobs;
    const jobs = await fn().catch(() => []);
    cache.set(key, { at: Date.now(), jobs });
    return jobs;
};
const money = (a, b) => (a && b ? `$${Math.round(a / 1000)}K/yr - $${Math.round(b / 1000)}K/yr` : "");
const usOk = (txt) => !txt || /usa|united states|\bus\b|u\.s\.|americas|north america|worldwide|anywhere|global/i.test(txt);

// Himalayas: remote jobs, free, no key
const himalayasJobs = (q) => cached(`hm:${q.toLowerCase()}`, async () => {
    const pages = await Promise.all([1, 2, 3].map((p) => get(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&country=US&page=${p}`)));
    return pages.flatMap((j) => j?.jobs || []).filter((x) => usOk((x.locationRestrictions || []).join(" "))).map((x) => ({
        id: `hm-${x.guid || x.applicationLink}`, source: "Himalayas", company: x.companyName || "Company", title: x.title,
        location: `Remote (${(x.locationRestrictions || []).slice(0, 2).join(", ") || "US"})`, url: x.applicationLink, posted: x.pubDate ? new Date(x.pubDate * 1000).toISOString() : null,
        text: plain(x.description || x.excerpt || ""), workplace: "remote", salary: x.salaryPeriod === "annual" ? money(x.minSalary, x.maxSalary) : "",
        kind: String(x.employmentType || "").toLowerCase().replace("full time", "full-time").replace("part time", "part-time"),
    }));
});
// Jobicy: remote jobs open to the US, free, no key
const jobicyJobs = (q) => cached(`jc:${q.toLowerCase()}`, async () => {
    const j = await get(`https://jobicy.com/api/v2/remote-jobs?count=50&geo=usa&tag=${encodeURIComponent(q)}`);
    return (j?.jobs || []).map((x) => ({
        id: `jc-${x.id}`, source: "Jobicy", company: x.companyName || "Company", title: plain(x.jobTitle), location: `Remote (${x.jobGeo || "USA"})`, url: x.url,
        posted: x.pubDate, text: plain(x.jobDescription || x.jobExcerpt || ""), workplace: "remote",
        salary: x.salaryPeriod === "yearly" && x.salaryCurrency === "USD" ? money(x.salaryMin, x.salaryMax) : "", kind: String((x.jobType || [])[0] || "").toLowerCase(),
    }));
});
// RemoteOK: remote jobs by tag, free, no key (asks for a link back to them, shown on the card as the source)
const remoteokJobs = (q) => cached(`ro:${q.toLowerCase()}`, async () => {
    const tag = q.toLowerCase().trim().split(/\s+/)[0].replace(/[^a-z0-9-]/g, "");
    if (!tag) return [];
    const j = await get(`https://remoteok.com/api?tag=${encodeURIComponent(tag)}`);
    return (Array.isArray(j) ? j.slice(1) : []).filter((x) => x.position && usOk(x.location)).map((x) => ({
        id: `ro-${x.id}`, source: "RemoteOK", company: x.company || "Company", title: plain(x.position), location: `Remote (${x.location || "Worldwide"})`, url: x.apply_url || x.url,
        posted: x.date, text: plain(x.description || ""), workplace: "remote", salary: money(x.salary_min, x.salary_max), kind: "",
    }));
});
// USAJOBS: US government jobs, free key (data.usajobs.gov). Most need US citizenship, so they never pass "H-1B only".
const usajobsJobs = (q, keys) => (!keys.usajobs_key || !keys.usajobs_email ? [] : cached(`uj:${q.toLowerCase()}`, async () => {
    const j = await fetch(`https://data.usajobs.gov/api/search?Keyword=${encodeURIComponent(q)}&ResultsPerPage=100`, {
        headers: { Host: "data.usajobs.gov", "User-Agent": keys.usajobs_email, "Authorization-Key": keys.usajobs_key }, signal: AbortSignal.timeout(20000),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return (j?.SearchResult?.SearchResultItems || []).map((it) => it.MatchedObjectDescriptor).filter(Boolean).map((x) => {
        const pay = (x.PositionRemuneration || [])[0] || {};
        return {
            id: `uj-${x.PositionID}`, source: "USAJOBS", company: x.OrganizationName || x.DepartmentName || "US Government", title: x.PositionTitle,
            location: x.PositionLocationDisplay || "United States", url: x.ApplyURI?.[0] || x.PositionURI, posted: x.PublicationStartDate,
            text: `${plain(x.QualificationSummary || "")} ${plain(x.UserArea?.Details?.JobSummary || "")} U.S. citizenship is required.`,
            workplace: /remote/i.test(x.PositionLocationDisplay || "") ? "remote" : "", salary: pay.RateIntervalCode === "PA" ? money(Number(pay.MinimumRange), Number(pay.MaximumRange)) : "",
            kind: String(x.PositionSchedule?.[0]?.Name || "").toLowerCase(),
        };
    });
}));
// Jooble: jobs from many US job sites, free key (jooble.org/api/about)
const joobleJobs = (q, keys) => (!keys.jooble_key ? [] : cached(`jb:${q.toLowerCase()}`, async () => {
    const pages = await Promise.all([1, 2].map((page) => fetch(`https://jooble.org/api/${encodeURIComponent(keys.jooble_key)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keywords: q, location: "USA", page: String(page) }), signal: AbortSignal.timeout(20000),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
    return pages.flatMap((j) => j?.jobs || []).map((x) => ({
        id: `jb-${x.id}`, source: "Jooble", company: x.company || "Company", title: plain(x.title), location: x.location || "United States", url: x.link,
        posted: x.updated, text: plain(x.snippet || ""), workplace: /remote/i.test(`${x.location} ${x.title}`) ? "remote" : "", salary: "", kind: String(x.type || "").toLowerCase(),
    }));
}));

// Careerjet: large US job aggregator, free affiliate key (partners.careerjet.com)
const careerjetJobs = (q, keys) => (!keys.careerjet_affid ? [] : cached(`cj:${q.toLowerCase()}`, async () => {
    const url = `http://public.api.careerjet.net/search?keywords=${encodeURIComponent(q)}&location=${encodeURIComponent("USA")}&affid=${encodeURIComponent(keys.careerjet_affid)}&user_ip=8.8.8.8&user_agent=GBTOffice&locale_code=en_US&pagesize=99&sort=date`;
    const j = await fetch(url, { signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return (j?.jobs || []).map((x) => ({
        id: `cj-${x.url}`, source: "Careerjet", company: x.company || "Company", title: plain(x.title), location: x.locations || "United States", url: x.url,
        posted: x.date, text: plain(x.description || ""), workplace: /remote/i.test(`${x.locations} ${x.title}`) ? "remote" : "", salary: x.salary || "", kind: "",
    }));
}));
// Findwork: US tech jobs, free API token (findwork.dev)
const findworkJobs = (q, keys) => (!keys.findwork_key ? [] : cached(`fw:${q.toLowerCase()}`, async () => {
    const j = await fetch(`https://findwork.dev/api/jobs/?search=${encodeURIComponent(q)}&location=${encodeURIComponent("United States")}&sort_by=relevance`, {
        headers: { Authorization: `Token ${keys.findwork_key}` }, signal: AbortSignal.timeout(20000),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return (j?.results || []).filter((x) => x.remote || usOk(x.location)).map((x) => ({
        id: `fw-${x.id}`, source: "Findwork", company: x.company_name || "Company", title: plain(x.role), location: x.remote ? `Remote (${x.location || "US"})` : (x.location || "United States"),
        url: x.url, posted: x.date_posted, text: plain(x.text || ""), workplace: x.remote ? "remote" : "", salary: "", kind: String(x.employment_type || "").toLowerCase(),
    }));
}));
// APIJobs: US jobs gathered from many boards, free key (apijobs.dev)
const apijobsJobs = (q, keys) => (!keys.apijobs_key ? [] : cached(`aj:${q.toLowerCase()}`, async () => {
    const j = await fetch("https://api.apijobs.dev/v1/job/search", {
        method: "POST", headers: { "Content-Type": "application/json", apikey: keys.apijobs_key },
        body: JSON.stringify({ q, country: "United States", size: 50 }), signal: AbortSignal.timeout(20000),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return (j?.hits || []).map((x) => ({
        id: `aj-${x.id}`, source: "APIJobs", company: x.hiring_organization_name || "Company", title: plain(x.title),
        location: [x.city, x.region, x.country].filter(Boolean).join(", ") || "United States", url: x.website_url, posted: x.published_at,
        text: plain(x.description || ""), workplace: /remote/i.test(`${x.title} ${x.city}`) ? "remote" : "", salary: money(Number(x.base_salary_min), Number(x.base_salary_max)), kind: String(x.employment_type || "").toLowerCase(),
    }));
}));

// load the boards a few at a time, so no site is asked too much at once
const loadAllBoards = async () => {
    const out = [];
    for (let i = 0; i < BOARDS.length; i += 30) out.push(...(await Promise.all(BOARDS.slice(i, i + 30).map((b) => loadBoard(b).catch(() => [])))).flat());
    return out;
};

/**
 * Find jobs. opts: { titles, modes: ["remote","hybrid","onsite","relocation"], h1b: bool, similar: bool, cv: details, keys: { adzuna_id, adzuna_key, jsearch_key } }
 * On-site means the CV's own state; Relocation means on-site anywhere in the US.
 */
const findJobs = async ({ title, titles, modes, h1b, similar = true, cv, keys = {} }) => {
    const asked = (titles && titles.length ? titles : [title]).filter(Boolean);
    const list_titles = similar ? expandTitles(asked) : asked;
    const fit = (t) => Math.max(...list_titles.map((q) => titleMatch(q, t)));
    const own = (t) => Math.max(...asked.map((q) => titleMatch(q, t))); // the titles typed rank first
    const want = new Set((modes && modes.length ? modes : ["remote", "hybrid", "onsite", "relocation"]).map(String));
    const home = statesIn(String(cv.location || ""));
    const remoteOnly = want.size === 1 && want.has("remote");
    // the services are searched with the titles typed (they do their own matching)
    const [boards, ...services] = await Promise.all([
        loadAllBoards(),
        ...asked.slice(0, 3).flatMap((q) => [remotiveJobs(q).catch(() => []), adzunaJobs(q, keys).catch(() => []), jsearchJobs(q, keys, remoteOnly).catch(() => []),
            himalayasJobs(q), jobicyJobs(q), remoteokJobs(q), usajobsJobs(q, keys), joobleJobs(q, keys),
            careerjetJobs(q, keys), findworkJobs(q, keys), apijobsJobs(q, keys)]),
    ]);
    const all = [...boards, ...services.flat()];
    // 1) title and US first, on the light data
    let list = all
        .map((j) => ({ ...j, title_fit: fit(j.title), own_fit: own(j.title) }))
        .filter((j) => j.title_fit >= 0.5 && (isUS(j.location) || j.source));
    list.sort((a, b) => b.own_fit - a.own_fit || b.title_fit - a.title_fit || String(b.posted || "").localeCompare(String(a.posted || "")));
    list = list.slice(0, 450);
    // 2) read the full posts that need it (Greenhouse lists carry no text), a few at a time
    const need = list.filter((j) => !j.text && j.detail);
    for (let i = 0; i < need.length; i += 40) {
        await Promise.all(need.slice(i, i + 40).map(async (j) => {
            if (!detailCache.has(j.detail)) {
                const d = await get(j.detail);
                detailCache.set(j.detail, d ? plain(d.content) : "");
            }
            j.text = detailCache.get(j.detail) || "";
        }));
    }
    // 3) work type, sponsorship, match
    const out = [];
    for (const j of list) {
        const mode = modeOf(j);
        const states = statesIn(j.location);
        const near = home.size && [...states].some((s) => home.has(s));
        let as = null;
        if (mode === "remote" && want.has("remote")) as = "remote";
        else if (mode === "hybrid" && want.has("hybrid") && (near || want.has("relocation") || !home.size)) as = "hybrid";
        else if (mode === "onsite" && want.has("onsite") && (near || !home.size)) as = "onsite";
        else if (mode !== "remote" && want.has("relocation")) as = "relocation";
        if (!as) continue;
        const noSponsor = NO_SPONSOR.test(j.text);
        const known = j.slug ? SPONSOR_SLUGS.has(j.slug) : SPONSOR_NAMES.test(j.company);
        const h1bState = noSponsor ? "no" : SPONSOR.test(j.text) ? "yes" : known ? "past" : "unknown";
        if (h1b && (h1bState === "no" || h1bState === "unknown")) continue;
        const relocationHelp = /relocation (assistance|support|package|benefits?)|relocation (is )?(available|offered|provided)/i.test(j.text);
        const days = j.posted ? Math.max(0, Math.floor((Date.now() - new Date(j.posted).getTime()) / 86400000)) : null;
        const about = ABOUT[j.slug] || ["", "Other", ""];
        keepPost(j);
        out.push({
            id: j.id, url_note: j.url_note || "", company: j.company, industry: about[0], sector: about[1], stage: about[2], source: j.source || "Company careers page",
            job_type: jobTypeOf(j), title: j.title, location: j.location.split(";").slice(0, 3).join("; "), url: j.url,
            posted: j.posted, days, mode, shown_as: as, salary: salaryOf(j),
            h1b: h1bState, relocation_help: relocationHelp, similar: j.own_fit < 0.5,
            about: j.text.replace(/\s+/g, " ").slice(0, 280),
            match: matchJob(j, cv, fit),
        });
    }
    // the same job posted once per city (or on two sites) becomes one card
    const seen = new Map();
    const merged = [];
    for (const j of out) {
        const k = `${j.company.toLowerCase().replace(/[^a-z0-9]/g, "")}|${j.title.trim().toLowerCase()}`;
        const first = seen.get(k);
        if (!first) { seen.set(k, j); j.locations = [j.location]; merged.push(j); continue; }
        if (!first.locations.includes(j.location)) first.locations.push(j.location);
        if (j.match.score > first.match.score) first.match = j.match;
    }
    for (const j of merged) { j.location = j.locations.slice(0, 3).join("; ") + (j.locations.length > 3 ? ` +${j.locations.length - 3} more` : ""); delete j.locations; }
    merged.sort((a, b) => b.match.score - a.match.score || (a.days ?? 999) - (b.days ?? 999));
    const sources = ["company boards", "Remotive", "Himalayas", "Jobicy", "RemoteOK", keys.adzuna_id && keys.adzuna_key ? "Adzuna" : null, keys.jsearch_key ? "JSearch" : null,
        keys.usajobs_key && keys.usajobs_email ? "USAJOBS" : null, keys.jooble_key ? "Jooble" : null,
        keys.careerjet_affid ? "Careerjet" : null, keys.findwork_key ? "Findwork" : null, keys.apijobs_key ? "APIJobs" : null].filter(Boolean);
    return { jobs: merged.slice(0, 300), searched: all.length, companies: BOARDS.length, sources, similar_titles: list_titles.length - asked.length };
};

module.exports = { findJobs, postOf };
