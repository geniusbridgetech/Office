const { Login } = require("./Login/Login");
const { SendOTP, Register } = require("./SignUp/SignUp");
const { SendOTP: CPasswordSendOTP, VerifyOTP: CPasswordVerifyOTP, UpdatePassword: CPasswordUpdate } = require("./CPassword/CPassword");
const SystemLogsController = require("../Api/SystemLogs/SystemLogs");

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
    // Middleware to check empty requests
    fastify.register(require("../../Middleware/isEmty"));

    // Middleware for access key validation
    fastify.register(require("../../Middleware/Accesskey"));

    fastify.register(require("../../Validation/Login"));

    // Login route
    fastify.post("/login", withLimit(10, "5 minutes", Login));

    // Sign Up & OTP routes
    fastify.post("/signup_send_otp", withLimit(5, "15 minutes", SendOTP));
    fastify.post("/signup_register", withLimit(10, "15 minutes", Register));

    // CPassword / Forgot Password routes
    fastify.post("/cpassword_send_otp", withLimit(5, "15 minutes", CPasswordSendOTP));
    fastify.post("/cpassword_verify_otp", withLimit(10, "15 minutes", CPasswordVerifyOTP));
    fastify.post("/cpassword_update", withLimit(5, "15 minutes", CPasswordUpdate));

    // Public system log store endpoint
    fastify.post("/public_system_log_store", {
        config: { rateLimit: { max: 60, timeWindow: "1 minute", errorResponseBuilder: limitError } },
        handler: SystemLogsController.storeSystemLog,
    });

    done();
}

module.exports = itemRoutes;
