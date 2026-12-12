const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { userTeam } = require("../../../Utils/Security");
const CT = require("../../../Utils/CompanyTime");

/**
 * Team board on the Home screen: the office whiteboard in the app.
 *   One list per person (a recruiter): the candidates they work with, each with a role and a time.
 *   Recruiters, Sales, HR, Managers and Admins see the whole board.
 *   Recruiters, Managers and Admins add, edit, move and delete lines on every list; every change is kept in the history.
 *
 *   team_board          one row per line on the board; owner_id is the person whose list it is
 *   team_board_history  who changed which list, what, and when
 *   team_board_interviews  one row per interview written on the board (a line with a time), on the interview's own day,
 *                       for the "Interviews today / this month" totals: lines carry no date, so the day a time is written is kept here
 */
const OFFICE = ["IT", "SUPPORT", "SOCIAL", "BGC"];
const MAX_ROWS = 40;

const ensure = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS team_board (
            id INT AUTO_INCREMENT PRIMARY KEY,
            owner_id INT NOT NULL,
            name VARCHAR(80) NOT NULL,
            role VARCHAR(60) NULL,
            time_text VARCHAR(40) NULL,
            sort INT NOT NULL DEFAULT 0,
            updated_by INT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_owner (owner_id, sort)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // where a person's list sits on the board: kept when the list is saved again (its rows get new ids then)
    const col = await excuteQuery("SHOW COLUMNS FROM team_board LIKE 'list_pos'");
    if (!col?.length) await excuteQuery("ALTER TABLE team_board ADD COLUMN list_pos INT NULL");
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS team_board_history (
            id INT AUTO_INCREMENT PRIMARY KEY,
            owner_id INT NOT NULL,
            actor_id INT NOT NULL,
            action VARCHAR(20) NOT NULL,
            detail VARCHAR(400) NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY idx_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // what an undo needs (the line deleted, the old values…), and whether it was undone
    const hc = (await excuteQuery("SHOW COLUMNS FROM team_board_history")).map((c) => c.Field);
    if (!hc.includes("data")) await excuteQuery("ALTER TABLE team_board_history ADD COLUMN data TEXT NULL");
    // each person's place on the board, remembered even while their list is empty (so an undo puts it back where it was)
    await excuteQuery("CREATE TABLE IF NOT EXISTS team_board_pos (owner_id INT PRIMARY KEY, pos INT NOT NULL) ENGINE=InnoDB");
    if (!hc.includes("undone")) await excuteQuery("ALTER TABLE team_board_history ADD COLUMN undone TINYINT NOT NULL DEFAULT 0, ADD COLUMN undone_by INT NULL");
    const fresh = !(await excuteQuery("SHOW TABLES LIKE 'team_board_interviews'"))?.length;
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS team_board_interviews (
            id INT AUTO_INCREMENT PRIMARY KEY,
            owner_id INT NOT NULL,
            name_key VARCHAR(80) NOT NULL,
            name VARCHAR(80) NOT NULL,
            role VARCHAR(60) NULL,
            time_text VARCHAR(40) NOT NULL,
            zone VARCHAR(40) NOT NULL,
            iv_date DATE NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_iv (owner_id, name_key, iv_date),
            KEY idx_date (iv_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // a line holds up to 5 times now ("11:30 EST, 3:00 PST"): room for them, and each time is its own interview
    const tt = (await excuteQuery("SHOW COLUMNS FROM team_board LIKE 'time_text'"))?.[0];
    if (tt && !/varchar\(200\)/i.test(tt.Type)) await excuteQuery("ALTER TABLE team_board MODIFY time_text VARCHAR(200) NULL");
    const ic = (await excuteQuery("SHOW COLUMNS FROM team_board_interviews")).map((c) => c.Field);
    if (!ic.includes("time_key")) {
        await excuteQuery("ALTER TABLE team_board_interviews ADD COLUMN time_key VARCHAR(40) NOT NULL DEFAULT ''");
        await excuteQuery("UPDATE team_board_interviews SET time_key = LOWER(TRIM(time_text))");
        await excuteQuery("ALTER TABLE team_board_interviews DROP INDEX uq_iv, ADD UNIQUE KEY uq_iv (owner_id, name_key, iv_date, time_key)");
    }
    if (fresh) await backfillInterviews().catch((e) => console.error("[Board] interview backfill:", e.message));
});

/* ---------- Interviews on the board ----------
 * A line with a time ("11:30 EST", "3:00 PST") is an interview. It counts on the day its time was written, as that day is
 * in the interview's own zone (EST → New York …; no zone: the company's), and "today" / "this month" are judged in that zone
 * too: an 11:30 EST interview written at 2 AM in India is on today's US date, the day the recruiters are working. */
const ZONES = [
    [/\b(E[SD]?T|EASTERN)\b/i, "America/New_York"], [/\b(C[SD]?T|CENTRAL)\b/i, "America/Chicago"],
    [/\b(M[SD]?T|MOUNTAIN)\b/i, "America/Denver"], [/\b(P[SD]?T|PACIFIC)\b/i, "America/Los_Angeles"],
    [/\bIST\b/i, "Asia/Kolkata"], [/\b(GMT|UTC|BST)\b/i, "Europe/London"],
];
const zoneOf = async (time) => (ZONES.find(([re]) => re.test(String(time || ""))) || [])[1] || await CT.companyTz();
const nameKey = (n) => String(n || "").trim().toLowerCase().slice(0, 80);

/** A line's times: up to 5, written "11:30 EST, 3:00 PST". */
const MAX_TIMES = 5;
const timesOf = (t) => String(t || "").split(",").map((x) => x.trim().slice(0, 40)).filter(Boolean).slice(0, MAX_TIMES);
const timeKey = (t) => String(t || "").trim().toLowerCase().slice(0, 40);

/** Keep the interviews of a line: each of its times (or only `only`) written at moment `at` (a Date). One per candidate, list, day and time. */
const logInterview = async (owner, r, at = new Date(), only = null) => {
    if (!r?.time || !r?.name) return;
    for (const t of (only || timesOf(r.time))) {
        const zone = await zoneOf(t);
        await excuteQuery(
            `INSERT INTO team_board_interviews (owner_id, name_key, name, role, time_text, time_key, zone, iv_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE name = VALUES(name), role = VALUES(role), time_text = VALUES(time_text), zone = VALUES(zone)`,
            [owner, nameKey(r.name), r.name, r.role || null, t, timeKey(t), zone, CT.ymdIn(zone, at)]);
    }
};
/** Take back interviews written today by mistake (a time cleared, or an undo removed the line): all of the candidate's, or only these times. */
const unlogInterview = async (owner, name, only = null) => {
    const keys = only ? only.map(timeKey) : null;
    const rows = await excuteQuery("SELECT id, zone, iv_date, time_key FROM team_board_interviews WHERE owner_id = ? AND name_key = ? AND iv_date >= CURDATE() - INTERVAL 2 DAY",
        [owner, nameKey(name)]);
    for (const r of rows) {
        if (keys && !keys.includes(r.time_key)) continue;
        if (ymd(r.iv_date) === CT.ymdIn(r.zone)) await excuteQuery("DELETE FROM team_board_interviews WHERE id = ?", [r.id]);
    }
};
/** The times on `a` that are not on `b`. */
const newTimes = (a, b) => { const had = timesOf(b?.time).map(timeKey); return timesOf(a?.time).filter((t) => !had.includes(timeKey(t))); };
const ymd = (d) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : String(d).slice(0, 10));

/** After a list is saved: each time newly written on a line is an interview today. */
const logListInterviews = async (owner, before, after, undo) => {
    const was = new Map(before.map((r) => [nameKey(r.name), r]));
    const now = new Map(after.map((r) => [nameKey(r.name), r]));
    for (const r of after) {
        const add = newTimes(r, was.get(nameKey(r.name)));
        if (add.length) await logInterview(owner, r, new Date(), add);
    }
    for (const b of before) {
        if (!b.time) continue;
        const a = now.get(nameKey(b.name));
        // a time taken off the line (a typing mistake), or an undo took the line away: it was no interview
        if (a) { const gone = newTimes(b, a); if (gone.length) await unlogInterview(owner, b.name, gone); }
        else if (undo) await unlogInterview(owner, b.name);
    }
};

/** Once, when the table is made: the interviews already on the board, from the history (when each time was written). */
const backfillInterviews = async () => {
    const hist = await excuteQuery(
        `SELECT owner_id, action, detail, data, undone, UNIX_TIMESTAMP(created_at) AS t FROM team_board_history
         WHERE action IN ('ADDED', 'EDITED', 'DELETED') AND data IS NOT NULL ORDER BY id`);
    // the same rules as a save, replayed in order: a time written logs it, a time taken off (or an undo) takes it back that day
    const unlogOn = async (owner, r, at, only = null) => {
        for (const t of (only || timesOf(r?.time))) {
            await excuteQuery("DELETE FROM team_board_interviews WHERE owner_id = ? AND name_key = ? AND iv_date = ? AND time_key = ?",
                [owner, nameKey(r.name), CT.ymdIn(await zoneOf(t), at), timeKey(t)]);
        }
    };
    for (const h of hist) {
        if (Number(h.undone)) continue;
        let d = null; try { d = JSON.parse(h.data); } catch { d = null; }
        if (!d) continue;
        const at = new Date(Number(h.t) * 1000);
        if (h.action === "ADDED") for (const r of (d.rows || [d.row]) || []) await logInterview(h.owner_id, r, at);
        else if (h.action === "EDITED") {
            const add = newTimes(d.to, d.from); const gone = newTimes(d.from, d.to);
            if (add.length) await logInterview(h.owner_id, d.to, at, add);
            if (gone.length) await unlogOn(h.owner_id, d.from, at, gone);
        }
        else if (h.action === "DELETED" && String(h.detail || "").startsWith("Undo: ")) for (const r of (d.rows || [d.row]) || []) await unlogOn(h.owner_id, r, at);
    }
    // lines on the board from before the history kept details: the day their list was last saved
    const lines = await excuteQuery(
        `SELECT b.owner_id, b.name, b.role, b.time_text AS time, UNIX_TIMESTAMP(b.updated_at) AS t FROM team_board b
         WHERE IFNULL(b.time_text, '') <> '' AND NOT EXISTS (SELECT 1 FROM team_board_interviews i WHERE i.owner_id = b.owner_id AND i.name_key = LOWER(TRIM(b.name)))`);
    for (const r of lines) await logInterview(r.owner_id, r, new Date(Number(r.t) * 1000));
};

/** { today, month }: interviews on the board today and this month, each judged in its own zone. Only people still on the staff. */
const interviewTotals = async () => {
    const rows = await excuteQuery(
        `SELECT i.zone, i.iv_date FROM team_board_interviews i JOIN user u ON u.id = i.owner_id AND IFNULL(u.status, 1) <> 0
         WHERE i.iv_date >= CURDATE() - INTERVAL 40 DAY`);
    const todayIn = new Map();
    let today = 0, month = 0;
    for (const r of rows) {
        if (!todayIn.has(r.zone)) todayIn.set(r.zone, CT.ymdIn(r.zone));
        const t = todayIn.get(r.zone);
        const d = ymd(r.iv_date);
        if (d === t) today++;
        if (d.slice(0, 7) === t.slice(0, 7) && d <= t) month++;
    }
    return { today, month };
};

// a recruiter, as on the Users screen's Recruiters tab: staff outside Sales and the office teams (no department,
// Compliance, Resume or Marketing)
const NOT_RECRUITER = ["SALES", ...OFFICE.map((t) => String(t).toUpperCase())];
const isRecruiter = (u) => (parseInt(u?.type) || 0) === 4 && !NOT_RECRUITER.includes(String(userTeam(u) || "").toUpperCase());
const me = (req) => {
    const u = req.userdata || {};
    const type = parseInt(u.type) || 0;
    const team = type === 4 ? userTeam(u) : null;
    const office = type === 4 && OFFICE.includes(String(team || "").toUpperCase());
    return {
        id: parseInt(u.id) || 0, type, team,
        sees: [1, 3].includes(type) || isRecruiter(u),                       // only Admin, Managers and recruiters (not HR, Sales or an office team)
        all: [1, 3].includes(type) || isRecruiter(u),                        // Admin, Manager and recruiters: every list
        own: isRecruiter(u),                                                 // a recruiter: their own list
    };
};
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.status(200).send({ error: "False", status: 1, message, data });
const bad = (reply, message) => reply.status(200).send({ error: "True", status: 0, message });
const clean = (v, max) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

const board = async (me = null) => {
    const rows = await excuteQuery(
        `SELECT b.id, IFNULL(b.list_pos, b.id) AS pos, b.owner_id, b.name, b.role, b.time_text, u.name AS owner_name, u.username AS owner_username
         FROM team_board b JOIN user u ON u.id = b.owner_id AND IFNULL(u.status, 1) <> 0
         ORDER BY b.owner_id, b.sort, b.id`);
    const lists = new Map();
    rows.forEach((r) => {
        if (!lists.has(r.owner_id)) lists.set(r.owner_id, { user_id: r.owner_id, name: r.owner_name || r.owner_username, first: r.pos, rows: [] });
        lists.get(r.owner_id).rows.push({ id: r.id, name: r.name, role: r.role || "", time: r.time_text || "" });
    });
    // the lists stay in the order they were first written, like on the wall
    const written = [...lists.values()].sort((a, b) => a.first - b.first).map(({ first, ...l }) => l);
    // only people with candidates are on the board; a recruiter also sees their own empty card, so they can fill it
    if (!me?.own || lists.has(me.id)) return written;
    const recruiters = (await excuteQuery(
        `SELECT id, name, username, type, team FROM user WHERE id = ? AND type = 4 AND IFNULL(status, 1) <> 0`, [me.id]))
        .filter(isRecruiter)
        .map((u) => ({ user_id: u.id, name: u.name || u.username, rows: [] }));
    return [...written, ...recruiters];
};

/** { lists: [{ user_id, name, rows: [{ id, name, role, time }] }], can_all, can_own, my_id, people (who a Manager can add a list for) } */
const GetTeamBoard = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id || !user.sees) return ok(reply, { hidden: true, lists: [] });
        const out = { lists: await board(user), totals: await interviewTotals(), can_all: user.all, can_own: user.own || user.all, my_id: user.id, people: [] };
        if (user.all) {
            out.people = (await excuteQuery(
                `SELECT id, name, username, type, team FROM user WHERE type IN (1, 2, 3, 4) AND IFNULL(status, 1) <> 0 ORDER BY name`))
                .filter((p) => !(Number(p.type) === 4 && OFFICE.includes(String(p.team || "").toUpperCase())))
                .map((p) => ({ id: p.id, name: p.name || p.username }));
        }
        return ok(reply, out);
    } catch (err) {
        console.error("[Board] GetTeamBoard:", err);
        return bad(reply, "Could not load the board.");
    }
};

