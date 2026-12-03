const fp = require("fastify-plugin");
const jwt = require("jsonwebtoken");
const { excuteQuery } = require("../Database/db");
const tenant = require("../Database/tenant");
const workspaces = require("../Database/workspaces");
const Sessions = require("../Utils/Sessions");

const unauthorized = (reply, message) =>
    reply.code(401).send({ error: "True", message, logout: 1 });

/**
 * Verifies a login token: valid signature, has an expiry, not expired,
 * and still the current token stored for that user.
 * Returns the user row or null. Shared with Socket.io auth.
 */
const authenticate = async ({ id, token, username, ip }) => {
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

    // Meeting guest: a short-lived pass for ONE meeting. No account, nothing in the database.
    if (decoded.guest) {
        const guest = { id: Number(decoded.gid), username: "GUEST", name: `${decoded.name} (Guest)`, type: 9, status: 1, guest: true, guest_code: decoded.code };
        Object.defineProperty(guest, "workspace", { value: ws, enumerable: false });
        return guest;
    }

    // Device tokens carry a session id: valid while that device is signed in (Profile menu → Devices).
    // Older tokens (no sid) must still be the token stored on the user.
    const sid = decoded.sid ? String(decoded.sid) : null;
    const params = sid ? [id] : [id, token];
    let query = sid ? "SELECT * FROM user WHERE id = ?" : "SELECT * FROM user WHERE id = ? AND token = ?";
    if (username) {
        query += " AND username = ?";
        params.push(username);
    }
    const rows = await tenant.run(ws, () => excuteQuery(query + " LIMIT 1", params));
    const user = rows?.[0];
    if (!user) return null;
    if (sid && !(await tenant.run(ws, () => Sessions.valid(sid, user.id, ip)))) return null;
    Object.defineProperty(user, "sid", { value: sid, enumerable: false });
    Object.defineProperty(user, "workspace", { value: ws, enumerable: false });
    return user;
};

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("preValidation", async function (request, reply) {
        try {
            const { id, token, username } = request.headers;
            const user = await authenticate({ id, token, username, ip: request.ip });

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

            // Meeting guests: only what the meeting screen needs, and only for their own meeting
            if (user.guest) {
                const path = String(request.routeOptions?.url || request.url || "").split("?")[0];
                const d = request.body?.data || {};
                const okPath = path === "/getCallConfig" || path === "/system_log_store" || (path === "/getMeeting" && String(d.code || "").toLowerCase().trim() === user.guest_code);
                if (!okPath) return reply.code(403).send({ error: "True", message: "Guests can only join their meeting." });
            }

            // Candidates may only use their portal, chat with their own staff, mail and their files
            if (Number(user.type) === 5) {
                const path = String(request.routeOptions?.url || request.url || "").split("?")[0];
                if (!require("../Route/Api/Portal/Portal").CANDIDATE_ROUTES.has(path)) {
                    return reply.code(403).send({ error: "True", message: "This isn't available for candidate accounts." });
                }
                // and only edit their own profile
                if (path === "/editUser" && Number((request.body?.data || {}).id) !== Number(user.id)) {
                    return reply.code(403).send({ error: "True", message: "You can only edit your own profile." });
                }
            }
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
