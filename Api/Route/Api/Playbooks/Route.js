const P = require("./Playbooks");

/** Playbooks: routines written as steps, run by a person one step at a time. */
function playbookRoutes(fastify, options, done) {
    fastify.post("/listPlaybooks", P.ListPlaybooks);
    fastify.post("/savePlaybook", P.SavePlaybook);
    fastify.post("/deletePlaybook", P.DeletePlaybook);
    fastify.post("/startPlaybookRun", P.StartPlaybookRun);
    fastify.post("/getPlaybookRun", P.GetPlaybookRun);
    fastify.post("/updatePlaybookRun", P.UpdatePlaybookRun);
    fastify.post("/draftPlaybookText", P.DraftPlaybookText);
    done();
}

module.exports = playbookRoutes;
