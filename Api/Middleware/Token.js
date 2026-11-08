const fp = require("fastify-plugin");
const jwt = require("jsonwebtoken");
const { excuteQuery } = require("../Database/db");

const unauthorized = (reply, message) =>
    reply.code(401).send({ error: "True", message, logout: 1 });

/**
 * Verifies a login token: valid signature, has an expiry, not expired,
 * and still the current token stored for that user.
 * Returns the user row or null. Shared with Socket.io auth.
 */
const authenticate = async ({ id, token, username }) => {
    if (!token || !id) return null;

    let decoded;
    try {
        decoded = jwt.verify(String(token), process.env.JWT_KEY);
    } catch (e) {
        return null;
    }
    // Tokens issued before expiry was introduced have no `exp` – force a fresh login
    if (!decoded?.exp || String(decoded.id ?? decoded.userId) !== String(id)) return null;

    const params = [id, token];
    let query = "SELECT * FROM user WHERE id = ? AND token = ?";
    if (username) {
        query += " AND username = ?";
        params.push(username);
    }
    const rows = await excuteQuery(query + " LIMIT 1", params);
    return rows?.[0] || null;
};

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("preValidation", async function (request, reply) {
        try {
            const { id, token, username } = request.headers;
            const user = await authenticate({ id, token, username });

            if (!user) {
                return unauthorized(reply, "Session expired or invalid. Please log in again.");
            }
            if (Number(user.status) === 2) {
                return unauthorized(reply, "User account has been deleted. Please contact Admin.");
            }
            if (Number(user.status) === 0) {
                return unauthorized(reply, "User is Deactive Contact Admin !");
            }

            request.userdata = user;
            request.type = user.type;
        } catch (err) {
            console.error("Token Middleware Error:", err);
            return reply.code(500).send({
                error: "True",
                message: "something went wrong please try again",
                logout: 1,
            });
        }
    });

    next();
});

module.exports.authenticate = authenticate;
