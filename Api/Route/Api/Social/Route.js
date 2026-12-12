const S = require("./Social");
const IMG = require("./AiImage");

/** Social: connected accounts, posts to all of them, calendar, approval, media library, inbox and reports. */
function socialRoutes(fastify, options, done) {
    const limited = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };
    fastify.post("/socialInit", S.SocialInit);
    fastify.post("/socialAccountSave", limited, S.SocialAccountSave);
    fastify.post("/socialAccountRemove", S.SocialAccountRemove);
    fastify.post("/socialAccountCheck", limited, S.SocialAccountCheck);
    fastify.post("/socialAccessSave", S.SocialAccessSave);
    fastify.post("/socialListSave", S.SocialListSave);
    fastify.post("/socialListRemove", S.SocialListRemove);
    fastify.post("/socialPostSave", S.SocialPostSave);
    fastify.post("/socialPosts", S.SocialPosts);
    fastify.post("/socialPostRemove", S.SocialPostRemove);
    fastify.post("/socialPostRetry", limited, S.SocialPostRetry);
    fastify.post("/socialPostDecide", S.SocialPostDecide);
    fastify.post("/socialMedia", S.SocialMedia);
    fastify.post("/socialMediaAdd", S.SocialMediaAdd);
    fastify.post("/socialMediaRemove", S.SocialMediaRemove);
    fastify.post("/socialCaption", limited, S.SocialCaption);
    fastify.post("/socialInbox", limited, S.SocialInbox);
    fastify.post("/socialInboxReply", limited, S.SocialInboxReply);
    fastify.post("/socialInboxDone", S.SocialInboxDone);
    fastify.post("/socialInboxLead", S.SocialInboxLead);
    fastify.post("/socialReport", S.SocialReport);
    fastify.post("/socialSettingsSave", S.SocialSettingsSave);
    fastify.post("/socialWriterRun", limited, S.SocialWriterRun);
    // Make with AI: pictures from Nano Banana (Gemini) or ChatGPT (OpenAI)
    const pictures = { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } };
    fastify.post("/socialImageInit", limited, IMG.SocialImageInit);
    fastify.post("/socialImageKey", limited, IMG.SocialImageKey);
    fastify.post("/socialImageMake", pictures, IMG.SocialImageMake);
    fastify.post("/socialImageKeep", IMG.SocialImageKeep);
    S.start();
    done();
}

module.exports = socialRoutes;
