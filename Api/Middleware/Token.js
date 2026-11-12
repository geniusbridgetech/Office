const fp = require("fastify-plugin");
const jwt = require("jsonwebtoken");
const { excuteQuery } = require("../Database/db");
const tenant = require("../Database/tenant");
const workspaces = require("../Database/workspaces");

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

    // The token says which workspace (database) the account lives in
    const ws = await workspaces.byId(decoded.ws || tenant.MAIN_ID).catch(() => null);
    if (!ws || ws.status !== 1) return null;

    const params = [id, token];
    let query = "SELECT * FROM user WHERE id = ? AND token = ?";
    if (username) {
        query += " AND username = ?";
        params.push(username);
    }
    const rows = await tenant.run(ws, () => excuteQuery(query + " LIMIT 1", params));
    const user = rows?.[0];
    if (!user) return null;
    Object.defineProperty(user, "workspace", { value: ws, enumerable: false });
    return user;
};

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("preValidation", async function (request, reply) {
        try {
            const { id, token, username } = request.headers;
            const user = await authenticate({ id, token, username });

            if (!user || user.workspace.id !== tenant.current().id) {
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
