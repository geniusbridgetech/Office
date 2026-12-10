const P = require("./Payroll");

/** Payroll and pay slips (Admin, and HR while an Admin keeps it switched on; checked in each handler). */
function payrollRoutes(fastify, options, done) {
    fastify.post("/getPayroll", P.GetPayroll);
    fastify.post("/savePayslip", P.SavePayslip);
    fastify.post("/finalisePayrollMonth", P.FinaliseMonth);
    fastify.post("/reopenPayslip", P.ReopenPayslip);
    fastify.post("/markPayslipPaid", P.MarkPayslipPaid);
    fastify.post("/savePayrollSettings", P.SavePayrollSettings);
    // Staff: their own pay for a day (the attendance day details on the phone)
    fastify.post("/getMyEarnings", P.GetMyEarnings);
    done();
}

module.exports = payrollRoutes;