const cleanRows = (list) => (Array.isArray(list) ? list : []).slice(0, MAX_ROWS)
    .map((r) => ({ name: clean(r?.name, 80), role: clean(r?.role, 60), time: timesOf(clean(r?.time, 220)).join(", ") }))
    .filter((r) => r.name);
const readList = async (owner) => (await excuteQuery("SELECT name, role, time_text FROM team_board WHERE owner_id = ? ORDER BY sort, id", [owner]))
    .map((r) => ({ name: r.name, role: r.role || "", time: r.time_text || "" }));

/** Writes one person's list, keeps the change in the history (with what is needed to undo it), tells every screen. Returns the history ids. */
const writeList = async (owner, actor, rows, prefix = "") => {
    const before = await readList(owner);
    const pos = (await excuteQuery("SELECT MIN(IFNULL(list_pos, id)) AS p FROM team_board WHERE owner_id = ?", [owner]))?.[0]?.p
        ?? (await excuteQuery("SELECT pos FROM team_board_pos WHERE owner_id = ?", [owner]))?.[0]?.pos ?? null;
    if (pos != null) await excuteQuery("INSERT INTO team_board_pos (owner_id, pos) VALUES (?, ?) ON DUPLICATE KEY UPDATE pos = VALUES(pos)", [owner, pos]);
    await excuteQuery("DELETE FROM team_board WHERE owner_id = ?", [owner]);
    for (let i = 0; i < rows.length; i++) {
        await excuteQuery("INSERT INTO team_board (owner_id, name, role, time_text, sort, updated_by, list_pos) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [owner, rows[i].name, rows[i].role || null, rows[i].time || null, i, actor, pos]);
    }
    const ids = await keepHistory(owner, actor, before, rows, prefix).catch((e) => { console.error("[Board] history:", e.message); return []; });
    await logListInterviews(owner, before, rows, !!prefix).catch((e) => console.error("[Board] interviews:", e.message));
    if (global.io) global.io.to("broadcast_channel").emit("team_board_changed", { user_id: owner });
    return ids;
};

/** Write one person's whole list again: { user_id, rows: [{ name, role, time }] }. An empty list takes the person off the board. */
const SaveTeamBoardList = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        const d = body(req);
        const owner = parseInt(d.user_id) || user.id;
        if (!user.id || !(user.all || (user.own && owner === user.id))) return bad(reply, "You can change only your own list.");
        const person = (await excuteQuery("SELECT id FROM user WHERE id = ? AND type IN (1, 2, 3, 4) AND IFNULL(status, 1) <> 0", [owner]))[0];
        if (!person) return bad(reply, "This person is not on the staff.");
        const history = await writeList(owner, user.id, cleanRows(d.rows));
        return ok(reply, { lists: await board(user), history, totals: await interviewTotals() }, "Saved");
    } catch (err) {
        console.error("[Board] SaveTeamBoardList:", err);
        return bad(reply, "Could not save the list.");
    }
};

