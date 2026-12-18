const R = require("./ResumeCheck");

// Resume Check: the 3-step AI review of a resume against a job (access is checked in the handler).
function resumeCheckRoutes(fastify, options, done) {
    fastify.post("/resumeCheck", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, R.RunResumeCheck);
    done();
}
module.exports = resumeCheckRoutes;
