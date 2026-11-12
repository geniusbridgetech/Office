const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");

/**
 * Ensure `system_logs` table exists
 */
const ensureSystemLogsTableRaw = async () => {
    try {
        await excuteQuery(`
            CREATE TABLE IF NOT EXISTS system_logs (
                id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                user_id INT NULL,
                username VARCHAR(100) NULL,
                user_type INT NULL,
                log_type VARCHAR(50) NOT NULL,
                action VARCHAR(255) NOT NULL,
                target VARCHAR(255) NULL,
                status VARCHAR(50) DEFAULT 'SUCCESS',
                status_code INT NULL,
                execution_time_ms INT NULL,
                ip_address VARCHAR(100) NULL,
                device VARCHAR(255) NULL,
                payload LONGTEXT NULL,
                response_data LONGTEXT NULL,
                date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_log_type (log_type),
                INDEX idx_username (username),
                INDEX idx_user_id (user_id),
                INDEX idx_status (status),
                INDEX idx_date_created (date_created)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
    } catch (err) {
        console.error("ensureSystemLogsTable error:", err);
    }
};
const ensureSystemLogsTable = once(ensureSystemLogsTableRaw); // runs once per server start, not on every request

ensureSystemLogsTable();

/**
 * Fetch system logs with filtering, search and pagination
 */
const getSystemLogs = async (req, reply) => {
    try {
        await ensureSystemLogsTable();

        const body = req.body?.data || req.body || {};
        const {
            log_type = 'ALL',
            status = 'ALL',
            search = '',
            username = '',
            limit = 150,
            offset = 0
        } = body;

        let whereClauses = [];
        let params = [];

        if (log_type && log_type !== 'ALL') {
            whereClauses.push("log_type = ?");
            params.push(log_type);
        }

        if (status && status !== 'ALL') {
            whereClauses.push("status = ?");
            params.push(status);
        }

        if (username && username.trim() !== '') {
            whereClauses.push("username LIKE ?");
            params.push(`%${username.trim()}%`);
        }

        if (search && search.trim() !== '') {
            whereClauses.push("(action LIKE ? OR target LIKE ? OR username LIKE ? OR payload LIKE ? OR response_data LIKE ?)");
            const s = `%${search.trim()}%`;
            params.push(s, s, s, s, s);
        }

        const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

        // Count total matching logs
        const countQuery = `SELECT COUNT(*) AS total FROM system_logs ${whereSql}`;
        const countRes = await excuteQuery(countQuery, params).catch(() => [{ total: 0 }]);
        const total = countRes?.[0]?.total || 0;

        // Fetch logs sorted descending
        const logsQuery = `
            SELECT id, user_id, username, user_type, log_type, action, target, status, status_code, 
                   execution_time_ms, ip_address, device, payload, response_data, date_created 
            FROM system_logs 
            ${whereSql} 
            ORDER BY id DESC 
            LIMIT ? OFFSET ?
        `;
        const logsParams = [...params, Number(limit) || 150, Number(offset) || 0];
        const rows = await excuteQuery(logsQuery, logsParams).catch((e) => {
            console.error("Failed to query system_logs:", e);
            return [];
        });

        return reply.status(200).send({
            error: "False",
            message: "System logs fetched successfully",
            data: rows,
            total: total
        });
    } catch (err) {
        console.error("getSystemLogs error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to fetch system logs. Please try again."
        });
    }
};

/**
 * Store a system log (touch event, custom API trace, system action, etc.)
 */
const storeSystemLog = async (req, reply) => {
    try {
        await ensureSystemLogsTable();

        const body = req.body?.data || req.body || {};
        const currentUser = req.userdata || null;

        const userId = body.user_id || currentUser?.id || req.headers?.id || null;
        const username = body.username || currentUser?.username || req.headers?.username || "Guest";
        const userType = body.user_type || currentUser?.type || req.headers?.usertype || 1;
        const logType = (body.log_type || "SYSTEM").toUpperCase();
        const action = body.action || "USER_ACTION";
        const target = body.target || "";
        const status = body.status || "SUCCESS";
        const statusCode = body.status_code !== undefined ? body.status_code : (status === "ERROR" ? 500 : 200);
        const executionTimeMs = body.execution_time_ms !== undefined ? body.execution_time_ms : 0;
        const ipAddress = body.ip_address || req.ip || req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "127.0.0.1";
        const device = body.device || req.headers["user-agent"]?.substring(0, 250) || "Browser Client";
        const payload = typeof body.payload === 'object' ? JSON.stringify(body.payload) : (body.payload || null);
        const responseData = typeof body.response_data === 'object' ? JSON.stringify(body.response_data) : (body.response_data || null);

        const insertQuery = `
            INSERT INTO system_logs 
            (user_id, username, user_type, log_type, action, target, status, status_code, execution_time_ms, ip_address, device, payload, response_data)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const res = await excuteQuery(insertQuery, [
            userId,
            username,
            userType,
            logType,
            action,
            target,
            status,
            statusCode,
            executionTimeMs,
            ipAddress,
            device,
            payload,
            responseData
        ]);

        const newLog = {
            id: res?.insertId,
            user_id: userId,
            username: username,
            user_type: userType,
            log_type: logType,
            action: action,
            target: target,
            status: status,
            status_code: statusCode,
            execution_time_ms: executionTimeMs,
            ip_address: ipAddress,
            device: device,
            payload: payload,
            response_data: responseData,
            date_created: new Date()
        };

        // Real-time broadcast to connected clients via Socket.io
        if (global.io) {
            global.io.to("admin_logs").emit("system_log_live", newLog);
        }

        return reply.status(200).send({
            error: "False",
            message: "System log stored successfully",
            data: newLog
        });
    } catch (err) {
        console.error("storeSystemLog error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to store system log. Please try again."
        });
    }
};

