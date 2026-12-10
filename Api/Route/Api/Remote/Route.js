const R = require("./Remote");

/** Remote connect and PC activity (Admins, and Managers for read-only when an Admin allows it). */
function remoteRoutes(fastify, options, done) {
    fastify.post("/getRemoteSettings", R.GetRemoteSettings);
    fastify.post("/saveRemoteSettings", R.SaveRemoteSettings);
    fastify.post("/getDeviceActivity", R.GetDeviceActivity);
    fastify.post("/getRemoteLog", R.GetRemoteLog);
    fastify.post("/getActivityAccess", R.GetActivityAccess);
    fastify.post("/getDayActivity", R.GetDayActivity);
    done();
}

module.exports = remoteRoutes;
