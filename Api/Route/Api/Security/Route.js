const S = require("./Security");

/** Suspicious activity: the app reports forced developer tools; Admins review and clear. */
function securityRoutes(fastify, options, done) {
    fastify.post("/reportSecurityEvent", S.ReportSecurityEvent);
    fastify.post("/getMySecurityStatus", S.GetMySecurityStatus);
    fastify.post("/getSecurityFlags", S.GetSecurityFlags);
    fastify.post("/getSecurityPeople", S.GetSecurityPeople);
    fastify.post("/flagUser", S.FlagUser);
    fastify.post("/clearSecurityFlag", S.ClearSecurityFlag);
    done();
}

module.exports = securityRoutes;
