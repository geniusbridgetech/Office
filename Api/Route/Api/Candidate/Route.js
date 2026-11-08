const CandidateController = require("./Candidate");

function candidateRoutes(fastify, options, done) {
    fastify.post("/getCandidates", CandidateController.GetCandidates);
    fastify.post("/loadCandidates", CandidateController.GetCandidates);
    fastify.post("/getResumes", CandidateController.GetCandidates);
    fastify.post("/createCandidate", CandidateController.CreateCandidate);
    fastify.post("/addCandidate", CandidateController.CreateCandidate);
    fastify.post("/editCandidate", CandidateController.EditCandidate);
    fastify.post("/updateCandidate", CandidateController.EditCandidate);
    fastify.post("/deleteCandidate", CandidateController.DeleteCandidate);
    done();
}

module.exports = candidateRoutes;
