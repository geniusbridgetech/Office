const EntryKey = "bc21e6484530fc9d0313cb816b733396"; // ONE MD5
const fp = require("fastify-plugin");
module.exports = fp(function (fastify, options, next) {
    fastify.addHook("onRequest", async (request, reply) => {
        try {

            if (request.headers.entrykey == EntryKey) {
                // Continue processing
                return;
            } else {
                reply.status(401).send({
                    error: "True",
                    message: "Invalid EntryKey !!!",
                });
            }
        } catch (err) {
            fastify.log.error(err);
            reply.status(500).send({
                error: "True",
                message: "Something went wrong, please try again",
            });
        }
    });

    next();
});
