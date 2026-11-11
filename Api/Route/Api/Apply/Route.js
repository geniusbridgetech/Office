const A = require("./Apply");

// Apply Assistant (Chrome extension + GBT Office screens). Per-candidate access is checked in each handler.
function applyRoutes(fastify, options, done) {
    fastify.post("/getApplyCandidates", A.GetApplyCandidates);
    fastify.post("/getApplyBundle", A.GetApplyBundle);
    fastify.post("/saveApplyProfile", A.SaveApplyProfile);
    fastify.post("/getAnswerBank", A.GetAnswerBank);
    fastify.post("/saveAnswer", A.SaveAnswer);
    fastify.post("/deleteAnswer", A.DeleteAnswer);
    fastify.post("/logJobApplication", A.LogJobApplication);
    fastify.post("/getJobApplications", A.GetJobApplications);
    fastify.post("/getJobApplication", A.GetJobApplication);
    done();
}

module.exports = applyRoutes;