/** What changed between a list before and after a save, in plain words, one history row each, with what undo needs. */
const line = (r) => [r.name, r.role, r.time].filter(Boolean).join(" · ");
const same = (a, b) => String(a?.name || "").toLowerCase() === String(b?.name || "").toLowerCase();
const keepHistory = async (owner, actor, before, after, prefix = "") => {
    let out = [];
    const left = after.map((a, i) => ({ a, i }));
    const kept = [];
    before.forEach((b, bi) => {
        const k = left.findIndex(({ a }) => same(a, b));
        if (k < 0) { out.push({ action: "DELETED", detail: `Deleted ${line(b)}`, data: { row: b, index: bi } }); return; }
        const { a } = left.splice(k, 1)[0];
        kept.push(b.name.toLowerCase());
        if (a.name !== b.name || a.role !== b.role || a.time !== b.time) out.push({ action: "EDITED", detail: `Edited ${line(b)} → ${line(a)}`, data: { from: b, to: a } });
    });
    for (const { a, i } of left) {
        // a line renamed at the same place: one deleted and one added there, so it is an edit
        const d = out.findIndex((o) => o.action === "DELETED" && o.data.index === i);
        if (d >= 0) { const b = out[d].data.row; out[d] = { action: "EDITED", detail: `Edited ${line(b)} → ${line(a)}`, data: { from: b, to: a } }; continue; }
        out.push({ action: "ADDED", detail: `Added ${line(a)}`, data: { row: a } });
    }
    const order = (l) => l.map((r) => r.name.toLowerCase()).filter((n) => kept.includes(n)).join("|");
    if (!out.length && order(before) !== order(after)) out.push({ action: "MOVED", detail: `Changed the order: ${after.map((r) => r.name).join(", ")}`, data: { order: before.map((r) => r.name) } });
    if (!before.length && after.length > 1) out = [{ action: "ADDED", detail: `Added a list of ${after.length}: ${after.map((r) => r.name).join(", ")}`, data: { rows: after } }];
    if (before.length > 1 && !after.length) out = [{ action: "DELETED", detail: `Cleared the list (${before.map((r) => r.name).join(", ")})`, data: { rows: before, cleared: true } }];
    const ids = [];
    for (const o of out.slice(0, 20)) {
        const r = await excuteQuery("INSERT INTO team_board_history (owner_id, actor_id, action, detail, data) VALUES (?, ?, ?, ?, ?)",
            [owner, actor, o.action, `${prefix}${o.detail}`.slice(0, 400), JSON.stringify(o.data)]);
        ids.push(r.insertId);
    }
    return ids;
};

