const A = require("./AppLock");

/** Desktop app close password (login required; an Admin changes it). */
function appLockRoutes(fastify, options, done) {
    fastify.post("/getAppLock", A.GetAppLock);
    fastify.post("/setAppClosePassword", A.SetAppClosePassword);
    fastify.post("/verifyAppClosePassword", A.VerifyAppClosePassword);
    fastify.post("/getCompanyTimeZone", A.GetCompanyTimeZone);
    fastify.post("/setCompanyTimeZone", A.SetCompanyTimeZone);
    fastify.post("/getWorkspaceBrand", A.GetWorkspaceBrand);
    fastify.post("/setWorkspaceBrand", A.SetWorkspaceBrand);
    done();
}

module.exports = appLockRoutes;
