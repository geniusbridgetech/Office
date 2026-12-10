const crypto = require("crypto");
const Sessions = require("../../../Utils/Sessions");
const { excuteQuery } = require("../../../Database/db");

/**
 * Admin only: move a person between Recruiter, HR and Manager (Sales = a Recruiter with the Sales department).
 * Candidates and Admins can't be changed here. The person is signed out once so their app loads the new role.
 */
const ROLES = { 2: "Human Resources", 3: "Management", 4: "Recruiter" };
const NAMES = { 2: "HR", 3: "Manager", 4: "Recruiter" };
const TEAMS = ["SALES", "COMPLIANCE", "RESUME", "MARKETING", "IT", "SUPPORT", "SOCIAL", "BGC"];

/** POST /changeUserRole { user_id, type: 2|3|4, team? } */
const ChangeUserRole = async (req, reply) => {
    try {
        const me = req.userdata || {};
        if (Number(me.type) !== 1) return reply.code(403).send({ error: "True", message: "Only an Admin can change a role" });
        const d = req.body?.data || req.body || {};
        const userId = parseInt(d.user_id, 10);
        const type = parseInt(d.type, 10);
        if (!userId || !ROLES[type]) return reply.send({ error: "True", message: "Choose Recruiter, HR or Manager" });
        if (userId === Number(me.id)) return reply.send({ error: "True", message: "You can't change your own role" });
        const [u] = await excuteQuery("SELECT id, name, type, team FROM user WHERE id = ? AND (status <> 2 OR status IS NULL) LIMIT 1", [userId]);
        if (!u) return reply.send({ error: "True", message: "Person not found" });
        if (!ROLES[Number(u.type)]) return reply.send({ error: "True", message: "Only Recruiters, Sales, HR and Managers can change role" });
        const team = type === 4 && TEAMS.includes(String(d.team || "").toUpperCase()) ? String(d.team).toUpperCase() : null;
        if (Number(u.type) === type && String(u.team || "") === String(team || "")) return reply.send({ error: "False", message: "No change", data: { changed: false } });
        // new token = signed out once (their app then loads the new menus on the next sign-in)
        await excuteQuery("UPDATE user SET type = ?, team = ?, department = ?, token = ? WHERE id = ?",
            [type, team, ROLES[type], crypto.randomBytes(24).toString("hex"), userId]);
        await Sessions.revokeAll(userId).catch(() => { });
        const label = type === 4 && team === "SALES" ? "Sales" : NAMES[type];
        return reply.send({ error: "False", message: `${u.name} is now ${label}. They will be asked to sign in again.`, data: { changed: true, type, team } });
    } catch (e) {
        console.error("ChangeUserRole:", e);
        return reply.code(500).send({ error: "True", message: "Could not change the role" });
    }
};

module.exports = { ChangeUserRole };
