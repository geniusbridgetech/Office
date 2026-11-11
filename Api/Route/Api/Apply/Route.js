const A = require("./Apply");
const Q = require("./Queue");
const AI = require("./AiAnswers");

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
    // Auto Apply Queue
    fastify.post("/addToApplyQueue", Q.AddToQueue);
    fastify.post("/getApplyQueue", Q.GetQueue);
    fastify.post("/nextApplyQueueItem", Q.NextQueueItem);
    fastify.post("/updateApplyQueueItem", Q.UpdateQueueItem);
    fastify.post("/manageApplyQueue", Q.ManageQueue);
    // Paid AI option
    fastify.post("/getApplyPlan", AI.GetApplyPlan);
    fastify.post("/getAiSettings", AI.GetAiSettings);
    fastify.post("/saveAiSettings", AI.SaveAiSettings);
    fastify.post("/setApplyUserPlan", AI.SetUserPlan);
    fastify.post("/aiAnswerQuestions", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, AI.AiAnswerQuestions);
    done();
}

module.exports = applyRoutes;
