const fs = require("fs");
require('dotenv').config();
const fastify = require("fastify")({
    logger: true,
    // https: {
    //     key: fs.readFileSync("./Https/key.pem"),
    //     cert: fs.readFileSync("./Https/cert.pem"),
    // },
    bodyLimit: 30 * 1024 * 1024, // 30MB limit
    // Behind Nginx set TRUST_PROXY=true so request.ip is the visitor's real IP (rate limits, login logs).
    // Leave it off when the API is reached directly, otherwise clients could fake their IP.
    trustProxy: process.env.TRUST_PROXY === "true",
});
const cors = require("@fastify/cors");
const path = require("path");
const { Server } = require("socket.io");
const { excuteQuery } = require("./Database/db");

const { isAllowedOrigin } = require("./Utils/Origins");

fastify.register(cors, {
    origin: (origin, cb) => cb(null, isAllowedOrigin(origin))
});

// Rate limiting is opt-in per route (login / OTP / public endpoints)
fastify.register(require("@fastify/rate-limit"), { global: false });

fastify.register(require('@fastify/multipart'), {
    limits: {
        fileSize: 30 * 1024 * 1024
    }
});
// Files people share in chat: pictures, sound and video open in place; anything else (zip, rar, exe, html, svg…)
// is sent as a download only, so it can never run as a page on this site.
const INLINE_CHAT_EXT = /\.(jpe?g|png|gif|webp|heic|mp3|m4a|ogg|oga|webm|wav|aac|mp4|mov|m4v|pdf)$/i;
fastify.register(require("@fastify/static"), {
    root: path.join(__dirname, "public"),
    prefix: "/public/",
    setHeaders: (res, filePath) => {
        const set = (k, v) => (typeof res.setHeader === "function" ? res.setHeader(k, v) : res.header(k, v)); // this version passes the reply
        // A workspace's own website (Website → Design → Your own website): its pages run sandboxed, as a page of no
        // site at all, so their scripts can never read or act on anything of this API. Open to any page, so the
        // sandboxed page can still load its own scripts and fonts.
        if (/[\\/]own_sites[\\/]/.test(filePath)) {
            set("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-top-navigation-by-user-activation");
            set("Access-Control-Allow-Origin", "*");
            set("X-Content-Type-Options", "nosniff");
            set("Cache-Control", "no-cache");
            return;
        }
        if (!/[\\/]chat_uploads[\\/]/.test(filePath)) return;
        set("X-Content-Type-Options", "nosniff");
        if (!INLINE_CHAT_EXT.test(filePath)) {
            set("Content-Type", "application/octet-stream");
            const m = /__([\w-]{1,60})(\.[a-z0-9]{1,10})$/i.exec(filePath);   // chat_<time>_<key>__<name>.<ext>
            set("Content-Disposition", m ? `attachment; filename="${m[1]}${m[2]}"` : "attachment");
        }
    },
});

// Request data must be an object ({ data: { … } }); anything else is refused before any handler runs
fastify.addHook("preValidation", async (request, reply) => {
    if (request.method !== "POST" || request.body === undefined || request.body === null) return;
    const b = request.body;
    const bad = typeof b !== "object" || Array.isArray(b) || ("data" in b && (b.data === null || typeof b.data !== "object" || Array.isArray(b.data)));
    if (bad && !String(request.url).startsWith("/public/")) {
        return reply.code(400).send({ error: "True", message: "Invalid request" });
    }
});
// Wrong-type values that reach the database (see Database/db.js) are a bad request, not a server error
fastify.setErrorHandler((err, request, reply) => {
    if (err.code === "BAD_PARAM") return reply.code(400).send({ error: "True", message: err.message });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: "True", message: err.message });
    request.log.error(err);
    return reply.code(500).send({ error: "True", message: "Something went wrong, please try again" });
});

// Every request runs inside the workspace its login token belongs to (see Database/tenant.js)
fastify.addHook("onRequest", require("./Middleware/Workspace").hook);

