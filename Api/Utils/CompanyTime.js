/**
 * Company time zone. The Admin picks one zone (for example America/New_York) and the whole CRM runs on it:
 * "today", attendance dates, punch times, daily limits and every time the app shows.
 *
 * Saved moments do not change: the database keeps each time as the server wrote it, so switching the zone
 * never moves old records. Only what counts as "today" and how times are shown follow the chosen zone.
 *
 * Stored per workspace in office_settings (k = 'company_time_zone').
 */
const { excuteQuery } = require("../Database/db");
const tenant = require("../Database/tenant");

const KEY = "company_time_zone";
const DEFAULT_TZ = process.env.ATTENDANCE_TZ || "Asia/Kolkata";
const CACHE_MS = 60 * 1000;
const cache = new tenant.WorkspaceMap(); // { tz, at }

const isValidTz = (tz) => {
    if (!tz || typeof tz !== "string" || tz.length > 64) return false;
    try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
};

const ensureTable = () => excuteQuery(`
    CREATE TABLE IF NOT EXISTS office_settings (
        k VARCHAR(60) NOT NULL PRIMARY KEY,
        v TEXT NULL,
        updated_by VARCHAR(255) NULL,
        date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

/** The company time zone of the current workspace (cached for a minute). */
async function companyTz() {
    const hit = cache.get(KEY);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.tz;
    let tz = DEFAULT_TZ;
    try {
        const row = (await excuteQuery("SELECT v FROM office_settings WHERE k = ?", [KEY]))?.[0];
        if (row && isValidTz(row.v)) tz = row.v;
    } catch { /* table not made yet: default zone */ }
    cache.set(KEY, { tz, at: Date.now() });
    return tz;
}

async function setCompanyTz(tz, by) {
    if (!isValidTz(tz)) throw new Error("Pick a time zone from the list");
    await ensureTable();
    await excuteQuery(
        "INSERT INTO office_settings (k, v, updated_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_by = VALUES(updated_by)",
        [KEY, tz, by || null]);
    cache.set(KEY, { tz, at: Date.now() });
    return tz;
}

/** Wall-clock parts of a moment in a zone. */
function partsIn(tz, d = new Date()) {
    const o = {};
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
        .formatToParts(d).forEach((p) => { o[p.type] = p.value; });
    return { year: +o.year, month: +o.month, day: +o.day, hour: +o.hour % 24, minute: +o.minute, second: +o.second };
}

const pad = (n) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" of a moment in a zone. */
function ymdIn(tz, d = new Date()) {
    const p = partsIn(tz, d);
    return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Milliseconds the zone is ahead of UTC at a moment. */
function offsetMs(tz, d) {
    const p = partsIn(tz, d);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000;
}

/** The moment midnight starts on a "YYYY-MM-DD" day in a zone. */
function dayStartIn(tz, ymd) {
    const [y, m, d] = ymd.split("-").map(Number);
    const guess = Date.UTC(y, m - 1, d);
    let t = guess - offsetMs(tz, new Date(guess));
    t = guess - offsetMs(tz, new Date(t)); // second pass settles daylight-saving changes
    return new Date(t);
}

/** "YYYY-MM-DD" n days after a day. */
function addDays(ymd, n) {
    const [y, m, d] = ymd.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Today's date in the company zone, "YYYY-MM-DD" (shifted by n days when given). */
async function companyToday(n = 0) {
    const t = ymdIn(await companyTz());
    return n ? addDays(t, n) : t;
}

/** The moment today (or n days from today) began in the company zone: a Date for SQL comparisons. */
async function companyDayStart(n = 0) {
    const tz = await companyTz();
    return dayStartIn(tz, addDays(ymdIn(tz), n));
}

/** "YYYY-MM-DD" of any moment in the company zone. */
async function companyDateOf(d) {
    return ymdIn(await companyTz(), d instanceof Date ? d : new Date(d));
}

/** A Date as "YYYY-MM-DD HH:MM:SS" in the server's own clock: how MySQL compares the DATETIMEs the server wrote. */
const serverLocalSql = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

/** SQL literal of the company's today (a DATE), e.g. '2026-12-03'. Safe to put in a query: we make it. */
async function sqlToday(n = 0) { return `'${await companyToday(n)}'`; }

/** SQL literal of the moment the company's day began (for DATETIME columns), n days from today. */
async function sqlDayStart(n = 0) { return `'${serverLocalSql(await companyDayStart(n))}'`; }

module.exports = { sqlToday, sqlDayStart, companyTz, setCompanyTz, isValidTz, partsIn, ymdIn, dayStartIn, addDays, companyToday, companyDayStart, companyDateOf, DEFAULT_TZ };
