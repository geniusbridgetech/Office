/**
 * GBTConnect calls and meetings.
 * Voice / video calls from a chat (1:1 or group) and Meet-style meetings with a link.
 * Media goes browser-to-browser (WebRTC, one connection per pair of people); this server only
 * rings people, relays the connection set-up messages and keeps everyone's mic / camera / screen state.
 * Works well up to about 8 people in one call.
 */
const crypto = require("crypto");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const Chat = require("./Chat");

const RING_SECONDS = 45;
const MAX_PARTICIPANTS = 12;

const ensureCallTables = once(async () => {
    await Chat.ensureChatTables();
    await excuteQuery(`CREATE TABLE IF NOT EXISTS chat_meetings (
        id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(20) NOT NULL UNIQUE, title VARCHAR(255) NULL, host_id INT NOT NULL,
        host_name VARCHAR(255) NULL, scheduled_for DATETIME NULL, date_created DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX idx_cm_host (host_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS chat_calls (
        id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(10) NOT NULL, conversation_id INT NULL, meeting_code VARCHAR(20) NULL,
        started_by INT NOT NULL, started_by_name VARCHAR(255) NULL, status VARCHAR(20) DEFAULT 'RINGING', participants TEXT NULL,
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP, answered_at DATETIME NULL, ended_at DATETIME NULL,
        INDEX idx_cc_conv (conversation_id), INDEX idx_cc_meet (meeting_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

/** STUN (free, Google) plus your own TURN server if set in .env (needed when people are on strict networks). */
const iceServers = () => {
    const list = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
    if (process.env.TURN_URL) {
        list.push({ urls: process.env.TURN_URL.split(",").map((u) => u.trim()), username: process.env.TURN_USERNAME || "", credential: process.env.TURN_PASSWORD || "" });
    }
    return list;
};

// ---------- live state (in memory) ----------
const { WorkspaceMap } = require("../../../Database/tenant");
const calls = new WorkspaceMap(); // callId -> call (separate per workspace)
const userCall = new WorkspaceMap(); // userId -> callId (one call at a time)
let io = null;

const publicP = (p) => ({ id: p.id, name: p.name, guest: !!p.guest, muted: !!p.muted, camera: !!p.camera, screen: !!p.screen, hand: !!p.hand, joined_at: p.joined_at });
const publicCall = (c) => ({
    id: c.id, kind: c.kind, conversation_id: c.conversation_id, meeting_code: c.meeting_code, title: c.title, is_group: c.is_group,
    host_id: c.host_id, started_by: c.started_by, started_at: c.started_at, participants: [...c.participants.values()].map(publicP),
});
const roomOf = (c) => `call_${c.id}`;

const meetingCode = () => {
    const a = "abcdefghijkmnopqrstuvwxyz";
    const pick = (n) => Array.from(crypto.randomBytes(n), (b) => a[b % a.length]).join("");
    return `${pick(3)}-${pick(4)}-${pick(3)}`;
};

const conversationMembers = async (convId) => (await excuteQuery("SELECT user_id FROM chat_participants WHERE conversation_id = ?", [convId]) || []).map((r) => Number(r.user_id));

/** Save a summary in the chat when a chat call ends ("Missed voice call", "Video call · 12 min"). */
const finish = async (c, reason = "ended") => {
    if (!calls.has(c.id)) return;
    calls.delete(c.id);
    clearTimeout(c.ringTimer);
    for (const [uid, cid] of userCall) if (cid === c.id) userCall.delete(uid);
    io?.to(roomOf(c)).emit("call_ended", { call_id: c.id, reason });
    for (const uid of c.invited) io?.to(`user_id_${uid}`).emit("call_ended", { call_id: c.id, reason });
    io?.in(roomOf(c)).socketsLeave(roomOf(c));
    const answered = !!c.answered_at;
    const seconds = answered ? Math.round((Date.now() - c.answered_at) / 1000) : 0;
    await excuteQuery("UPDATE chat_calls SET status = ?, ended_at = NOW(), participants = ? WHERE id = ?",
        [answered ? "ENDED" : "MISSED", JSON.stringify([...c.everJoined].map(([id, name]) => ({ id, name }))), c.db_id]).catch(() => { });
    if (c.conversation_id) {
        const starter = c.starter;
        await Chat.postMessage({
            convId: c.conversation_id, user: starter, type: "call",
            text: JSON.stringify({ kind: c.kind, status: answered ? "ended" : "missed", seconds, people: c.everJoined.size, by: starter.name }),
        }).catch((e) => console.error("[Calls] summary:", e.message));
    }
};

const leave = async (c, userId, reason = "left") => {
    const p = c.participants.get(userId);
    if (!p) return;
    c.participants.delete(userId);
    userCall.delete(userId);
    const sock = io?.sockets.sockets.get(p.socketId);
    sock?.leave(roomOf(c));
    io?.to(roomOf(c)).emit("call_participant_left", { call_id: c.id, user_id: userId, reason });
    // A 1:1 call ends when either person leaves; group calls and meetings end when nobody is left
    if (c.participants.size === 0 || (!c.is_group && !c.meeting_code && c.participants.size <= 1 && c.answered_at)) await finish(c);
    else if (!c.is_group && !c.meeting_code && c.participants.size <= 1 && !c.answered_at && userId === c.started_by) await finish(c, "cancelled");
};

const join = async (socket, c, user) => {
    if (c.participants.size >= MAX_PARTICIPANTS && !c.participants.has(user.id)) throw new Error(`This call is full (${MAX_PARTICIPANTS} people).`);
    const prevCall = userCall.get(user.id);
    if (prevCall && prevCall !== c.id && calls.get(prevCall)) await leave(calls.get(prevCall), user.id, "joined another call");
    const old = c.participants.get(user.id);
    if (old && old.socketId !== socket.id) io?.to(old.socketId).emit("call_replaced", { call_id: c.id }); // same person, another tab
    const p = { id: user.id, name: user.name || user.username, guest: !!user.guest, socketId: socket.id, muted: false, camera: c.kind === "video", screen: false, hand: false, joined_at: new Date().toISOString() };
    c.participants.set(user.id, p);
    c.everJoined.set(user.id, p.name);
    userCall.set(user.id, c.id);
    socket.join(roomOf(c));
    if (c.participants.size >= 2 && !c.answered_at) {
        c.answered_at = Date.now();
        clearTimeout(c.ringTimer);
        excuteQuery("UPDATE chat_calls SET status = 'ACTIVE', answered_at = NOW() WHERE id = ?", [c.db_id]).catch(() => { });
    }
    socket.to(roomOf(c)).emit("call_participant_joined", { call_id: c.id, participant: publicP(p) });
    return { call: publicCall(c), iceServers: iceServers() };
};

const newCall = async ({ kind, user, conversation_id = null, meeting_code = null, title = "", is_group = false, invited = [] }) => {
    const id = crypto.randomUUID();
    const res = await excuteQuery("INSERT INTO chat_calls (kind, conversation_id, meeting_code, started_by, started_by_name, status) VALUES (?, ?, ?, ?, ?, 'RINGING')",
        [kind, conversation_id, meeting_code, user.id, user.name || user.username]);
    const c = {
        id, db_id: res.insertId, kind, conversation_id, meeting_code, title, is_group, invited: new Set(invited),
        started_by: user.id, host_id: user.id, starter: user, started_at: new Date().toISOString(), participants: new Map(), everJoined: new Map(), answered_at: null,
    };
    calls.set(id, c);
    return c;
};

/** Socket events for calls, meetings and live location. Called once per connection. */
const register = (ioServer, socket) => {
    io = ioServer;
    const me = () => socket.data.user;
    const reply = (ack, data) => typeof ack === "function" && ack(data);
    const guard = (fn) => async (data, ack) => {
        try {
            if (!me()) return reply(ack, { ok: false, message: "Please sign in again" });
            await ensureCallTables();
            await fn(data || {}, ack);
        } catch (e) {
            reply(ack, { ok: false, message: e.message || "Call error" });
        }
    };

    // Start a call from a chat: rings everyone else in the conversation
    socket.on("call_start", guard(async ({ conversation_id, kind }, ack) => {
        const user = me();
        const convId = parseInt(conversation_id);
        if (!(await Chat.canAccessConversation(user, convId))) return reply(ack, { ok: false, message: "You are not in this chat" });
        const conv = (await excuteQuery("SELECT id, type, title FROM chat_conversations WHERE id = ?", [convId]))?.[0];
        if (!conv || conv.type === "broadcast") return reply(ack, { ok: false, message: "Calls are not available in announcement channels" });
        // Someone already started a call here → join it
        const running = [...calls.values()].find((x) => x.conversation_id === convId);
        if (running) return reply(ack, { ok: true, joined: true, ...(await join(socket, running, user)) });
        const members = (await conversationMembers(convId)).filter((u) => u !== user.id);
        if (!members.length) return reply(ack, { ok: false, message: "Nobody else is in this chat" });
        const c = await newCall({ kind: kind === "video" ? "video" : "audio", user, conversation_id: convId, title: conv.type === "group" ? conv.title : "", is_group: conv.type === "group", invited: members });
        const out = await join(socket, c, user);
        for (const uid of members) {
            io.to(`user_id_${uid}`).emit("call_incoming", { call_id: c.id, kind: c.kind, conversation_id: convId, is_group: c.is_group, title: c.title, from: { id: user.id, name: user.name || user.username } });
        }
        // ring their phones too (only people who may use Chat in the phone app)
        excuteQuery(`SELECT id FROM user WHERE id IN (${members.map(() => "?").join(",")}) AND (type NOT IN (2, 3, 4) OR COALESCE(phone_chat, 0) = 1)`, members)
            .then((rows) => require("../User/PushTokens").pushToUsers((rows || []).map((r) => r.id), {
                title: `Incoming ${c.kind === "video" ? "video" : "voice"} call`, body: `${user.name || user.username} is calling you`,
                route: `/GBTConnect?c=${convId}`, threadId: `call-${c.id}`, senderId: user.id }))
            .catch(() => { });
        c.ringTimer = setTimeout(() => { if (calls.has(c.id) && !c.answered_at) finish(c, "no_answer"); }, RING_SECONDS * 1000);
        reply(ack, { ok: true, ...out });
    }));

    // Accept a ringing call, or join a running group call
    socket.on("call_join", guard(async ({ call_id }, ack) => {
        const user = me();
        const c = calls.get(call_id);
        if (!c) return reply(ack, { ok: false, message: "This call has ended" });
        if (c.conversation_id && !(await Chat.canAccessConversation(user, c.conversation_id))) return reply(ack, { ok: false, message: "You are not in this chat" });
        reply(ack, { ok: true, ...(await join(socket, c, user)) });
    }));

    socket.on("call_decline", guard(async ({ call_id }) => {
        const c = calls.get(call_id);
        if (!c) return;
        c.invited.delete(me().id);
        io.to(roomOf(c)).emit("call_declined", { call_id, user_id: me().id, name: me().name });
        // 1:1: the other person said no
        if (!c.is_group && !c.meeting_code && !c.answered_at) await finish(c, "declined");
    }));

    // Join a meeting by its code (anyone signed in to GBT Office who has the link)
    socket.on("meeting_join", guard(async ({ code }, ack) => {
        const user = me();
        const m = (await excuteQuery("SELECT * FROM chat_meetings WHERE code = ?", [String(code || "").toLowerCase().trim()]))?.[0];
        if (!m) return reply(ack, { ok: false, message: "Meeting not found. Check the link or code." });
        let c = [...calls.values()].find((x) => x.meeting_code === m.code);
        if (user.guest) {
            // A guest's pass is for one meeting, and someone from the team has to be in it first
            if (user.guest_code !== m.code) return reply(ack, { ok: false, message: "This link is for a different meeting." });
            if (!c) return reply(ack, { ok: false, code: "not_started", message: "The meeting hasn't started yet. Please wait for the host to join, then try again." });
        }
        if (!c) {
            c = await newCall({ kind: "video", user, meeting_code: m.code, title: m.title || "Meeting", is_group: true });
            c.host_id = m.host_id;
        }
        reply(ack, { ok: true, ...(await join(socket, c, user)), meeting: { code: m.code, title: m.title, host_id: m.host_id, host_name: m.host_name } });
    }));

    // Connection set-up messages between two people in the same call
    socket.on("call_signal", ({ call_id, to, data } = {}) => {
        const user = me();
        const c = calls.get(call_id);
        if (!user || !c || !c.participants.has(user.id)) return;
        const target = c.participants.get(Number(to));
        if (target) io.to(target.socketId).emit("call_signal", { call_id, from: user.id, data });
    });

    // Mic / camera / screen / raised hand
    socket.on("call_media", ({ call_id, muted, camera, screen, hand } = {}) => {
        const user = me();
        const c = calls.get(call_id);
        const p = user && c?.participants.get(user.id);
        if (!p) return;
        if (muted !== undefined) p.muted = !!muted;
        if (camera !== undefined) p.camera = !!camera;
        if (screen !== undefined) p.screen = !!screen;
        if (hand !== undefined) p.hand = !!hand;
        io.to(roomOf(c)).emit("call_media", { call_id, participant: publicP(p) });
    });

    socket.on("call_chat", ({ call_id, text } = {}) => {
        const user = me();
        const c = calls.get(call_id);
        if (!user || !c?.participants.has(user.id) || !String(text || "").trim()) return;
        io.to(roomOf(c)).emit("call_chat", { call_id, from: user.id, name: user.name || user.username, text: String(text).slice(0, 2000), at: new Date().toISOString() });
    });

    socket.on("call_reaction", ({ call_id, emoji } = {}) => {
        const user = me();
        const c = calls.get(call_id);
        if (!user || !c?.participants.has(user.id) || !["👍", "👏", "❤️", "😂", "🎉", "😮"].includes(emoji)) return;
        io.to(roomOf(c)).emit("call_reaction", { call_id, from: user.id, name: user.name || user.username, emoji });
    });

    // Host controls (meeting host, or whoever started a call)
    socket.on("call_host_action", guard(async ({ call_id, action, target }, ack) => {
        const user = me();
        const c = calls.get(call_id);
        if (!c) return reply(ack, { ok: false, message: "Call ended" });
        const isHost = c.host_id === user.id || c.started_by === user.id || Number(user.type) === 1;
        if (!isHost) return reply(ack, { ok: false, message: "Only the host can do that" });
        const t = c.participants.get(Number(target));
        if (action === "end_all") { await finish(c, "ended_by_host"); return reply(ack, { ok: true }); }
        if (!t) return reply(ack, { ok: false, message: "Person is not in the call" });
        if (action === "mute") io.to(t.socketId).emit("call_host_action", { call_id, action: "mute", by: user.name });
        else if (action === "stop_video") io.to(t.socketId).emit("call_host_action", { call_id, action: "stop_video", by: user.name });
        else if (action === "lower_hand") { t.hand = false; io.to(roomOf(c)).emit("call_media", { call_id, participant: publicP(t) }); }
        else if (action === "remove") { io.to(t.socketId).emit("call_host_action", { call_id, action: "removed", by: user.name }); await leave(c, t.id, "removed"); }
        else return reply(ack, { ok: false, message: "Unknown action" });
        reply(ack, { ok: true });
    }));

    socket.on("call_leave", guard(async ({ call_id }) => {
        const c = calls.get(call_id);
        if (c) await leave(c, me().id);
    }));

    // ---------- live location ----------
    socket.on("live_location_update", guard(async ({ message_id, lat, lng, accuracy }) => {
        const user = me();
        const m = (await excuteQuery("SELECT id, conversation_id, sender_id, message, message_type FROM chat_messages WHERE id = ?", [parseInt(message_id)]))?.[0];
        if (!m || m.message_type !== "live_location" || Number(m.sender_id) !== Number(user.id)) return;
        let loc; try { loc = JSON.parse(m.message); } catch (e) { return; }
        if (loc.stopped || new Date(loc.live_until) < new Date()) return;
        const next = Chat.parseLocation({ lat, lng, accuracy });
        if (!next) return;
        const merged = { ...loc, lat: next.lat, lng: next.lng, accuracy: next.accuracy, updated_at: new Date().toISOString() };
        await excuteQuery("UPDATE chat_messages SET message = ? WHERE id = ?", [JSON.stringify(merged), m.id]);
        io.to(`conversation_${m.conversation_id}`).emit("chat_live_location", { conversation_id: m.conversation_id, message_id: m.id, location: merged });
    }));
    socket.on("live_location_stop", guard(async ({ message_id }) => {
        const user = me();
        const m = (await excuteQuery("SELECT id, conversation_id, sender_id, message, message_type FROM chat_messages WHERE id = ?", [parseInt(message_id)]))?.[0];
        if (!m || m.message_type !== "live_location" || Number(m.sender_id) !== Number(user.id)) return;
        let loc; try { loc = JSON.parse(m.message); } catch (e) { return; }
        const merged = { ...loc, stopped: true, live_until: new Date().toISOString() };
        await excuteQuery("UPDATE chat_messages SET message = ? WHERE id = ?", [JSON.stringify(merged), m.id]);
        io.to(`conversation_${m.conversation_id}`).emit("chat_live_location", { conversation_id: m.conversation_id, message_id: m.id, location: merged });
    }));

    socket.on("disconnect", () => {
        const user = me();
        if (!user) return;
        const cid = userCall.get(user.id);
        const c = cid && calls.get(cid);
        // Only if this was the socket in the call (not another tab)
        if (c && c.participants.get(user.id)?.socketId === socket.id) setTimeout(() => {
            const still = calls.get(cid);
            if (still && still.participants.get(user.id)?.socketId === socket.id) leave(still, user.id, "disconnected");
        }, 8000); // a short network blip does not end the call
    });
};

// ---------- REST ----------
const ok = (reply, message, data = {}) => reply.send({ error: "False", message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", message });
const body = (req) => req.body?.data || req.body || {};

const GetCallConfig = async (req, reply) => {
    await ensureCallTables();
    const cid = userCall.get(req.userdata.id);
    return ok(reply, "Call config", { iceServers: iceServers(), turn: !!process.env.TURN_URL, active_call: cid && calls.get(cid) ? publicCall(calls.get(cid)) : null });
};

/** New meeting (instant or scheduled). Returns its code; the link is #/Meet/<code>. */
const CreateMeeting = async (req, reply) => {
    try {
        await ensureCallTables();
        const user = req.userdata;
        const d = body(req);
        let code = meetingCode();
        for (let i = 0; i < 5 && (await excuteQuery("SELECT id FROM chat_meetings WHERE code = ?", [code]))?.length; i++) code = meetingCode();
        const when = d.scheduled_for && !isNaN(new Date(d.scheduled_for)) ? new Date(d.scheduled_for) : null;
        await excuteQuery("INSERT INTO chat_meetings (code, title, host_id, host_name, scheduled_for) VALUES (?, ?, ?, ?, ?)",
            [code, String(d.title || "").trim().slice(0, 255) || `${user.name || user.username}'s meeting`, user.id, user.name || user.username, when]);
        // Optional: post the invite into a chat
        if (d.conversation_id && (await Chat.canAccessConversation(user, d.conversation_id))) {
            await Chat.postMessage({ convId: parseInt(d.conversation_id), user, type: "text", text: `Join my GBT meeting: #/Meet/${code}${when ? ` (${when.toLocaleString()})` : ""}` }).catch(() => { });
        }
        return ok(reply, "Meeting created", { code });
    } catch (err) {
        console.error("CreateMeeting error:", err);
        return fail(reply, "Could not create the meeting.");
    }
};

const GetMeeting = async (req, reply) => {
    await ensureCallTables();
    const m = (await excuteQuery("SELECT code, title, host_id, host_name, scheduled_for, date_created FROM chat_meetings WHERE code = ?", [String(body(req).code || "").toLowerCase().trim()]))?.[0];
    if (!m) return fail(reply, "Meeting not found. Check the link or code.", 404);
    const live = [...calls.values()].find((x) => x.meeting_code === m.code);
    return ok(reply, "Meeting", { ...m, in_call: live ? [...live.participants.values()].map((p) => p.name) : [] });
};

/* ---------- guests (no account): public endpoints, see Route/Login/Route.js ---------- */
const guestWorkspace = async (w) => {
    const ws = await require("../../../Database/workspaces").byId(parseInt(w, 10) || 1).catch(() => null);
    return ws && ws.status === 1 ? ws : null;
};
const findMeeting = (code) => excuteQuery("SELECT code, title, host_name, scheduled_for FROM chat_meetings WHERE code = ?", [String(code || "").toLowerCase().trim()]).then((r) => r?.[0] || null);

/** What a visitor sees before joining: the meeting's title, host and whether it has started. */
const GuestMeetingInfo = async (req, reply) => {
    try {
        const d = body(req);
        const ws = await guestWorkspace(d.w);
        if (!ws) return fail(reply, "Meeting not found. Check the link.");
        return await require("../../../Database/tenant").run(ws, async () => {
            await ensureCallTables();
            const m = await findMeeting(d.code);
            if (!m) return fail(reply, "Meeting not found. Check the link.");
            const live = [...calls.values()].find((x) => x.meeting_code === m.code);
            return ok(reply, "Meeting", { code: m.code, title: m.title, host_name: m.host_name, scheduled_for: m.scheduled_for, started: !!live, people: live ? live.participants.size : 0, workspace_name: ws.name });
        });
    } catch (e) {
        return fail(reply, "Could not load the meeting.");
    }
};

/** Gives a visitor a 12-hour pass for this one meeting. */
const GuestJoin = async (req, reply) => {
    try {
        const d = body(req);
        const name = String(d.name || "").replace(/[<>]/g, "").trim().slice(0, 40);
        if (name.length < 2) return fail(reply, "Enter your name so people know who you are.");
        const ws = await guestWorkspace(d.w);
        if (!ws) return fail(reply, "Meeting not found. Check the link.");
        return await require("../../../Database/tenant").run(ws, async () => {
            await ensureCallTables();
            const m = await findMeeting(d.code);
            if (!m) return fail(reply, "Meeting not found. Check the link.");
            const gid = -(1000000 + crypto.randomInt(0, 2000000000)); // negative: can never match a real user id
            const token = require("jsonwebtoken").sign({ guest: 1, gid, id: gid, userId: gid, name, ws: ws.id, code: m.code }, process.env.JWT_KEY, { expiresIn: "12h" });
            return ok(reply, "Welcome", { id: gid, token, name: `${name} (Guest)`, code: m.code, title: m.title, workspace: { id: ws.id, name: ws.name } });
        });
    } catch (e) {
        return fail(reply, "Could not join the meeting.");
    }
};

const GetMyMeetings = async (req, reply) => {
    await ensureCallTables();
    const uid = req.userdata.id;
    const rows = await excuteQuery(`SELECT DISTINCT m.code, m.title, m.host_name, m.scheduled_for, m.date_created FROM chat_meetings m
        LEFT JOIN chat_calls c ON c.meeting_code = m.code
        WHERE m.host_id = ? OR c.participants LIKE ? ORDER BY m.id DESC LIMIT 30`, [uid, `%"id":${uid},%`]);
    return ok(reply, "Meetings", (rows || []).map((m) => ({ ...m, live: [...calls.values()].some((x) => x.meeting_code === m.code) })));
};

module.exports = {
    GuestMeetingInfo,
    GuestJoin, register, ensureCallTables, GetCallConfig, CreateMeeting, GetMeeting, GetMyMeetings, _state: { calls, userCall } };
