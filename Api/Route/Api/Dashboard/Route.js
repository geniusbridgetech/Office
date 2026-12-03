const D = require("./Dashboard");

/** The dashboard: what matters to the person signed in (their role decides the blocks). */
function dashboardRoutes(fastify, options, done) {
    fastify.post("/getMyDashboard", D.GetMyDashboard);
    done();
}

module.exports = dashboardRoutes;
