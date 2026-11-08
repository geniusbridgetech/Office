const fp = require("fastify-plugin");

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("preValidation", function (request, reply, done) {
        try {
            if (!request.body?.data) {
                return reply.send({
                    error: "True",
                    message: "Invalid request body!",
                });
            }

            const { name, email, subject, message } = request.body.data;


            // 🔹 Validate Server
            if (!name?.trim()) {
                return reply.send({
                    error: "True",
                    message: "Invalid Name!",
                });
            }

            if (!email?.trim()) {
                return reply.send({
                    error: "True",
                    message: "Invalid Email!",
                });
            }

            if (!subject?.trim()) {
                return reply.send({
                    error: "True",
                    message: "Invalid Subject!",
                });
            }

            if (!message?.trim()) {
                return reply.send({
                    error: "True",
                    message: "Invalid Message!",
                });
            }

            done(); // ✅ Continue to route
        } catch (err) {
            console.error("Validation Error:", err);
            return reply.status(500).send({
                error: true,
                message: "Internal Server Error",
            });
        }
    });

    next();
});