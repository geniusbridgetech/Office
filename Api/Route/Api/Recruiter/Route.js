const R = require("./Recruiter");

/** A recruiter's own candidates (login required; each person sees only theirs). */
function recruiterRoutes(fastify, options, done) {
    fastify.post("/getMyCandidates", R.GetMyCandidates);
    done();
}

module.exports = recruiterRoutes;
