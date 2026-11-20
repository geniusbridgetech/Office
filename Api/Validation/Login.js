const fp = require("fastify-plugin");

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("preValidation", function (request, reply, done) {
        try {
            const url = (request.raw?.url || request.url || '').toLowerCase();

            // Skip strict /login validation for signup and cpassword routes
            if (
                url.includes('/signup_send_otp') ||
                url.includes('/signup_register') ||
                url.includes('/cpassword_send_otp') ||
                url.includes('/cpassword_verify_otp') ||
                url.includes('/cpassword_update') ||
                url.includes('/public_system_log_store') ||
                url.includes('/authconfig') ||
                url.includes('/lookupaccount') ||
                url.includes('/sociallogin') ||
                url.includes('/socialsetup') ||
                url.includes('/createworkspace') ||
                url.includes('/guestmeetinginfo') ||
                url.includes('/guestjoin') ||
                url.includes('/desktopauth')
            ) {
                return done();
            }

            // 1. Basic body check
            if (!request.body || !request.body.data) {
                return reply.send({
                    error: "True",
                    message: "Invalid request payload!",
                });
            }

            const data = request.body.data;

            const requiredFields = [
                'server',
                'username',
                'password'
            ];

            // 3. Check for missing or empty fields
            for (const field of requiredFields) {
                if (!data[field] || (typeof data[field] === 'string' && !data[field].trim())) {
                    return reply.send({
                        error: "True",
                        message: `Missing or invalid security parameter: ${field}`,
                    });
                }
            }
            done();
        } catch (err) {
            console.error("Hook Validation Error:", err);
            return reply.status(500).send({
                error: "True",
                message: "Internal Server Error in Pre-Validation",
            });
        }
    });

    next();
});
