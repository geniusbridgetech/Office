const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");
const once = require("../../../Utils/once");
const { ROLES } = require("../../../Utils/Security");

/**
 * Festivals of India and the USA. From `days_before` days before a festival until `days_after` days after it,
 * GBT Office shows that festival's theme: a badge on the logo, a greeting banner and the festival's colours.
 *
 *   festivals          one row per festival per year (Admin and HR can change dates, switch off, add their own)
 *   festival_settings  days before / after, and on / off for the whole feature
 *
 * Dates that follow the moon (Holi, Diwali, Eid…) are filled in from published calendars for 2026–2028 and marked
 * "check" so Admin can confirm them; the others are worked out by rule (e.g. Thanksgiving = 4th Thursday of November).
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const canManage = (u) => [ROLES.ADMIN, ROLES.SUPER].includes(Number(u?.type));
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(String(s || "")) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/* ------------------------------------------------------------------ the list */
// icon: picture used on the logo badge and banner. c1 / c2: the festival's two colours. p: priority when two overlap.
const FIXED = [
    { key: "new-year", name: "New Year", country: "ALL", m: 1, d: 1, icon: "fireworks", c1: "#f5b400", c2: "#7b2ff7", p: 3, greeting: "Happy New Year! Wishing you a successful year ahead." },
    { key: "sankranti", name: "Makar Sankranti and Pongal", country: "IN", m: 1, d: 14, icon: "kite", c1: "#ff9933", c2: "#ffcc00", p: 2, greeting: "Happy Makar Sankranti and Pongal!" },
    { key: "republic-day", name: "Republic Day (India)", country: "IN", m: 1, d: 26, icon: "tricolor", c1: "#ff9933", c2: "#138808", p: 2, greeting: "Happy Republic Day!" },
    { key: "valentines", name: "Valentine's Day", country: "US", m: 2, d: 14, icon: "heart", c1: "#e0245e", c2: "#ff7aa2", p: 1, greeting: "Happy Valentine's Day!" },
    { key: "st-patricks", name: "St. Patrick's Day", country: "US", m: 3, d: 17, icon: "shamrock", c1: "#169b62", c2: "#7bc043", p: 1, greeting: "Happy St. Patrick's Day!" },
    { key: "baisakhi", name: "Baisakhi", country: "IN", m: 4, d: 14, icon: "flower", c1: "#f7b500", c2: "#e8590c", p: 1, greeting: "Happy Baisakhi!" },
    { key: "juneteenth", name: "Juneteenth", country: "US", m: 6, d: 19, icon: "star", c1: "#c8102e", c2: "#1f7a3a", p: 1, greeting: "Celebrating Juneteenth, Freedom Day." },
    { key: "us-independence", name: "Independence Day (USA)", country: "US", m: 7, d: 4, icon: "usflag", c1: "#b22234", c2: "#3c3b6e", p: 3, greeting: "Happy 4th of July!" },
    { key: "in-independence", name: "Independence Day (India)", country: "IN", m: 8, d: 15, icon: "tricolor", c1: "#ff9933", c2: "#138808", p: 3, greeting: "Happy Independence Day!" },
    { key: "gandhi-jayanti", name: "Gandhi Jayanti", country: "IN", m: 10, d: 2, icon: "flower", c1: "#ff9933", c2: "#138808", p: 1, greeting: "Remembering Mahatma Gandhi on Gandhi Jayanti." },
    { key: "halloween", name: "Halloween", country: "US", m: 10, d: 31, icon: "pumpkin", c1: "#ff7518", c2: "#4b2a6b", p: 2, greeting: "Happy Halloween!" },
    { key: "veterans-day", name: "Veterans Day", country: "US", m: 11, d: 11, icon: "usflag", c1: "#b22234", c2: "#3c3b6e", p: 1, greeting: "Thank you to all who served. Happy Veterans Day." },
    { key: "christmas", name: "Christmas", country: "ALL", m: 12, d: 25, icon: "tree", c1: "#c8102e", c2: "#1e7b34", p: 3, greeting: "Merry Christmas and happy holidays!" },
];
// Nth weekday of a month (weekday 0 = Sunday); n = -1 for the last one
const nthWeekday = (y, m, weekday, n) => {
    if (n > 0) {
        const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
        return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
    }
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const last = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
    return lastDay - ((last - weekday + 7) % 7);
};
const RULES = [
    { key: "mlk-day", name: "Martin Luther King Jr. Day", country: "US", m: 1, wd: 1, n: 3, icon: "star", c1: "#3c3b6e", c2: "#b22234", p: 1, greeting: "Honoring Dr. Martin Luther King Jr." },
    { key: "presidents-day", name: "Presidents' Day", country: "US", m: 2, wd: 1, n: 3, icon: "usflag", c1: "#3c3b6e", c2: "#b22234", p: 1, greeting: "Happy Presidents' Day!" },
    { key: "mothers-day", name: "Mother's Day", country: "ALL", m: 5, wd: 0, n: 2, icon: "heart", c1: "#d63384", c2: "#ffb3c7", p: 2, greeting: "Happy Mother's Day!" },
    { key: "memorial-day", name: "Memorial Day", country: "US", m: 5, wd: 1, n: -1, icon: "usflag", c1: "#3c3b6e", c2: "#b22234", p: 1, greeting: "Remembering those who served on Memorial Day." },
    { key: "fathers-day", name: "Father's Day", country: "ALL", m: 6, wd: 0, n: 3, icon: "heart", c1: "#1f6feb", c2: "#58a6ff", p: 2, greeting: "Happy Father's Day!" },
    { key: "labor-day", name: "Labor Day", country: "US", m: 9, wd: 1, n: 1, icon: "star", c1: "#b22234", c2: "#3c3b6e", p: 1, greeting: "Happy Labor Day!" },
    { key: "thanksgiving", name: "Thanksgiving", country: "US", m: 11, wd: 4, n: 4, icon: "leaf", c1: "#c45508", c2: "#8b4513", p: 3, greeting: "Happy Thanksgiving! Grateful for our candidates, clients and team." },
];
// Easter Sunday (Western), anonymous Gregorian algorithm
const easter = (y) => {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
        g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
        l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), month = Math.floor((h + l - 7 * m + 114) / 31),
        day = ((h + l - 7 * m + 114) % 31) + 1;
    return ymd(y, month, day);
};
// Festivals that follow the moon: dates from published calendars. Admin should check them (they can move by a day).
const LUNAR = {
    "maha-shivratri": { name: "Maha Shivratri", icon: "flower", c1: "#3b5bdb", c2: "#e9ecef", p: 1, greeting: "Happy Maha Shivratri!", d: { 2026: "2026-02-15", 2027: "2027-03-06", 2028: "2028-02-23" } },
    "holi": { name: "Holi", icon: "holi", c1: "#ff3d7f", c2: "#2bc0e4", p: 3, greeting: "Happy Holi! Wishing you a colourful year.", d: { 2026: "2026-03-04", 2027: "2027-03-22", 2028: "2028-03-11" } },
    "eid-al-fitr": { name: "Eid al-Fitr", icon: "moon", c1: "#0b8457", c2: "#d4af37", p: 2, greeting: "Eid Mubarak!", country: "ALL", d: { 2026: "2026-03-20", 2027: "2027-03-10", 2028: "2028-02-27" } },
    "eid-al-adha": { name: "Eid al-Adha", icon: "moon", c1: "#0b8457", c2: "#d4af37", p: 2, greeting: "Eid al-Adha Mubarak!", country: "ALL", d: { 2026: "2026-05-27", 2027: "2027-05-17", 2028: "2028-05-05" } },
    "raksha-bandhan": { name: "Raksha Bandhan", icon: "rakhi", c1: "#f76707", c2: "#e64980", p: 2, greeting: "Happy Raksha Bandhan!", d: { 2026: "2026-08-28", 2027: "2027-08-17", 2028: "2028-08-05" } },
    "janmashtami": { name: "Janmashtami", icon: "flower", c1: "#1c7ed6", c2: "#fab005", p: 1, greeting: "Happy Janmashtami!", d: { 2026: "2026-09-04", 2027: "2027-08-25", 2028: "2028-08-13" } },
    "ganesh-chaturthi": { name: "Ganesh Chaturthi", icon: "flower", c1: "#f76707", c2: "#d6336c", p: 2, greeting: "Happy Ganesh Chaturthi!", d: { 2026: "2026-09-14", 2027: "2027-09-04", 2028: "2028-08-23" } },
    "dussehra": { name: "Dussehra", icon: "flame", c1: "#e8590c", c2: "#f59f00", p: 2, greeting: "Happy Dussehra! May good always win.", d: { 2026: "2026-10-20", 2027: "2027-10-09", 2028: "2028-09-27" } },
    "diwali": { name: "Diwali", icon: "diya", c1: "#f59f00", c2: "#c2255c", p: 3, greeting: "Happy Diwali! Wishing you light, joy and success.", d: { 2026: "2026-11-08", 2027: "2027-10-29", 2028: "2028-10-17" } },
    "guru-nanak": { name: "Guru Nanak Jayanti", icon: "diya", c1: "#f59f00", c2: "#1c7ed6", p: 1, greeting: "Happy Gurpurab!", d: { 2026: "2026-11-24", 2027: "2027-11-14", 2028: "2028-11-02" } },
};
const ICONS = ["diya", "holi", "kite", "tricolor", "usflag", "tree", "pumpkin", "leaf", "heart", "moon", "rakhi", "shamrock", "egg", "fireworks", "flower", "star", "flame"];
const SEED_YEARS = [2026, 2027, 2028, 2029, 2030];

