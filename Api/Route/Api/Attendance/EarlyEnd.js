/**
 * Ending the day early.
 *
 * "End my day" stays locked until the day's minimum work is done. Someone who has to leave earlier asks for it
 * ("Ask to end early"); an Admin or Manager allows or declines. Allowing ends that person's day right away
 * (an open break is closed first), at the server's time.
 *
 * Who asks: HR (2), Managers (3) and staff — Sales and the other teams (4).
 * Who decides: Admins (1) for everyone; Managers (3) for HR and staff, not for other Managers or themselves.
 *
 * Table (per workspace): attendance_early_end — one row per request.
 */
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { _day: D } = require("./Attendance");
const { notify } = require("../../../Utils/Notify");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const typeOf = (u) => Number(u?.type) || 0;
const nameOf = (u) => u?.name || u?.username || `#${u?.id}`;
const clip = (v, n) => String(v ?? "").trim().slice(0, n);

const ASKERS = [2, 3, 4];
/** May `approver` decide for someone of `targetType`? */
const canDecide = (approver, targetType, targetId) => {
    if (Number(targetId) === Number(approver.id)) return false;
    const t = typeOf(approver);
    if (t === 1) return ASKERS.includes(Number(targetType));
    if (t === 3) return [2, 4].includes(Number(targetType));
    return false;
};

const ensureTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS attendance_early_end (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            user_name VARCHAR(255) NULL,
            user_type INT NULL,
            attendance_date DATE NOT NULL,
            reason VARCHAR(500) NULL,
            pending_mins INT NULL,
            status VARCHAR(10) NOT NULL DEFAULT 'PENDING',
            decided_by INT NULL,
            decided_by_name VARCHAR(255) NULL,
            decided_note VARCHAR(500) NULL,
            ended_at VARCHAR(8) NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            decided_at DATETIME NULL,
            KEY idx_user_day (user_id, attendance_date),
            KEY idx_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const ymd = (v) => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}` : String(v || "").slice(0, 10));
const at = (s) => (s ? new Date(s).toISOString() : null);
const shape = (r) => r && ({
    id: r.id, user_id: r.user_id, user_name: r.user_name, user_type: r.user_type, date: ymd(r.attendance_date),
    reason: r.reason || "", pending_mins: r.pending_mins, status: r.status, decided_by_name: r.decided_by_name || null,
    note: r.decided_note || "", ended_at: r.ended_at || null, created_at: at(r.created_at), decided_at: at(r.decided_at),
});

/** Tell people: the asker's app refreshes its day; approvers see the request appear or go. */
const emit = async (r, toApprovers, alert) => {
    if (!global.io) return;
    const io = global.io;
    io.to(`user_id_${r.user_id}`).emit("early_end_changed", { id: r.id, status: r.status });
    if (alert?.toUser) await notify([r.user_id], { kind: "early_end", link: "/Home", ...alert.toUser });
    if (!toApprovers) return;
    const types = Number(r.user_type) === 3 ? [1] : [1, 3];
    const people = await excuteQuery(`SELECT id FROM user WHERE status = 1 AND type IN (${types.join(",")})`).catch(() => []);
    const others = (people || []).map((p) => Number(p.id)).filter((id) => id !== Number(r.user_id));
    for (const id of others) io.to(`user_id_${id}`).emit("early_end_changed", { id: r.id, status: r.status });
    if (alert?.toApprovers) await notify(others, { kind: "early_end", link: "/Attendance", ...alert.toApprovers });
};

/** Today's open record of the signed-in person and how much work is still pending. */
const myDay = async (userId) => {
    const clock = await D.serverClock();
    clock.date = await D.attendanceDay(userId, clock);
    const rec = (await excuteQuery("SELECT * FROM user_attendance WHERE user_id = ? AND attendance_date = ? LIMIT 1", [userId, clock.date]))?.[0] || null;
    const shift = (await D.loadShifts([userId])).get(Number(userId)) || null;
    const target = Number(D.calculateAttendanceRowMetrics({ ...(rec || {}), user_id: userId, attendance_date: clock.date }, shift).shift_hours_mins) || 0;
    const pending = rec ? D.pendingWorkMins(rec, clock.hhmm, target) : 0;
    return { clock, rec, pending };
};

/** POST /getMyEarlyEnd — the request for my current day (if any). */
const GetMyEarlyEnd = async (req, reply) => {
    try {
        await ensureTable();
        const { clock } = await myDay(req.userdata.id);
        const r = (await excuteQuery("SELECT * FROM attendance_early_end WHERE user_id = ? AND attendance_date = ? ORDER BY id DESC LIMIT 1", [req.userdata.id, clock.date]))?.[0];
        return ok(reply, shape(r) || null);
    } catch (e) {
        console.error("GetMyEarlyEnd:", e.message);
        return ok(reply, null);
    }
};

/** POST /requestEarlyEnd { reason } — ask to end my day before the minimum work is done. */
const RequestEarlyEnd = async (req, reply) => {
    try {
        await ensureTable();
        await D.ensureAttendanceTable();
        const me = req.userdata;
        if (!ASKERS.includes(typeOf(me))) return fail(reply, "Only staff, Sales, HR and Managers ask to end their day early.");
        const reason = clip(body(req).reason, 500);
        if (reason.length < 3) return fail(reply, "Write a short reason for your manager.");
        const { clock, rec, pending } = await myDay(me.id);
        if (!rec || !D.isSet(rec.punch_in)) return fail(reply, "Start your day first.");
        if (D.isSet(rec.punch_out)) return fail(reply, "Your day has already ended.");
        if (pending <= 0) return fail(reply, "Your work time is complete: you can end your day yourself.");
        const open = (await excuteQuery("SELECT * FROM attendance_early_end WHERE user_id = ? AND attendance_date = ? AND status = 'PENDING' LIMIT 1", [me.id, clock.date]))?.[0];
        let id;
        if (open) {
            await excuteQuery("UPDATE attendance_early_end SET reason = ?, pending_mins = ?, created_at = NOW() WHERE id = ?", [reason, pending, open.id]);
            id = open.id;
        } else {
            const r = await excuteQuery("INSERT INTO attendance_early_end (user_id, user_name, user_type, attendance_date, reason, pending_mins) VALUES (?, ?, ?, ?, ?, ?)",
                [me.id, nameOf(me), typeOf(me), clock.date, reason, pending]);
            id = r.insertId;
        }
        const row = (await excuteQuery("SELECT * FROM attendance_early_end WHERE id = ?", [id]))[0];
        emit(row, true, { toApprovers: { type: "urgent", title: "Asks to end the day early", message: `${nameOf(me)}: ${reason} (${D.fmtMins(pending)} of work left)` } }).catch(() => { });
        return ok(reply, shape(row), "Request sent. You'll see the answer here.");
    } catch (e) {
        console.error("RequestEarlyEnd:", e.message);
        return fail(reply, "Could not send the request.", 500);
    }
};

/** POST /cancelEarlyEnd — take back my waiting request. */
const CancelEarlyEnd = async (req, reply) => {
    try {
        await ensureTable();
        const rows = await excuteQuery("SELECT * FROM attendance_early_end WHERE user_id = ? AND status = 'PENDING'", [req.userdata.id]);
        if (!rows.length) return fail(reply, "There is no waiting request.");
        await excuteQuery("UPDATE attendance_early_end SET status = 'CANCELLED', decided_at = NOW() WHERE user_id = ? AND status = 'PENDING'", [req.userdata.id]);
        for (const r of rows) emit({ ...r, status: "CANCELLED" }, true).catch(() => { });
        return ok(reply, null, "Request cancelled");
    } catch (e) {
        console.error("CancelEarlyEnd:", e.message);
        return fail(reply, "Could not cancel.", 500);
    }
};

/** POST /getEarlyEndRequests { status: 'PENDING' | 'ALL' } — Admins and Managers: requests they can decide. */
const GetEarlyEndRequests = async (req, reply) => {
    try {
        const me = req.userdata;
        if (![1, 3].includes(typeOf(me))) return fail(reply, "Only Admins and Managers see these requests.", 403);
        await ensureTable();
        const all = String(body(req).status || "PENDING").toUpperCase() === "ALL";
        const types = typeOf(me) === 1 ? ASKERS : [2, 4];
        const rows = await excuteQuery(
            `SELECT * FROM attendance_early_end WHERE user_type IN (${types.join(",")}) AND user_id <> ?
             ${all ? "AND created_at > DATE_SUB(NOW(), INTERVAL 30 DAY)" : "AND status = 'PENDING'"}
             ORDER BY (status = 'PENDING') DESC, id DESC LIMIT 200`, [me.id]);
        return ok(reply, rows.map(shape));
    } catch (e) {
        console.error("GetEarlyEndRequests:", e.message);
        return fail(reply, "Could not load the requests.", 500);
    }
};

/** POST /decideEarlyEnd { id, approve, note } — Allowing ends that person's day now. */
const DecideEarlyEnd = async (req, reply) => {
    try {
        const me = req.userdata;
        await ensureTable();
        const d = body(req);
        const r = (await excuteQuery("SELECT * FROM attendance_early_end WHERE id = ?", [parseInt(d.id, 10) || 0]))?.[0];
        if (!r) return fail(reply, "Request not found.");
        if (!canDecide(me, r.user_type, r.user_id)) return fail(reply, "You can't decide this request.", 403);
        if (r.status !== "PENDING") return fail(reply, `This request was already ${r.status.toLowerCase()}.`);
        const note = clip(d.note, 500) || null;

        if (!d.approve) {
            await excuteQuery("UPDATE attendance_early_end SET status = 'DECLINED', decided_by = ?, decided_by_name = ?, decided_note = ?, decided_at = NOW() WHERE id = ?",
                [me.id, nameOf(me), note, r.id]);
            const row = (await excuteQuery("SELECT * FROM attendance_early_end WHERE id = ?", [r.id]))[0];
            emit(row, true, { toUser: { title: "Early end not allowed", message: `${nameOf(me)} declined your request${note ? `: ${note}` : "."}` } }).catch(() => { });
            return ok(reply, shape(row), "Declined");
        }

        // Allow: end the day now (close an open break first), at the server's time
        await D.ensureAttendanceTable();
        const date = ymd(r.attendance_date);
        const rec = (await excuteQuery("SELECT * FROM user_attendance WHERE user_id = ? AND attendance_date = ? LIMIT 1", [r.user_id, date]))?.[0];
        if (!rec || !D.isSet(rec.punch_in)) return fail(reply, "This person hasn't started that day.");
        const clock = await D.serverClock();
        let endedAt = rec.punch_out;
        if (!D.isSet(rec.punch_out)) {
            const item = { ...rec, user_id: r.user_id, attendance_date: date, source: "EARLY_END_APPROVED", punch_out: clock.hhmm };
            for (let n = 1; n <= 5; n++) if (D.isSet(rec[`break${n}_out`]) && !D.isSet(rec[`break${n}_in`])) item[`break${n}_in`] = clock.hhmm;
            const shift = (await D.loadShifts([r.user_id])).get(Number(r.user_id)) || null;
            const computed = D.calculateAttendanceRowMetrics(item, shift);
            const punchRecords = rec.punch_records ? (typeof rec.punch_records === "object" ? JSON.stringify(rec.punch_records) : rec.punch_records) : "";
            await D.upsertAttendanceRow(r.user_id, date, computed, punchRecords);
            endedAt = clock.hhmm;
        }
        await excuteQuery("UPDATE attendance_early_end SET status = 'APPROVED', decided_by = ?, decided_by_name = ?, decided_note = ?, ended_at = ?, decided_at = NOW() WHERE id = ?",
            [me.id, nameOf(me), note, endedAt, r.id]);
        const row = (await excuteQuery("SELECT * FROM attendance_early_end WHERE id = ?", [r.id]))[0];
        emit(row, true, { toUser: { title: "Your day is ended", message: `${nameOf(me)} allowed you to end your day early (at ${endedAt}).${note ? ` ${note}` : ""}` } }).catch(() => { });
        if (global.io) global.io.to(`user_id_${r.user_id}`).emit("attendance_updated", { user_id: r.user_id, date });
        return ok(reply, shape(row), `${r.user_name || "Their"} day is ended`);
    } catch (e) {
        console.error("DecideEarlyEnd:", e.message);
        return fail(reply, "Could not save the decision.", 500);
    }
};

module.exports = { GetMyEarlyEnd, RequestEarlyEnd, CancelEarlyEnd, GetEarlyEndRequests, DecideEarlyEnd, canDecide };
