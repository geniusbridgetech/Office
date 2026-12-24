// Chat safety: report a message to the company's Admins, and block a person.
//
//  - Report: saved in chat_reports with the text the reporter sees (an encrypted chat's text cannot be read on the
//    server), and every Admin is told at once. Admins can delete the message and deactivate the account.
//  - Block: personal. The blocked person cannot start or send direct messages to the blocker, the blocker no longer
//    sees their messages in any chat, and gets no notifications for them.
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { notify } = require("../../../Utils/Notify");

const REASONS = { spam: "Spam", harassment: "Harassment or bullying", offensive: "Offensive or inappropriate", other: "Something else" };

const ensureSafetyTables = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS chat_reports (
            id INT AUTO_INCREMENT PRIMARY KEY,
            reporter_id INT NOT NULL,
            message_id INT NOT NULL,
            conversation_id INT NOT NULL,
            sender_id INT NULL,
            reason VARCHAR(40) NOT NULL,
            note VARCHAR(1000) NULL,
            message_text TEXT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'open',
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY one_report (reporter_id, message_id),
            KEY by_status (status)
        )`);
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS chat_blocks (
            user_id INT NOT NULL,
            blocked_id INT NOT NULL,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, blocked_id),
            KEY by_blocked (blocked_id)
        )`);
});

const me = (req) => {
    const u = req.userdata || {};
    return { id: parseInt(u.id, 10) || 0, name: u.name || u.username || "Someone", type: parseInt(u.type, 10) || 0 };
};
const body = (req) => req.body?.data || req.body || {};
const fail = (reply, message) => reply.status(200).send({ error: "True", status: 0, message });

/** The people `userId` has blocked. */
const blockedBy = async (userId) => {
    if (!userId) return [];
    await ensureSafetyTables();
    const rows = await excuteQuery("SELECT blocked_id FROM chat_blocks WHERE user_id = ?", [userId]).catch(() => []);
    return (rows || []).map((r) => Number(r.blocked_id));
};

/** Of `userIds`, the ones who blocked `senderId` (they get no notification from them). */
const whoBlocked = async (userIds, senderId) => {
    const ids = [...new Set((userIds || []).map(Number).filter((x) => x > 0))];
    if (!ids.length || !senderId) return new Set();
    await ensureSafetyTables();
    const rows = await excuteQuery(
        `SELECT user_id FROM chat_blocks WHERE blocked_id = ? AND user_id IN (${ids.map(() => "?").join(",")})`,
        [Number(senderId), ...ids]).catch(() => []);
    return new Set((rows || []).map((r) => Number(r.user_id)));
};

/** Why `a` cannot direct-message `b`, or null when they can. */
const directBlockReason = async (a, b) => {
    if (!a || !b) return null;
    await ensureSafetyTables();
    const rows = await excuteQuery(
        "SELECT user_id FROM chat_blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?)",
        [a, b, b, a]).catch(() => []);
    if (!rows?.length) return null;
    return rows.some((r) => Number(r.user_id) === Number(a))
        ? "You blocked this person. Unblock them to send messages."
        : "You can't send messages to this person.";
};

