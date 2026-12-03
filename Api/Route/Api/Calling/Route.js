const C = require("./Calling");

/** Calling (Global Alliance) for Admin: settings, company numbers and the call log (checked in each handler). */
function callingRoutes(fastify, options, done) {
    fastify.post("/getCalling", C.GetCalling);
    fastify.post("/saveCallingSettings", C.SaveCallingSettings);
    fastify.post("/saveCallingNumber", C.SaveCallingNumber);
    fastify.post("/deleteCallingNumber", C.DeleteCallingNumber);
    fastify.post("/logCall", C.LogCall);
    done();
}

module.exports = callingRoutes;
