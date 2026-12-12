const { GetLiveOffice } = require("./LiveOffice");
const tenant = require("../../../Database/tenant");
// always GBT's own office (workspace 1): another business's staff are never shown on this page
const gbtOnly = (req, reply) => tenant.run(null, () => GetLiveOffice(req, reply));

const limitError = (req, context) => ({ statusCode: 429, error: "True", message: `Too many requests. Please try again in ${context.after}.` });
/** The live 3D office for the company website: no login (the app's EntryKey only), limited per visitor. */
function liveOfficePublicRoutes(fastify, options, done) {
    fastify.register(require("../../../Middleware/Accesskey"));
    fastify.post("/liveOffice", { config: { rateLimit: { max: 40, timeWindow: "5 minutes", keyGenerator: (req) => req.ip, errorResponseBuilder: limitError } }, handler: gbtOnly });
    done();
}

module.exports = liveOfficePublicRoutes;
