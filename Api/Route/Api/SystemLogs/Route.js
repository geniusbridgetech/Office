const { requireRole } = require("../../../Utils/Security");
const SystemLogsController = require("./SystemLogs");

function systemLogsRoutes(fastify, options, done) {
    // Read logs
    fastify.post("/system_logs", { preHandler: requireRole(1) }, SystemLogsController.getSystemLogs);
    fastify.get("/system_logs", { preHandler: requireRole(1) }, SystemLogsController.getSystemLogs);

    // Store custom/client/touch log
    fastify.post("/system_log_store", SystemLogsController.storeSystemLog);

    // Clear logs
    fastify.post("/system_logs_clear", { preHandler: requireRole(1) }, SystemLogsController.clearSystemLogs);

    // Stats
    fastify.post("/system_logs_stats", { preHandler: requireRole(1) }, SystemLogsController.getSystemLogStats);

    done();
}

module.exports = systemLogsRoutes;