const listForYear = (y) => {
    const rows = [];
    for (const f of FIXED) rows.push({ ...f, date: ymd(y, f.m, f.d), check: 0 });
    for (const r of RULES) rows.push({ ...r, date: ymd(y, r.m, nthWeekday(y, r.m, r.wd, r.n)), check: 0 });
    rows.push({ key: "easter", name: "Easter", country: "ALL", date: easter(y), icon: "egg", c1: "#9775fa", c2: "#ffd43b", p: 1, greeting: "Happy Easter!", check: 0 });
    for (const [key, f] of Object.entries(LUNAR)) if (f.d[y]) rows.push({ key, ...f, country: f.country || "IN", date: f.d[y], check: 1 });
    return rows;
};

/* ------------------------------------------------------------------ tables */
const ensureTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS festivals (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            fkey VARCHAR(40) NOT NULL,
            name VARCHAR(100) NOT NULL,
            country VARCHAR(5) NOT NULL DEFAULT 'ALL',
            fdate DATE NOT NULL,
            icon VARCHAR(20) NOT NULL DEFAULT 'star',
            color1 VARCHAR(9) NOT NULL DEFAULT '#9b4dca',
            color2 VARCHAR(9) NOT NULL DEFAULT '#e0457b',
            greeting VARCHAR(200) NULL,
            priority TINYINT NOT NULL DEFAULT 1,
            enabled TINYINT(1) NOT NULL DEFAULT 1,
            needs_check TINYINT(1) NOT NULL DEFAULT 0,
            custom TINYINT(1) NOT NULL DEFAULT 0,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_fest_key_year (fkey, fdate),
            INDEX idx_fest_date (fdate)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS festival_settings (k VARCHAR(30) PRIMARY KEY, v VARCHAR(100) NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    // Fill the list once (later changes by Admin are kept: INSERT IGNORE skips festivals already there)
    const [{ n }] = await excuteQuery("SELECT COUNT(*) n FROM festivals WHERE custom = 0");
    if (Number(n) === 0) {
        for (const y of SEED_YEARS) {
            for (const f of listForYear(y)) {
                await excuteQuery(
                    "INSERT IGNORE INTO festivals (fkey, name, country, fdate, icon, color1, color2, greeting, priority, needs_check) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    [f.key, f.name, f.country, f.date, f.icon, f.c1, f.c2, f.greeting, f.p, f.check]);
            }
        }
    }
});
const settings = async () => {
    const rows = await excuteQuery("SELECT k, v FROM festival_settings");
    const s = Object.fromEntries((rows || []).map((r) => [r.k, r.v]));
    return {
        enabled: s.enabled !== "0",
        days_before: Math.min(30, Math.max(0, parseInt(s.days_before ?? "15", 10) || 0)),   // 15 days before by default
        days_after: Math.min(30, Math.max(0, parseInt(s.days_after ?? "7", 10) || 0)),
        country: ["ALL", "IN", "US"].includes(s.country) ? s.country : "ALL",
    };
};
const COLS = "id, fkey, name, country, DATE_FORMAT(fdate, '%Y-%m-%d') AS date, icon, color1, color2, greeting, priority, enabled, needs_check, custom";
const row = (f) => ({ ...f, enabled: !!f.enabled, needs_check: !!f.needs_check, custom: !!f.custom });
const daysBetween = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

/* ------------------------------------------------------------------ endpoints */
/** The festival to show today (or null). `today` comes from the viewer's device, so the switch follows their date. */
const GetActiveFestival = async (req, reply) => {
    try {
        await ensureTables();
        const s = await settings();
        if (!s.enabled) return ok(reply, { festival: null });
        const d = body(req);
        const today = validDate(d.today) ? d.today : await CT.companyToday();
        const where = ["enabled = 1", "fdate BETWEEN DATE_SUB(?, INTERVAL ? DAY) AND DATE_ADD(?, INTERVAL ? DAY)"];
        const params = [today, s.days_after, today, s.days_before];
        if (s.country !== "ALL") { where.push("country IN ('ALL', ?)"); params.push(s.country); }
        const rows = await excuteQuery(`SELECT ${COLS} FROM festivals WHERE ${where.join(" AND ")}`, params);
        // The most important festival first; between equals, the nearest (an upcoming one wins a tie)
        const pick = (rows || []).map((f) => ({ ...row(f), days: daysBetween(f.date, today) }))
            .sort((a, b) => b.priority - a.priority || Math.abs(a.days) - Math.abs(b.days) || b.days - a.days)[0] || null;
        return ok(reply, { festival: pick, days_before: s.days_before, days_after: s.days_after });
    } catch (e) {
        console.error("[Festivals] active", e.message);
        return ok(reply, { festival: null }); // never break the app over a theme
    }
};

/** The whole list for a year, and the settings (Admin and HR). */
const GetFestivals = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Admin and HR can change festivals", 403);
        const y = parseInt(body(req).year, 10) || new Date().getFullYear();
        const rows = await excuteQuery(`SELECT ${COLS} FROM festivals WHERE YEAR(fdate) = ? ORDER BY fdate, name`, [y]);
        const years = await excuteQuery("SELECT DISTINCT YEAR(fdate) y FROM festivals ORDER BY y");
        return ok(reply, { year: y, festivals: (rows || []).map(row), years: (years || []).map((r) => r.y), settings: await settings(), icons: ICONS });
    } catch (e) {
        console.error("[Festivals] list", e.message);
        return fail(reply, "Could not load the festivals");
    }
};

