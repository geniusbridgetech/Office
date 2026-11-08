const fp = require("fastify-plugin");
let block = [];

module.exports = fp(function (fastify, options, next) {
    fastify.addHook("preValidation", function (request, reply, done) {
        try {
            const ip = request.ip || request.raw.connection.remoteAddress;

            if (block.includes(ip)) {
                // IP is blocked
                request.demoip = ip;
                request.demo = 1;
                done();
            } else {
                // New IP, add to block and mark demo=0
                request.demoip = ip;
                request.demo = 0;

                block.push(ip);

                setTimeout(() => {
                    block = block.filter((value) => value !== ip);
                }, 60000);

                done();
            }
        } catch (err) {
            console.error(err);
            done(err);
        }
    });

    next();
});
