const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

/**
 * What the phone app may show beyond Attendance, Calendar and Profile.
 * Chat on the phone is off for recruiters, Sales, HR and Managers unless an Admin turns it on for that person.
 */
const ensureAppAccess = once(async () => {
    const col = await excuteQuery("SHOW COLUMNS FROM user LIKE 'phone_chat'");
    if (!col?.length) await excuteQuery("ALTER TABLE user ADD COLUMN phone_chat TINYINT(1) NOT NULL DEFAULT 0").catch(() => { });
});
const PHONE_LIMITED = [2, 3, 4];

/** POST /getMyAppAccess — the phone app asks what it may show for the signed-in person. */
const GetMyAppAccess = async (req, reply) => {
    try {
        await ensureAppAccess();
        const me = req.userdata || {};
        const [u] = await excuteQuery("SELECT type, phone_chat FROM user WHERE id = ? LIMIT 1", [me.id]);
        const limited = PHONE_LIMITED.includes(Number(u?.type));
        return reply.send({ error: "False", data: { phone_chat: !limited || Number(u?.phone_chat) === 1 } });
    } catch (e) {
        console.error("GetMyAppAccess:", e);
        return reply.code(500).send({ error: "True", message: "Could not load app access" });
    }
};

/** POST /setPhoneChat { user_id, on } — Admin only: allow or stop Chat in the phone app for one person. */
const SetPhoneChat = async (req, reply) => {
    try {
        if (Number(req.userdata?.type) !== 1) return reply.code(403).send({ error: "True", message: "Only an Admin can change this" });
        await ensureAppAccess();
        const d = req.body?.data || req.body || {};
        const userId = parseInt(d.user_id, 10);
        const [u] = await excuteQuery("SELECT id, type FROM user WHERE id = ? LIMIT 1", [userId]);
        if (!u) return reply.send({ error: "True", message: "Person not found" });
        if (!PHONE_LIMITED.includes(Number(u.type))) return reply.send({ error: "True", message: "Only recruiters, Sales, HR and Managers have this switch" });
        const on = d.on === true || d.on === 1 || d.on === "1";
        await excuteQuery("UPDATE user SET phone_chat = ? WHERE id = ?", [on ? 1 : 0, userId]);
        // tell that person's open apps straight away, so Chat shows / hides without signing out
        try { if (global.io) global.io.to(`user_id_${userId}`).emit("app_access_changed", { phone_chat: on }); } catch { /* live update is best-effort */ }
        return reply.send({ error: "False", message: on ? "Chat is on in the phone app" : "Chat is off in the phone app", data: { user_id: userId, phone_chat: on } });
    } catch (e) {
        console.error("SetPhoneChat:", e);
        return reply.code(500).send({ error: "True", message: "Could not save" });
    }
};

module.exports = { ensureAppAccess, GetMyAppAccess, SetPhoneChat };
