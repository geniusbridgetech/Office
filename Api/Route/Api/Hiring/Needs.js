const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { notify } = require("../../../Utils/Notify");

/**
 * Hiring needs: Admin and Managers tell HR which job positions to fill, how many people and by when.
 * HR sees the open needs at the top of their home screen; a need due within 5 days shows as urgent.
 *
 *   Admin / Manager  add, edit, mark filled, cancel
 *   HR               see them, and mark one filled (or say how many are hired so far)
 *
 * Status: OPEN → FILLED, or CANCELLED.
 */
const ADMIN = 1, HR = 2, MANAGER = 3;
const URGENT_DAYS = 5;
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanLong = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\r/g, "").trim().slice(0, max);
const type = (u) => Number(u?.type) || 0;
const canSee = (u) => [ADMIN, HR, MANAGER].includes(type(u));
const canSet = (u) => [ADMIN, MANAGER].includes(type(u));
const who = (u) => u?.name || u?.username || "Someone";
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !isNaN(new Date(`${s}T00:00:00`)) && ymd(new Date(`${s}T00:00:00`)) === s;
const daysLeft = (s) => Math.round((new Date(`${String(s).slice(0, 10)}T00:00:00`) - new Date(`${today()}T00:00:00`)) / 86400000);
const dateOut = (v) => (v instanceof Date ? ymd(v) : String(v || "").slice(0, 10));

const ensureTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS hiring_needs (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            position VARCHAR(120) NOT NULL,
            team VARCHAR(80) NULL,
            openings INT NOT NULL DEFAULT 1,
            filled INT NOT NULL DEFAULT 0,
            need_by DATE NOT NULL,
            notes TEXT NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'OPEN',
            created_by INT NULL,
            created_by_name VARCHAR(120) NULL,
            closed_by_name VARCHAR(120) NULL,
            closed_at DATETIME NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_hn_status (status, need_by)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

const needOut = (r) => {
    const by = dateOut(r.need_by);
    const left = daysLeft(by);
    return {
        id: r.id, position: r.position, team: r.team || "", openings: Number(r.openings) || 1, filled: Number(r.filled) || 0,
        need_by: by, days_left: left, urgent: r.status === "OPEN" && left <= URGENT_DAYS, late: r.status === "OPEN" && left < 0,
        notes: r.notes || "", status: r.status, created_by_name: r.created_by_name || "", closed_by_name: r.closed_by_name || "",
        date_created: r.date_created,
    };
};

/** HR, Managers and Admin: the open needs (soonest first), and the last few that were filled or cancelled. */
const GetHiringNeeds = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!canSee(me)) return ok(reply, { needs: [], done: [], can_set: false, can_see: false });
        await ensureTable();
        const open = await excuteQuery("SELECT * FROM hiring_needs WHERE status = 'OPEN' ORDER BY need_by ASC, id ASC LIMIT 100");
        const done = body(req).with_done
            ? await excuteQuery("SELECT * FROM hiring_needs WHERE status <> 'OPEN' ORDER BY date_updated DESC LIMIT 20")
            : [];
        return ok(reply, { needs: open.map(needOut), done: done.map(needOut), can_set: canSet(me), can_see: true, urgent_days: URGENT_DAYS, today: today() });
    } catch (e) {
        console.error("[HiringNeeds] list", e.message);
        return fail(reply, "Could not load the hiring needs");
    }
};

/**
 * Admin / Manager: add a need, or change one (`id`).
 *   position, team, openings (1–50), notes, and either `within_days` (1–60) or `need_by` (a date).
 * HR are told about a new need (and about a changed date).
 */
