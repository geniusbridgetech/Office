const fs = require("fs");
const path = require("path");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const Portal = require("../Portal/Portal");
const { notifyEveryone } = require("../../../Utils/Notify");
const E2E = require("./E2E");
const Safety = require("./Safety");
const History = require("./History");
const isCand = (u) => Number(u?.type) === 5;
const MAX_SEALED_LENGTH = 60000; // an encrypted message is longer than its text

// Helper to determine authenticated user
const getAuthUser = (req) => {
    // Only trust the user loaded by the Token middleware (never headers/body)
    const u = req.userdata || {};
    return {
        id: u.id ? parseInt(u.id) : null,
        username: u.username || "User",
        name: u.name || u.username || "User",
        type: parseInt(u.type) || 0,
    };
};

/** A user may read/post in a conversation only if it is the broadcast channel or they are a participant. */
const canAccessConversation = async (user, conversationId) => {
    if (!user.id || !conversationId) return false;
    const rows = await excuteQuery(
        `SELECT c.type, p.user_id FROM chat_conversations c
         LEFT JOIN chat_participants p ON p.conversation_id = c.id AND p.user_id = ?
         WHERE c.id = ? LIMIT 1`,
        [user.id, parseInt(conversationId)]
    );
    if (!rows || !rows.length) return false;
    // Candidates only take part in their own direct chats (no announcements or channels)
    if (isCand(user)) return rows[0].type === 'direct' && rows[0].user_id != null;
    return rows[0].type === 'broadcast' || rows[0].user_id != null;
};

