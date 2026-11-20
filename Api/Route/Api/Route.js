// Middleware & Modular Sub-Route Registration
function itemRoutes(fastify, options, done) {
    fastify.register(require("../../Middleware/Accesskey"));
    fastify.register(require("../../Middleware/Token"));

    // Modular Feature Routers (Cleanly separated components)
    fastify.register(require("./Home/Route"));
    fastify.register(require("./User/Route"));
    fastify.register(require("./Salary/Route"));
    fastify.register(require("./Attendance/Route"));
    fastify.register(require("./Shift/Route"));
    fastify.register(require("./Sales/Route"));
    fastify.register(require("./Candidate/Route"));
    fastify.register(require("./Marketing/Route"));
    fastify.register(require("./Chat/Route"));
    fastify.register(require("./SystemLogs/Route"));
    fastify.register(require("./Pipeline/Route"));
    fastify.register(require("./Apply/Route"));
    fastify.register(require("./Office/Route"));
    fastify.register(require("./Portal/Route"));
    fastify.register(require("./Playbooks/Route"));

    done();
}

module.exports = itemRoutes;