/** { message_id, reason, note?, text? } */
const ReportChatMessage = async (req, reply) => {
    try {
        await ensureSafetyTables();
        const user = me(req);
        const { message_id, reason, note, text } = body(req);
        if (!user.id) return fail(reply, "Authentication required");
        if (!REASONS[reason]) return fail(reply, "Choose a reason");
        const rows = await excuteQuery(
            "SELECT id, conversation_id, sender_id, sender_name, message, is_deleted FROM chat_messages WHERE id = ? LIMIT 1",
            [parseInt(message_id, 10) || 0]);
        const msg = rows?.[0];
        if (!msg || msg.is_deleted) return fail(reply, "Message not found");
        if (!(await require("./Chat").canAccessConversation(user, msg.conversation_id))) return fail(reply, "Message not found");
        if (Number(msg.sender_id) === user.id) return fail(reply, "You can't report your own message");

        // what the reporter sees: their app sends the opened text of an encrypted message
        const shown = String(text || "").slice(0, 4000) || (String(msg.message || "").startsWith("e2e1:") ? "" : String(msg.message || "").slice(0, 4000));
        const r = await excuteQuery(
            `INSERT IGNORE INTO chat_reports (reporter_id, message_id, conversation_id, sender_id, reason, note, message_text)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [user.id, msg.id, msg.conversation_id, msg.sender_id || null, reason, String(note || "").slice(0, 1000) || null, shown || null]);
        if (!r?.affectedRows) {
            return reply.status(200).send({ error: "False", status: 1, message: "You already reported this message.", data: { id: msg.id } });
        }

        const admins = await excuteQuery("SELECT id FROM user WHERE type = 1 AND status = 1 AND id <> ?", [user.id]).catch(() => []);
        const quote = shown ? `“${shown.slice(0, 160)}${shown.length > 160 ? "…" : ""}”` : "(a file or encrypted message)";
        await notify((admins || []).map((a) => a.id), {
            title: `Message reported: ${REASONS[reason]}`,
            message: `${user.name} reported a message from ${msg.sender_name || "someone"}: ${quote}${note ? ` Note: ${String(note).slice(0, 200)}` : ""}`,
            link: `/GBTConnect?c=${msg.conversation_id}&m=${msg.id}`,
            kind: "chat_report",
            type: "warning",
            sender: user.name,
        });
        return reply.status(200).send({ error: "False", status: 1, message: "Thanks. Your report was sent to your company's Admins.", data: { id: msg.id } });
    } catch (err) {
        console.error("[GBTConnect] ReportChatMessage:", err);
        return fail(reply, "Could not send the report. Please try again.");
    }
};

/** { user_id, blocked: true | false } */
const BlockChatUser = async (req, reply) => {
    try {
        await ensureSafetyTables();
        const user = me(req);
        const { user_id, blocked } = body(req);
        const target = parseInt(user_id, 10) || 0;
        if (!user.id) return fail(reply, "Authentication required");
        if (!target || target === user.id) return fail(reply, "Choose someone else");
        const exists = await excuteQuery("SELECT id, name, username FROM user WHERE id = ? LIMIT 1", [target]);
        if (!exists?.length) return fail(reply, "Person not found");
        const name = exists[0].name || exists[0].username || "This person";
        if (blocked === false || blocked === 0 || blocked === "0") {
            await excuteQuery("DELETE FROM chat_blocks WHERE user_id = ? AND blocked_id = ?", [user.id, target]);
            return reply.status(200).send({ error: "False", status: 1, message: `${name} is unblocked.`, data: { user_id: target, blocked: 0, blocked_ids: await blockedBy(user.id) } });
        }
        await excuteQuery("INSERT IGNORE INTO chat_blocks (user_id, blocked_id) VALUES (?, ?)", [user.id, target]);
        return reply.status(200).send({ error: "False", status: 1, message: `${name} is blocked. You won't see their messages.`, data: { user_id: target, blocked: 1, blocked_ids: await blockedBy(user.id) } });
    } catch (err) {
        console.error("[GBTConnect] BlockChatUser:", err);
        return fail(reply, "Could not update. Please try again.");
    }
};

/** The caller's blocked people: { blocked_ids: [..], people: [{ id, name }] } */
const GetChatBlocks = async (req, reply) => {
    try {
        const user = me(req);
        const ids = await blockedBy(user.id);
        const people = ids.length
            ? await excuteQuery(`SELECT id, COALESCE(NULLIF(name, ''), username) AS name FROM user WHERE id IN (${ids.map(() => "?").join(",")})`, ids).catch(() => [])
            : [];
        return reply.status(200).send({ error: "False", status: 1, message: "OK", data: { blocked_ids: ids, people } });
    } catch (err) {
        console.error("[GBTConnect] GetChatBlocks:", err);
        return fail(reply, "Could not load blocked people.");
    }
};

module.exports = { ReportChatMessage, BlockChatUser, GetChatBlocks, blockedBy, whoBlocked, directBlockReason, REASONS };
