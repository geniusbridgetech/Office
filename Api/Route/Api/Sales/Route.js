const { requireTeam } = require("../../../Utils/Security");
const SalesController = require("./Sales");

function salesRoutes(fastify, options, done) {
    // Sales & leads: Admin, HR, Managers and the Sales department
    fastify.addHook("preHandler", requireTeam("SALES"));

    // Sales Operations
    fastify.post("/getSales", SalesController.GetSales);
    fastify.post("/createSale", SalesController.CreateSale);
    fastify.post("/editSale", SalesController.EditSale);
    fastify.post("/deleteSale", SalesController.DeleteSale);

    done();
}

module.exports = salesRoutes;