// Ensure chat tables and seed default channels
const initializedDbs = new Set();
const ensureChatTablesRaw = async () => {
    if (initializedDbs.has(require("../../../Database/tenant").current().db)) return;
    try {
        // 1. Conversations Table
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS chat_conversations (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                type ENUM('direct', 'group', 'broadcast') NOT NULL DEFAULT 'direct',
                title VARCHAR(255) NULL,
                description TEXT NULL,
                avatar TEXT NULL,
                created_by INT NOT NULL DEFAULT 1,
                created_by_name VARCHAR(100) NULL,
                is_pinned TINYINT(1) DEFAULT 0,
                priority VARCHAR(20) DEFAULT 'normal',
                last_message LONGTEXT NULL,
                last_message_time DATETIME NULL,
                last_message_sender VARCHAR(100) NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_conv_type (type),
                INDEX idx_conv_updated (date_updated)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // 2. Participants Table
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS chat_participants (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                conversation_id INT NOT NULL,
                user_id INT NOT NULL,
                username VARCHAR(100) NOT NULL,
                name VARCHAR(100) NULL,
                role VARCHAR(50) DEFAULT 'member',
                last_read_message_id INT DEFAULT 0,
                last_read_at DATETIME NULL,
                is_muted TINYINT(1) DEFAULT 0,
                joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_cp_conv (conversation_id),
                INDEX idx_cp_user (user_id),
                UNIQUE KEY unique_conv_user (conversation_id, user_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // 3. Messages Table
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS chat_messages (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                conversation_id INT NOT NULL,
                sender_id INT NOT NULL,
                sender_username VARCHAR(100) NOT NULL,
                sender_name VARCHAR(100) NOT NULL,
                sender_type INT DEFAULT 4,
                message LONGTEXT NOT NULL,
                message_type VARCHAR(50) DEFAULT 'text',
                attachment_url LONGTEXT NULL,
                attachment_name VARCHAR(255) NULL,
                attachment_size VARCHAR(50) NULL,
                priority VARCHAR(20) DEFAULT 'normal',
                reactions TEXT NULL,
                is_pinned TINYINT(1) DEFAULT 0,
                is_deleted TINYINT(1) DEFAULT 0,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_msg_conv (conversation_id),
                INDEX idx_msg_sender (sender_id),
                INDEX idx_msg_created (date_created)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // Edit tracking (added later; ignore "duplicate column" on existing installs)
        await excuteQuery("ALTER TABLE chat_messages ADD COLUMN is_edited TINYINT(1) DEFAULT 0").catch(() => { });
        await excuteQuery("ALTER TABLE chat_messages ADD COLUMN date_edited DATETIME NULL").catch(() => { });

        // Per-user starred messages
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS chat_starred (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                message_id INT NOT NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq_star_user_msg (user_id, message_id),
                INDEX idx_star_msg (message_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // Who edited a message when it was not its sender (an Admin)
        await excuteQuery("ALTER TABLE chat_messages ADD COLUMN edited_by_name VARCHAR(100) NULL").catch(() => { });

        // Replies, reactions and presence (added later; ignore "duplicate column" on existing installs)
        await excuteQuery("ALTER TABLE chat_messages ADD COLUMN reply_to_id INT NULL").catch(() => { });
        // Starred chats: personal, listed at the top of the sidebar
        await excuteQuery("ALTER TABLE chat_participants ADD COLUMN is_starred TINYINT(1) DEFAULT 0").catch(() => { });
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS chat_reactions (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                message_id INT NOT NULL,
                user_id INT NOT NULL,
                user_name VARCHAR(255) NULL,
                emoji VARCHAR(32) NOT NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq_reaction_user_msg (message_id, user_id),
                INDEX idx_reaction_msg (message_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        await excuteQuery("ALTER TABLE user ADD COLUMN last_seen_at DATETIME NULL").catch(() => { });

        // Create upload directory if not exists
        const uploadDir = path.join(__dirname, "../../../public/chat_uploads");
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }

        // Check if seeded
        const convCount = await excuteQuery("SELECT COUNT(*) as total FROM chat_conversations");
        if (convCount && convCount[0] && convCount[0].total === 0) {
            console.log("[GBTConnect] Seeding default chat channels...");

            // Channel 1: Broadcast
            const broadcastRes = await excuteQuery(`
                INSERT INTO chat_conversations (type, title, description, created_by, created_by_name, priority, last_message, last_message_time, last_message_sender)
                VALUES ('broadcast', '📢 Office Broadcast & Announcements', 'Official company announcements, policy updates, and organization notices.', 1, 'Super Admin', 'important', 'Welcome to GBTConnect! Official broadcasts will appear here.', NOW(), 'Super Admin')
            `);
            const broadcastId = broadcastRes.insertId;

            // Channel 2: Team General Group
            const generalRes = await excuteQuery(`
                INSERT INTO chat_conversations (type, title, description, created_by, created_by_name, priority, last_message, last_message_time, last_message_sender)
                VALUES ('group', '🏢 All Team General', 'Open channel for team collaboration, quick updates, and office discussions.', 1, 'Super Admin', 'normal', 'Welcome everyone to the General team chat! Feel free to collaborate here.', NOW(), 'Super Admin')
            `);
            const generalId = generalRes.insertId;

            // Channel 3: Management Channel
            const mgmtRes = await excuteQuery(`
                INSERT INTO chat_conversations (type, title, description, created_by, created_by_name, priority, last_message, last_message_time, last_message_sender)
                VALUES ('group', '💼 Management & Admin Strategy', 'Channel for Admins, HR and Managers for administrative sync-ups.', 1, 'Super Admin', 'normal', 'Executive management channel initialized.', NOW(), 'Super Admin')
            `);
            const mgmtId = mgmtRes.insertId;

            // Insert initial welcome messages
            await excuteQuery(`
                INSERT INTO chat_messages (conversation_id, sender_id, sender_username, sender_name, sender_type, message, message_type, priority)
                VALUES 
                (?, 1, 'admin', 'Super Admin', 1, '🌟 Welcome to GBTConnect! This is the official broadcast channel for company-wide notifications and announcements.', 'broadcast', 'important'),
                (?, 1, 'admin', 'Super Admin', 1, '👋 Hello team! Welcome to the general office workspace chat.', 'text', 'normal'),
                (?, 1, 'admin', 'Super Admin', 1, '🔒 Management & Operations channel ready.', 'text', 'normal')
            `, [broadcastId, generalId, mgmtId]);

            // Add all existing users to general groups & broadcast
            const allUsers = await excuteQuery("SELECT id, username, name, type FROM user WHERE status != 2 OR status IS NULL");
            if (allUsers && allUsers.length > 0) {
                for (const u of allUsers) {
                    if (Number(u.type) === 5) continue; // candidates are not in staff channels
                    // Add to Broadcast
                    await excuteQuery("INSERT IGNORE INTO chat_participants (conversation_id, user_id, username, name, role) VALUES (?, ?, ?, ?, ?)",
                        [broadcastId, u.id, u.username, u.name || u.username, u.type === 1 ? 'admin' : 'member']).catch(() => { });

                    // Add to General
                    await excuteQuery("INSERT IGNORE INTO chat_participants (conversation_id, user_id, username, name, role) VALUES (?, ?, ?, ?, ?)",
                        [generalId, u.id, u.username, u.name || u.username, u.type === 1 ? 'admin' : 'member']).catch(() => { });

                    // Add to Management if type 1, 2, or 3
                    if (u.type === 1 || u.type === 2 || u.type === 3) {
                        await excuteQuery("INSERT IGNORE INTO chat_participants (conversation_id, user_id, username, name, role) VALUES (?, ?, ?, ?, ?)",
                            [mgmtId, u.id, u.username, u.name || u.username, u.type === 1 ? 'admin' : 'member']).catch(() => { });
                    }
                }
            }
        }

        initializedDbs.add(require("../../../Database/tenant").current().db);
    } catch (err) {
        console.error("[GBTConnect] Error initializing chat tables:", err);
    }
};
const ensureChatTables = once(ensureChatTablesRaw); // runs once per server start, not on every request


/** Deleted messages keep their place but lose their content ("This message was deleted"). */
const publicMessage = (m) => {
    if (!Number(m.is_deleted)) return m;
    return { ...m, message: "", attachment_url: null, attachment_name: null, attachment_size: null, reply_to_id: null };
};

/**
 * Adds `reply_to: { id, sender_name, message, message_type, attachment_name }` to messages that quote another.
 * `withDeleted` (Admins): keep the quoted text even when the quoted message was deleted.
 */
const attachReplies = async (messages, withDeleted = false) => {
    const ids = [...new Set(messages.map((m) => m.reply_to_id).filter(Boolean))];
    if (!ids.length) return;
    const rows = await excuteQuery(
        `SELECT id, sender_id, sender_name, message, message_type, attachment_name, is_deleted FROM chat_messages WHERE id IN (${ids.map(() => "?").join(",")})`,
        ids
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    messages.forEach((m) => {
        const r = byId.get(m.reply_to_id);
        if (r) {
            m.reply_to = {
                id: r.id, sender_id: r.sender_id, sender_name: r.sender_name, message_type: r.message_type,
                message: Number(r.is_deleted) && !withDeleted ? "" : (E2E.isSealed(r.message) ? r.message : String(r.message || "").slice(0, 300)),
                attachment_name: Number(r.is_deleted) && !withDeleted ? null : r.attachment_name,
                is_deleted: Number(r.is_deleted) ? 1 : 0,
            };
        }
    });
};

/** Reactions grouped per emoji: [{ emoji, count, user_ids, users }] */
const reactionSummary = (rows) => {
    const map = new Map();
    rows.forEach((r) => {
        const e = map.get(r.emoji) || { emoji: r.emoji, count: 0, user_ids: [], users: [] };
        e.count += 1;
        e.user_ids.push(r.user_id);
        e.users.push(r.user_name || "User");
        map.set(r.emoji, e);
    });
    return [...map.values()].sort((a, b) => b.count - a.count);
};

const attachReactions = async (messages) => {
    const ids = messages.map((m) => m.id);
    messages.forEach((m) => { m.reactions = []; });
    if (!ids.length) return;
    const rows = await excuteQuery(
        `SELECT message_id, user_id, user_name, emoji FROM chat_reactions WHERE message_id IN (${ids.map(() => "?").join(",")}) ORDER BY id ASC`,
        ids
    );
    const grouped = new Map();
    rows.forEach((r) => {
        if (!grouped.has(r.message_id)) grouped.set(r.message_id, []);
        grouped.get(r.message_id).push(r);
    });
    messages.forEach((m) => { m.reactions = reactionSummary(grouped.get(m.id) || []); });
};

/** Move the user's read marker forward and tell the room (drives the read ticks). */
const markRead = async (user, convId, messageId) => {
    if (!user.id || !messageId) return;
    await excuteQuery(`
        INSERT INTO chat_participants (conversation_id, user_id, username, name, last_read_message_id, last_read_at)
        VALUES (?, ?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE last_read_message_id = GREATEST(last_read_message_id, VALUES(last_read_message_id)), last_read_at = NOW()
    `, [convId, user.id, user.username, user.name, messageId]).catch(() => { });
    if (global.io) {
        global.io.to(`conversation_${convId}`).emit("chat_read", {
            conversation_id: convId, user_id: user.id, last_read_message_id: messageId, at: new Date().toISOString(),
        });
    }
};

/** { lat, lng, accuracy, label, minutes } from a location message; null if not valid. */
const parseLocation = (raw) => {
    let v = raw;
    if (typeof v === "string") { try { v = JSON.parse(v); } catch (e) { return null; } }
    const lat = Number(v?.lat), lng = Number(v?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)), accuracy: Number.isFinite(Number(v.accuracy)) ? Math.round(Number(v.accuracy)) : null, label: v.label ? String(v.label).slice(0, 200) : "", minutes: v.minutes };
};

const previewFor = (type, text, attachmentName, gif = false) => {
    // An encrypted message: the server cannot read it. A short one is kept whole (the apps open it for the chat list);
    // a caption is left out.
    if (E2E.isSealed(text)) {
        if (type === "text" || type === "broadcast" || !type) return text.length <= 2400 ? text : "Message";
        text = "";
    }
    // a GIF says "GIF", not "Photo" (an encrypted chat's file name is locked: the app says it is a GIF)
    if (type === "image" && /\.gif$/i.test(String(attachmentName || ""))) gif = true;
    if (E2E.isSealed(attachmentName)) attachmentName = ""; // a locked file name is not shown in the preview
    const caption = String(text || "").trim();
    if (type === "video") return caption ? `Video · ${caption.slice(0, 200)}` : "Video";
    if (type === "location") return "Location";
    if (type === "live_location") return "Live location";
    if (type === "call") { try { const c = JSON.parse(text); return c.status === "missed" ? `Missed ${c.kind === "video" ? "video" : "voice"} call` : `${c.kind === "video" ? "Video" : "Voice"} call`; } catch (e) { return "Call"; } }
    if (type === "image") { const kind = gif ? "GIF" : "Photo"; return caption ? `${kind} · ${caption.slice(0, 200)}` : kind; }
    if (type === "audio") return "Voice message";
    if (type === "file") return `${attachmentName ? `File: ${attachmentName}` : "File"}${caption ? ` · ${caption.slice(0, 200)}` : ""}`;
    return String(text || "").slice(0, 500);
};

/** Tell every member's other open screens that the conversation changed (sidebar preview, unread badge). */
const notifyConversationUpdate = async (conversation, payload) => {
    if (!global.io) return;
    payload = { conversation_type: conversation.type, conversation_name: conversation.name || conversation.title || null, ...payload };
    if (conversation.type === "broadcast") {
        global.io.to("broadcast_channel").emit("chat_conversation_updated", payload);
        return;
    }
    const members = await excuteQuery("SELECT user_id FROM chat_participants WHERE conversation_id = ?", [conversation.id]).catch(() => []);
    members.forEach((p) => global.io.to(`user_id_${p.user_id}`).emit("chat_conversation_updated", payload));
    // Phones: an Apple push, so the message shows even when the app is closed (no-op until APNS_* is set in .env)
    if (payload.message_id) {
        const { pushChatMessage } = require("../User/PushTokens");
        require("../User/AppAccess").ensureAppAccess()
            .then(() => pushChatMessage({ conversation, senderId: payload.sender_id, senderName: payload.sender_name, messageId: payload.message_id, preview: E2E.isSealed(payload.last_message) ? "New message" : payload.last_message }))
            .catch(() => {});
    }
};

/**
 * 1. Get Chat Conversations for the logged in user
 */
const GetChatConversations = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        if (!user.id) {
            return reply.status(200).send({ error: "False", status: 1, message: "User authentication required", data: [] });
        }

        // Auto-enroll user into broadcast and general group if not already participant (not candidates)
        const defaultConvs = isCand(user) ? [] : await excuteQuery("SELECT id, type, title FROM chat_conversations WHERE type IN ('broadcast', 'group') LIMIT 5");
        for (const dc of defaultConvs) {
            if (dc.type === 'broadcast' || (dc.title && dc.title.includes('General'))) {
                await excuteQuery("INSERT IGNORE INTO chat_participants (conversation_id, user_id, username, name, role) VALUES (?, ?, ?, ?, 'member')",
                    [dc.id, user.id, user.username, user.name]).catch(() => { });
            }
        }

        // Query conversations where user is participant OR conversation is broadcast
        const query = `
            SELECT 
                c.id,
                c.type,
                c.title,
                c.description,
                c.avatar,
                c.created_by,
                c.created_by_name,
                c.is_pinned,
                c.priority,
                c.last_message,
                c.last_message_time,
                c.last_message_sender,
                c.date_created,
                c.date_updated,
                cp.role AS user_role,
                cp.last_read_message_id,
                cp.last_read_at,
                cp.is_muted,
                cp.is_starred,
                (SELECT lm.id FROM chat_messages lm WHERE lm.conversation_id = c.id AND lm.is_deleted = 0 ORDER BY lm.id DESC LIMIT 1) AS last_message_id,
                (SELECT lm.sender_id FROM chat_messages lm WHERE lm.conversation_id = c.id AND lm.is_deleted = 0 ORDER BY lm.id DESC LIMIT 1) AS last_message_sender_id,
                (
                    SELECT COUNT(*) 
                    FROM chat_messages m 
                    WHERE m.conversation_id = c.id 
                      AND m.id > IFNULL(cp.last_read_message_id, 0)
                      AND m.sender_id != ?
                      AND m.is_deleted = 0
                      AND m.message_type != 'system'
                ) AS unread_count,
                (
                    SELECT COUNT(*) 
                    FROM chat_participants p 
                    WHERE p.conversation_id = c.id
                ) AS participant_count
            FROM chat_conversations c
            LEFT JOIN chat_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
            WHERE ${isCand(user) ? "c.type = 'direct' AND cp.user_id = ?" : "(c.type = 'broadcast' OR cp.user_id = ?)"}
            ORDER BY c.is_pinned DESC, IFNULL(c.last_message_time, c.date_created) DESC
        `;

        const conversations = await excuteQuery(query, [user.id, user.id, user.id]);

        // For direct chats, fetch other participant details
        for (let conv of conversations) {
            if (conv.type === 'direct') {
                const otherParticipant = await excuteQuery(`
                    SELECT u.id, u.username, u.name, u.type, u.department, u.team, u.email, u.mobile, u.last_login_date, u.last_seen_at, u.status, u.date_created,
                           cp.last_read_message_id AS other_last_read_message_id
                    FROM chat_participants cp
                    JOIN user u ON u.id = cp.user_id
                    WHERE cp.conversation_id = ? AND cp.user_id != ?
                    LIMIT 1
                `, [conv.id, user.id]);

                if (otherParticipant && otherParticipant.length > 0) {
                    const op = otherParticipant[0];
                    conv.other_user = { ...op, online: isOnline(op.id) };
                    conv.other_last_read_message_id = op.other_last_read_message_id || 0;
                    conv.display_title = op.name || op.username;
                    conv.display_department = op.department || "Office Staff";
                    conv.display_user_type = op.type;
                } else {
                    const members = await excuteQuery("SELECT COUNT(*) AS n FROM chat_participants WHERE conversation_id = ?", [conv.id]);
                    if (Number(members?.[0]?.n) === 1) {
                        // a chat with yourself: "you" stand in as the other person
                        const meRow = (await excuteQuery(
                            `SELECT id, username, name, type, department, team, email, mobile, last_login_date, last_seen_at, status, date_created FROM user WHERE id = ?`, [user.id]))?.[0];
                        conv.is_self = true;
                        if (meRow) conv.other_user = { ...meRow, online: true, is_self: true };
                        conv.other_last_read_message_id = conv.last_message_id || 0;
                        conv.display_title = `${(meRow && (meRow.name || meRow.username)) || user.name} (You)`;
                        conv.display_department = "Notes to yourself";
                    } else {
                        conv.display_title = conv.title || "Direct Chat";
                    }
                }
            } else {
                conv.display_title = conv.title;
            }

            // Fetch participant list snippet
            const participants = await excuteQuery(`
                SELECT cp.user_id, cp.username, cp.name, cp.role, u.type as user_type, u.department, u.email, u.mobile, u.last_login_date, u.status, u.date_created
                FROM chat_participants cp
                LEFT JOIN user u ON u.id = cp.user_id
                WHERE cp.conversation_id = ?
                ORDER BY cp.role = 'admin' DESC, cp.name ASC
                LIMIT 50
            `, [conv.id]);
            conv.participants = participants || [];
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Conversations loaded successfully",
            data: conversations
        });
    } catch (err) {
        console.error("[GBTConnect] Error in GetChatConversations:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to load conversations. Please try again.", data: [] });
    }
};

/** A direct chat with only yourself in it ("notes to yourself"): the chat history limit never hides its messages. */
const isSelfChat = async (convId) => {
    const r = await excuteQuery(
        `SELECT c.type, (SELECT COUNT(*) FROM chat_participants p WHERE p.conversation_id = c.id) AS n
           FROM chat_conversations c WHERE c.id = ? LIMIT 1`, [parseInt(convId)]).catch(() => []);
    return !!r?.[0] && r[0].type === "direct" && Number(r[0].n) === 1;
};

/**
 * 2. Get Messages for a specific Conversation
 */
const GetChatMessages = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { conversation_id, before_id, limit = 50, keep_unread } = req.body?.data || req.body || {};
        const convId = parseInt(conversation_id);
        const pageSize = Math.min(Math.max(parseInt(limit) || 50, 1), 200);

        if (!convId) {
            return reply.status(200).send({ error: "True", status: 0, message: "conversation_id is required", data: [] });
        }
        if (!(await canAccessConversation(user, convId))) {
            return reply.status(403).send({ error: "True", status: 0, message: "You are not a member of this conversation", data: [] });
        }

        // Deleted messages: members never receive them (they simply disappear from the chat).
        // Admins receive them with their original content; the app hides them until the Admin turns on the eye.
        const isAdmin = Number(user.type) === 1;
        const hideDeleted = isAdmin ? "" : " AND m.is_deleted = 0";

        // Newest page first (optionally older than before_id), returned oldest → newest
        // Admin's chat history window (Preferences → Chat history): older messages are not sent
        await History.ensure();
        // your own chat (notes to yourself) is never cut by the history limit
        const win = (await isSelfChat(convId)) ? { sql: "", params: [], days: null } : await History.sqlFor(user);
        const params = [user.id, convId, ...win.params];
        let olderThan = "";
        if (before_id) {
            olderThan = " AND m.id < ?";
            params.push(parseInt(before_id));
        }
        params.push(pageSize + 1);
        const rows = await excuteQuery(`
            SELECT m.id, m.conversation_id, m.sender_id, m.sender_username, m.sender_name, m.sender_type,
                   m.message, m.message_type, m.attachment_url, m.attachment_name, m.attachment_size,
                   m.priority, m.is_pinned, m.is_permanent, m.is_deleted, m.is_edited, m.edited_by_name, m.date_edited, m.date_created, m.reply_to_id,
                   IF(st.id IS NULL, 0, 1) AS is_starred, u.department AS sender_department
            FROM chat_messages m
            LEFT JOIN user u ON u.id = m.sender_id
            LEFT JOIN chat_starred st ON st.message_id = m.id AND st.user_id = ?
            WHERE m.conversation_id = ?${win.sql}${hideDeleted}${olderThan}
            ORDER BY m.id DESC
            LIMIT ?
        `, params);
        const hasMore = rows.length > pageSize;
        // people this person blocked: their messages are not shown to them
        const blocked = new Set(await Safety.blockedBy(user.id));
        const messages = rows.slice(0, pageSize).reverse().filter((m) => !blocked.has(Number(m.sender_id))).map(isAdmin ? (m) => m : publicMessage);

        await attachReplies(messages, isAdmin);
        await attachReactions(messages);

        // Mark everything up to the newest message as read (first page only), unless the person
        // chose "leave unseen messages unread" in Preferences → Opening chats
        if (!before_id && messages.length && !keep_unread) {
            await markRead(user, convId, messages[messages.length - 1].id);
        }

        // Where every member has read up to (for read ticks)
        const readState = await excuteQuery(
            "SELECT user_id, name, username, last_read_message_id, last_read_at FROM chat_participants WHERE conversation_id = ?",
            [convId]
        ).catch(() => []);

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Messages loaded successfully",
            data: messages,
            has_more: hasMore,
            history_days: win.days, // older messages are hidden (Admin's chat history setting)
            read_state: readState,
        });
    } catch (err) {
        console.error("[GBTConnect] Error in GetChatMessages:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to load messages. Please try again.", data: [] });
    }
};

