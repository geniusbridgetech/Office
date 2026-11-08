var empty = require("is-empty");
const fp = require("fastify-plugin");

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("onRequest", function fp(request, reply, done) {
        try {
            if (empty(request.headers) == true) {
                return reply.send({
                    error: "True",
                    message: "Invalid Data !",
                });
            }
            done();
        } catch (err) {
            console.log(err);
            reply.send({
                error: "True",
                message: "Something went wrong, please try again",
            });
        }
    });
    next();
});
