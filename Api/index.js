const fastify = require("fastify")({
    logger: true,
    bodyLimit: 30 * 1024 * 1024, // 30MB limit
});
require('dotenv').config();
const cors = require("@fastify/cors");
const path = require("path");
const { Server } = require("socket.io");
const { excuteQuery } = require("./Database/db");

fastify.register(cors, {
    origin: true
});

fastify.register(require('@fastify/multipart'), {
    limits: {
        fileSize: 30 * 1024 * 1024
    }
});
fastify.register(require("@fastify/static"), {
    root: path.join(__dirname, "public"),
    prefix: "/public/",
});

fastify.register(require("./Route/Login/Route"));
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
                if (sanitizedBody?.data?.password) sanitizedBody.data.password = "******";
                if (sanitizedBody?.password) sanitizedBody.password = "******";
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
                global.io.emit("system_log_live", {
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
        }).catch(() => {});
    } catch (err) {
        // Safe fail
    }
});

// Initialize Socket.io attached to Fastify server
const io = new Server(fastify.server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    },
    transports: ["websocket", "polling"]
});

io.on("connection", (socket) => {
    console.log(`[Socket.io] Client connected: ${socket.id}`);

    // Join room based on user role or username
    socket.on("active", (data) => {
        if (!data) return;
        const { id, type, username, server } = data;
        console.log(`[Socket.io] Active user: ${username} (ID: ${id}, Type: ${type}, Server: ${server})`);

        if (type === 1) socket.join("admin");
        if (type === 2) socket.join("super");
        if (type === 3) socket.join("master");
        if (type === 5) socket.join("broker");
        if (type === 6) socket.join("subbroker");
        if (username) socket.join(`user_${username}`);
        if (id) socket.join(`user_id_${id}`);
        // Join universal broadcast room
        socket.join("broadcast_channel");
    });

    // Real-time client touch/system log push over socket
    socket.on("system_log_push", async (logData) => {
        if (!logData) return;
        try {
            const res = await excuteQuery(
                `INSERT INTO system_logs 
                (user_id, username, user_type, log_type, action, target, status, status_code, execution_time_ms, ip_address, device, payload, response_data)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    logData.user_id || null,
                    logData.username || "Guest",
                    logData.user_type || 1,
                    (logData.log_type || "TOUCH").toUpperCase(),
                    logData.action || "TOUCH_INTERACTION",
                    logData.target || "",
                    logData.status || "SUCCESS",
                    logData.status_code || null,
                    logData.execution_time_ms || 0,
                    logData.ip_address || "127.0.0.1",
                    logData.device || "Browser Client",
                    typeof logData.payload === "object" ? JSON.stringify(logData.payload) : (logData.payload || null),
                    typeof logData.response_data === "object" ? JSON.stringify(logData.response_data) : (logData.response_data || null)
                ]
            );

            const inserted = {
                ...logData,
                id: res?.insertId,
                date_created: new Date().toISOString()
            };
            io.emit("system_log_live", inserted);
        } catch (e) {
            console.error("system_log_push socket error:", e);
        }
    });

    // --- GBTConnect Real-time Socket Event Handlers ---
    socket.on("chat_join_room", (data) => {
        if (!data || !data.conversation_id) return;
        socket.join(`conversation_${data.conversation_id}`);
    });

    socket.on("chat_leave_room", (data) => {
        if (!data || !data.conversation_id) return;
        socket.leave(`conversation_${data.conversation_id}`);
    });

    socket.on("chat_typing", (data) => {
        if (!data || !data.conversation_id) return;
        socket.to(`conversation_${data.conversation_id}`).emit("chat_user_typing", {
            conversation_id: data.conversation_id,
            username: data.username,
            name: data.name
        });
    });

    socket.on("chat_stop_typing", (data) => {
        if (!data || !data.conversation_id) return;
        socket.to(`conversation_${data.conversation_id}`).emit("chat_user_stop_typing", {
            conversation_id: data.conversation_id,
            username: data.username
        });
    });

    socket.on("disconnect", (reason) => {
        console.log(`[Socket.io] Client disconnected: ${socket.id} (${reason})`);
    });
});

// Export io globally so other routes / controllers can emit socket events
global.io = io;

fastify.listen({ port: 2100, host: "0.0.0.0" }, (err, address) => {
    if (err) {
        console.error(err);
        process.exit(1);
    }
    console.log(`Server running on ${address}`);
});
