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
    // Capture → Watch websites: Admin's list; a desktop app reports a watched website in front (with a picture)
    const W = require("./Watch");
    fastify.post("/getCaptureWatch", W.GetCaptureWatch);
    fastify.post("/saveCaptureWatch", W.SaveCaptureWatch);
    fastify.post("/pushWatchHit", { bodyLimit: 2 * 1024 * 1024, config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, W.PushWatchHit);
    // Screen replay: the pictures saved about every 10 seconds (kept 90 days), for Admin and Managers
    fastify.post("/getScreenShots", B.GetScreenShots);
    fastify.post("/screenShot", B.ScreenShot);
    done();
}

module.exports = browseRoutes;
