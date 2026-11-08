const UserController = require("./User");

function userRoutes(fastify, options, done) {
    // User CRUD Operations
    fastify.post("/getUsers", UserController.GetUsers);
    fastify.post("/loadUsers", UserController.GetUsers);
    fastify.post("/addUser", UserController.CreateUser);
    fastify.post("/createUser", UserController.CreateUser);
    fastify.post("/editUser", UserController.EditUser);
    fastify.post("/updateUser", UserController.EditUser);
    fastify.post("/deleteUser", UserController.DeleteUser);
    fastify.post("/toggleUserStatus", UserController.ToggleUserStatus);

    // User Verification & Document Logs
    fastify.post("/updateUserVerification", UserController.UpdateUserVerification);
    fastify.post("/verifyUser", UserController.UpdateUserVerification);
    fastify.post("/getUserDocumentLogs", UserController.GetUserDocumentLogs);
    fastify.post("/getVerificationLogs", UserController.GetUserDocumentLogs);

    done();
}

module.exports = userRoutes;
