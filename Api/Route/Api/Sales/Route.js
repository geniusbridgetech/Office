const { requireTeam } = require("../../../Utils/Security");
const SalesController = require("./Sales");

function salesRoutes(fastify, options, done) {
    // Sales & leads: Admin, HR, Managers and the Sales department
    fastify.addHook("preHandler", requireTeam("SALES"));

    // Sales Operations
    fastify.post("/getSales", SalesController.GetSales);
    fastify.post("/createSale", SalesController.CreateSale);
    fastify.post("/checkSaleDuplicate", SalesController.CheckSaleDuplicate);
    fastify.post("/getSalesFollowUps", SalesController.GetSalesFollowUps);
    fastify.post("/uploadSalePaymentProof", SalesController.UploadSalePaymentProof);
    fastify.post("/salePaymentProof", SalesController.SalePaymentProof);
    fastify.post("/getSalePaymentProofs", SalesController.GetSalePaymentProofs);
    fastify.post("/createCandidateFromSale", SalesController.CreateCandidateFromSale);
    fastify.post("/editSale", SalesController.EditSale);
    fastify.post("/deleteSale", SalesController.DeleteSale);

    done();
}

module.exports = salesRoutes;
