const C = require("./SalesCrew");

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
    done();
}

module.exports = salesCrewRoutes;
