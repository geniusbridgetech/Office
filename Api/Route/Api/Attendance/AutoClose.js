const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const CompanyTime = require("../../../Utils/CompanyTime");
const Attendance = require("./Attendance");
const { getDefaultShift } = require("../Shift/Shift");

/**
 * Auto close. A shift can have an "auto close" time after it ends (say 5:00 AM for a shift that ends at 3:30 AM).
 * When that time passes and someone on the shift never pressed "End my day", the server ends it for them:
 *
 *   - the day ends at the shift's end time, or at their last punch if that was later, and never later than the
 *     auto close time — so forgetting to end the day does not add hours nobody worked
 *   - a break that was still open ends at the same moment
 *   - the row is marked "Auto closed at 05:00 …" in its notes, with source AUTO_CLOSE, so HR can see it was not the person
 *
 * Runs once a minute for every workspace. A shift with no auto close time is left alone.
 */
const { serverClock, loadShifts, upsertAttendanceRow, isSet, calculateAttendanceRowMetrics, ensureAttendanceTable } = Attendance._day;

const toMins = (v) => { const m = String(v || "").match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = (mins) => { const n = ((mins % 1440) + 1440) % 1440; return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`; };
const wrap = (a, b) => ((b - a) % 1440 + 1440) % 1440;       // minutes from a to b, going forward past midnight
const dayDiff = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
const NOTE = "Auto closed";

/**
 * What to write for one open day, or null when its auto close time has not come yet.
 * `nowAbs` = minutes since the attendance day began (so 02:00 the next morning is 1560).
 */
const planClose = (rec, shift, nowAbs) => {
    const start = toMins(shift?.start_time); const end = toMins(shift?.end_time); const ac = toMins(shift?.auto_close);
    if (start == null || end == null || ac == null) return null;
    const length = wrap(start, end);
    const acOff = wrap(start, ac);
    if (acOff < length) return null;                 // a bad saved value: never close inside the shift
    if (nowAbs < start + acOff) return null;         // not time yet
    // Minutes from the shift start for every punch already on the row
    const off = (v) => { const t = toMins(v); return t == null ? null : wrap(start, t); };
    let last = off(rec.punch_in) ?? 0;
    let openBreak = null;
    for (let n = 1; n <= 5; n++) {
        const o = off(rec[`break${n}_out`]); const i = off(rec[`break${n}_in`]);
        if (o != null) last = Math.max(last, o);
        if (i != null) last = Math.max(last, i);
        if (isSet(rec[`break${n}_out`]) && !isSet(rec[`break${n}_in`])) openBreak = n;
    }
    // Someone who punched in before the shift start sits at a large offset: treat that as "before", not "after"
    if (last > acOff) last = 0;
    const outOff = Math.min(acOff, Math.max(length, last));
    const out = hhmm(start + outOff);
    const patch = { punch_out: out };
    if (openBreak) patch[`break${openBreak}_in`] = out;
    return { patch, out, at: hhmm(start + acOff) };
};

/** Ends every day in the current workspace whose auto close time has passed. Returns how many it closed. */
const closeDue = async (now = new Date()) => {
    await ensureAttendanceTable();
    const clock = await serverClock();
    if (now) { // tests pass a moment; the real job uses the clock as it is
        const p = CompanyTime.partsIn(clock.tz, now);
        clock.now = now; clock.hhmm = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`; clock.date = CompanyTime.ymdIn(clock.tz, now);
    }
    const from = CompanyTime.ymdIn(clock.tz, new Date(clock.now.getTime() - 3 * 86400000));
    const rows = await excuteQuery(
        `SELECT *, DATE_FORMAT(attendance_date, '%Y-%m-%d') AS day FROM user_attendance
         WHERE attendance_date BETWEEN ? AND ? AND punch_in IS NOT NULL AND punch_in <> '' AND punch_in <> '--:--'
           AND (punch_out IS NULL OR punch_out = '' OR punch_out = '--:--')`, [from, clock.date]);
    if (!rows?.length) return 0;
    const shifts = await loadShifts(rows.map((r) => r.user_id));
    const fallback = await getDefaultShift();
    const nowM = toMins(clock.hhmm);
    let closed = 0;
    for (const rec of rows) {
        try {
            const shift = shifts.get(Number(rec.user_id)) || fallback;
            const plan = planClose(rec, shift, dayDiff(rec.day, clock.date) * 1440 + nowM);
            if (!plan) continue;
            const note = `${NOTE} at ${plan.at}: the day was not ended.`;
            const item = {
                ...rec, attendance_date: rec.day, ...plan.patch, source: "AUTO_CLOSE",
                notes: [String(rec.notes || "").trim(), note].filter(Boolean).join(" ").slice(0, 1000),
            };
            delete item.day;
            const computed = calculateAttendanceRowMetrics(item, shift || null);
            const punchRecords = rec.punch_records ? (typeof rec.punch_records === "object" ? JSON.stringify(rec.punch_records) : rec.punch_records) : "";
            // only if it is still open: the person may have ended the day this very minute
            const [still] = await excuteQuery("SELECT punch_out FROM user_attendance WHERE id = ? LIMIT 1", [rec.id]);
            if (!still || isSet(still.punch_out)) continue;
            await upsertAttendanceRow(rec.user_id, rec.day, { ...computed, source: "AUTO_CLOSE", notes: item.notes }, punchRecords);
            closed++;
            try { global.io?.to(`user_id_${rec.user_id}`).emit("attendance_auto_closed", { date: rec.day, time: plan.out }); } catch { /* live update is optional */ }
        } catch (e) {
            console.error("[AutoClose] could not close a day:", e.message);
        }
    }
    return closed;
};

/** The day's close for one workspace: attendance first, then the team board's times (Board/DailyReset.js). */
const closeAll = async () => {
    await closeDue(null);
    await require("../Board/DailyReset").resetDue().catch((e) => console.error("[BoardReset]", e.message));
};

/** Every workspace, one after another. Never throws. */
const tick = async () => {
    try {
        await tenant.run(tenant.main(), closeAll).catch((e) => console.error("[AutoClose]", e.message));
        const list = await workspaces.all().catch(() => []);
        for (const ws of list) {
            if (Number(ws.id) === tenant.MAIN_ID || !ws.db) continue;
            await tenant.run(ws, closeAll).catch(() => { /* a workspace without attendance yet */ });
        }
    } catch { /* the database may be restarting; next minute */ }
};

let started = false;
const start = () => {
    if (started || process.env.ATTENDANCE_AUTO_CLOSE === "off") return;
    started = true;
    const t = setInterval(tick, 60 * 1000);
    t.unref?.();
    setTimeout(tick, 15 * 1000).unref?.();   // soon after the server starts, to catch days that were due while it was down
};

module.exports = { start, tick, closeDue, planClose };
