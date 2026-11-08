const ChatController = require("./Chat");

function chatRoutes(fastify, options, done) {
    // Conversations
    fastify.post("/getChatConversations", ChatController.GetChatConversations);
    fastify.post("/loadChatConversations", ChatController.GetChatConversations);
    fastify.post("/getConversations", ChatController.GetChatConversations);

    // Messages
    fastify.post("/getChatMessages", ChatController.GetChatMessages);
    fastify.post("/loadChatMessages", ChatController.GetChatMessages);
    fastify.post("/sendChatMessage", ChatController.SendChatMessage);
    fastify.post("/sendMessage", ChatController.SendChatMessage);
    fastify.post("/deleteChatMessage", ChatController.DeleteChatMessage);

    // Direct / Group / Broadcast creation
    fastify.post("/createDirectChat", ChatController.CreateDirectChat);
    fastify.post("/createGroupChat", ChatController.CreateGroupChat);
    fastify.post("/createBroadcastMessage", ChatController.CreateBroadcastMessage);
    fastify.post("/sendBroadcast", ChatController.CreateBroadcastMessage);

    // Users & Attachments & Participants
    fastify.post("/getChatUsers", ChatController.GetChatUsers);
    fastify.post("/uploadChatAttachment", ChatController.UploadChatAttachment);
    fastify.post("/updateGroupParticipants", ChatController.UpdateGroupParticipants);

    done();
}

module.exports = chatRoutes;
