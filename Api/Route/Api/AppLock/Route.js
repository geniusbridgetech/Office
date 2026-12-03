const A = require("./AppLock");

/** Desktop app close password (login required; an Admin changes it). */
function appLockRoutes(fastify, options, done) {
    fastify.post("/getAppLock", A.GetAppLock);
    fastify.post("/setAppClosePassword", A.SetAppClosePassword);
    fastify.post("/verifyAppClosePassword", A.VerifyAppClosePassword);
    done();
}

module.exports = appLockRoutes;
