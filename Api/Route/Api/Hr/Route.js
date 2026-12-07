const H = require("./Hr");

/** HR desk (login required; each handler checks who may do what). */
function hrRoutes(fastify, options, done) {
    fastify.post("/getHrHome", H.GetHrHome);
    fastify.post("/getHrPeople", H.GetHrPeople);
    // Leave: anyone asks for their own; Admin, HR and Managers decide
    fastify.post("/getLeaveRequests", H.GetLeaveRequests);
    fastify.post("/saveLeaveRequest", H.SaveLeaveRequest);
    fastify.post("/decideLeaveRequest", H.DecideLeaveRequest);
    fastify.post("/cancelLeaveRequest", H.CancelLeaveRequest);
    // Resignation and exit: anyone resigns; Admin and HR decide and run the exit
    fastify.post("/getResignations", H.GetResignations);
    fastify.post("/saveResignation", H.SaveResignation);
    fastify.post("/withdrawResignation", H.WithdrawResignation);
    fastify.post("/decideResignation", H.DecideResignation);
    fastify.post("/saveExitChecklist", H.SaveExitChecklist);
    // Warnings, notices and announcements
    fastify.post("/getNotices", H.GetNotices);
    fastify.post("/saveNotice", H.SaveNotice);
    fastify.post("/readNotice", H.ReadNotice);
    fastify.post("/deleteNotice", H.DeleteNotice);
    // HR lists (read only)
    fastify.post("/getHrAttendance", H.GetHrAttendance);
    fastify.post("/getHrPerformance", H.GetHrPerformance);
    fastify.post("/getHrSalaries", H.GetHrSalaries);
    fastify.post("/getHrDocuments", H.GetHrDocuments);
    fastify.post("/getHrDailyReport", H.GetHrDailyReport);
    done();
}

module.exports = hrRoutes;