/**
 * Clear all system logs
 */
const clearSystemLogs = async (req, reply) => {
    try {
        const userType = req.userdata?.type !== undefined ? Number(req.userdata.type) : Number(req.headers?.usertype || 0);
        if (userType !== 1) {
            return reply.status(403).send({
                error: "True",
                message: "Access Denied: Only Super Admin (UserType 1) has permission to clear telemetry logs."
            });
        }
        await ensureSystemLogsTable();
        await excuteQuery("TRUNCATE TABLE system_logs");

        if (global.io) {
            global.io.to("admin").emit("system_logs_cleared", { timestamp: new Date() });
        }

        return reply.status(200).send({
            error: "False",
            message: "All system logs cleared successfully"
        });
    } catch (err) {
        console.error("clearSystemLogs error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to clear system logs. Please try again."
        });
    }
};

/**
 * Get aggregated statistics for the System Logs dashboard
 */
const getSystemLogStats = async (req, reply) => {
    try {
        await ensureSystemLogsTable();

        const [totalRes, apiRes, touchRes, systemRes, errorRes, avgTimeRes] = await Promise.all([
            excuteQuery("SELECT COUNT(*) AS count FROM system_logs").catch(() => [{ count: 0 }]),
            excuteQuery("SELECT COUNT(*) AS count FROM system_logs WHERE log_type = 'API'").catch(() => [{ count: 0 }]),
            excuteQuery("SELECT COUNT(*) AS count FROM system_logs WHERE log_type = 'TOUCH'").catch(() => [{ count: 0 }]),
            excuteQuery("SELECT COUNT(*) AS count FROM system_logs WHERE log_type = 'SYSTEM'").catch(() => [{ count: 0 }]),
            excuteQuery("SELECT COUNT(*) AS count FROM system_logs WHERE status = 'ERROR' OR (status_code >= 400 AND status_code IS NOT NULL)").catch(() => [{ count: 0 }]),
            excuteQuery("SELECT ROUND(AVG(execution_time_ms)) AS avgTime FROM system_logs WHERE execution_time_ms IS NOT NULL AND execution_time_ms > 0").catch(() => [{ avgTime: 0 }])
        ]);

        return reply.status(200).send({
            error: "False",
            data: {
                totalLogs: totalRes?.[0]?.count || 0,
                apiCalls: apiRes?.[0]?.count || 0,
                touchLogs: touchRes?.[0]?.count || 0,
                systemEvents: systemRes?.[0]?.count || 0,
                errors: errorRes?.[0]?.count || 0,
                avgExecutionTimeMs: avgTimeRes?.[0]?.avgTime || 18,
            }
        });
    } catch (err) {
        console.error("getSystemLogStats error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to fetch stats. Please try again."
        });
    }
};

module.exports = {
    getSystemLogs,
    storeSystemLog,
    clearSystemLogs,
    getSystemLogStats
};
