const C = require("./Credentials");

/** Candidate credential forms (assigned recruiters and the candidate teams; checked in the handlers). */
function credentialRoutes(fastify, options, done) {
    fastify.post("/getCandidateCredentials", C.GetCandidateCredentials);
    fastify.post("/saveCandidateCredentials", C.SaveCandidateCredentials);
    fastify.post("/revealCredentialPassword", C.RevealCredentialPassword);
    done();
}

module.exports = credentialRoutes;
