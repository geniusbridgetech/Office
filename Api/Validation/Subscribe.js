const fp = require("fastify-plugin");

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("preValidation", function (request, reply, done) {
        try {
            const email = request.body?.data?.email;

            // ✅ Check email exists
            if (!email) {
                return reply.send({
                    error: "True",
                    message: "Email is required!",
                });
            }

            // ✅ Validate email format
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

            if (!emailRegex.test(email)) {
                return reply.send({
                    error: "True",
                    message: "Invalid email format!",
                });
            }

            done(); // ✅ continue

        } catch (err) {
            console.error("Validation Error:", err);
            return reply.status(500).send({
                error: "True",
                message: "Internal Server Error",
            });
        }
    });

    next();
});