const W = require("./Website");

const limitError = (req, context) => ({
    statusCode: 429,
    error: "True",
    message: `Too many requests. Please try again in ${context.after}.`,
});
const limit = (max, timeWindow) => ({ config: { rateLimit: { max, timeWindow, keyGenerator: (req) => req.ip, errorResponseBuilder: limitError } } });

/** Public website endpoints: no login, the website's EntryKey only, every route rate-limited per visitor. */
function websiteRoutes(fastify, options, done) {
    fastify.register(require("../../Middleware/Accesskey"));

    fastify.post("/siteReviews", { ...limit(120, "5 minutes"), handler: W.SiteReviews });
    fastify.post("/siteReviewDraft", { ...limit(8, "10 minutes"), handler: W.SiteReviewDraft });
    fastify.post("/siteReviewSubmit", { ...limit(6, "1 hour"), handler: W.SiteReviewSubmit });
    fastify.post("/siteContact", { ...limit(5, "10 minutes"), handler: W.SiteContact });
    fastify.post("/siteConsultation", { ...limit(5, "10 minutes"), handler: W.SiteConsultation });
    fastify.post("/siteSubscribe", { ...limit(5, "10 minutes"), handler: W.SiteSubscribe });

    done();
}

/** GBT Office side (login required, Admin / HR / Managers only): website leads, applications and review approval. */
function websiteAdminRoutes(fastify, options, done) {
    fastify.post("/siteInbox", W.SiteInbox);
    fastify.post("/siteMessageHandled", W.SiteMessageHandled);
    fastify.post("/siteResume", W.SiteResume);
    fastify.post("/siteReviewModerate", W.SiteReviewModerate);
    done();
}

module.exports = websiteRoutes;
module.exports.admin = websiteAdminRoutes;
