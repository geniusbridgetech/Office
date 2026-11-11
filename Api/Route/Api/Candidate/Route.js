const { requireRole } = require("../../../Utils/Security");
const CandidateController = require("./Candidate");

function candidateRoutes(fastify, options, done) {
    // Resumes: everyone can view; staff (type 4) may only change the hiring status (checked in the handlers)
    fastify.addHook("preHandler", requireRole(1, 2, 3, 4));

    fastify.post("/getCandidates", CandidateController.GetCandidates);
    fastify.post("/createCandidate", CandidateController.CreateCandidate);
    fastify.post("/editCandidate", CandidateController.EditCandidate);
    fastify.post("/deleteCandidate", CandidateController.DeleteCandidate);
    done();
}

module.exports = candidateRoutes;
