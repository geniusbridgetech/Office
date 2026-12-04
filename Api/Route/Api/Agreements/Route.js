const A = require("./Agreements");

const limitError = (req, context) => ({
    statusCode: 429,
    error: "True",
    message: `Too many requests. Please try again in ${context.after}.`,
});
const limit = (max, timeWindow) => ({ config: { rateLimit: { max, timeWindow, keyGenerator: (req) => req.ip, errorResponseBuilder: limitError } } });

/** Candidate agreements (login required: Sales, Compliance and management; checked in the handlers). */
function agreementRoutes(fastify, options, done) {
    fastify.post("/getCandidateAgreement", A.GetCandidateAgreement);
    fastify.post("/saveCandidateAgreement", A.SaveCandidateAgreement);
    fastify.post("/sendCandidateAgreement", A.SendCandidateAgreement);
    fastify.post("/agreementSignatureFile", A.AgreementSignatureFile);
    fastify.post("/uploadAgreementPdf", { bodyLimit: 16 * 1024 * 1024 }, A.UploadAgreementPdf);
    fastify.post("/agreementPdfFile", A.AgreementPdfFile);
    fastify.post("/removeAgreementPdf", A.RemoveAgreementPdf);
    fastify.post("/getCompanySignatures", A.GetCompanySignatures);
    fastify.post("/saveCompanySignature", A.SaveCompanySignature);
    fastify.post("/setDefaultCompanySignature", A.SetDefaultCompanySignature);
    done();
}

/** The candidate's private signing link: no login (the app's EntryKey only), rate-limited per visitor. */
function agreementPublicRoutes(fastify, options, done) {
    fastify.register(require("../../../Middleware/Accesskey"));
    fastify.post("/agreementInfo", { ...limit(120, "5 minutes"), handler: A.AgreementInfo });
    fastify.post("/agreementSign", { ...limit(30, "1 hour"), handler: A.AgreementSign });
    done();
}

module.exports = agreementRoutes;
module.exports.public = agreementPublicRoutes;
