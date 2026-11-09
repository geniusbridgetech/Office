const { requireTeam } = require("../../../Utils/Security");
const CandidateController = require("./Candidate");

function candidateRoutes(fastify, options, done) {
    // Candidates / resumes: Admin, HR, Managers and the Resume department
    fastify.addHook("preHandler", requireTeam("RESUME", { allowUnassigned: true }));

    fastify.post("/getCandidates", CandidateController.GetCandidates);
    fastify.post("/createCandidate", CandidateController.CreateCandidate);
    fastify.post("/editCandidate", CandidateController.EditCandidate);
    fastify.post("/deleteCandidate", CandidateController.DeleteCandidate);
    done();
}

module.exports = candidateRoutes;
