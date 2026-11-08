const { requireRole } = require("../../../Utils/Security");
const CandidateController = require("./Candidate");

function candidateRoutes(fastify, options, done) {
    // Candidates / resumes: Admin, HR and Managers only
    fastify.addHook("preHandler", requireRole(1, 2, 3));

    fastify.post("/getCandidates", CandidateController.GetCandidates);
    fastify.post("/createCandidate", CandidateController.CreateCandidate);
    fastify.post("/editCandidate", CandidateController.EditCandidate);
    fastify.post("/deleteCandidate", CandidateController.DeleteCandidate);
    done();
}

module.exports = candidateRoutes;
