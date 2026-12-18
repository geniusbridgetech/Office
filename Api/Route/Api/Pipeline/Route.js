const P = require("./Pipeline");
const PAY = require("./PayLinks");

// Candidate pipeline: Sales → Compliance → Resume → Marketing → Placed → Completed.
// Per-stage/department permissions are enforced inside each handler.
function pipelineRoutes(fastify, options, done) {
    fastify.post("/getPipeline", P.GetPipeline);
    fastify.post("/getPipelineCandidate", P.GetPipelineCandidate);
    fastify.post("/createPipelineCandidate", P.CreatePipelineCandidate);
    fastify.post("/updatePipelineCandidate", P.UpdatePipelineCandidate);
    fastify.post("/movePipelineCandidate", P.MovePipelineCandidate);
    fastify.post("/moveToPlacement", P.MoveToPlacement); // Admin, Sub Admin, Managers, Sales team (checked inside)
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
    // Stripe payment links (the candidate's page is in payPublicRoutes)
    const limited = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };
    fastify.post("/payLinks", PAY.PayLinks);
    fastify.post("/payLinksRecent", PAY.PayLinksRecent);
    fastify.post("/payCandidates", PAY.PayCandidates);
    fastify.post("/payLinkCreate", limited, PAY.PayLinkCreate);
    fastify.post("/payLinkCancel", PAY.PayLinkCancel);
    fastify.post("/paySettings", PAY.PaySettings);
    fastify.post("/paySettingsSave", limited, PAY.PaySettingsSave);
    PAY.start();
    done();
}

/** The candidate's payment link: no login (the app's EntryKey only), rate-limited per visitor. */
function payPublicRoutes(fastify, options, done) {
    fastify.register(require("../../../Middleware/Accesskey"));
    const limit = (max, timeWindow) => ({ config: { rateLimit: { max, timeWindow, keyGenerator: (req) => req.ip } } });
    fastify.post("/payInfo", { ...limit(120, "5 minutes"), handler: PAY.PayInfo });
    fastify.post("/payStart", { ...limit(20, "10 minutes"), handler: PAY.PayStart });
    done();
}

module.exports = pipelineRoutes;
module.exports.public = payPublicRoutes;
