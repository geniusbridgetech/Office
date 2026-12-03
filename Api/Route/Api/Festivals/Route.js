const F = require("./Festivals");

/** Festival themes: the festival to show today (everyone), and the list and settings (Admin and HR). */
function festivalRoutes(fastify, options, done) {
    fastify.post("/getActiveFestival", F.GetActiveFestival);
    fastify.post("/getFestivals", F.GetFestivals);
    fastify.post("/saveFestival", F.SaveFestival);
    fastify.post("/toggleFestival", F.ToggleFestival);
    fastify.post("/deleteFestival", F.DeleteFestival);
    fastify.post("/saveFestivalSettings", F.SaveFestivalSettings);
    done();
}

module.exports = festivalRoutes;
