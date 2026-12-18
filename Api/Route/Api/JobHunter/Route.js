const H = require("./JobHunter");

// AI Job Hunter: rate jobs out of 5 for a CV and prepare the ones worth applying to (access is checked in each handler).
function jobHunterRoutes(fastify, options, done) {
    fastify.post("/autoApplyAiStatus", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, H.AiStatus);
    fastify.post("/autoApplyBrief", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, H.Brief);
    fastify.post("/autoApplyBriefSave", H.BriefSave);
    fastify.post("/autoApplyRunHistory", H.RunHistory);
    fastify.post("/autoApplyCandidates", H.Candidates);
    fastify.post("/autoApplyStep", { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } }, H.ApplyStep);
    fastify.post("/autoApplyResult", H.ApplyResult);
    fastify.post("/autoApplyApplyCv", H.ApplyCvFile);
    fastify.post("/autoApplyTailor", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, H.Tailor);
    fastify.post("/autoApplyDocsSave", H.DocsSave);
    fastify.post("/autoApplyDocs", H.Docs);
    fastify.post("/autoApplyRunBrief", { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } }, H.RunBrief);
    fastify.post("/jobHuntList", H.HuntList);
    fastify.post("/jobHuntRate", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, H.HuntRate);
    fastify.post("/jobHuntPrepare", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, H.HuntPrepare);
    fastify.post("/jobHuntStatus", H.HuntStatus);
    done();
}
module.exports = jobHunterRoutes;