/** The list as it is now, with one change taken back. */
const undone = (rows, action, d) => {
    const list = [...rows];
    const has = (r) => list.some((x) => same(x, r));
    if (action === "DELETED" && d.rows) d.rows.forEach((r, i) => { if (!has(r)) list.splice(Math.min(i, list.length), 0, r); });
    else if (action === "DELETED" && d.row) { if (!has(d.row)) list.splice(Math.min(d.index ?? list.length, list.length), 0, d.row); }
    else if (action === "ADDED") (d.rows || [d.row]).forEach((r) => { const i = list.findIndex((x) => same(x, r)); if (i >= 0) list.splice(i, 1); });
    else if (action === "EDITED") { const i = list.findIndex((x) => same(x, d.to)); if (i < 0) return null; list[i] = { ...d.from }; }
    else if (action === "MOVED") {
        const at = (r) => { const i = d.order.findIndex((n) => same({ name: n }, r)); return i < 0 ? 1e6 : i; };
        list.sort((a, b) => at(a) - at(b));
    } else return null;
    return list;
};

/** Undo one change from the history: { id }. Puts back what was deleted, removes what was added, edits back, orders back. */
const UndoTeamBoardChange = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id || !user.all) return bad(reply, "You cannot change the board.");
        const h = (await excuteQuery("SELECT * FROM team_board_history WHERE id = ?", [parseInt(body(req).id) || 0]))[0];
        if (!h) return bad(reply, "This change was not found.");
        if (Number(h.undone)) return bad(reply, "This change was already undone.");
        let d = null; try { d = JSON.parse(h.data || "null"); } catch { d = null; }
        if (!d) return bad(reply, "This older change cannot be undone.");
        const next = undone(await readList(h.owner_id), h.action, d);
        if (!next) return bad(reply, "This line was changed again since, so it cannot be undone. Edit it on the board.");
        await excuteQuery("UPDATE team_board_history SET undone = 1, undone_by = ? WHERE id = ?", [user.id, h.id]);
        await writeList(h.owner_id, user.id, cleanRows(next), "Undo: "); // the undo is a change too: it shows in the history
        return ok(reply, { lists: await board(user), totals: await interviewTotals() }, "Undone");
    } catch (err) {
        console.error("[Board] UndoTeamBoardChange:", err);
        return bad(reply, "Could not undo that change.");
    }
};

