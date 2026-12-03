const P = require("./Parents");

const limitError = (req, context) => ({
    statusCode: 429,
    error: "True",
    message: `Too many requests. Please try again in ${context.after}.`,
});
const limit = (max, timeWindow) => ({ config: { rateLimit: { max, timeWindow, keyGenerator: (req) => req.ip, errorResponseBuilder: limitError } } });

/** Parents (login required): plans, each person's consent status, the private video / signature files. */
function parentRoutes(fastify, options, done) {
    fastify.post("/getParentPlans", P.GetParentPlans);
    fastify.post("/getParentPlan", P.GetParentPlan);
    fastify.post("/saveParentPlan", P.SaveParentPlan);
    fastify.post("/deleteParentPlan", P.DeleteParentPlan);
    fastify.post("/resetParentConsent", P.ResetParentConsent);
    fastify.post("/renewParentLink", P.RenewParentLink);
    fastify.post("/parentConsentFile", P.ParentConsentFile);
    done();
}

/** The parent's private link: no login (the app's EntryKey only), every route rate-limited per visitor. */
function parentPublicRoutes(fastify, options, done) {
    fastify.register(require("../../../Middleware/Accesskey"));

    fastify.post("/parentConsentInfo", { ...limit(120, "5 minutes"), handler: P.ParentConsentInfo });
    // Per visitor address. Many phones share one address on mobile networks, so these are not set very low.
    fastify.post("/parentConsentVideo", { ...limit(40, "1 hour"), handler: P.ParentConsentVideo });
    fastify.post("/parentConsentSign", { ...limit(40, "1 hour"), handler: P.ParentConsentSign });
    fastify.post("/parentConsentDecline", { ...limit(40, "1 hour"), handler: P.ParentConsentDecline });

    done();
}

module.exports = parentRoutes;
module.exports.public = parentPublicRoutes;
