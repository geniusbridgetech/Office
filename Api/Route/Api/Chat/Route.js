const ChatController = require("./Chat");

function chatRoutes(fastify, options, done) {
    // Conversations
    fastify.post("/getChatConversations", ChatController.GetChatConversations);

    // Messages
    fastify.post("/getChatMessages", ChatController.GetChatMessages);
    fastify.post("/getChatHistory", require("./History").GetChatHistory);
    fastify.post("/saveChatHistory", require("./History").SaveChatHistory);
    fastify.post("/sendChatMessage", ChatController.SendChatMessage);
    fastify.post("/deleteChatMessage", ChatController.DeleteChatMessage);
    fastify.post("/editChatMessage", ChatController.EditChatMessage);
    fastify.post("/getDeletedChatMessage", ChatController.GetDeletedChatMessage);
    // Report a message to the Admins, block a person (Chat/Safety.js)
    fastify.post("/reportChatMessage", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, require("./Safety").ReportChatMessage);
    fastify.post("/blockChatUser", require("./Safety").BlockChatUser);
    fastify.post("/getChatBlocks", require("./Safety").GetChatBlocks);
    fastify.post("/pinChatMessage", ChatController.PinChatMessage);
    fastify.post("/setChatPermanent", ChatController.SetChatPermanent);
    fastify.post("/starChatMessage", ChatController.StarChatMessage);
    fastify.post("/starChatConversation", ChatController.StarChatConversation);
    fastify.post("/reactChatMessage", ChatController.ReactChatMessage);
    fastify.post("/markChatRead", ChatController.MarkChatRead);
    fastify.post("/getChatPresence", ChatController.GetChatPresence);
    fastify.post("/getChatActivity", ChatController.GetChatActivity);

    // Direct / Group / Broadcast creation
    fastify.post("/createDirectChat", ChatController.CreateDirectChat);
    fastify.post("/createGroupChat", ChatController.CreateGroupChat);
    fastify.post("/createBroadcastMessage", ChatController.CreateBroadcastMessage);

    // Users & Attachments & Participants
    fastify.post("/getChatUsers", ChatController.GetChatUsers);
    fastify.post("/uploadChatAttachment", ChatController.UploadChatAttachment);
    // GIF search (GIPHY, through the server so the key stays here)
    fastify.post("/searchGifs", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, require("./Gifs").SearchGifs);
    fastify.post("/updateGroupParticipants", ChatController.UpdateGroupParticipants);

    // End-to-end encryption: public keys and the chats' keys (locked for each member)
    const E2E = require("./E2E");
    fastify.post("/getE2EState", E2E.GetE2EState);
    fastify.post("/setE2EKey", E2E.SetE2EKey);
    fastify.post("/setE2EBackup", E2E.SetE2EBackup);
    // a new phone or computer asks my other device for the key (no backup code needed)
    fastify.post("/askE2EDevice", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, E2E.AskE2EDevice);
    fastify.post("/listE2EDevices", E2E.ListE2EDevices);
    fastify.post("/answerE2EDevice", E2E.AnswerE2EDevice);
    fastify.post("/getE2EDevice", E2E.GetE2EDevice);
    fastify.post("/saveE2ESafe", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, E2E.SaveE2ESafe);
    fastify.post("/getE2ESafe", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, E2E.GetE2ESafe);
    fastify.post("/getE2EChatKeys", E2E.GetE2EChatKeys);
    fastify.post("/saveE2EChatKeys", E2E.SaveE2EChatKeys);
    fastify.post("/getE2ECompany", E2E.GetE2ECompany);
    fastify.post("/setE2ECompany", E2E.SetE2ECompany);
    fastify.post("/saveE2ECompanyKeys", E2E.SaveE2ECompanyKeys);
    fastify.post("/setE2ECompanyData", E2E.SetE2ECompanyData);

    // Calls and meetings
    const Calls = require("./Calls");
    fastify.post("/getCallConfig", Calls.GetCallConfig);
    fastify.post("/createMeeting", Calls.CreateMeeting);
    fastify.post("/getMeeting", Calls.GetMeeting);
    fastify.post("/getMyMeetings", Calls.GetMyMeetings);
    fastify.post("/deleteMeeting", Calls.DeleteMeeting);

    done();
}

module.exports = chatRoutes;
