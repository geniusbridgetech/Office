const fs = require("fs");
const path = require("path");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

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
    return rows[0].type === 'broadcast' || rows[0].user_id != null;
};

// Ensure chat tables and seed default channels
let isInitialized = false;
const ensureChatTablesRaw = async () => {
    if (isInitialized) return;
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

        isInitialized = true;
    } catch (err) {
        console.error("[GBTConnect] Error initializing chat tables:", err);
    }
};
const ensureChatTables = once(ensureChatTablesRaw); // runs once per server start, not on every request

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

        // Auto-enroll user into broadcast and general group if not already participant
        const defaultConvs = await excuteQuery("SELECT id, type, title FROM chat_conversations WHERE type IN ('broadcast', 'group') LIMIT 5");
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
                (
                    SELECT COUNT(*) 
                    FROM chat_messages m 
                    WHERE m.conversation_id = c.id 
                      AND m.id > IFNULL(cp.last_read_message_id, 0)
                      AND m.sender_id != ?
                      AND m.is_deleted = 0
                ) AS unread_count,
                (
                    SELECT COUNT(*) 
                    FROM chat_participants p 
                    WHERE p.conversation_id = c.id
                ) AS participant_count
            FROM chat_conversations c
            LEFT JOIN chat_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
            WHERE c.type = 'broadcast' OR cp.user_id = ?
            ORDER BY c.is_pinned DESC, IFNULL(c.last_message_time, c.date_created) DESC
        `;

        const conversations = await excuteQuery(query, [user.id, user.id, user.id]);

        // For direct chats, fetch other participant details
        for (let conv of conversations) {
            if (conv.type === 'direct') {
                const otherParticipant = await excuteQuery(`
                    SELECT u.id, u.username, u.name, u.type, u.department, u.email, u.mobile, u.last_login_date, u.status, u.date_created
                    FROM chat_participants cp
                    JOIN user u ON u.id = cp.user_id
                    WHERE cp.conversation_id = ? AND cp.user_id != ?
                    LIMIT 1
                `, [conv.id, user.id]);

                if (otherParticipant && otherParticipant.length > 0) {
                    const op = otherParticipant[0];
                    conv.other_user = op;
                    conv.display_title = op.name || op.username;
                    conv.display_department = op.department || "Office Staff";
                    conv.display_user_type = op.type;
                } else {
                    conv.display_title = conv.title || "Direct Chat";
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

/**
 * 2. Get Messages for a specific Conversation
 */
const GetChatMessages = async (req, reply) => {
    try {
        await ensureChatTables();
        const user = getAuthUser(req);
        const { conversation_id, limit = 100, offset = 0 } = req.body?.data || req.body || {};

        if (!conversation_id) {
            return reply.status(200).send({ error: "True", status: 0, message: "conversation_id is required", data: [] });
        }

        if (!(await canAccessConversation(user, conversation_id))) {
            return reply.status(403).send({ error: "True", status: 0, message: "You are not a member of this conversation", data: [] });
        }

        // Fetch messages
        const messages = await excuteQuery(`
            SELECT 
                m.id,
                m.conversation_id,
                m.sender_id,
                m.sender_username,
                m.sender_name,
                m.sender_type,
                m.message,
                m.message_type,
                m.attachment_url,
                m.attachment_name,
                m.attachment_size,
                m.priority,
                m.reactions,
                m.is_pinned,
                m.is_deleted,
                m.is_edited,
                m.date_edited,
                m.date_created,
                IF(st.id IS NULL, 0, 1) AS is_starred,
                u.department AS sender_department
            FROM chat_messages m
            LEFT JOIN user u ON u.id = m.sender_id
            LEFT JOIN chat_starred st ON st.message_id = m.id AND st.user_id = ?
            WHERE m.conversation_id = ? AND m.is_deleted = 0
            ORDER BY m.id ASC
            LIMIT ? OFFSET ?
        `, [user.id, parseInt(conversation_id), parseInt(limit), parseInt(offset)]);

        // Update participant's last_read_message_id
        if (user.id && messages.length > 0) {
            const lastMsgId = messages[messages.length - 1].id;
            await excuteQuery(`
                INSERT INTO chat_participants (conversation_id, user_id, username, name, last_read_message_id, last_read_at)
                VALUES (?, ?, ?, ?, ?, NOW())
                ON DUPLICATE KEY UPDATE last_read_message_id = GREATEST(last_read_message_id, ?), last_read_at = NOW()
            `, [parseInt(conversation_id), user.id, user.username, user.name, lastMsgId, lastMsgId]).catch(() => { });
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Messages loaded successfully",
            data: messages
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
            priority = 'normal'
        } = req.body?.data || req.body || {};

        if (!conversation_id || (!message && !attachment_url)) {
            return reply.status(200).send({ error: "True", status: 0, message: "Invalid message payload" });
        }

        if (!user.id) {
            return reply.status(200).send({ error: "True", status: 0, message: "Authentication required" });
        }

        // Verify conversation exists
        const convRes = await excuteQuery("SELECT * FROM chat_conversations WHERE id = ?", [parseInt(conversation_id)]);
        if (!convRes || convRes.length === 0) {
            return reply.status(200).send({ error: "True", status: 0, message: "Conversation not found" });
        }
        const conversation = convRes[0];

        if (!(await canAccessConversation(user, conversation_id))) {
            return reply.status(403).send({ error: "True", status: 0, message: "You are not a member of this conversation" });
        }

        // Role check for broadcast: Only Type 1 (Super Admin) can post in broadcast
        if (conversation.type === 'broadcast' || message_type === 'broadcast') {
            const allowedTypes = [1];
            if (!allowedTypes.includes(parseInt(user.type, 10))) {
                return reply.status(200).send({
                    error: "True",
                    status: 0,
                    message: "Only Super Admins (Type 1) are allowed to post in the Broadcast channel."
                });
            }
        }

        // Insert message
        const insertRes = await excuteQuery(`
            INSERT INTO chat_messages (
                conversation_id, sender_id, sender_username, sender_name, sender_type,
                message, message_type, attachment_url, attachment_name, attachment_size, priority
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            parseInt(conversation_id),
            user.id,
            user.username,
            user.name || user.username,
            user.type || 4,
            message || (attachment_name ? `Sent attachment: ${attachment_name}` : "Sent a file"),
            message_type,
            attachment_url,
            attachment_name,
            attachment_size,
            priority
        ]);

        const messageId = insertRes.insertId;

        // Update conversation last message timestamp & summary
        const previewText = message_type === 'image' ? '📷 Image' : (message_type === 'file' ? `📎 ${attachment_name || 'File'}` : message);
        await excuteQuery(`
            UPDATE chat_conversations 
            SET last_message = ?, last_message_time = NOW(), last_message_sender = ?, date_updated = NOW()
            WHERE id = ?
        `, [previewText, user.name || user.username, parseInt(conversation_id)]);

        // Update sender's read marker
        await excuteQuery(`
            UPDATE chat_participants 
            SET last_read_message_id = ?, last_read_at = NOW()
            WHERE conversation_id = ? AND user_id = ?
        `, [messageId, parseInt(conversation_id), user.id]).catch(() => { });

        // Build full message payload for real-time broadcast
        const newMessage = {
            id: messageId,
            conversation_id: parseInt(conversation_id),
            sender_id: user.id,
            sender_username: user.username,
            sender_name: user.name || user.username,
            sender_type: user.type || 4,
            message: message || previewText,
            message_type,
            attachment_url,
            attachment_name,
            attachment_size,
            priority,
            date_created: new Date().toISOString()
        };

        // Real-time Socket.io dispatch
        if (global.io) {
            // Emit to conversation room
            global.io.to(`conversation_${conversation_id}`).emit("chat_new_message", newMessage);

            if (conversation.type === 'broadcast') {
                global.io.to("broadcast_channel").emit("chat_broadcast_message", newMessage);
                global.io.to("broadcast_channel").emit("office_notification", {
                    title: `📢 Broadcast: ${conversation.title || 'Announcement'}`,
                    message: `${user.name}: ${message || 'New broadcast message posted'}`,
                    type: priority === 'urgent' ? 'error' : (priority === 'important' ? 'warning' : 'info'),
                    sender: user.name
                });
            } else {
                // Notify all participants
                const participants = await excuteQuery("SELECT user_id, username FROM chat_participants WHERE conversation_id = ?", [parseInt(conversation_id)]);
                for (const p of participants) {
                    if (p.user_id !== user.id) {
                        global.io.to(`user_${p.username}`).emit("chat_new_message_notification", {
                            conversation_id: parseInt(conversation_id),
                            conversation_title: conversation.title || user.name,
                            sender_name: user.name,
                            message: previewText
                        });
                    }
                }
            }
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Message sent successfully",
            data: newMessage
        });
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

        if (targetUser.id === user.id) {
            return reply.status(200).send({ error: "True", status: 0, message: "Cannot initiate direct chat with yourself" });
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
            const users = await excuteQuery(`SELECT id, username, name, type, department FROM user WHERE id IN (${uniqueIds.map(() => '?').join(',')})`, uniqueIds);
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
            global.io.to("broadcast_channel").emit("office_notification", {
                title: `📢 ${title}`,
                message: `${user.name}: ${message}`,
                type: priority === 'urgent' ? 'error' : (priority === 'important' ? 'warning' : 'info'),
                sender: user.name
            });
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
                id, username, name, type, department, email, mobile, last_login_date, status
            FROM user
            WHERE (status != 2 OR status IS NULL)
            ORDER BY 
                CASE 
                    WHEN type = 1 THEN 1
                    WHEN type = 2 THEN 2
                    WHEN type = 3 THEN 3
                    ELSE 4
                END ASC,
                name ASC
        `);

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Users directory loaded",
            data: users || []
        });
    } catch (err) {
        console.error("[GBTConnect] Error in GetChatUsers:", err);
        return reply.status(200).send({ error: "True", status: 0, message: "Failed to load users directory. Please try again.", data: [] });
    }
};

/**
 * 8. Upload Chat Attachment
 */
const UploadChatAttachment = async (req, reply) => {
    try {
        const { base64, filename, fileType } = req.body?.data || req.body || {};

        if (!base64 || !filename) {
            return reply.status(200).send({ error: "True", status: 0, message: "base64 and filename are required" });
        }

        const uploadDir = path.join(__dirname, "../../../public/chat_uploads");
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }

        // Clean base64 header if present
        const matches = base64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        const fileBuffer = matches ? Buffer.from(matches[2], 'base64') : Buffer.from(base64, 'base64');

        const ext = path.extname(filename) || (fileType?.includes('png') ? '.png' : (fileType?.includes('pdf') ? '.pdf' : '.jpg'));
        const safeName = `chat_${Date.now()}_${Math.random().toString(36).substring(2, 9)}${ext}`;
        const filePath = path.join(uploadDir, safeName);

        fs.writeFileSync(filePath, fileBuffer);

        const fileUrl = `/public/chat_uploads/${safeName}`;

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "File uploaded successfully",
            data: {
                url: fileUrl,
                name: filename,
                size: (fileBuffer.length / 1024).toFixed(1) + " KB",
                type: fileType || 'file'
            }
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
            const usersToAdd = await excuteQuery(`SELECT id, username, name FROM user WHERE id IN (${add_user_ids.map(() => '?').join(',')})`, add_user_ids);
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

        await excuteQuery("UPDATE chat_messages SET is_deleted = 1 WHERE id = ?", [parseInt(message_id)]);

        if (global.io) {
            global.io.to(`conversation_${msg.conversation_id}`).emit("chat_message_deleted", {
                message_id: parseInt(message_id),
                conversation_id: msg.conversation_id
            });
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Message deleted successfully"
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
    return msg;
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
        if (text.length > MAX_MESSAGE_LENGTH) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message is too long" });
        }

        const msg = await getAccessibleMessage(user, message_id);
        if (!msg) {
            return reply.status(200).send({ error: "True", status: 0, message: "Message not found" });
        }
        if (msg.sender_id !== user.id) {
            return reply.status(403).send({ error: "True", status: 0, message: "You can only edit your own messages" });
        }
        if (msg.attachment_url && !msg.message) {
            return reply.status(200).send({ error: "True", status: 0, message: "Attachments cannot be edited" });
        }

        await excuteQuery(
            "UPDATE chat_messages SET message = ?, is_edited = 1, date_edited = NOW() WHERE id = ?",
            [text, msg.id]
        );

        if (global.io) {
            global.io.to(`conversation_${msg.conversation_id}`).emit("chat_message_edited", {
                message_id: msg.id,
                conversation_id: msg.conversation_id,
                message: text
            });
        }

        return reply.status(200).send({
            error: "False",
            status: 1,
            message: "Message updated",
            data: { id: msg.id, message: text, is_edited: 1 }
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

module.exports = {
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
    PinChatMessage,
    StarChatMessage,
    ensureChatTables
};
