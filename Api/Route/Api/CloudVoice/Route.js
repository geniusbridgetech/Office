const C = require("./CloudVoice");
const { GetCallingNumbers } = require("./CallingNumber");

/** GBT Cloud Voice: the Admin's on/off switch per person, and the phone sign-in for the Phone screen. */
function cloudVoiceRoutes(fastify, options, done) {
    fastify.post("/setCloudVoice", C.SetCloudVoice);
    fastify.post("/getCloudVoiceSession", C.GetCloudVoiceSession);
    fastify.post("/getCallingNumbers", GetCallingNumbers);
    done();
}

module.exports = cloudVoiceRoutes;
