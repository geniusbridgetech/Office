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
        const before = (await excuteQuery("SELECT name, role, time_text FROM team_board WHERE owner_id = ? ORDER BY sort, id", [owner]))
            .map((r) => ({ name: r.name, role: r.role || "", time: r.time_text || "" }));
        const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, MAX_ROWS)
            .map((r) => ({ name: clean(r?.name, 80), role: clean(r?.role, 60), time: clean(r?.time, 40) }))
            .filter((r) => r.name);
        const pos = (await excuteQuery("SELECT MIN(IFNULL(list_pos, id)) AS p FROM team_board WHERE owner_id = ?", [owner]))?.[0]?.p ?? null;
        await excuteQuery("DELETE FROM team_board WHERE owner_id = ?", [owner]);
        for (let i = 0; i < rows.length; i++) {
            await excuteQuery("INSERT INTO team_board (owner_id, name, role, time_text, sort, updated_by, list_pos) VALUES (?, ?, ?, ?, ?, ?, ?)",
                [owner, rows[i].name, rows[i].role || null, rows[i].time || null, i, user.id, pos]);
        }
        await keepHistory(owner, user.id, before, rows).catch((e) => console.error("[Board] history:", e.message));
        if (global.io) global.io.to("broadcast_channel").emit("team_board_changed", { user_id: owner });
        return ok(reply, { lists: await board(user) }, "Saved");
    } catch (err) {
        console.error("[Board] SaveTeamBoardList:", err);
        return bad(reply, "Could not save the list.");
    }
};

/** What changed between a list before and after a save, in plain words, one history row each. */
const line = (r) => [r.name, r.role, r.time].filter(Boolean).join(" · ");
const keepHistory = async (owner, actor, before, after) => {
    const out = [];
    const left = [...after];
    const kept = [];
    for (const b of before) {
        const i = left.findIndex((a) => a.name.toLowerCase() === b.name.toLowerCase());
        if (i < 0) { out.push(["DELETED", `Deleted ${line(b)}`]); continue; }
        const a = left.splice(i, 1)[0];
        kept.push(b.name.toLowerCase());
        if (a.name !== b.name || a.role !== b.role || a.time !== b.time) out.push(["EDITED", `Edited ${line(b)} → ${line(a)}`]);
    }
    // a line renamed: shows as one deleted and one added at the same place, so pair them up as an edit
    for (const a of left) {
        const d = out.findIndex(([k]) => k === "DELETED");
        const oldIdx = d >= 0 ? before.findIndex((b) => `Deleted ${line(b)}` === out[d][1]) : -1;
        if (d >= 0 && oldIdx === after.indexOf(a)) { out[d] = ["EDITED", `Edited ${line(before[oldIdx])} → ${line(a)}`]; continue; }
        out.push(["ADDED", `Added ${line(a)}`]);
    }
    const order = (l) => l.map((r) => r.name.toLowerCase()).filter((n) => kept.includes(n)).join("|");
    if (!out.length && order(before) !== order(after)) out.push(["MOVED", `Changed the order: ${after.map((r) => r.name).join(", ")}`]);
    if (!before.length && after.length > 1) out.splice(0, out.length, ["ADDED", `Added a list of ${after.length}: ${after.map((r) => r.name).join(", ")}`]);
    if (before.length > 1 && !after.length) out.splice(0, out.length, ["DELETED", `Cleared the list (${before.map((r) => r.name).join(", ")})`]);
    for (const [action, detail] of out.slice(0, 20)) {
        await excuteQuery("INSERT INTO team_board_history (owner_id, actor_id, action, detail) VALUES (?, ?, ?, ?)", [owner, actor, action, detail.slice(0, 400)]);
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
            `SELECT h.id, h.action, h.detail, h.created_at AS at,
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

module.exports = { GetTeamBoard, SaveTeamBoardList, GetTeamBoardHistory };
