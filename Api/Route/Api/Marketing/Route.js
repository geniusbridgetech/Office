const { requireTeam } = require("../../../Utils/Security");
const MarketingController = require("./Marketing");

function marketingRoutes(fastify, options, done) {
    // Marketing: Admin, HR, Managers and the Marketing department
    fastify.addHook("preHandler", requireTeam("MARKETING", { allowUnassigned: true }));

    fastify.post("/getMarketingHistory", MarketingController.GetMarketingHistory);
    fastify.post("/createMarketingEntry", MarketingController.CreateMarketingEntry);
    fastify.post("/editMarketingEntry", MarketingController.EditMarketingEntry);
    fastify.post("/deleteMarketingEntry", MarketingController.DeleteMarketingEntry);
    done();
}

module.exports = marketingRoutes;
