const { requireRole } = require("../../../Utils/Security");
const UserController = require("./User");

function userRoutes(fastify, options, done) {
    // User CRUD Operations
    fastify.post("/getUsers", UserController.GetUsers);
    fastify.post("/createUser", UserController.CreateUser);
    fastify.post("/editUser", UserController.EditUser);
    fastify.post("/deleteUser", UserController.DeleteUser);
    fastify.post("/toggleUserStatus", UserController.ToggleUserStatus);

    // User Verification & Document Logs
    fastify.post("/updateUserVerification", { preHandler: requireRole(1, 2, 3) }, UserController.UpdateUserVerification);
    fastify.post("/getUserDocumentLogs", { preHandler: requireRole(1, 2, 3) }, UserController.GetUserDocumentLogs);

    done();
}

module.exports = userRoutes;
