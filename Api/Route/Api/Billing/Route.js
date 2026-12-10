const B = require("./Billing");

/** Billing: tax invoices and the company's billing details (Admin only; checked in each handler). */
function billingRoutes(fastify, options, done) {
    fastify.post("/getBillingSettings", B.GetBillingSettings);
    fastify.post("/saveBillingSettings", B.SaveBillingSettings);
    fastify.post("/getInvoices", B.GetInvoices);
    fastify.post("/getInvoice", B.GetInvoice);
    fastify.post("/saveInvoice", B.SaveInvoice);
    fastify.post("/setInvoiceStatus", B.SetInvoiceStatus);
    fastify.post("/deleteInvoice", B.DeleteInvoice);
    fastify.post("/importInvoices", B.ImportInvoices);
    fastify.post("/getUsdRate", B.GetUsdRate);
    done();
}

module.exports = billingRoutes;
