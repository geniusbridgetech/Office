const { requireRole } = require("../../../Utils/Security");
const SalesController = require("./Sales");

function salesRoutes(fastify, options, done) {
    // Sales & leads: Admin and Managers only
    fastify.addHook("preHandler", requireRole(1, 3));

    // Sales Operations
    fastify.post("/getSales", SalesController.GetSales);
    fastify.post("/loadSales", SalesController.GetSales);
    fastify.post("/createSale", SalesController.CreateSale);
    fastify.post("/addSale", SalesController.CreateSale);
    fastify.post("/createSales", SalesController.CreateSale);
    fastify.post("/addSales", SalesController.CreateSale);
    fastify.post("/editSale", SalesController.EditSale);
    fastify.post("/updateSale", SalesController.EditSale);
    fastify.post("/editSales", SalesController.EditSale);
    fastify.post("/updateSales", SalesController.EditSale);
    fastify.post("/deleteSale", SalesController.DeleteSale);
    fastify.post("/deleteSales", SalesController.DeleteSale);

    // Backward-compatible Leads Aliases
    fastify.post("/getLeads", SalesController.GetSales);
    fastify.post("/createLead", SalesController.CreateSale);
    fastify.post("/addLead", SalesController.CreateSale);
    fastify.post("/editLead", SalesController.EditSale);
    fastify.post("/updateLead", SalesController.EditSale);
    fastify.post("/deleteLead", SalesController.DeleteSale);

    done();
}

module.exports = salesRoutes;
