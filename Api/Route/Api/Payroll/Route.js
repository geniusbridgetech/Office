const P = require("./Payroll");

/** Payroll and pay slips (Admin only; checked in each handler). */
function payrollRoutes(fastify, options, done) {
    fastify.post("/getPayroll", P.GetPayroll);
    fastify.post("/savePayslip", P.SavePayslip);
    fastify.post("/finalisePayrollMonth", P.FinaliseMonth);
    fastify.post("/reopenPayslip", P.ReopenPayslip);
    fastify.post("/markPayslipPaid", P.MarkPayslipPaid);
    fastify.post("/savePayrollSettings", P.SavePayrollSettings);
    done();
}

module.exports = payrollRoutes;