/**
 * 3. Send a Message
 */
const SendChatMessage = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const {
            conversation_id,
            message,
            message_type = 'text',
            attachment_url = null,
            attachment_name = null,
            attachment_size = null,
            priority = 'normal',
            reply_to_id = null,
            temp_id = null,
            mention_ids = null,
        } = req.body?.data || req.body || {};
        const convId = parseInt(conversation_id);
        let text = String(message ?? "").trim();
        const sealed = E2E.isSealed(text);
        const type = ["text", "image", "file", "audio", "video", "location", "live_location", "broadcast"].includes(message_type) ? message_type : "text";

        if (!user.id) {
            return reply.status(200).send({ error: "True", status: 0, message: "Authentication required" });
        }
        if (!convId || (!text && !attachment_url)) {
            return reply.status(200).send({ error: "True", status: 0, message: "Invalid message payload" });
        }
        if (text.length > (sealed ? MAX_SEALED_LENGTH : 10000)) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message is too long" });
        }
        // Attachments must come from our own upload endpoint (no external or data: URLs)
        if (type === "location" || type === "live_location") {
            const loc = parseLocation(text);
            if (!loc) return reply.status(200).send({ error: "True", status: 0, message: "Invalid location" });
            if (type === "live_location") {
                const minutes = [15, 60, 480].includes(Number(loc.minutes)) ? Number(loc.minutes) : 15;
                loc.live_until = new Date(Date.now() + minutes * 60000).toISOString();
                loc.updated_at = new Date().toISOString();
                loc.minutes = minutes;
            }
            text = JSON.stringify(loc);
        }
        if (attachment_url && !/^\/public\/chat_uploads\/[A-Za-z0-9_.-]+$/.test(String(attachment_url))) {
            return reply.status(200).send({ error: "True", status: 0, message: "Invalid attachment" });
        }

        const convRes = await excuteQuery("SELECT * FROM chat_conversations WHERE id = ?", [convId]);
        if (!convRes || convRes.length === 0) {
            return reply.status(200).send({ error: "True", status: 0, message: "Conversation not found" });
        }
        const conversation = convRes[0];

        if (!(await canAccessConversation(user, convId))) {
            return reply.status(403).send({ error: "True", status: 0, message: "You are not a member of this conversation" });
        }
        if (conversation.type === 'broadcast' && parseInt(user.type, 10) !== 1) {
            return reply.status(403).send({ error: "True", status: 0, message: "Only Admins can post in the announcements channel." });
        }
        if (conversation.type === 'direct') {
            const other = await excuteQuery("SELECT user_id FROM chat_participants WHERE conversation_id = ? AND user_id <> ? LIMIT 1", [convId, user.id]).catch(() => []);
            const why = await Safety.directBlockReason(user.id, other?.[0]?.user_id);
            if (why) return reply.status(200).send({ error: "True", status: 0, message: why });
        }
        // An encrypted chat takes only locked text (an app that is too old to lock it must update first);
        // a chat that is not encrypted takes no locked text (nobody could open it).
        const secure = await E2E.isOn(convId);
        const lockable = ["text", "image", "file", "audio", "video"].includes(type);
        if (secure && lockable && text && !sealed) {
            return reply.status(200).send({ error: "True", status: 0, message: "This chat is encrypted. Update the app to send messages here." });
        }
        if (sealed && (!secure || !lockable)) {
            return reply.status(200).send({ error: "True", status: 0, message: "Invalid message payload" });
        }
        // the same for files: an encrypted chat takes only files that were locked on the sender's device
        const lockedFile = /\.enc$/.test(String(attachment_url || ""));
        if (attachment_url && secure && !lockedFile) {
            return reply.status(200).send({ error: "True", status: 0, message: "This chat is encrypted. Update the app to send files here." });
        }
        if (lockedFile && (!secure || !E2E.isSealed(attachment_name))) {
            return reply.status(200).send({ error: "True", status: 0, message: "Invalid attachment" });
        }
        // who is mentioned (the app says so for an encrypted message; only members count)
        let mentions = null;
        if (sealed && Array.isArray(mention_ids) && mention_ids.length) {
            const ids = [...new Set(mention_ids.map((x) => parseInt(x)).filter(Boolean))].slice(0, 40);
            const ok = ids.length ? await excuteQuery(`SELECT user_id FROM chat_participants WHERE conversation_id = ? AND user_id IN (${ids.map(() => "?").join(",")})`, [convId, ...ids]).catch(() => []) : [];
            if (ok.length) mentions = `,${ok.map((r) => r.user_id).join(",")},`;
        }

        // A reply must quote a message from the same conversation
        let replyId = null;
        if (reply_to_id) {
            const q = await excuteQuery("SELECT id FROM chat_messages WHERE id = ? AND conversation_id = ? LIMIT 1", [parseInt(reply_to_id), convId]);
            if (q?.length) replyId = q[0].id;
        }

        const preview = previewFor(type, text, attachment_name, !!(req.body?.data || req.body || {}).is_gif || /\.gif(\?|$)/i.test(String(attachment_url || "")));
        const insertRes = await excuteQuery(`
            INSERT INTO chat_messages (
                conversation_id, sender_id, sender_username, sender_name, sender_type,
                message, message_type, attachment_url, attachment_name, attachment_size, priority, reply_to_id, mention_ids
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [convId, user.id, user.username, user.name || user.username, user.type || 4,
            text, type, attachment_url, attachment_name ? String(attachment_name).slice(0, E2E.isSealed(attachment_name) ? 700 : 255) : null,
            attachment_size ? String(attachment_size).slice(0, 50) : null,
            ['normal', 'important', 'urgent'].includes(priority) ? priority : 'normal', replyId, mentions]);
        const messageId = insertRes.insertId;

        await excuteQuery(`
            UPDATE chat_conversations
            SET last_message = ?, last_message_time = NOW(), last_message_sender = ?, date_updated = NOW()
            WHERE id = ?
        `, [preview, user.name || user.username, convId]);
        await markRead(user, convId, messageId);

        const newMessage = {
            id: messageId,
            temp_id,
            conversation_id: convId,
            sender_id: user.id,
            sender_username: user.username,
            sender_name: user.name || user.username,
            sender_type: user.type || 4,
            message: text,
            message_type: type,
            attachment_url,
            attachment_name,
            attachment_size,
            priority,
            reply_to_id: replyId,
            reactions: [],
            is_deleted: 0,
            is_edited: 0,
            is_pinned: 0,
            date_created: new Date().toISOString(),
        };
        await attachReplies([newMessage]);

        if (global.io) {
            global.io.to(`conversation_${convId}`).emit("chat_new_message", newMessage);
            await notifyConversationUpdate(conversation, {
                conversation_id: convId,
                message_id: messageId,
                sender_id: user.id,
                sender_name: user.name || user.username,
                last_message: preview,
                last_message_time: newMessage.date_created,
                message_type: type,
                reply_to_id: replyId || null,
            });
            if (conversation.type === 'broadcast') {
                notifyEveryone({
                    title: conversation.title || 'Announcement',
                    message: `${user.name}: ${preview}`,
                    type: priority === 'urgent' ? 'error' : (priority === 'important' ? 'warning' : 'info'),
                    sender: user.name, kind: "announcement", link: "/Chat",
                }, user.id);
            }
        }

        return reply.status(200).send({ error: "False", status: 1, message: "Message sent successfully", data: newMessage });
    } catch (err) {
        console.error("[GBTConnect] Error in SendChatMessage:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to send message. Please try again." });
    }
};

/**
 * 4. Create or Find Direct 1-on-1 Chat
 */
const CreateDirectChat = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { target_user_id, target_username } = req.body?.data || req.body || {};

        if (!user.id) {
            return reply.status(200).send({ error: "True", status: 0, message: "Authentication required" });
        }

        let targetId = target_user_id ? parseInt(target_user_id) : null;
        let targetUser = null;

        if (targetId) {
            const uRes = await excuteQuery("SELECT id, username, name, type, department FROM user WHERE id = ?", [targetId]);
            if (uRes && uRes.length > 0) targetUser = uRes[0];
        } else if (target_username) {
            const uRes = await excuteQuery("SELECT id, username, name, type, department FROM user WHERE username = ?", [target_username]);
            if (uRes && uRes.length > 0) targetUser = uRes[0];
        }

        if (!targetUser) {
            return reply.status(200).send({ error: "True", status: 0, message: "Target user not found" });
        }

        // a chat with yourself (notes, links, files to keep): one member, found again if it already exists
        if (Number(targetUser.id) === Number(user.id)) {
            const mineOnly = await excuteQuery(`
                SELECT c.id FROM chat_conversations c
                JOIN chat_participants p ON p.conversation_id = c.id AND p.user_id = ?
                WHERE c.type = 'direct' AND (SELECT COUNT(*) FROM chat_participants x WHERE x.conversation_id = c.id) = 1
                ORDER BY c.id LIMIT 1`, [user.id]);
            if (mineOnly?.length) return reply.status(200).send({ error: "False", status: 1, message: "Direct chat found", data: { id: mineOnly[0].id, isNew: false } });
            const made = await excuteQuery(`
                INSERT INTO chat_conversations (type, title, created_by, created_by_name, last_message, last_message_time, last_message_sender)
                VALUES ('direct', ?, ?, ?, 'Notes to yourself', NOW(), ?)`, [`${user.name} (You)`, user.id, user.name, user.name]);
            await excuteQuery(`INSERT INTO chat_participants (conversation_id, user_id, username, name, role) VALUES (?, ?, ?, ?, 'member')`,
                [made.insertId, user.id, user.username, user.name]);
            await excuteQuery(`
                INSERT INTO chat_messages (conversation_id, sender_id, sender_username, sender_name, sender_type, message, message_type)
                VALUES (?, ?, ?, ?, ?, ?, 'system')`, [made.insertId, user.id, user.username, user.name, user.type || 4, "Your own space: notes, links and files only you can see"]);
            return reply.status(200).send({ error: "False", status: 1, message: "Direct chat created successfully", data: { id: made.insertId, isNew: true } });
        }
        if (!(await Portal.canDirectChat(user, targetUser))) {
            return reply.status(200).send({ error: "True", status: 0, message: isCand(user) ? "You can message the people working on your application." : "You can only message candidates assigned to you." });
        }

        // Someone who blocked this person can't be messaged by them (the one who blocked can still open the chat)
        const blockedMe = await Safety.directBlockReason(user.id, targetUser.id);
        if (blockedMe && blockedMe.startsWith("You can't")) {
            return reply.status(200).send({ error: "True", status: 0, message: blockedMe });
        }

        // Check if direct conversation already exists between these 2 users
        const existingConv = await excuteQuery(`
            SELECT c.id 
            FROM chat_conversations c
            JOIN chat_participants p1 ON p1.conversation_id = c.id AND p1.user_id = ?
            JOIN chat_participants p2 ON p2.conversation_id = c.id AND p2.user_id = ?
            WHERE c.type = 'direct'
            LIMIT 1
        `, [user.id, targetUser.id]);

        if (existingConv && existingConv.length > 0) {
            return reply.status(200).send({
                error: "False",
                status: 1,
                message: "Direct chat found",
                data: { id: existingConv[0].id, isNew: false }
            });
        }

        // Create new direct conversation
        const convRes = await excuteQuery(`
            INSERT INTO chat_conversations (type, title, created_by, created_by_name, last_message, last_message_time, last_message_sender)
            VALUES ('direct', ?, ?, ?, 'Direct conversation started', NOW(), ?)
        `, [`${user.name} & ${targetUser.name}`, user.id, user.name, user.name]);

        const convId = convRes.insertId;

        // Add both participants
        await excuteQuery(`
            INSERT INTO chat_participants (conversation_id, user_id, username, name, role)
            VALUES 
            (?, ?, ?, ?, 'member'),
            (?, ?, ?, ?, 'member')
        `, [
            convId, user.id, user.username, user.name,
            convId, targetUser.id, targetUser.username, targetUser.name
        ]);

        // Insert system welcome message
        await excuteQuery(`
            INSERT INTO chat_messages (conversation_id, sender_id, sender_username, sender_name, sender_type, message, message_type)
            VALUES (?, ?, ?, ?, ?, ?, 'system')
        `, [convId, user.id, user.username, user.name, user.type || 4, `Direct chat created with ${targetUser.name}`]);

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Direct chat created successfully",
            data: { id: convId, isNew: true }
        });
    } catch (err) {
        console.error("[GBTConnect] Error in CreateDirectChat:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to create direct chat. Please try again." });
    }
};

/**
 * 5. Create Group Chat
 */
const CreateGroupChat = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        
        // Only Admin (Type 1), HR (Type 2), and Manager (Type 3) can create groups
        const allowedGroupCreators = [1, 2, 3];
        if (!allowedGroupCreators.includes(user.type)) {
            return reply.status(200).send({
                error: "True",
                status: 0,
                message: "Only Admins, HR, and Managers are authorized to create group chats."
            });
        }

        const { title, description = '', avatar = '', participant_ids = [] } = req.body?.data || req.body || {};

        if (!title || !title.trim()) {
            return reply.status(200).send({ error: "True", status: 0, message: "Group title is required" });
        }

        if (!user.id) {
            return reply.status(200).send({ error: "True", status: 0, message: "Authentication required" });
        }

        // Insert conversation
        const convRes = await excuteQuery(`
            INSERT INTO chat_conversations (type, title, description, avatar, created_by, created_by_name, last_message, last_message_time, last_message_sender)
            VALUES ('group', ?, ?, ?, ?, ?, ?, NOW(), ?)
        `, [
            title.trim(),
            description.trim(),
            avatar,
            user.id,
            user.name || user.username,
            `Group "${title}" created by ${user.name}`,
            user.name || user.username
        ]);

        const convId = convRes.insertId;

        // Add creator as admin
        await excuteQuery(`
            INSERT INTO chat_participants (conversation_id, user_id, username, name, role)
            VALUES (?, ?, ?, ?, 'admin')
        `, [convId, user.id, user.username, user.name]);

        // Add selected participants
        const uniqueIds = Array.from(new Set(participant_ids)).filter(id => parseInt(id) !== user.id);
        if (uniqueIds.length > 0) {
            const users = await excuteQuery(`SELECT id, username, name, type, department FROM user WHERE id IN (${uniqueIds.map(() => '?').join(',')}) AND type <> 5`, uniqueIds); // candidates are never added to groups
            for (const u of users) {
                await excuteQuery(`
                    INSERT INTO chat_participants (conversation_id, user_id, username, name, role)
                    VALUES (?, ?, ?, ?, 'member')
                `, [convId, u.id, u.username, u.name || u.username]).catch(() => { });

                if (global.io) {
                    global.io.to(`user_${u.username}`).emit("chat_group_invited", {
                        conversation_id: convId,
                        title,
                        created_by: user.name
                    });
                }
            }
        }

        // Initial system message
        await excuteQuery(`
            INSERT INTO chat_messages (conversation_id, sender_id, sender_username, sender_name, sender_type, message, message_type)
            VALUES (?, ?, ?, ?, ?, ?, 'system')
        `, [convId, user.id, user.username, user.name, user.type || 4, `🎉 ${user.name} created group "${title}"`]);

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Group chat created successfully",
            data: { id: convId, title }
        });
    } catch (err) {
        console.error("[GBTConnect] Error in CreateGroupChat:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to create group. Please try again." });
    }
};

/**
 * 6. Create Broadcast Message / Announcement
 */
const CreateBroadcastMessage = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        
        // Only Type 1 (Super Admin) can post broadcast announcements
        const allowedTypes = [1];
        if (!allowedTypes.includes(parseInt(user.type, 10))) {
            return reply.status(200).send({
                error: "True",
                status: 0,
                message: "Only Super Admins (Type 1) are authorized to post broadcast announcements."
            });
        }

        const {
            title = 'Company Announcement',
            message,
            priority = 'important',
            attachment_url = null,
            attachment_name = null
        } = req.body?.data || req.body || {};

        if (!message && !attachment_url) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message content is required" });
        }

        // Find or create primary broadcast conversation
        let broadcastConv = await excuteQuery("SELECT id, title FROM chat_conversations WHERE type = 'broadcast' ORDER BY id ASC LIMIT 1");
        let convId = null;

        if (!broadcastConv || broadcastConv.length === 0) {
            const newConv = await excuteQuery(`
                INSERT INTO chat_conversations (type, title, description, created_by, created_by_name, priority, last_message, last_message_time, last_message_sender)
                VALUES ('broadcast', '📢 Office Broadcast & Announcements', 'Official company announcements and notices.', ?, ?, ?, ?, NOW(), ?)
            `, [user.id || 1, user.name, priority, message, user.name]);
            convId = newConv.insertId;
        } else {
            convId = broadcastConv[0].id;
        }

        // Insert broadcast message
        const msgRes = await excuteQuery(`
            INSERT INTO chat_messages (
                conversation_id, sender_id, sender_username, sender_name, sender_type,
                message, message_type, attachment_url, attachment_name, priority, is_pinned
            ) VALUES (?, ?, ?, ?, ?, ?, 'broadcast', ?, ?, ?, 1)
        `, [
            convId,
            user.id || 1,
            user.username,
            user.name || user.username,
            user.type || 1,
            message,
            attachment_url,
            attachment_name,
            priority
        ]);

        const messageId = msgRes.insertId;

        // Update conversation summary
        await excuteQuery(`
            UPDATE chat_conversations 
            SET last_message = ?, last_message_time = NOW(), last_message_sender = ?, priority = ?, date_updated = NOW()
            WHERE id = ?
        `, [message, user.name || user.username, priority, convId]);

        const broadcastPayload = {
            id: messageId,
            conversation_id: convId,
            sender_id: user.id || 1,
            sender_username: user.username,
            sender_name: user.name || user.username,
            sender_type: user.type || 1,
            message,
            message_type: 'broadcast',
            attachment_url,
            attachment_name,
            priority,
            is_pinned: 1,
            date_created: new Date().toISOString()
        };

        // Emit real-time broadcasts
        if (global.io) {
            global.io.to("broadcast_channel").emit("chat_broadcast_message", broadcastPayload);
            global.io.to(`conversation_${convId}`).emit("chat_new_message", broadcastPayload);
            notifyEveryone({
                title: `📢 ${title}`,
                message: `${user.name}: ${message}`,
                type: priority === 'urgent' ? 'error' : (priority === 'important' ? 'warning' : 'info'),
                sender: user.name, kind: "announcement", link: "/Chat",
            }, user.id);
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Broadcast announcement posted successfully",
            data: broadcastPayload
        });
    } catch (err) {
        console.error("[GBTConnect] Error in CreateBroadcastMessage:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to post broadcast. Please try again." });
    }
};

/**
 * 7. Get Users Directory for Chat
 */
const GetChatUsers = async (req, reply) => {
    try {
        const users = await excuteQuery(`
            SELECT 
                id, username, name, type, department, team, email, mobile, last_login_date, last_seen_at, status
            FROM user
            WHERE status = 1
            ORDER BY 
                CASE 
                    WHEN type = 1 THEN 1
                    WHEN type = 2 THEN 2
                    WHEN type = 3 THEN 3
                    ELSE 4
                END ASC,
                name ASC
        `);

        // Candidates see only the staff assigned to them; staff see only the candidates assigned to them (management sees all)
        const me = getAuthUser(req);
        let list = users || [];
        // Calling users (type 6, phone-only) are listed for Admins only
        if (Number(me?.type) !== 1) list = list.filter((u) => Number(u.type) !== 6);
        if (isCand(me)) {
            const allowed = new Set(await Portal.contactIdsOf(me.id));
            list = list.filter((u) => allowed.has(Number(u.id))).map(({ email, mobile, last_login_date, ...rest }) => rest);
        } else {
            const mine = await Portal.candidateIdsFor(me);
            if (mine) { const set = new Set(mine); list = list.filter((u) => !isCand(u) || set.has(Number(u.id))); }
        }
        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Users directory loaded",
            data: list.map((u) => ({ ...u, online: isOnline(u.id) }))
        });
    } catch (err) {
        console.error("[GBTConnect] Error in GetChatUsers:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to load users directory. Please try again.", data: [] });
    }
};

/**
 * 8. Upload Chat Attachment
 */
// Chat attachment kinds by extension. Every other file (rar, 7z, apk, exe, code, design files…) is shared too, as a
// plain "file": the file server sends those as a download only, never as a page (see index.js), so a shared
// .html or .svg cannot run on our site.
const ATTACHMENT_TYPES = {
    ".jpg": "image", ".jpeg": "image", ".png": "image", ".gif": "image", ".webp": "image", ".heic": "image",
    ".mp3": "audio", ".m4a": "audio", ".ogg": "audio", ".oga": "audio", ".webm": "audio", ".wav": "audio", ".aac": "audio",
    ".pdf": "file", ".doc": "file", ".docx": "file", ".xls": "file", ".xlsx": "file", ".csv": "file",
    ".ppt": "file", ".pptx": "file", ".txt": "file", ".rtf": "file", ".zip": "file", ".odt": "file", ".ods": "file", ".odp": "file",
    ".mp4": "video", ".mov": "video", ".m4v": "video",
};
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

const formatSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

const UploadChatAttachment = async (req, reply) => {
    try {
        const { base64, filename, sealed } = req.body?.data || req.body || {};
        await E2E.ensure();
        if (!base64 || !filename) {
            return reply.status(200).send({ error: "True", status: 0, message: "base64 and filename are required" });
        }
        const rawExt = path.extname(String(filename)).toLowerCase();
        const ext = /^\.[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : ".bin";   // odd or missing extension: stored as .bin
        const kind = ATTACHMENT_TYPES[ext] || "file";

        const matches = String(base64).match(/^data:[^;,]+;base64,(.+)$/);
        const fileBuffer = Buffer.from(matches ? matches[1] : String(base64), "base64");
        if (!fileBuffer.length) {
            return reply.status(200).send({ error: "True", status: 0, message: "The file is empty" });
        }
        // a file locked on the sender's device (encrypted chats) is a little longer than the file
        if (fileBuffer.length > MAX_ATTACHMENT_BYTES + (sealed ? 64 : 0)) {
            return reply.status(200).send({ error: "True", status: 0, message: "File is larger than 20 MB" });
        }

        const uploadDir = path.join(__dirname, "../../../public/chat_uploads");
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
        // locked files are stored as .enc: the server cannot tell what is inside
        // the real name rides along after "__" (letters, numbers, - and _ only), so a download keeps a readable name
        const base = path.basename(String(filename), rawExt).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
        const safeName = `chat_${Date.now()}_${require("crypto").randomBytes(8).toString("hex")}${!sealed && base ? `__${base}` : ""}${sealed ? ".enc" : ext}`;
        fs.writeFileSync(path.join(uploadDir, safeName), fileBuffer);

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "File uploaded successfully",
            data: {
                url: `/public/chat_uploads/${safeName}`,
                name: path.basename(String(filename)).slice(0, 255),
                size: formatSize(Math.max(1, fileBuffer.length - (sealed ? 28 : 0))),
                kind,
            },
        });
    } catch (err) {
        console.error("[GBTConnect] Error in UploadChatAttachment:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to upload file. Please try again." });
    }
};

/**
 * 9. Update Group Participants (Add / Remove)
 */
const UpdateGroupParticipants = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { conversation_id, add_user_ids = [], remove_user_ids = [] } = req.body?.data || req.body || {};

        if (!conversation_id) {
            return reply.status(200).send({ error: "True", status: 0, message: "conversation_id is required" });
        }

        // Verify conversation is a group
        const conv = await excuteQuery("SELECT * FROM chat_conversations WHERE id = ?", [parseInt(conversation_id)]);
        if (!conv || conv.length === 0 || conv[0].type !== 'group') {
            return reply.status(200).send({ error: "True", status: 0, message: "Target conversation is not a valid group" });
        }

        // Permission check: Type 1 (Admin), Type 2 (HR), Type 3 (Manager) or creator of group
        const isPrivileged = [1, 2, 3].includes(user.type);
        const isGroupAdmin = conv[0].created_by === user.id;

        if (!isPrivileged && !isGroupAdmin) {
            return reply.status(200).send({
                error: "True",
                status: 0,
                message: "Only Admins, HR, Managers, or the group creator can add or remove members."
            });
        }

        // Add users
        if (add_user_ids.length > 0) {
            const usersToAdd = await excuteQuery(`SELECT id, username, name FROM user WHERE id IN (${add_user_ids.map(() => '?').join(',')}) AND type <> 5`, add_user_ids); // candidates are never added to groups
            for (const u of usersToAdd) {
                await excuteQuery(`
                    INSERT IGNORE INTO chat_participants (conversation_id, user_id, username, name, role)
                    VALUES (?, ?, ?, ?, 'member')
                `, [parseInt(conversation_id), u.id, u.username, u.name || u.username]);

                const sysMsg = `${u.name || u.username} was added to the group`;
                const msgRes = await excuteQuery(`
                    INSERT INTO chat_messages (conversation_id, sender_id, sender_username, sender_name, sender_type, message, message_type)
                    VALUES (?, ?, ?, ?, ?, ?, 'system')
                `, [parseInt(conversation_id), user.id || 1, user.username, user.name, user.type || 4, sysMsg]);

                if (global.io) {
                    global.io.to(`conversation_${conversation_id}`).emit("chat_new_message", {
                        id: msgRes.insertId,
                        conversation_id: parseInt(conversation_id),
                        sender_id: user.id || 1,
                        sender_username: user.username,
                        sender_name: user.name,
                        message: sysMsg,
                        message_type: 'system',
                        date_created: new Date().toISOString()
                    });
                    global.io.to(`user_${u.username}`).emit("chat_group_invited", {
                        conversation_id: parseInt(conversation_id),
                        title: conv[0].title,
                        created_by: user.name
                    });
                }
            }
        }

        // Remove users
        if (remove_user_ids.length > 0) {
            const usersToRemove = await excuteQuery(`SELECT id, username, name FROM user WHERE id IN (${remove_user_ids.map(() => '?').join(',')})`, remove_user_ids);
            for (const uid of remove_user_ids) {
                const targetU = usersToRemove.find(u => u.id === parseInt(uid));
                await excuteQuery("DELETE FROM chat_participants WHERE conversation_id = ? AND user_id = ?", [parseInt(conversation_id), parseInt(uid)]);

                const sysMsg = `${targetU?.name || targetU?.username || 'A member'} was removed from the group`;
                const msgRes = await excuteQuery(`
                    INSERT INTO chat_messages (conversation_id, sender_id, sender_username, sender_name, sender_type, message, message_type)
                    VALUES (?, ?, ?, ?, ?, ?, 'system')
                `, [parseInt(conversation_id), user.id || 1, user.username, user.name, user.type || 4, sysMsg]);

                if (global.io) {
                    global.io.to(`conversation_${conversation_id}`).emit("chat_new_message", {
                        id: msgRes.insertId,
                        conversation_id: parseInt(conversation_id),
                        sender_id: user.id || 1,
                        sender_username: user.username,
                        sender_name: user.name,
                        message: sysMsg,
                        message_type: 'system',
                        date_created: new Date().toISOString()
                    });
                }
            }
        }

        if (global.io) {
            global.io.to(`conversation_${conversation_id}`).emit("chat_participants_updated", {
                conversation_id: parseInt(conversation_id)
            });
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Group participants updated successfully"
        });
    } catch (err) {
        console.error("[GBTConnect] Error in UpdateGroupParticipants:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to update participants. Please try again." });
    }
};

/**
 * 10. Delete Chat Message (Soft delete)
 */
const DeleteChatMessage = async (req, reply) => {
    try {
        const user = getAuthUser(req);
        const { message_id } = req.body?.data || req.body || {};

        if (!message_id) {
            return reply.status(200).send({ error: "True", status: 0, message: "message_id is required" });
        }

        const msgRes = await excuteQuery("SELECT * FROM chat_messages WHERE id = ?", [parseInt(message_id)]);
        if (!msgRes || msgRes.length === 0) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });
        }

        const msg = msgRes[0];
        if (msg.sender_id !== user.id && user.type !== 1) {
            return reply.status(200).send({ error: "True", status: 0, message: "Unauthorized to delete this message" });
        }
        if (Number(msg.is_permanent)) {
            return reply.status(200).send({ error: "True", status: 0, message: "This message is kept permanently and can't be deleted." });
        }

        await excuteQuery("UPDATE chat_messages SET is_deleted = 1 WHERE id = ?", [parseInt(message_id)]);
        await excuteQuery("DELETE FROM chat_reactions WHERE message_id = ?", [parseInt(message_id)]).catch(() => { });

        // If it was the newest message, the chat list preview falls back to the newest one still visible
        const preview = {};
        const newer = await excuteQuery(
            "SELECT id FROM chat_messages WHERE conversation_id = ? AND id > ? AND is_deleted = 0 LIMIT 1",
            [msg.conversation_id, msg.id]
        ).catch(() => [{}]);
        if (!newer.length) {
            const prev = await excuteQuery(
                "SELECT message, message_type, attachment_url, attachment_name, sender_name, date_created FROM chat_messages WHERE conversation_id = ? AND is_deleted = 0 ORDER BY id DESC LIMIT 1",
                [msg.conversation_id]
            ).catch(() => []);
            const p = prev[0];
            preview.last_message = p ? previewFor(p.message_type, p.message, p.attachment_name, /\.gif(\?|$)/i.test(String(p.attachment_url || ""))) : "";
            preview.last_message_sender = p ? p.sender_name : null;
            preview.last_message_time = p ? p.date_created : null;
            await excuteQuery(
                "UPDATE chat_conversations SET last_message = ?, last_message_sender = ?, last_message_time = IFNULL(?, last_message_time) WHERE id = ?",
                [preview.last_message, preview.last_message_sender, preview.last_message_time, msg.conversation_id]
            ).catch(() => { });
        }

        if (global.io) {
            global.io.to(`conversation_${msg.conversation_id}`).emit("chat_message_deleted", {
                message_id: parseInt(message_id),
                conversation_id: msg.conversation_id,
                ...preview,
            });
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Message deleted successfully",
            data: preview,
        });
    } catch (err) {
        console.error("[GBTConnect] Error in DeleteChatMessage:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to delete message. Please try again." });
    }
};


/**
 * Load a message the caller is allowed to see (member of its conversation, or broadcast).
 */
const getAccessibleMessage = async (user, messageId) => {
    if (!messageId || !user.id) return null;
    const rows = await excuteQuery(
        `SELECT m.*, c.type AS conversation_type FROM chat_messages m
         JOIN chat_conversations c ON c.id = m.conversation_id
         WHERE m.id = ? LIMIT 1`,
        [parseInt(messageId)]
    );
    const msg = rows?.[0];
    if (!msg || msg.is_deleted) return null;
    if (!(await canAccessConversation(user, msg.conversation_id))) return null;
    const days = (await isSelfChat(msg.conversation_id)) ? null : await History.daysFor(user);
    if (days && !Number(msg.is_permanent) && new Date(msg.date_created).getTime() < Date.now() - days * 86400000) return null; // older than this person may see
    return msg;
};

/** Admin only: the original content of a deleted message (it is kept in the database). */
const GetDeletedChatMessage = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        if (user.type !== 1) return reply.status(403).send({ error: "True", status: 0, message: "Only Admins can view deleted messages" });
        const { message_id } = req.body?.data || req.body || {};
        const rows = await excuteQuery(
            "SELECT id, conversation_id, sender_name, message, message_type, attachment_url, attachment_name, attachment_size, date_created FROM chat_messages WHERE id = ? AND is_deleted = 1 LIMIT 1",
            [parseInt(message_id)]
        );
        const m = rows?.[0];
        if (!m || !(await canAccessConversation(user, m.conversation_id))) return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });
        return reply.status(200).send({ error: "False", status: 1, data: m });
    } catch (err) {
        console.error("[GBTConnect] GetDeletedChatMessage:", err.message);
        return reply.status(200).send({ error: "True", status: 0, message: "Could not load the message" });
    }
};

const MAX_MESSAGE_LENGTH = 10000;

/**
 * Edit a message — only its sender, text messages only.
 */
const EditChatMessage = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { message_id, message } = req.body?.data || req.body || {};
        const text = String(message ?? "").trim();

        if (!message_id || !text) {
            return reply.status(200).send({ error: "True", status: 0, message: "message_id and message are required" });
        }
        if (text.length > (E2E.isSealed(text) ? MAX_SEALED_LENGTH : MAX_MESSAGE_LENGTH)) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message is too long" });
        }

        const msg = await getAccessibleMessage(user, message_id);
        if (!msg) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });
        }
        // an encrypted message stays encrypted, a plain one stays plain
        if (E2E.isSealed(msg.message) !== E2E.isSealed(text)) {
            return reply.status(200).send({ error: "True", status: 0, message: E2E.isSealed(msg.message) ? "This chat is encrypted. Update the app to edit messages here." : "Invalid message payload" });
        }
        // Senders edit their own messages; an Admin may edit any message (shown as "edited by <Admin>")
        const byAdmin = msg.sender_id !== user.id;
        if (byAdmin && user.type !== 1) {
            return reply.status(403).send({ error: "True", status: 0, message: "You can only edit your own messages" });
        }
        if (msg.message_type && !["text", "broadcast"].includes(msg.message_type)) {
            return reply.status(200).send({ error: "True", status: 0, message: "Only text messages can be edited" });
        }
        if (msg.attachment_url && !msg.message) {
            return reply.status(200).send({ error: "True", status: 0, message: "Attachments cannot be edited" });
        }

        const editedBy = byAdmin ? user.name : null;
        await excuteQuery(
            "UPDATE chat_messages SET message = ?, is_edited = 1, date_edited = NOW(), edited_by_name = ? WHERE id = ?",
            [text, editedBy, msg.id]
        );

        if (global.io) {
            global.io.to(`conversation_${msg.conversation_id}`).emit("chat_message_edited", {
                message_id: msg.id,
                conversation_id: msg.conversation_id,
                message: text,
                edited_by_name: editedBy,
            });
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Message updated",
            data: { id: msg.id, message: text, is_edited: 1, edited_by_name: editedBy }
        });
    } catch (err) {
        console.error("[GBTConnect] Error in EditChatMessage:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to edit message. Please try again." });
    }
};

/**
 * Pin / unpin a message for everyone in the conversation.
 * Any member can pin; in the broadcast channel only Admins can.
 */
/** "Keep permanently": anyone in the chat can mark a message; only Admin can take the mark off. */
const SetChatPermanent = async (req, reply) => {
    try {
        await ensureChatTables();
        await History.ensure();
        const user = getAuthUser(req);
        const { message_id, on } = req.body?.data || req.body || {};
        const msg = await getAccessibleMessage(user, message_id);
        if (!msg) return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });
        const keep = on === undefined || on === null ? !Number(msg.is_permanent) : Boolean(on);
        if (!keep && Number(user.type) !== 1) {
            return reply.status(200).send({ error: "True", status: 0, message: "Only Admin can remove a permanent message's mark." });
        }
        await excuteQuery("UPDATE chat_messages SET is_permanent = ? WHERE id = ?", [keep ? 1 : 0, msg.id]);
        if (global.io) {
            global.io.to(`conversation_${msg.conversation_id}`).emit("chat_message_permanent", { message_id: msg.id, conversation_id: msg.conversation_id, is_permanent: keep });
        }
        return reply.status(200).send({ error: "False", status: 1, message: keep ? "Message kept permanently" : "Permanent mark removed", data: { id: msg.id, is_permanent: keep ? 1 : 0 } });
    } catch (err) {
        console.error("[GBTConnect] Error in SetChatPermanent:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Could not change the message. Please try again." });
    }
};

const PinChatMessage = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { message_id, is_pinned } = req.body?.data || req.body || {};

        const msg = await getAccessibleMessage(user, message_id);
        if (!msg) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });
        }
        if (msg.conversation_type === "broadcast" && user.type !== 1) {
            return reply.status(403).send({ error: "True", status: 0, message: "Only Admins can pin in the broadcast channel" });
        }

        const pinned = is_pinned === undefined || is_pinned === null ? !msg.is_pinned : Boolean(is_pinned);
        await excuteQuery("UPDATE chat_messages SET is_pinned = ? WHERE id = ?", [pinned ? 1 : 0, msg.id]);

        if (global.io) {
            global.io.to(`conversation_${msg.conversation_id}`).emit("chat_message_pinned", {
                message_id: msg.id,
                conversation_id: msg.conversation_id,
                is_pinned: pinned
            });
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: pinned ? "Message pinned" : "Message unpinned",
            data: { id: msg.id, is_pinned: pinned ? 1 : 0 }
        });
    } catch (err) {
        console.error("[GBTConnect] Error in PinChatMessage:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to pin message. Please try again." });
    }
};

/**
 * Star / unstar a message — personal to the caller.
 */
const StarChatMessage = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { message_id, is_starred } = req.body?.data || req.body || {};

        const msg = await getAccessibleMessage(user, message_id);
        if (!msg) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });
        }

        let starred;
        if (is_starred === undefined || is_starred === null) {
            const existing = await excuteQuery("SELECT id FROM chat_starred WHERE user_id = ? AND message_id = ? LIMIT 1", [user.id, msg.id]);
            starred = !(existing && existing.length);
        } else {
            starred = Boolean(is_starred);
        }

        if (starred) {
            await excuteQuery("INSERT IGNORE INTO chat_starred (user_id, message_id) VALUES (?, ?)", [user.id, msg.id]);
        } else {
            await excuteQuery("DELETE FROM chat_starred WHERE user_id = ? AND message_id = ?", [user.id, msg.id]);
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: starred ? "Message starred" : "Message unstarred",
            data: { id: msg.id, is_starred: starred ? 1 : 0 }
        });
    } catch (err) {
        console.error("[GBTConnect] Error in StarChatMessage:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to star message. Please try again." });
    }
};

/**
 * Star / unstar a whole chat — personal to the caller; starred chats show at the top of the sidebar.
 * { conversation_id, is_starred? } (no is_starred: toggle)
 */
const StarChatConversation = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { conversation_id, is_starred } = req.body?.data || req.body || {};
        const convId = parseInt(conversation_id, 10);
        const [p] = await excuteQuery("SELECT is_starred FROM chat_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1", [convId || 0, user.id]);
        if (!p) return reply.status(200).send({ error: "True", status: 0, message: "Chat not found" });
        const starred = is_starred === undefined || is_starred === null ? Number(p.is_starred) !== 1 : Boolean(is_starred);
        await excuteQuery("UPDATE chat_participants SET is_starred = ? WHERE conversation_id = ? AND user_id = ?", [starred ? 1 : 0, convId, user.id]);
        // your other open windows / devices move it too
        if (global.io) global.io.to(`user_id_${user.id}`).emit("chat_starred_changed", { conversation_id: convId, is_starred: starred ? 1 : 0 });
        return reply.status(200).send({ error: "False", status: 1, message: starred ? "Chat starred" : "Chat unstarred", data: { conversation_id: convId, is_starred: starred ? 1 : 0 } });
    } catch (err) {
        console.error("[GBTConnect] Error in StarChatConversation:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to star the chat. Please try again." });
    }
};

/** Online presence is tracked by the Socket.io server in index.js (global.chatPresence). */
const isOnline = (userId) => {
    const k = require("../../../Database/tenant").key(Number(userId));
    return !!global.chatPresence?.online?.get(k) && !global.chatPresence?.away?.has(k);
};

/**
 * Mark a conversation read up to a message (called while the chat is open and new messages arrive).
 */
const MarkChatRead = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { conversation_id, message_id } = req.body?.data || req.body || {};
        const convId = parseInt(conversation_id);
        if (!convId || !(await canAccessConversation(user, convId))) {
            return reply.status(403).send({ error: "True", status: 0, message: "You are not a member of this conversation" });
        }
        let upTo = parseInt(message_id);
        if (!upTo) {
            const last = await excuteQuery("SELECT MAX(id) AS id FROM chat_messages WHERE conversation_id = ?", [convId]);
            upTo = last?.[0]?.id;
        } else {
            const ok = await excuteQuery("SELECT id FROM chat_messages WHERE id = ? AND conversation_id = ? LIMIT 1", [upTo, convId]);
            if (!ok?.length) return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });
        }
        if (upTo) await markRead(user, convId, upTo);
        return reply.status(200).send({ error: "False", status: 1, message: "Marked as read", data: { last_read_message_id: upTo || 0 } });
    } catch (err) {
        console.error("[GBTConnect] Error in MarkChatRead:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to mark as read." });
    }
};

/**
 * React to a message. One reaction per person; the same emoji again removes it.
 */
const ReactChatMessage = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { message_id, emoji } = req.body?.data || req.body || {};
        const e = String(emoji || "").trim();
        if (!e || e.length > 16 || /[<>"'`]/.test(e)) {
            return reply.status(200).send({ error: "True", status: 0, message: "Choose an emoji" });
        }
        const msg = await getAccessibleMessage(user, message_id);
        if (!msg) return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });

        const existing = await excuteQuery("SELECT emoji FROM chat_reactions WHERE message_id = ? AND user_id = ? LIMIT 1", [msg.id, user.id]);
        if (existing?.length && existing[0].emoji === e) {
            await excuteQuery("DELETE FROM chat_reactions WHERE message_id = ? AND user_id = ?", [msg.id, user.id]);
        } else {
            await excuteQuery(`
                INSERT INTO chat_reactions (message_id, user_id, user_name, emoji) VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE emoji = VALUES(emoji), user_name = VALUES(user_name), date_created = NOW()
            `, [msg.id, user.id, user.name || user.username, e]);
        }
        const rows = await excuteQuery("SELECT user_id, user_name, emoji FROM chat_reactions WHERE message_id = ? ORDER BY id ASC", [msg.id]);
        const reactions = reactionSummary(rows || []);
        if (global.io) {
            global.io.to(`conversation_${msg.conversation_id}`).emit("chat_message_reaction", {
                message_id: msg.id, conversation_id: msg.conversation_id, reactions,
            });
        }
        return reply.status(200).send({ error: "False", status: 1, message: "Reaction saved", data: { message_id: msg.id, reactions } });
    } catch (err) {
        console.error("[GBTConnect] Error in ReactChatMessage:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to react. Please try again." });
    }
};

