const A = require("./Agents");
const Bot = require("./Bot");

/** AI Hub: AI agents (Claude, ChatGPT) people chat with; the Admin installs them. */
function agentRoutes(fastify, options, done) {
    fastify.post("/getAgents", A.GetAgents);
    fastify.post("/saveAgent", A.SaveAgent);
    fastify.post("/getAgentChats", A.GetAgentChats);
    fastify.post("/getAgentChat", A.GetAgentChat);
    fastify.post("/deleteAgentChat", A.DeleteAgentChat);
    fastify.post("/askAgent", A.AskAgent);
    // GBT Bot: the assistant people message; it works through the app's own API as them, changes need a Confirm
    fastify.post("/getBot", Bot.GetBot);
    fastify.post("/askBot", Bot.AskBot);
    fastify.post("/confirmBot", Bot.ConfirmBot);
    fastify.post("/newBotThread", Bot.NewBotThread);
    fastify.post("/getBotThreads", Bot.GetBotThreads);
    fastify.post("/updateBotThread", Bot.UpdateBotThread);
    fastify.post("/saveBotProject", Bot.SaveBotProject);
    fastify.post("/getBotReminders", Bot.GetBotReminders);
    fastify.post("/snoozeBotReminder", Bot.SnoozeBotReminder);
    fastify.post("/addBotReminder", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, Bot.AddBotReminder);
    fastify.post("/doneBotReminder", Bot.DoneBotReminder);
    done();
}

module.exports = agentRoutes;
