const P = require("./Pipeline");

// Candidate pipeline: Sales → Compliance → Resume → Marketing → Placed → Completed.
// Per-stage/department permissions are enforced inside each handler.
function pipelineRoutes(fastify, options, done) {
    fastify.post("/getPipeline", P.GetPipeline);
    fastify.post("/getPipelineCandidate", P.GetPipelineCandidate);
    fastify.post("/createPipelineCandidate", P.CreatePipelineCandidate);
    fastify.post("/updatePipelineCandidate", P.UpdatePipelineCandidate);
    fastify.post("/movePipelineCandidate", P.MovePipelineCandidate);
    fastify.post("/assignRecruiter", P.AssignRecruiter);
    fastify.post("/assignCandidates", P.AssignCandidates);
    fastify.post("/getCandidateAssignment", P.GetCandidateAssignment);
    fastify.post("/setCandidateAssignees", P.SetCandidateAssignees);
    fastify.post("/getRecruiters", P.GetRecruiters);
    fastify.post("/addPipelinePayment", P.AddPipelinePayment);
    fastify.post("/deletePipelinePayment", P.DeletePipelinePayment);
    fastify.post("/addPipelineSubmission", P.AddPipelineSubmission);
    fastify.post("/savePipelineBgc", P.SavePipelineBgc);
    fastify.post("/getPipelineBgc", P.GetPipelineBgc);
    done();
}

module.exports = pipelineRoutes;