fastify.register(require("./Route/Login/Route"));
fastify.register(require("./Route/Website/Route")); // public website (geniusbridgetech.com)
fastify.register(require("./Route/Api/Parents/Route").public); // parent consent links (no login)
fastify.register(require("./Route/Api/IdCards/Route").public); // the page an ID card's QR code opens (no login)
fastify.register(require("./Route/Api/User/LiveOfficeRoute")); // the live 3D office on the company website (no login)
fastify.register(require("./Route/Api/Agreements/Route").public); // candidate agreement signing links (no login)
fastify.register(require("./Route/Api/Pipeline/Route").public); // candidate payment links (no login)
fastify.register(require("./Route/Api/Business/Route").public); // a restaurant's QR menu on a guest's phone (no login)
// mail read receipts: the invisible image in mail sent outside (no login)
fastify.get("/m/o/:token", { config: { rateLimit: { max: 120, timeWindow: "1 minute", keyGenerator: (req) => req.ip } } }, (req, reply) => require("./Route/Api/Office/Mail").TrackOpen(req, reply));
// a phone notification's picture and Reply (signed links, no login)
fastify.get("/pushImage/:t", { config: { rateLimit: { max: 120, timeWindow: "1 minute", keyGenerator: (req) => req.ip } } }, (req, reply) => require("./Route/Api/Chat/PushChat").PushImage(req, reply));
fastify.post("/pushReply", { config: { rateLimit: { max: 30, timeWindow: "1 minute", keyGenerator: (req) => req.ip } } }, (req, reply) => require("./Route/Api/Chat/PushChat").PushReply(req, reply));
fastify.post("/pushCallDecline", { config: { rateLimit: { max: 30, timeWindow: "1 minute", keyGenerator: (req) => req.ip } } }, (req, reply) => require("./Route/Api/Chat/PushChat").PushCallDecline(req, reply));
fastify.post("/pushCallStatus", { config: { rateLimit: { max: 60, timeWindow: "1 minute", keyGenerator: (req) => req.ip } } }, (req, reply) => require("./Route/Api/Chat/PushChat").PushCallStatus(req, reply));
fastify.register(require("./Route/Api/Route"));

// Health / Ping check route
fastify.get("/", async (request, reply) => {
    return reply.status(200).send({ status: "OK", message: "API is healthy" });
});

