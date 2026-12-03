const L = require("./Leads");
const A = require("./Automation");

/** LinkedIn leads & Sales-only LinkedIn automation routes. */
function leadRoutes(fastify, options, done) {
    fastify.post("/getLeadDay", L.GetLeadDay);
    fastify.post("/draftLeadNote", L.DraftLeadNote);
    fastify.post("/saveLead", L.SaveLead);
    fastify.post("/updateLead", L.UpdateLead);
    fastify.post("/moveLeadToSales", L.MoveLeadToSales);
    fastify.post("/getLeadReport", L.GetLeadReport);

    // Sales-only LinkedIn Automation & Seat Tracking
    fastify.post("/automation/getState", A.GetAutomationState);
    fastify.post("/automation/saveSettings", A.SaveAutomationSettings);
    fastify.post("/automation/startSeat", A.StartSeat);
    fastify.post("/automation/pauseSeat", A.PauseSeat);
    fastify.post("/automation/resumeSeat", A.ResumeSeat);
    fastify.post("/automation/stopSeat", A.StopSeat);
    fastify.post("/automation/loginSeat", A.LoginSeat);
    fastify.post("/automation/worker/heartbeat", A.WorkerHeartbeat);
    fastify.post("/automation/worker/lead", A.WorkerLead);
    fastify.post("/automation/worker/reply", A.WorkerReply);
    done();
}

module.exports = leadRoutes;
