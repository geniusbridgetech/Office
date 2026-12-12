const { excuteQuery } = require("../../../Database/db");

/*
 * The live 3D office on the company website (no login): the same picture staff see, view only.
 * Sends only what the 3D office draws: each staff member's name, role and team, whether they are in today
 * (in or not in; never late) and whether their PC is in use right now. No ids that open anything, contact
 * details, times, activity, screens, calls or chats. Read once every 20 seconds at most and shared by every visitor.
 */
let cache = { at: 0, data: null };
const GetLiveOffice = async (req, reply) => {
    try {
        if (cache.data && Date.now() - cache.at < 20000) return reply.send({ error: "False", data: cache.data });
        const rows = await excuteQuery(
            `SELECT u.id, u.name, u.type, u.team, u.department
               FROM user u
              WHERE u.type IN (1, 2, 3, 4) AND u.status = 1
              ORDER BY u.name`, []);
        // a stand-in number per person for this list only (the real user ids stay private)
        const key = new Map((rows || []).map((u, i) => [u.id, i + 1]));
        const people = (rows || []).map((u) => ({ id: key.get(u.id), name: String(u.name || "Staff").slice(0, 60), type: u.type, team: u.team, department: u.department, status: 1 }));
        const attendance = {};
        try {
            const a = await excuteQuery("SELECT user_id, status FROM user_attendance WHERE attendance_date = CURDATE()", []);
            for (const r of a || []) if (key.has(r.user_id)) attendance[key.get(r.user_id)] = "Present";   // in today; late or not stays private
        } catch { /* no attendance yet */ }
        const presence = {};
        try {
            const d = await excuteQuery("SELECT user_id, active FROM device_activity WHERE updated_at >= NOW() - INTERVAL 3 MINUTE", []);
            for (const r of d || []) if (key.has(r.user_id)) presence[key.get(r.user_id)] = { active: !!Number(r.active) };
        } catch { /* table not made yet */ }
        cache = { at: Date.now(), data: { people, attendance, presence } };
        return reply.send({ error: "False", data: cache.data });
    } catch (err) {
        console.error("GetLiveOffice:", err.message);
        return reply.code(500).send({ error: "True", message: "Could not load the office." });
    }
};

module.exports = { GetLiveOffice };
