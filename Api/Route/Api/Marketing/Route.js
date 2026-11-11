const { requireRole } = require("../../../Utils/Security");
const MarketingController = require("./Marketing");

function marketingRoutes(fastify, options, done) {
    // Marketing: Admin, HR, Managers and all staff
    fastify.addHook("preHandler", requireRole(1, 2, 3, 4));

    fastify.post("/getMarketingHistory", MarketingController.GetMarketingHistory);
    fastify.post("/createMarketingEntry", MarketingController.CreateMarketingEntry);
    fastify.post("/editMarketingEntry", MarketingController.EditMarketingEntry);
    fastify.post("/deleteMarketingEntry", MarketingController.DeleteMarketingEntry);
    done();
}

module.exports = marketingRoutes;