/** Interviews today and this month, for the totals on the board: { today, month }. */
const GetTeamBoardTotals = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id || !user.sees) return bad(reply, "The team board is not for your department.");
        return ok(reply, await interviewTotals());
    } catch (err) {
        console.error("[Board] GetTeamBoardTotals:", err);
        return bad(reply, "Could not count the interviews.");
    }
};

/** The board's history, newest first: { items: [{ id, action, detail, at, list_of, by }] } */
const GetTeamBoardHistory = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id || !user.sees) return bad(reply, "The team board is not for your department.");
        const limit = Math.min(500, Math.max(20, parseInt(body(req).limit) || 200));
        const items = await excuteQuery(
            `SELECT h.id, h.action, h.detail, h.created_at AS at, h.undone, (h.data IS NOT NULL) AS can_undo,
                    COALESCE(o.name, o.username, 'Someone') AS list_of, COALESCE(a.name, a.username, 'Someone') AS by_name, h.owner_id, h.actor_id
             FROM team_board_history h
             LEFT JOIN user o ON o.id = h.owner_id
             LEFT JOIN user a ON a.id = h.actor_id
             ORDER BY h.id DESC LIMIT ${limit}`);
        return ok(reply, { items });
    } catch (err) {
        console.error("[Board] GetTeamBoardHistory:", err);
        return bad(reply, "Could not load the history.");
    }
};

