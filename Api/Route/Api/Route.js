// Middleware & Modular Sub-Route Registration
function itemRoutes(fastify, options, done) {
    // Common API Middleware
    fastify.register(require("../../Middleware/isEmty"));
    fastify.register(require("../../Middleware/Accesskey"));
    fastify.register(require("../../Middleware/Token"));

    // Modular Feature Routers (Cleanly separated components)
    fastify.register(require("./Home/Route"));
    fastify.register(require("./User/Route"));
    fastify.register(require("./Salary/Route"));
    fastify.register(require("./Attendance/Route"));
    fastify.register(require("./Sales/Route"));
    fastify.register(require("./Candidate/Route"));
    fastify.register(require("./Marketing/Route"));
    fastify.register(require("./Chat/Route"));
    fastify.register(require("./SystemLogs/Route"));

    done();
}

module.exports = itemRoutes;
