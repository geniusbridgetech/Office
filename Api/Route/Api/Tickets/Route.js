const T = require("./Tickets");

/** Support tickets: staff open them, Support works them, and can pass them to IT. */
function ticketRoutes(fastify, options, done) {
    fastify.post("/getTickets", T.GetTickets);
    fastify.post("/getTicket", T.GetTicket);
    fastify.post("/createTicket", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, T.CreateTicket);
    fastify.post("/updateTicket", T.UpdateTicket);
    done();
}

module.exports = ticketRoutes;
