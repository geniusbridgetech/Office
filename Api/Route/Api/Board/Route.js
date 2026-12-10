const B = require("./Board");

/** Team board on Home: each recruiter's candidates with role and time, like the office whiteboard. */
function boardRoutes(fastify, options, done) {
    fastify.post("/getTeamBoard", B.GetTeamBoard);
    fastify.post("/saveTeamBoardList", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, B.SaveTeamBoardList);
    done();
}

module.exports = boardRoutes;