/**
 * Online status / last seen for a list of users.
 */
const GetChatPresence = async (req, reply) => {
    try {
        await ensureChatTables();
        const { user_ids } = req.body?.data || req.body || {};
        const ids = (Array.isArray(user_ids) ? user_ids : []).map((x) => parseInt(x)).filter(Boolean).slice(0, 500);
        if (!ids.length) return reply.status(200).send({ error: "False", status: 1, data: [] });
        const rows = await excuteQuery(`SELECT id, last_seen_at FROM user WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
        return reply.status(200).send({
            error: "False",
            status: 1,
            data: rows.map((r) => ({ user_id: r.id, online: isOnline(r.id), last_seen_at: r.last_seen_at })),
        });
    } catch (err) {
        console.error("[GBTConnect] Error in GetChatPresence:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to load presence.", data: [] });
    }
};

/** Activity feed for the signed-in user: @mentions, replies to their messages, reactions to them, missed calls (last 30 days). */
const GetChatActivity = async (req, reply) => {
    try {
        await ensureChatTables();
        await E2E.ensure();
        const user = getAuthUser(req);
        if (!user.id) return reply.status(200).send({ error: "True", status: 0, message: "Please sign in again.", data: [] });
        const convRows = await excuteQuery(
            `SELECT c.id, c.type, c.title, p.last_read_message_id FROM chat_conversations c
             LEFT JOIN chat_participants p ON p.conversation_id = c.id AND p.user_id = ?
             WHERE ${isCand(user) ? "p.user_id IS NOT NULL AND c.type = 'direct'" : "p.user_id IS NOT NULL OR c.type = 'broadcast'"}`, [user.id]);
        if (!convRows.length) return reply.status(200).send({ error: "False", status: 1, data: [] });
        const convIds = convRows.map((c) => c.id);
        const lastRead = new Map(convRows.map((c) => [c.id, Number(c.last_read_message_id || 0)]));
        const inConv = `m.conversation_id IN (${convIds.map(() => "?").join(",")})`;
        const recent = "m.date_created >= DATE_SUB(NOW(), INTERVAL 30 DAY) AND m.is_deleted = 0";
        const esc = (t) => String(t || "").replace(/[\\%_]/g, (c) => "\\" + c);
        const handles = [...new Set([user.username, user.name].filter(Boolean))];
        const cols = "m.id, m.conversation_id, m.sender_id, m.sender_name, m.message, m.message_type, m.attachment_name, m.date_created";

        const mentions = handles.length ? await excuteQuery(
            `SELECT ${cols} FROM chat_messages m WHERE ${inConv} AND ${recent} AND m.sender_id <> ? AND m.message_type IN ('text','broadcast')
             AND (m.mention_ids LIKE ? OR ${handles.map(() => "m.message LIKE ?").join(" OR ")}) ORDER BY m.id DESC LIMIT 40`,
            [...convIds, user.id, `%,${user.id},%`, ...handles.map((h) => `%@${esc(h)}%`)]) : [];
        const replies = await excuteQuery(
            `SELECT ${cols} FROM chat_messages m JOIN chat_messages o ON o.id = m.reply_to_id
             WHERE ${inConv} AND ${recent} AND o.sender_id = ? AND m.sender_id <> ? ORDER BY m.id DESC LIMIT 40`,
            [...convIds, user.id, user.id]);
        const reactions = await excuteQuery(
            `SELECT ${cols}, r.emoji, r.user_name AS reactor_name, r.user_id AS reactor_id, r.date_created AS reacted_at
             FROM chat_reactions r JOIN chat_messages m ON m.id = r.message_id
             WHERE ${inConv} AND m.is_deleted = 0 AND m.sender_id = ? AND r.user_id <> ? AND r.date_created >= DATE_SUB(NOW(), INTERVAL 30 DAY)
             ORDER BY r.date_created DESC LIMIT 40`,
            [...convIds, user.id, user.id]);
        const calls = await excuteQuery(
            `SELECT ${cols} FROM chat_messages m WHERE ${inConv} AND ${recent} AND m.message_type = 'call' AND m.sender_id <> ?
             ORDER BY m.id DESC LIMIT 40`, [...convIds, user.id]);

        const convTitleOf = (id) => convRows.find((c) => c.id === id)?.title || null;
        const item = (kind, m, extra = {}) => ({
            kind, message_id: m.id, conversation_id: m.conversation_id, conversation_title: convTitleOf(m.conversation_id),
            sender_id: m.sender_id, sender_name: m.sender_name, message_type: m.message_type, attachment_name: m.attachment_name,
            text: m.message_type === "call" ? "" : (E2E.isSealed(m.message) ? m.message : String(m.message || "").slice(0, 300)),
            date: m.date_created, unread: m.id > (lastRead.get(m.conversation_id) || 0), ...extra,
        });
        const seen = new Set();
        const out = [];
        mentions.forEach((m) => { seen.add(m.id); out.push(item("mention", m)); });
        replies.forEach((m) => { if (!seen.has(m.id)) { seen.add(m.id); out.push(item("reply", m)); } });
        reactions.forEach((m) => out.push(item("reaction", m, { emoji: m.emoji, actor_name: m.reactor_name, date: m.reacted_at, unread: false })));
        calls.forEach((m) => {
            let info = {};
            try { info = JSON.parse(m.message || "{}"); } catch (e) { /* ignore */ }
            if (info.status === "missed") out.push(item("missed_call", m, { call_kind: info.kind === "video" ? "video" : "voice" }));
        });
        out.sort((a, b) => new Date(b.date) - new Date(a.date));
        return reply.status(200).send({ error: "False", status: 1, data: out.slice(0, 80) });
    } catch (err) {
        console.error("[GBTConnect] Error in GetChatActivity:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to load activity.", data: [] });
    }
};

/** Post a message from code (call summaries). type: "call" | "system" | "text". */
const postMessage = async ({ convId, user, text, type = "text" }) => {
    const conv = (await excuteQuery("SELECT * FROM chat_conversations WHERE id = ?", [convId]))?.[0];
    if (!conv) return null;
    const res = await excuteQuery(
        `INSERT INTO chat_messages (conversation_id, sender_id, sender_username, sender_name, sender_type, message, message_type, priority)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'normal')`,
        [convId, user.id, user.username, user.name || user.username, user.type || 4, text, type]
    );
    const preview = previewFor(type, text);
    await excuteQuery("UPDATE chat_conversations SET last_message = ?, last_message_time = NOW(), last_message_sender = ?, date_updated = NOW() WHERE id = ?",
        [preview, user.name || user.username, convId]);
    const msg = {
        id: res.insertId, conversation_id: convId, sender_id: user.id, sender_username: user.username, sender_name: user.name || user.username,
        sender_type: user.type || 4, message: text, message_type: type, attachment_url: null, attachment_name: null, attachment_size: null,
        priority: "normal", reply_to_id: null, reactions: [], is_deleted: 0, is_edited: 0, is_pinned: 0, date_created: new Date().toISOString(),
    };
    if (global.io) {
        global.io.to(`conversation_${convId}`).emit("chat_new_message", msg);
        await notifyConversationUpdate(conv, { conversation_id: convId, message_id: msg.id, sender_id: user.id, sender_name: msg.sender_name, last_message: preview, last_message_time: msg.date_created, message_type: type });
    }
    return msg;
};

/**
 * Post a picture from code (Capture → Watch websites), shown as from "Capture". No sender account: sender_id 0.
 * pic: { url, name, size } of a file already saved under /public/chat_uploads.
 */
const postPicture = async ({ convId, text, pic, preview }) => {
    const conv = (await excuteQuery("SELECT * FROM chat_conversations WHERE id = ?", [convId]))?.[0];
    if (!conv) return null;
    const res = await excuteQuery(
        `INSERT INTO chat_messages (conversation_id, sender_id, sender_username, sender_name, sender_type, message, message_type, attachment_url, attachment_name, attachment_size, priority)
         VALUES (?, 0, 'capture', 'Capture', 1, ?, 'image', ?, ?, ?, 'important')`,
        [convId, text, pic.url, String(pic.name || "screen.jpg").slice(0, 255), String(pic.size || "").slice(0, 50)]
    );
    const last = String(preview || previewFor("image", text, pic.name)).slice(0, 250);
    await excuteQuery("UPDATE chat_conversations SET last_message = ?, last_message_time = NOW(), last_message_sender = 'Capture', date_updated = NOW() WHERE id = ?", [last, convId]);
    const msg = {
        id: res.insertId, conversation_id: convId, sender_id: 0, sender_username: "capture", sender_name: "Capture",
        sender_type: 1, message: text, message_type: "image", attachment_url: pic.url, attachment_name: pic.name, attachment_size: pic.size || null,
        priority: "important", reply_to_id: null, reactions: [], is_deleted: 0, is_edited: 0, is_pinned: 0, date_created: new Date().toISOString(),
    };
    if (global.io) {
        global.io.to(`conversation_${convId}`).emit("chat_new_message", msg);
        await notifyConversationUpdate(conv, { conversation_id: convId, message_id: msg.id, sender_id: 0, sender_name: "Capture", last_message: last, last_message_time: msg.date_created, message_type: "image" });
    }
    return msg;
};

module.exports = {
    postMessage,
    postPicture,
    parseLocation,
    canAccessConversation,
    MarkChatRead,
    ReactChatMessage,
    GetChatPresence,
    GetChatActivity,
    GetChatConversations,
    GetChatMessages,
    SendChatMessage,
    CreateDirectChat,
    CreateGroupChat,
    CreateBroadcastMessage,
    GetChatUsers,
    UploadChatAttachment,
    UpdateGroupParticipants,
    DeleteChatMessage,
    EditChatMessage,
    GetDeletedChatMessage,
    PinChatMessage,
    SetChatPermanent,
    StarChatMessage,
    StarChatConversation,
    ensureChatTables
};
