const X = require("./Expenses");

/** Expenses (Admin only; checked in each handler). */
function expenseRoutes(fastify, options, done) {
    fastify.post("/getExpenses", X.GetExpenses);
    fastify.post("/saveExpense", X.SaveExpense);
    fastify.post("/deleteExpense", X.DeleteExpense);
    fastify.post("/tidyExpenses", X.TidyExpenses);
    fastify.post("/importExpenses", { bodyLimit: 5 * 1024 * 1024 }, X.ImportExpenses);
    done();
}

module.exports = expenseRoutes;
