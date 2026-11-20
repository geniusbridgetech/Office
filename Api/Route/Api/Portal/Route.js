const P = require("./Portal");

/** Candidate portal (for Candidates) + candidate documents (for staff). */
function portalRoutes(fastify, options, done) {
    fastify.post("/getMyApplication", P.GetMyApplication);
    fastify.post("/getMyDocuments", P.GetMyDocuments);
    fastify.post("/uploadMyDocument", P.UploadMyDocument);
    fastify.post("/deleteMyDocument", P.DeleteMyDocument);
    fastify.post("/getMyContacts", P.GetMyContacts);
    fastify.post("/getCandidateDocuments", P.GetCandidateDocuments);
    fastify.post("/reviewCandidateDocument", P.ReviewCandidateDocument);
    done();
}

module.exports = portalRoutes;
