const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { userTeam } = require("../../../Utils/Security");

/**
 * Team board on the Home screen: the office whiteboard in the app.
 *   One list per person (a recruiter): the candidates they work with, each with a role and a time.
 *   Recruiters, Sales, HR, Managers and Admins see the whole board.
 *   Recruiters, Managers and Admins add, edit, move and delete lines on every list; every change is kept in the history.
 *
 *   team_board          one row per line on the board; owner_id is the person whose list it is
 *   team_board_history  who changed which list, what, and when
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
});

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
        const out = { lists: await board(user), can_all: user.all, can_own: user.own || user.all, my_id: user.id, people: [] };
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
    .map((r) => ({ name: clean(r?.name, 80), role: clean(r?.role, 60), time: clean(r?.time, 40) }))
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
        return ok(reply, { lists: await board(user), history }, "Saved");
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
        return ok(reply, { lists: await board(user) }, "Undone");
    } catch (err) {
        console.error("[Board] UndoTeamBoardChange:", err);
        return bad(reply, "Could not undo that change.");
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

module.exports = { GetTeamBoard, SaveTeamBoardList, GetTeamBoardHistory, UndoTeamBoardChange, MoveTeamBoardLists };
