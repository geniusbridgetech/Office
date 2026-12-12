const B = require("./Board");

/** Team board on Home: each recruiter's candidates with role and time, like the office whiteboard. */
function boardRoutes(fastify, options, done) {
    fastify.post("/getTeamBoard", B.GetTeamBoard);
    fastify.post("/getTeamBoardTotals", B.GetTeamBoardTotals);
    fastify.post("/saveTeamBoardList", { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } }, B.SaveTeamBoardList);
    fastify.post("/getTeamBoardHistory", B.GetTeamBoardHistory);
    fastify.post("/moveTeamBoardLists", { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } }, B.MoveTeamBoardLists);
    fastify.post("/undoTeamBoardChange", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, B.UndoTeamBoardChange);
    done();
}

module.exports = boardRoutes;
