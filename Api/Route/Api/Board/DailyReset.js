const { excuteQuery } = require("../../../Database/db");
const Attendance = require("../Attendance/Attendance");
const { getDefaultShift } = require("../Shift/Shift");

/**
 * The team board starts each day clean: the times on a recruiter's lines are taken off once their shift is over,
 * at the shift's auto close time, or one hour after the shift ends when it has no auto close time.
 * Names and roles stay. The interviews those times stood for stay counted (team_board_interviews keeps them),
 * so "Interviews this month" still adds them up; "Interviews today" starts again on the new day by itself.
 *
 * Runs with the attendance auto close, once a minute for every workspace. Only lines last saved before the
 * latest close are cleared, so a time written after it (the next day's interviews) stays until the next close.
 */
const { serverClock, loadShifts } = Attendance._day;
const toMins = (v) => { const m = String(v || "").match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/** The minute of the day a shift's board is cleared: its auto close, else its end + 1 hour. */
const resetMinute = (shift) => {
    const ac = toMins(shift?.auto_close);
    if (ac != null) return ac;
    const end = toMins(shift?.end_time);
    return end == null ? null : (end + 60) % 1440;
};

/** Clears the times of every list whose owner's shift closed since those lines were saved. Returns how many lists. */
const resetDue = async () => {
    if (!(await excuteQuery("SHOW TABLES LIKE 'team_board'"))?.length) return 0;
    const owners = (await excuteQuery("SELECT DISTINCT owner_id FROM team_board WHERE IFNULL(time_text, '') <> ''")).map((r) => Number(r.owner_id));
    if (!owners.length) return 0;
    const clock = await serverClock();
    const nowM = toMins(clock.hhmm);
    const shifts = await loadShifts(owners);
    const fallback = await getDefaultShift();
    let done = 0;
    for (const owner of owners) {
        const at = resetMinute(shifts.get(owner) || fallback);
        if (at == null) continue;
        // the latest close: today at that minute, or yesterday's when it has not come yet today
        const ago = ((nowM - at) % 1440 + 1440) % 1440;
        const closedAt = Math.floor(clock.now.getTime() / 60000) * 60 - ago * 60;   // seconds since 1970
        const r = await excuteQuery(
            "UPDATE team_board SET time_text = NULL WHERE owner_id = ? AND IFNULL(time_text, '') <> '' AND UNIX_TIMESTAMP(updated_at) < ?",
            [owner, closedAt]);
        if (r?.affectedRows) {
            done++;
            await excuteQuery(
                "INSERT INTO team_board_history (owner_id, actor_id, action, detail) VALUES (?, ?, 'RESET', ?)",
                [owner, owner, `Times cleared for the new day (${r.affectedRows} line${r.affectedRows === 1 ? "" : "s"}). They stay in this month's interviews.`])
                .catch(() => { /* the history is optional */ });
            try { global.io?.to("broadcast_channel").emit("team_board_changed", { user_id: owner }); } catch { /* live update is optional */ }
        }
    }
    return done;
};

module.exports = { resetDue, resetMinute };
