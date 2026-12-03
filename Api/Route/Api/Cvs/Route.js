const C = require("./Cvs");

/** Candidate CVs: the original (once) and the company CV with every version (permissions in the handlers). */
function cvRoutes(fastify, options, done) {
    fastify.post("/getCandidateCvs", C.GetCandidateCvs);
    fastify.post("/uploadCandidateCv", C.UploadCandidateCv);
    fastify.post("/candidateCvFile", C.CandidateCvFile);
    done();
}

module.exports = cvRoutes;
