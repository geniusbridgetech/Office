const P = require("./Progress");

/** Candidate progress: log updates on a candidate, and the daily progress report. */
function progressRoutes(fastify, options, done) {
    fastify.post("/getCandidateProgress", P.GetCandidateProgress);
    fastify.post("/searchProgressCandidates", P.SearchProgressCandidates);
    fastify.post("/saveCandidateUpdates", P.SaveCandidateUpdates);
    fastify.post("/deleteCandidateUpdate", P.DeleteCandidateUpdate);
    fastify.post("/getCandidateUpdates", P.GetCandidateUpdates);
    done();
}

module.exports = progressRoutes;