// Global API Tracer Hook - traces every incoming API call into system_logs
fastify.addHook("onResponse", async (request, reply) => {
    try {
        const url = request.raw.url || request.url;
        // Exclude static assets, favicon, and log polling endpoints to prevent circular loops
        if (
            !url ||
            url === "/" ||
            url === "/favicon.ico" ||
            url.startsWith("/public/") ||
            url.includes("system_logs") ||
            url.includes("system_log_store") ||
            url.includes("public_system_log_store")
        ) {
            return;
        }

        const statusCode = reply.statusCode;
        const responseTime = Math.round(reply.elapsedTime || 0);
        const method = request.method;
        const ip = request.ip || request.headers["x-forwarded-for"] || request.socket?.remoteAddress || "127.0.0.1";
        const username = request.userdata?.username || request.headers?.username || request.body?.data?.username || "Guest";
        const userId = request.userdata?.id || request.headers?.id || null;
        const userType = request.userdata?.type || request.headers?.usertype || 1;

        let statusStr = "SUCCESS";
        if (statusCode >= 500) statusStr = "ERROR";
        else if (statusCode >= 400) statusStr = "WARN";

        let payloadStr = null;
        if (request.body) {
            try {
                // Sanitize passwords from logs
                const sanitizedBody = JSON.parse(JSON.stringify(request.body));
                for (const obj of [sanitizedBody, sanitizedBody?.data]) {
                    if (!obj || typeof obj !== "object") continue;
                    for (const k of ["password", "cpassword", "otp", "resetToken", "token", "api_key", "screenshot", "resume_url", "signature", "linkedin_password"]) {
                        if (obj[k] !== undefined) obj[k] = "******";
                    }
                }
                payloadStr = JSON.stringify(sanitizedBody).substring(0, 1500);
            } catch (e) {
                payloadStr = String(request.body).substring(0, 500);
            }
        }

        const actionName = `${method} ${url.split("?")[0]}`;
        const targetUrl = url;
        const responseDesc = `HTTP ${statusCode} (${responseTime}ms)`;
        const userAgent = request.headers["user-agent"]?.substring(0, 250) || "Fastify Request";

        excuteQuery(
            `INSERT INTO system_logs 
            (user_id, username, user_type, log_type, action, target, status, status_code, execution_time_ms, ip_address, device, payload, response_data)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                userId,
                username,
                userType,
                "API",
                actionName,
                targetUrl,
                statusStr,
                statusCode,
                responseTime,
                ip,
                userAgent,
                payloadStr,
                responseDesc
            ]
        ).then((res) => {
            if (global.io && res?.insertId) {
                global.io.to("admin_logs").emit("system_log_live", {
                    id: res.insertId,
                    user_id: userId,
                    username: username,
                    user_type: userType,
                    log_type: "API",
                    action: actionName,
                    target: targetUrl,
                    status: statusStr,
                    status_code: statusCode,
                    execution_time_ms: responseTime,
                    ip_address: ip,
                    device: userAgent,
                    payload: payloadStr,
                    response_data: responseDesc,
                    date_created: new Date().toISOString()
                });
            }
        }).catch(() => { });
    } catch (err) {
        // Safe fail
    }
});

// Initialize Socket.io attached to Fastify server
const { authenticate } = require("./Middleware/Token");

const io = new Server(fastify.server, {
    cors: {
        origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
        methods: ["GET", "POST"]
    },
    transports: ["websocket", "polling"]
});

const tenant = require("./Database/tenant");
const tio = tenant.wrapIo(io); // rooms of the current workspace

const ROLE_ROOMS = { 1: "admin", 2: "super", 3: "master" };

// Chat presence: userId → number of connected sockets (several tabs / devices count once)
// away: people who set themselves as away (profile menu); they count as offline to others until they set active again
global.chatPresence = { online: new Map(), away: new Set() };
const setOnline = (userId) => {
    const m = global.chatPresence.online;
    const k = tenant.key(userId);
    const n = (m.get(k) || 0) + 1;
    m.set(k, n);
    if (n === 1 && !global.chatPresence.away.has(k)) tio.to("broadcast_channel").emit("presence_update", { user_id: userId, online: true });
};
/** Profile menu "Set yourself as away / active": others see you offline while away. */
const setAway = (userId, away) => {
    const p = global.chatPresence;
    const k = tenant.key(userId);
    if (away === p.away.has(k)) return;
    if (away) p.away.add(k); else p.away.delete(k);
    if (!p.online.has(k)) return; // not connected: the next connection tells the others
    tio.to("broadcast_channel").emit("presence_update", away
        ? { user_id: userId, online: false, last_seen_at: new Date().toISOString() }
        : { user_id: userId, online: true });
};
const setOffline = (userId) => {
    const m = global.chatPresence.online;
    const k = tenant.key(userId);
    const n = (m.get(k) || 1) - 1;
    if (n > 0) return m.set(k, n);
    m.delete(k);
    const at = new Date();
    excuteQuery("UPDATE user SET last_seen_at = ? WHERE id = ?", [at, userId]).catch(() => { });
    tio.to("broadcast_channel").emit("presence_update", { user_id: userId, online: false, last_seen_at: at.toISOString() });
};

const canJoinConversation = async (userId, conversationId, userType) => {
    const rows = await excuteQuery(
        `SELECT c.type, p.user_id FROM chat_conversations c
         LEFT JOIN chat_participants p ON p.conversation_id = c.id AND p.user_id = ?
         WHERE c.id = ? LIMIT 1`,
        [userId, parseInt(conversationId)]
    ).catch(() => []);
    if (!rows?.length) return false;
    if (Number(userType) === 5) return rows[0].type === "direct" && rows[0].user_id != null; // candidates: own direct chats only
    return rows[0].type === "broadcast" || rows[0].user_id != null;
};

io.on("connection", (rawSocket) => {
    // Handlers run in the socket's workspace; join/leave/to use that workspace's rooms
    const socket = tenant.wrapSocket(rawSocket);
    // Sockets do nothing until they authenticate with a valid login token via "active"
    socket.on("active", async (data) => {
        if (!data) return;
        try {
            const user = await authenticate({ id: data.id, token: data.token });
            if (!user || Number(user.status) !== 1) {
                socket.emit("auth_error", { message: "Invalid session", logout: 1 });
                return;
            }
            if (socket.data.workspace && socket.data.workspace.id !== user.workspace.id) return; // one workspace per connection
            const firstAuth = !socket.data.user;
            socket.data.workspace = user.workspace;
            socket.data.user = { id: user.id, username: user.username, name: user.name, type: Number(user.type) };
            if (user.guest) {
                // Meeting guest: only meeting events, no presence, no company rooms
                socket.data.user.guest = true;
                socket.data.user.guest_code = user.guest_code;
                socket.data.onlyEvents = new Set(["active", "meeting_join", "call_signal", "call_media", "call_chat", "call_reaction", "call_leave", "disconnect", "disconnecting"]);
                socket.join(`user_id_${user.id}`);
                return;
            }
            if (data.away !== undefined) tenant.run(user.workspace, () => setAway(user.id, !!data.away));
            if (firstAuth) tenant.run(user.workspace, () => setOnline(user.id));

            // Rooms are based on the role stored in the DB, not what the client claims
            const room = ROLE_ROOMS[socket.data.user.type];
            if (room) socket.join(room);
            socket.join(`user_${user.username}`);
            socket.join(`user_id_${user.id}`);
            if (socket.data.user.type !== 5) socket.join("broadcast_channel"); // candidates: no company-wide events
        } catch (e) {
            console.error("[Socket.io] active auth error:", e.message);
        }
    });

    const authed = () => socket.data.user;

    // GBTConnect calls, meetings and live location
    require("./Route/Api/Chat/Calls").register(tio, socket);
    // Live screens: real-time pictures of the work browser for Admin and Managers
    require("./Route/Api/Browse/Browse").registerLive(tio, socket);
    // Remote connect (view + control a staff PC) and PC activity (who is actively working)
    require("./Route/Api/Remote/Remote").register(tio, socket);

    // Real-time client touch/system log push over socket (identity comes from the session)
    socket.on("system_log_push", async (logData) => {
        const user = authed();
        if (!user || !logData) return;
        try {
            const res = await excuteQuery(
                `INSERT INTO system_logs 
                (user_id, username, user_type, log_type, action, target, status, status_code, execution_time_ms, ip_address, device, payload, response_data)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    user.id,
                    user.username,
                    user.type,
                    String(logData.log_type || "TOUCH").toUpperCase().substring(0, 50),
                    String(logData.action || "TOUCH_INTERACTION").substring(0, 250),
                    String(logData.target || "").substring(0, 500),
                    String(logData.status || "SUCCESS").substring(0, 20),
                    logData.status_code || null,
                    logData.execution_time_ms || 0,
                    socket.handshake.address || null,
                    String(logData.device || "Browser Client").substring(0, 250),
                    (typeof logData.payload === "object" ? JSON.stringify(logData.payload) : String(logData.payload || "")).substring(0, 1500) || null,
                    (typeof logData.response_data === "object" ? JSON.stringify(logData.response_data) : String(logData.response_data || "")).substring(0, 1500) || null
                ]
            );

            tio.to("admin_logs").emit("system_log_live", {
                ...logData,
                user_id: user.id,
                username: user.username,
                user_type: user.type,
                id: res?.insertId,
                date_created: new Date().toISOString()
            });
        } catch (e) {
            console.error("system_log_push socket error:", e);
        }
    });

    // Live system logs go only to Admins who have the System logs page open (not to every Admin tab)
    socket.on("logs_watch", () => { if (authed()?.type === 1) socket.join("admin_logs"); });
    socket.on("logs_unwatch", () => socket.leave("admin_logs"));

    // --- GBTConnect Real-time Socket Event Handlers ---
    socket.on("chat_join_room", async (data) => {
        const user = authed();
        if (!user || !data || !data.conversation_id) return;
        if (await canJoinConversation(user.id, data.conversation_id, user.type)) {
            socket.join(`conversation_${data.conversation_id}`);
        }
    });

    socket.on("chat_leave_room", (data) => {
        if (!data || !data.conversation_id) return;
        socket.leave(`conversation_${data.conversation_id}`);
    });

    socket.on("chat_typing", (data) => {
        const user = authed();
        if (!user || !data || !data.conversation_id) return;
        const room = `conversation_${data.conversation_id}`;
        if (!socket.inRoom(room)) return;
        socket.to(room).emit("chat_user_typing", {
            conversation_id: data.conversation_id,
            user_id: user.id,
            username: user.username,
            name: user.name
        });
    });

    socket.on("chat_stop_typing", (data) => {
        const user = authed();
        if (!user || !data || !data.conversation_id) return;
        const room = `conversation_${data.conversation_id}`;
        if (!socket.inRoom(room)) return;
        socket.to(room).emit("chat_user_stop_typing", {
            conversation_id: data.conversation_id,
            user_id: user.id,
            username: user.username
        });
    });

    // --- Sheets / Docs: who has a file open, and where their cursor is ---
    const officeRoom = (id) => `office_file_${parseInt(id, 10)}`;
    const officeViewers = async (id) => {
        const list = await tio.in(officeRoom(id)).fetchSockets();
        const seen = new Map();
        list.forEach((s) => { const u = s.data.user; if (u && !seen.has(u.id)) seen.set(u.id, { id: u.id, name: u.name, username: u.username }); });
        tio.to(officeRoom(id)).emit("office_viewers", { id: parseInt(id, 10), viewers: [...seen.values()] });
    };
    socket.on("office_join", async (data) => {
        const user = authed();
        if (!user || !data?.file_id) return;
        const role = await require("./Route/Api/Office/Files").roleOf(user.id, data.file_id).catch(() => null);
        if (!role) return;
        socket.join(officeRoom(data.file_id));
        officeViewers(data.file_id).catch(() => { });
    });
    socket.on("office_leave", (data) => {
        if (!data?.file_id) return;
        socket.leave(officeRoom(data.file_id));
        officeViewers(data.file_id).catch(() => { });
    });
    socket.on("office_cursor", (data) => {
        const user = authed();
        if (!user || !data?.file_id) return;
        const room = officeRoom(data.file_id);
        if (!socket.inRoom(room)) return;
        socket.to(room).emit("office_cursor", {
            id: parseInt(data.file_id, 10), user_id: user.id, name: user.name,
            sheet: String(data.sheet || "").slice(0, 40), cell: String(data.cell || "").slice(0, 20), range: String(data.range || "").slice(0, 40),
        });
    });
    socket.on("disconnecting", () => {
        for (const room of socket.rooms) {
            const m = /^(?:w\d+:)?office_file_(\d+)$/.exec(room);
            if (m) setTimeout(() => officeViewers(m[1]).catch(() => { }), 200);
        }
    });

    socket.on("presence_away", (data) => {
        const user = authed();
        if (!user || user.guest) return;
        setAway(user.id, !!data?.away);
    });

    socket.on("disconnect", () => {
        if (socket.data.user && !socket.data.user.guest) setOffline(socket.data.user.id);
    });
});

// Export io globally so other routes / controllers can emit socket events (to their own workspace)
global.io = tio;

// HOST=127.0.0.1 on a server behind Nginx keeps the API off the public internet
fastify.listen({ port: Number(process.env.PORT) || 2100, host: process.env.HOST || "0.0.0.0" }, (err, address) => {
    if (err) {
        console.error(err);
        process.exit(1);
    }
    console.log(`Server running on ${address}`);
});
