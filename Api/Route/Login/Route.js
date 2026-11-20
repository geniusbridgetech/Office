const { Login } = require("./Login/Login");
const Auth = require("./Auth/Auth");
const { SendOTP: CPasswordSendOTP, VerifyOTP: CPasswordVerifyOTP, UpdatePassword: CPasswordUpdate } = require("./CPassword/CPassword");

// Rate-limit key: client IP + the account being targeted, so a shared office IP isn't locked out
const accountKey = (req) => {
    const d = req.body?.data || {};
    const who = String(d.username || d.phone || d.mobile || "").trim().toUpperCase();
    return `${req.ip}|${who}`;
};
const limitError = (req, context) => ({
    statusCode: 429,
    error: "True",
    message: `Too many attempts. Please try again in ${context.after}.`,
});
// Runs at preHandler so the request body (username/phone) is available for the key
const withLimit = (max, timeWindow, handler) => ({
    config: { rateLimit: { max, timeWindow, keyGenerator: accountKey, hook: "preHandler", errorResponseBuilder: limitError } },
    handler,
});

function itemRoutes(fastify, options, done) {
    // Middleware for access key validation
    fastify.register(require("../../Middleware/Accesskey"));

    fastify.register(require("../../Validation/Login"));

    // Login route
    fastify.post("/login", withLimit(10, "5 minutes", Login));

    // Sign-in: email lookup (Slack-style), Google / Apple, and first-time Personal / Business setup.
    // There is no open sign-up form any more: new people use Google or Apple, or an Admin adds them.
    const ipKey = { keyGenerator: (req) => req.ip, hook: "preHandler", errorResponseBuilder: limitError };
    // Meeting guests (people without an account who got a meeting link)
    const Calls = require("../Api/Chat/Calls");
    fastify.post("/guestMeetingInfo", { config: { rateLimit: { max: 60, timeWindow: "5 minutes", ...ipKey } }, handler: Calls.GuestMeetingInfo });
    fastify.post("/guestJoin", { config: { rateLimit: { max: 20, timeWindow: "5 minutes", ...ipKey } }, handler: Calls.GuestJoin });
    // Desktop app sign-in through the browser
    fastify.post("/desktopAuthStart", { config: { rateLimit: { max: 20, timeWindow: "5 minutes", ...ipKey } }, handler: Auth.DesktopAuthStart });
    fastify.post("/desktopAuthInfo", { config: { rateLimit: { max: 60, timeWindow: "5 minutes", ...ipKey } }, handler: Auth.DesktopAuthInfo });
    fastify.post("/desktopAuthComplete", { config: { rateLimit: { max: 20, timeWindow: "5 minutes", ...ipKey } }, handler: Auth.DesktopAuthComplete });
    fastify.post("/desktopAuthPoll", { config: { rateLimit: { max: 400, timeWindow: "5 minutes", ...ipKey } }, handler: Auth.DesktopAuthPoll });
    fastify.post("/authConfig", Auth.AuthConfig);
    fastify.post("/lookupAccount", { config: { rateLimit: { max: 30, timeWindow: "5 minutes", ...ipKey } }, handler: Auth.LookupAccount });
    fastify.post("/socialLogin", { config: { rateLimit: { max: 30, timeWindow: "5 minutes", ...ipKey } }, handler: Auth.SocialLogin });
    fastify.post("/createWorkspace", { config: { rateLimit: { max: 5, timeWindow: "1 hour", ...ipKey } }, handler: Auth.CreateWorkspace });
    fastify.post("/socialSetup", { config: { rateLimit: { max: 10, timeWindow: "15 minutes", ...ipKey } }, handler: Auth.SocialSetup });

    // CPassword / Forgot Password routes
    fastify.post("/cpassword_send_otp", withLimit(5, "15 minutes", CPasswordSendOTP));
    fastify.post("/cpassword_verify_otp", withLimit(10, "15 minutes", CPasswordVerifyOTP));
    fastify.post("/cpassword_update", withLimit(5, "15 minutes", CPasswordUpdate));

    done();
}

module.exports = itemRoutes;
