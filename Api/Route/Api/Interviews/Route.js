const I = require("./Interviews");
const T = require("./Tasks");

/** Candidates' job interviews (Managers / Admin add them; the candidate sees their own) and the candidate's daily report. */
function interviewRoutes(fastify, options, done) {
    fastify.post("/getCandidateInterviews", I.GetCandidateInterviews);
    fastify.post("/saveCandidateInterview", I.SaveCandidateInterview);
    fastify.post("/deleteCandidateInterview", I.DeleteCandidateInterview);
    fastify.post("/getMyDailyReports", I.GetMyDailyReports);
    // Pending tasks for candidates (availability for a new interview time, questions, confirmations)
    fastify.post("/getCandidateTasks", T.GetCandidateTasks);
    fastify.post("/getMyPendingTaskCount", T.GetMyPendingTaskCount);
    fastify.post("/saveCandidateTask", T.SaveCandidateTask);
    fastify.post("/deleteCandidateTask", T.DeleteCandidateTask);
    fastify.post("/respondCandidateTask", T.RespondCandidateTask);
    done();
}

module.exports = interviewRoutes;
