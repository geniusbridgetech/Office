const H = require("./Hiring");
const N = require("./Needs");

/** Hiring new staff: job cards, interviews, assessment, approval and the new login (permissions in the handlers). */
function hiringRoutes(fastify, options, done) {
    fastify.post("/getHiringCards", H.GetHiringCards);
    fastify.post("/getHiringBadge", H.GetHiringBadge);
    fastify.post("/getHiringCard", H.GetHiringCard);
    fastify.post("/createHiringCard", H.CreateHiringCard);
    fastify.post("/updateHiringCard", H.UpdateHiringCard);
    fastify.post("/hiringCvFile", H.HiringCvFile);
    fastify.post("/getInterviewers", H.GetInterviewers);
    fastify.post("/scheduleInterview", H.ScheduleInterview);
    fastify.post("/updateInterview", H.UpdateInterview);
    fastify.post("/submitHiringAssessment", H.SubmitAssessment);
    fastify.post("/decideHiring", H.DecideHiring);
    fastify.post("/closeHiringCard", H.CloseHiringCard);
    fastify.post("/hireFromCard", H.HireFromCard);
    // hiring needs: Admin / Managers tell HR which positions to fill and by when
    fastify.post("/getHiringNeeds", N.GetHiringNeeds);
    fastify.post("/saveHiringNeed", N.SaveHiringNeed);
    fastify.post("/updateHiringNeed", N.UpdateHiringNeed);
    done();
}

module.exports = hiringRoutes;
