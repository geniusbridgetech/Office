const C = require("./SalesCrew");
const K = require("./CandidateCrew");

/** AI Sales Crew (CRM): find, check, score and draft. */
function salesCrewRoutes(fastify, options, done) {
    fastify.post("/crewInit", C.CrewInit);
    fastify.post("/crewSaveSettings", C.CrewSaveSettings);
    fastify.post("/crewStart", C.CrewStart);
    fastify.post("/crewImport", C.CrewImport);
    fastify.post("/crewRun", C.CrewRun);
    fastify.post("/crewStop", C.CrewStop);
    fastify.post("/crewLeads", C.CrewLeads);
    fastify.post("/crewLeadSave", C.CrewLeadSave);
    fastify.post("/crewLeadRedo", C.CrewLeadRedo);
    fastify.post("/crewLeadRemove", C.CrewLeadRemove);
    // Candidates mode: US IT resumes, read, scored and drafted
    fastify.post("/candInit", K.CandInit);
    fastify.post("/candSaveSettings", K.CandSaveSettings);
    fastify.post("/candStart", K.CandStart);
    fastify.post("/candUpload", K.CandUpload);
    fastify.post("/candRun", K.CandRun);
    fastify.post("/candStop", K.CandStop);
    fastify.post("/candLeads", K.CandLeads);
    fastify.post("/candLeadSave", K.CandLeadSave);
    fastify.post("/candLeadRedo", K.CandLeadRedo);
    fastify.post("/candLeadRemove", K.CandLeadRemove);
    fastify.post("/candMove", K.CandMove);
    done();
}

module.exports = salesCrewRoutes;
