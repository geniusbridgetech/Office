const { requireRole } = require("../../../Utils/Security");
const SalaryController = require("./Salary");

function salaryRoutes(fastify, options, done) {
    // Salary: Admin, HR and Managers only
    fastify.addHook("preHandler", requireRole(1, 2, 3));

    fastify.post("/getUserSalary", SalaryController.GetUserSalary);
    fastify.post("/saveUserSalary", SalaryController.SaveUserSalary);
    done();
}

module.exports = salaryRoutes;