/** Add or change one festival (Admin and HR). */
const SaveFestival = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Admin and HR can change festivals", 403);
        const d = body(req);
        const id = parseInt(d.id, 10) || null;
        const name = String(d.name || "").replace(/[<>]/g, "").trim().slice(0, 100);
        if (name.length < 2) return fail(reply, "Type the festival's name");
        if (!validDate(d.date)) return fail(reply, "Pick the festival's date");
        const country = ["ALL", "IN", "US"].includes(d.country) ? d.country : "ALL";
        const icon = ICONS.includes(d.icon) ? d.icon : "star";
        const col = (c, def) => (/^#[0-9a-fA-F]{6}$/.test(String(c || "")) ? c : def);
        const greeting = String(d.greeting || "").replace(/[<>]/g, "").trim().slice(0, 200) || `Happy ${name}!`;
        const priority = Math.min(3, Math.max(1, parseInt(d.priority, 10) || 1));
        const enabled = d.enabled === false ? 0 : 1;
        if (id) {
            const [f] = await excuteQuery("SELECT id FROM festivals WHERE id = ?", [id]);
            if (!f) return fail(reply, "Festival not found");
            await excuteQuery("UPDATE festivals SET name = ?, country = ?, fdate = ?, icon = ?, color1 = ?, color2 = ?, greeting = ?, priority = ?, enabled = ?, needs_check = 0 WHERE id = ?",
                [name, country, d.date, icon, col(d.color1, "#9b4dca"), col(d.color2, "#e0457b"), greeting, priority, enabled, id]);
        } else {
            await excuteQuery("INSERT INTO festivals (fkey, name, country, fdate, icon, color1, color2, greeting, priority, enabled, custom) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)",
                [`custom-${Date.now()}`, name, country, d.date, icon, col(d.color1, "#9b4dca"), col(d.color2, "#e0457b"), greeting, priority, enabled]);
        }
        return ok(reply, {}, "Festival saved");
    } catch (e) {
        console.error("[Festivals] save", e.message);
        return fail(reply, "Could not save the festival");
    }
};

