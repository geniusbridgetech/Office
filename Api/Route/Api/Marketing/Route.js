const MarketingController = require("./Marketing");

function marketingRoutes(fastify, options, done) {
    fastify.post("/getMarketingHistory", MarketingController.GetMarketingHistory);
    fastify.post("/getMarketingLogs", MarketingController.GetMarketingHistory);
    fastify.post("/getMarketing", MarketingController.GetMarketingHistory);
    fastify.post("/loadMarketing", MarketingController.GetMarketingHistory);
    fastify.post("/createMarketingEntry", MarketingController.CreateMarketingEntry);
    fastify.post("/addMarketingEntry", MarketingController.CreateMarketingEntry);
    fastify.post("/marketResume", MarketingController.CreateMarketingEntry);
    fastify.post("/editMarketingEntry", MarketingController.EditMarketingEntry);
    fastify.post("/updateMarketingEntry", MarketingController.EditMarketingEntry);
    fastify.post("/deleteMarketingEntry", MarketingController.DeleteMarketingEntry);
    done();
}

module.exports = marketingRoutes;
