const B = require("./Browse");

/** Work browser: the desktop app reports website time; Admin and HR read the report. */
function browseRoutes(fastify, options, done) {
    fastify.post("/logBrowsing", B.LogBrowsing);
    fastify.post("/getMyBrowsing", B.GetMyBrowsing);
    fastify.post("/getBrowsingReport", B.GetBrowsingReport);
    // Live screens: pictures of the open work browser page, only while Admin / a Manager watches (memory only)
    fastify.post("/pushLiveFrame", { bodyLimit: 2 * 1024 * 1024 }, B.PushLiveFrame);
    fastify.post("/getLiveScreens", B.GetLiveScreens);
    fastify.post("/liveFrame", B.LiveFrame);
    // Screen replay: the pictures saved about every 10 seconds (kept 90 days), for Admin and Managers
    fastify.post("/getScreenShots", B.GetScreenShots);
    fastify.post("/screenShot", B.ScreenShot);
    done();
}

module.exports = browseRoutes;
