const fp = require("fastify-plugin");
const { excuteQuery } = require("../Database/db");

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("preValidation", async function (request, reply) {
        try {
            const { id, token, username } = request.headers;

            let query = "SELECT * FROM user WHERE id = ? and token = ? and username = ?";
            let data = [id, token, username];

            const r = await excuteQuery(query, data);

            if (r && r.length > 0) {
                if (r[0].status === 2) {
                    return reply.send({
                        error: "True",
                        message: "User account has been deleted. Please contact Admin.",
                        logout: 1,
                    });
                }
                if (r[0].status === 0) {
                    return reply.send({
                        error: "True",
                        message: "User is Deactive Contact Admin !",
                        logout: 1,
                    });
                }

                request.userdata = r[0];
                request.type = r[0].type;
            } else {
                return reply.send({
                    error: "True",
                    message: "Invalid User Authentication !",
                    logout: 1,
                });
            }
        } catch (err) {
            console.error("Token Middleware Error:", err);
            return reply.send({
                error: "True",
                message: "something went wrong please try again",
                logout: 1,
            });
        }
    });

    next();
});