const SaveHiringNeed = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!canSet(me)) return fail(reply, "Only Admin and Managers can set hiring needs.", 403);
        await ensureTable();
        const d = body(req);
        const position = clean(d.position, 120);
        if (position.length < 2) return fail(reply, "Type the job position.");
        const team = clean(d.team, 80) || null;
        const openings = Math.min(50, Math.max(1, parseInt(d.openings, 10) || 1));
        const notes = cleanLong(d.notes, 2000) || null;
        let needBy = null;
        if (validDate(d.need_by)) needBy = d.need_by;
        else {
            const n = parseInt(d.within_days, 10);
            if (n >= 1 && n <= 60) { const t = new Date(); t.setDate(t.getDate() + n); needBy = ymd(t); }
        }
        if (!needBy) return fail(reply, "Pick by when the position is needed.");
        if (daysLeft(needBy) < 0) return fail(reply, "The date has passed. Pick today or a later day.");
        const id = parseInt(d.id, 10) || 0;

        let row;
        if (id) {
            const [old] = await excuteQuery("SELECT * FROM hiring_needs WHERE id = ?", [id]);
            if (!old) return fail(reply, "That hiring need was not found.");
            await excuteQuery("UPDATE hiring_needs SET position = ?, team = ?, openings = ?, need_by = ?, notes = ? WHERE id = ?", [position, team, openings, needBy, notes, id]);
            [row] = await excuteQuery("SELECT * FROM hiring_needs WHERE id = ?", [id]);
            if (dateOut(old.need_by) !== needBy || Number(old.openings) !== openings) tellHr(me, row, "changed");
        } else {
            const r = await excuteQuery(
                "INSERT INTO hiring_needs (position, team, openings, need_by, notes, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?)",
                [position, team, openings, needBy, notes, me.id, who(me)]);
            [row] = await excuteQuery("SELECT * FROM hiring_needs WHERE id = ?", [r.insertId]);
            tellHr(me, row, "new");
        }
        return ok(reply, needOut(row), id ? "Hiring need saved" : "Hiring need added. HR can see it now.");
    } catch (e) {
        console.error("[HiringNeeds] save", e.message);
        return fail(reply, "Could not save the hiring need");
    }
};

/**
 * Update a need.
 *   status FILLED (Admin, Manager or HR) · CANCELLED (Admin or Manager) · OPEN (Admin or Manager: open it again)
 *   filled: how many are hired so far (HR, Admin or Manager); reaching `openings` marks it filled.
 */
const UpdateHiringNeed = async (req, reply) => {
    try {
        const me = req.userdata;
        if (!canSee(me)) return fail(reply, "Hiring needs are for HR, Managers and Admin.", 403);
        await ensureTable();
        const d = body(req);
        const id = parseInt(d.id, 10) || 0;
        const [row] = await excuteQuery("SELECT * FROM hiring_needs WHERE id = ?", [id]);
        if (!row) return fail(reply, "That hiring need was not found.");
        const status = String(d.status || "").toUpperCase();
        if (status) {
            if (!["FILLED", "CANCELLED", "OPEN"].includes(status)) return fail(reply, "Unknown status.");
            if (status !== "FILLED" && !canSet(me)) return fail(reply, "Only Admin and Managers can do that.", 403);
            await excuteQuery(
                `UPDATE hiring_needs SET status = ?, closed_by_name = ?, closed_at = ${status === "OPEN" ? "NULL" : "NOW()"}${status === "FILLED" ? ", filled = GREATEST(filled, openings)" : ""} WHERE id = ?`,
                [status, status === "OPEN" ? null : who(me), id]);
            if (status === "FILLED" && type(me) === HR && row.created_by) {
                notify([row.created_by], { title: `Position filled: ${row.position}`, message: `${who(me)} marked it filled.`, link: "/Hiring", kind: "hiring", type: "success", sender: who(me) });
            }
        } else if (d.filled !== undefined) {
            const filled = Math.max(0, Math.min(Number(row.openings) || 1, parseInt(d.filled, 10) || 0));
            const full = filled >= (Number(row.openings) || 1);
            await excuteQuery(`UPDATE hiring_needs SET filled = ?${full ? ", status = 'FILLED', closed_by_name = ?, closed_at = NOW()" : ""} WHERE id = ?`, full ? [filled, who(me), id] : [filled, id]);
        } else return fail(reply, "Nothing to change.");
        const [after] = await excuteQuery("SELECT * FROM hiring_needs WHERE id = ?", [id]);
        return ok(reply, needOut(after), "Saved");
    } catch (e) {
        console.error("[HiringNeeds] update", e.message);
        return fail(reply, "Could not update the hiring need");
    }
};

/** Tell every active HR person about a new or changed need (with the bell, and on their phone). */
async function tellHr(me, row, what) {
    try {
        const hr = await excuteQuery("SELECT id FROM user WHERE type = ? AND status = 1", [HR]);
        const left = daysLeft(dateOut(row.need_by));
        const when = left <= 0 ? "today" : left === 1 ? "by tomorrow" : `within ${left} days`;
        const people = `${row.openings} ${Number(row.openings) === 1 ? "person" : "people"}`;
        await notify(hr.map((h) => h.id), {
            title: `${what === "new" ? "New hiring need" : "Hiring need changed"}: ${row.position}`,
            message: `${who(me)} needs ${people} ${when}${row.team ? ` for ${row.team}` : ""}.`,
            link: "/Dashboard", kind: "hiring", type: left <= URGENT_DAYS ? "warning" : "info", sender: who(me),
        });
    } catch (e) { console.error("[HiringNeeds] tell", e.message); }
}

module.exports = { GetHiringNeeds, SaveHiringNeed, UpdateHiringNeed };
