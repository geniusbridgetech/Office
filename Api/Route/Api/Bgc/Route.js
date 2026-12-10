const B = require("./StaffBgc");

/** Staff background checks: HR sends a staff profile to BGC, BGC passes or fails it, the result goes back. */
function bgcRoutes(fastify, options, done) {
    fastify.post("/getStaffBgc", B.GetStaffBgc);
    fastify.post("/setBgcCandidates", B.SetBgcCandidates);
    fastify.post("/getBgcLockStatus", B.GetBgcLockStatus);
    fastify.post("/setBgcPassword", B.SetBgcPassword);
    fastify.post("/unlockBgcCandidates", { config: { rateLimit: { max: 10, timeWindow: "5 minutes" } } }, B.UnlockBgcCandidates);
    fastify.post("/sendStaffBgc", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, B.SendStaffBgc);
    fastify.post("/updateStaffBgc", B.UpdateStaffBgc);
    done();
}

module.exports = bgcRoutes;
