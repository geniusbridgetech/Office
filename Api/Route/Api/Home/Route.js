const HomeController = require("./Home");

function homeRoutes(fastify, options, done) {
    fastify.post("/home", HomeController.Home);
    done();
}

module.exports = homeRoutes;
