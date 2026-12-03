const R = require("./Reports");

/** Daily work reports: staff submit, Admin / HR / Managers read. */
function reportRoutes(fastify, options, done) {
    fastify.post("/getMyWorkReport", R.GetMyWorkReport);
    fastify.post("/saveWorkReport", R.SaveWorkReport);
    fastify.post("/getWorkReports", R.GetWorkReports);
    fastify.post("/getWorkReportHistory", R.GetWorkReportHistory);
    fastify.post("/getCandidateReportHistory", R.GetCandidateReportHistory);
    done();
}

module.exports = reportRoutes;
