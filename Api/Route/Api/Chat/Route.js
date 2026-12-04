const ChatController = require("./Chat");

function chatRoutes(fastify, options, done) {
    // Conversations
    fastify.post("/getChatConversations", ChatController.GetChatConversations);

    // Messages
    fastify.post("/getChatMessages", ChatController.GetChatMessages);
    fastify.post("/sendChatMessage", ChatController.SendChatMessage);
    fastify.post("/deleteChatMessage", ChatController.DeleteChatMessage);
    fastify.post("/editChatMessage", ChatController.EditChatMessage);
    fastify.post("/getDeletedChatMessage", ChatController.GetDeletedChatMessage);
    fastify.post("/pinChatMessage", ChatController.PinChatMessage);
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
    fastify.post("/updateGroupParticipants", ChatController.UpdateGroupParticipants);

    // Calls and meetings
    const Calls = require("./Calls");
    fastify.post("/getCallConfig", Calls.GetCallConfig);
    fastify.post("/createMeeting", Calls.CreateMeeting);
    fastify.post("/getMeeting", Calls.GetMeeting);
    fastify.post("/getMyMeetings", Calls.GetMyMeetings);

    done();
}

module.exports = chatRoutes;
