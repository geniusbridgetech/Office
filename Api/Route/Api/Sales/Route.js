const { requireRole } = require("../../../Utils/Security");
const SalesController = require("./Sales");

function salesRoutes(fastify, options, done) {
    // Sales & leads: Admin and Managers only
    fastify.addHook("preHandler", requireRole(1, 3));

    // Sales Operations
    fastify.post("/getSales", SalesController.GetSales);
    fastify.post("/createSale", SalesController.CreateSale);
    fastify.post("/editSale", SalesController.EditSale);
    fastify.post("/deleteSale", SalesController.DeleteSale);

    done();
}

module.exports = salesRoutes;
