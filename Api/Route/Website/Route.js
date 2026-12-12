const W = require("./Website");
const B = require("./SiteBuilder");
const { requireRole } = require("../../Utils/Security");
const tenant = require("../../Database/tenant");
const host = require("./siteHost");

const limitError = (req, context) => ({
    statusCode: 429,
    error: "True",
    message: `Too many requests. Please try again in ${context.after}.`,
});
const limit = (max, timeWindow) => ({ config: { rateLimit: { max, timeWindow, keyGenerator: (req) => req.ip, errorResponseBuilder: limitError } } });

/**
 * Runs a public handler inside the workspace whose website the visitor is on (siteHost.js works that out from the
 * page's address). An address no workspace has chosen gets "no website here" and nothing is read or saved.
 */
const forSite = (handler) => async (req, reply) => {
    const ws = await host.resolve(req);
    if (!ws) return reply.code(404).send({ error: "True", message: "There is no website at this address.", data: { no_site: true } });
    return tenant.run(ws, () => handler(req, reply));
};

/** Public website endpoints: no login, the website's EntryKey only, every route rate-limited per visitor. */
function websiteRoutes(fastify, options, done) {
    fastify.register(require("../../Middleware/Accesskey"));
    require("./siteDomains").start(); // workspaces' own domains: remembered for the address check, looked at again a few times a day

    fastify.post("/siteReviews", { ...limit(120, "5 minutes"), handler: forSite(W.SiteReviews) });
    fastify.post("/siteReviewDraft", { ...limit(8, "10 minutes"), handler: forSite(W.SiteReviewDraft) });
    fastify.post("/siteReviewSubmit", { ...limit(6, "1 hour"), handler: forSite(W.SiteReviewSubmit) });
    fastify.post("/siteContact", { ...limit(5, "10 minutes"), handler: forSite(W.SiteContact) });
    fastify.post("/siteConsultation", { ...limit(5, "10 minutes"), handler: forSite(W.SiteConsultation) });
    fastify.post("/siteSubscribe", { ...limit(5, "10 minutes"), handler: forSite(W.SiteSubscribe) });
    // The design made live in GBT Office (Website → Design)
    fastify.post("/sitePublished", { ...limit(240, "5 minutes"), handler: forSite(B.SitePublished) });
    // The editor's preview of a draft: the key in the request says which workspace, not the address
    fastify.post("/sitePreview", { ...limit(240, "5 minutes"), handler: B.SitePreview });

    done();
}

/** GBT Office side (login required, Admin / HR / Managers only): website leads, applications and review approval. */
function websiteAdminRoutes(fastify, options, done) {
    fastify.post("/siteInbox", W.SiteInbox);
    fastify.post("/siteMessageHandled", W.SiteMessageHandled);
    fastify.post("/siteResume", W.SiteResume);
    fastify.post("/siteReviewModerate", W.SiteReviewModerate);

    // Website builder: Admin only (checked here and again inside each handler)
    const admin = { preHandler: requireRole(1) };
    fastify.post("/siteBuilderInit", admin, B.SiteBuilderInit);
    fastify.post("/siteBuilderTemplate", admin, B.SiteBuilderTemplate);
    fastify.post("/siteBuilderSave", admin, B.SiteBuilderSave);
    fastify.post("/siteBuilderPublish", admin, B.SiteBuilderPublish);
    fastify.post("/siteBuilderRestore", admin, B.SiteBuilderRestore);
    fastify.post("/siteBuilderUnpublish", admin, B.SiteBuilderUnpublish);
    fastify.post("/siteBuilderAddress", admin, B.SiteBuilderAddress);
    fastify.post("/siteDomainSet", admin, B.SiteDomainSet);
    fastify.post("/siteDomainCheck", { ...admin, ...limit(20, "5 minutes") }, B.SiteDomainCheck);
    fastify.post("/siteDomainRemove", admin, B.SiteDomainRemove);
    // A website made somewhere else: its files, or its link (siteOwn.js)
    fastify.post("/siteOwnUpload", { ...admin, ...limit(30, "10 minutes") }, B.SiteOwnUpload);
    fastify.post("/siteOwnLink", admin, B.SiteOwnLink);
    fastify.post("/siteOwnLive", admin, B.SiteOwnLive);
    fastify.post("/siteOwnRemove", admin, B.SiteOwnRemove);
    done();
}

module.exports = websiteRoutes;
module.exports.admin = websiteAdminRoutes;
