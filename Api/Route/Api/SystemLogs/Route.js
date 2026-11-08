const SystemLogsController = require("./SystemLogs");

function systemLogsRoutes(fastify, options, done) {
    // Read logs
    fastify.post("/system_logs", SystemLogsController.getSystemLogs);
    fastify.get("/system_logs", SystemLogsController.getSystemLogs);

    // Store custom/client/touch log
    fastify.post("/system_log_store", SystemLogsController.storeSystemLog);

    // Clear logs
    fastify.post("/system_logs_clear", SystemLogsController.clearSystemLogs);

    // Stats
    fastify.post("/system_logs_stats", SystemLogsController.getSystemLogStats);

    done();
}

module.exports = systemLogsRoutes;