/** Change the order of the cards on the board: { order: [owner ids, first card first] }. */
const MoveTeamBoardLists = async (req, reply) => {
    try {
        await ensure();
        const user = me(req);
        if (!user.id || !user.all) return bad(reply, "You cannot change the board.");
        const order = [...new Set((Array.isArray(body(req).order) ? body(req).order : []).map((x) => parseInt(x)).filter(Boolean))].slice(0, 300);
        if (!order.length) return bad(reply, "No cards to move.");
        const names = new Map((await excuteQuery("SELECT id, name, username FROM user WHERE id IN (?)", [order])).map((u) => [u.id, u.name || u.username]));
        for (let i = 0; i < order.length; i++) {
            await excuteQuery("UPDATE team_board SET list_pos = ? WHERE owner_id = ?", [i, order[i]]);
            await excuteQuery("INSERT INTO team_board_pos (owner_id, pos) VALUES (?, ?) ON DUPLICATE KEY UPDATE pos = VALUES(pos)", [order[i], i]);
        }
        await excuteQuery("INSERT INTO team_board_history (owner_id, actor_id, action, detail) VALUES (?, ?, 'MOVED', ?)",
            [order[0], user.id, `Changed the card order: ${order.map((id) => names.get(id) || id).join(", ")}`.slice(0, 400)]).catch(() => {});
        if (global.io) global.io.to("broadcast_channel").emit("team_board_changed", { user_id: 0 });
        return ok(reply, { lists: await board(user) }, "Moved");
    } catch (err) {
        console.error("[Board] MoveTeamBoardLists:", err);
        return bad(reply, "Could not move the cards.");
    }
};

module.exports = { GetTeamBoardTotals, GetTeamBoard, SaveTeamBoardList, GetTeamBoardHistory, UndoTeamBoardChange, MoveTeamBoardLists };
