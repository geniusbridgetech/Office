const { requireRole } = require("../../../Utils/Security");
const C = require("./IdCards");

/** ID cards: making them is for Admin, HR and Managers (checked here and again inside each handler). */
function idCardRoutes(fastify, options, done) {
    const admin = { preHandler: requireRole(1, 2, 3) };
    fastify.post("/getIdCardPeople", admin, C.GetIdCardPeople);
    fastify.post("/getIdCardPhotos", admin, C.GetIdCardPhotos);
    fastify.post("/saveIdCardPerson", admin, C.SaveIdCardPerson);
    fastify.post("/saveIdCardSettings", admin, C.SaveIdCardSettings);
    // your own card, shown in Profile (everyone)
    fastify.post("/getMyIdCard", C.GetMyIdCard);
    done();
}

const limitError = (req, context) => ({ statusCode: 429, error: "True", message: `Too many requests. Please try again in ${context.after}.` });
/** The page a card's QR code opens: no login (the app's EntryKey only), limited per visitor. */
function idCardPublicRoutes(fastify, options, done) {
    fastify.register(require("../../../Middleware/Accesskey"));
    fastify.post("/publicIdCard", { config: { rateLimit: { max: 60, timeWindow: "5 minutes", keyGenerator: (req) => req.ip, errorResponseBuilder: limitError } }, handler: C.PublicIdCard });
    done();
}

module.exports = idCardRoutes;
module.exports.public = idCardPublicRoutes;
