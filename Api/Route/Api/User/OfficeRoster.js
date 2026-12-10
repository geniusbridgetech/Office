const { excuteQuery } = require("../../../Database/db");

/*
 * 3D Workspace for every staff member (Admin, HR, Manager, Recruiter).
 * Sends only what the 3D office draws: name, role, team, today's attendance and whether the PC is
 * active, idle or away. No contact details, documents or bank details. Live screens stay Admin only
 * (they come from the Browse API, not from here).
 */
const GetOfficeRoster = async (req, reply) => {
    try {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.date || "")) ? req.body.date : null;
        const people = await excuteQuery(
            `SELECT u.id, u.name, u.username, u.type, u.team, u.department, u.status
               FROM user u
              WHERE u.type IN (1, 2, 3, 4) AND u.status = 1
              ORDER BY u.name`, []);
        let attendance = {};
        try {
            const rows = await excuteQuery(
                `SELECT user_id, status FROM user_attendance WHERE attendance_date = ${date ? "?" : "CURDATE()"}`, date ? [date] : []);
            for (const r of rows || []) attendance[r.user_id] = r.status || "Present";
        } catch { attendance = {}; }
        const presence = {};
        try {
            // a PC that reported in the last 3 minutes is online; active = mouse or keys in use
            const rows = await excuteQuery(
                "SELECT user_id, active FROM device_activity WHERE updated_at >= NOW() - INTERVAL 3 MINUTE", []);
            for (const r of rows || []) presence[r.user_id] = { active: !!Number(r.active) };
        } catch { /* table not made yet */ }
        return reply.send({ error: "False", data: { people: people || [], attendance, presence } });
    } catch (err) {
        console.error("GetOfficeRoster:", err.message);
        return reply.code(500).send({ error: "True", message: "Could not load the office." });
    }
};

module.exports = { GetOfficeRoster };
