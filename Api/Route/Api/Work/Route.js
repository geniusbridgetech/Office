const W = require("./Work");

/** Call someone, the daily checklist, projects and the morning briefing (login required; each handler checks who may do what). */
function workRoutes(fastify, options, done) {
    fastify.post("/getOfficeCalls", W.GetCalls);
    fastify.post("/callSomeone", W.CallSomeone);
    fastify.post("/answerOfficeCall", W.AnswerCall);

    fastify.post("/getMyChecklist", W.GetMyChecklist);
    fastify.post("/tickChecklist", W.TickChecklist);
    fastify.post("/getChecklistSetup", W.GetChecklistSetup);
    fastify.post("/saveChecklistItem", W.SaveChecklistItem);
    fastify.post("/deleteChecklistItem", W.DeleteChecklistItem);
    fastify.post("/getChecklistTeam", W.GetChecklistTeam);

    fastify.post("/getProjects", W.GetProjects);
    fastify.post("/getProject", W.GetProject);
    fastify.post("/saveProject", W.SaveProject);
    fastify.post("/deleteProject", W.DeleteProject);
    fastify.post("/saveProjectTask", W.SaveProjectTask);
    fastify.post("/setTaskStatus", W.SetTaskStatus);
    fastify.post("/deleteProjectTask", W.DeleteProjectTask);

    fastify.post("/getBriefing", W.GetBriefing);
    done();
}

module.exports = workRoutes;