/** Switch one festival on or off (Admin and HR). */
const ToggleFestival = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Admin and HR can change festivals", 403);
        const d = body(req);
        await excuteQuery("UPDATE festivals SET enabled = ? WHERE id = ?", [d.enabled ? 1 : 0, parseInt(d.id, 10)]);
        return ok(reply, {}, d.enabled ? "Switched on" : "Switched off");
    } catch (e) {
        return fail(reply, "Could not change the festival");
    }
};

/** Remove a festival Admin added (the built-in ones are switched off instead). */
const DeleteFestival = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Admin and HR can change festivals", 403);
        const [f] = await excuteQuery("SELECT id, custom FROM festivals WHERE id = ?", [parseInt(body(req).id, 10)]);
        if (!f) return fail(reply, "Festival not found");
        if (!f.custom) return fail(reply, "Built-in festivals can be switched off, not deleted");
        await excuteQuery("DELETE FROM festivals WHERE id = ?", [f.id]);
        return ok(reply, {}, "Festival deleted");
    } catch (e) {
        return fail(reply, "Could not delete the festival");
    }
};

/** Days before / after, which country's festivals, and on / off for everyone (Admin and HR). */
const SaveFestivalSettings = async (req, reply) => {
    try {
        await ensureTables();
        if (!canManage(req.userdata)) return fail(reply, "Only Admin and HR can change festivals", 403);
        const d = body(req);
        const set = (k, v) => excuteQuery("INSERT INTO festival_settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, String(v)]);
        if (d.enabled !== undefined) await set("enabled", d.enabled ? "1" : "0");
        if (d.days_before !== undefined) await set("days_before", Math.min(30, Math.max(0, parseInt(d.days_before, 10) || 0)));
        if (d.days_after !== undefined) await set("days_after", Math.min(30, Math.max(0, parseInt(d.days_after, 10) || 0)));
        if (["ALL", "IN", "US"].includes(d.country)) await set("country", d.country);
        return ok(reply, { settings: await settings() }, "Settings saved");
    } catch (e) {
        return fail(reply, "Could not save the settings");
    }
};

module.exports = { ensureTables, listForYear, GetActiveFestival, GetFestivals, SaveFestival, ToggleFestival, DeleteFestival, SaveFestivalSettings };
