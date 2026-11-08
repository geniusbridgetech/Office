const SalaryController = require("./Salary");

function salaryRoutes(fastify, options, done) {
    fastify.post("/getUserSalary", SalaryController.GetUserSalary);
    fastify.post("/saveUserSalary", SalaryController.SaveUserSalary);
    done();
}

module.exports = salaryRoutes;
