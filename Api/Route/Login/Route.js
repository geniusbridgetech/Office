const { Login } = require("./Login/Login");
const { SendOTP, Register } = require("./SignUp/SignUp");
const { SendOTP: CPasswordSendOTP, VerifyOTP: CPasswordVerifyOTP, UpdatePassword: CPasswordUpdate } = require("./CPassword/CPassword");
const SystemLogsController = require("../Api/SystemLogs/SystemLogs");

const getLogin = {
    handler: Login,
};

function itemRoutes(fastify, options, done) {
    // Middleware to check empty requests
    fastify.register(require("../../Middleware/isEmty"));

    // Middleware for access key validation
    fastify.register(require("../../Middleware/Accesskey"));

    fastify.register(require("../../Validation/Login"));

    // Login route
    fastify.post("/login", getLogin);

    // Sign Up & OTP routes
    fastify.post("/signup_send_otp", { handler: SendOTP });
    fastify.post("/signup_register", { handler: Register });

    // CPassword / Forgot Password routes
    fastify.post("/cpassword_send_otp", { handler: CPasswordSendOTP });
    fastify.post("/cpassword_verify_otp", { handler: CPasswordVerifyOTP });
    fastify.post("/cpassword_update", { handler: CPasswordUpdate });

    // Public system log store endpoint
    fastify.post("/public_system_log_store", SystemLogsController.storeSystemLog);

    done();
}

module.exports = itemRoutes;
