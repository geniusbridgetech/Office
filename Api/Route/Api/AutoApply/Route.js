const A = require("./AutoApply");

// Auto Apply: upload a CV, read every detail out of it and keep a summary. Access is checked in each handler.
function autoApplyRoutes(fastify, options, done) {
    fastify.post("/autoApplyUploadCv", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, A.UploadCv);
    fastify.post("/autoApplyListCvs", A.ListCvs);
    fastify.post("/autoApplyGetCv", A.GetCv);
    fastify.post("/autoApplyCvFile", A.CvFile);
    fastify.post("/autoApplyDeleteCv", A.DeleteCv);
    fastify.post("/autoApplyLinkGmail", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, A.LinkGmail);
    fastify.post("/autoApplyUnlinkGmail", A.UnlinkGmail);
    fastify.post("/autoApplySetGmail", A.SetGmail);
    fastify.post("/autoApplyFindJobs", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, A.FindJobs);
    fastify.post("/autoApplyJobSources", A.GetJobSources);
    fastify.post("/autoApplySaveJobSources", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, A.SaveJobSources);
    fastify.post("/autoApplyListSites", A.ListSites);
    fastify.post("/autoApplyAddSite", A.AddSite);
    fastify.post("/autoApplyUpdateSite", A.UpdateSite);
    done();
}
module.exports = autoApplyRoutes;
