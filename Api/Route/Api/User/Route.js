const { requireRole } = require("../../../Utils/Security");
const UserController = require("./User");

function userRoutes(fastify, options, done) {
    // User CRUD Operations
    fastify.post("/getUsers", UserController.GetUsers);
    fastify.post("/getOfficeRoster", { preHandler: requireRole(1, 2, 3, 4) }, require("./OfficeRoster").GetOfficeRoster); // 3D Workspace: every staff member
    fastify.post("/getMyAppAccess", require("./AppAccess").GetMyAppAccess);
    // Birthdays in the next 5 days (staff only): the app shows a full-screen wish for them
    fastify.post("/getUpcomingBirthdays", require("./Birthdays").GetUpcomingBirthdays);
    // Profile photos: everyone sees everyone's; you save only your own
    fastify.post("/getUserPhotos", require("./ProfilePhotos").GetUserPhotos);
    fastify.post("/saveMyPhoto", require("./ProfilePhotos").SaveMyPhoto);
    fastify.post("/setPhoneChat", require("./AppAccess").SetPhoneChat);
    fastify.post("/savePushToken", require("./PushTokens").SavePushToken);
    fastify.post("/removePushToken", require("./PushTokens").RemovePushToken);
    fastify.post("/setNotifyQuiet", require("./NotifyQuiet").SetNotifyQuiet);
    fastify.post("/getMyConnectedAccounts", require("./MyAccounts").GetMyConnectedAccounts);
    fastify.post("/unlinkMyAccount", require("./MyAccounts").UnlinkMyAccount);
    // Your signed-in devices (Profile menu → Devices)
    fastify.post("/getMyDevices", require("./MyDevices").GetMyDevices);
    fastify.post("/signOutDevice", require("./MyDevices").SignOutDevice);
    fastify.post("/signOutOtherDevices", require("./MyDevices").SignOutOtherDevices);
    fastify.post("/upgradeSession", require("./MyDevices").UpgradeSession);
    // Sign out (ends this device's session) and Users → History (end-day requests, sign-ins and sign-outs)
    fastify.post("/signOut", require("./History").SignOut);
    fastify.post("/getUserHistory", { preHandler: requireRole(1, 2, 3) }, require("./History").GetUserHistory);
    // Users → Login History (Admin): every sign-in, which app, where from, still signed in or not; office IPs for "outside office"
    fastify.post("/getLoginHistory", { preHandler: requireRole(1) }, require("./LoginHistory").GetLoginHistory);
    fastify.post("/saveOfficeIps", { preHandler: requireRole(1) }, require("./LoginHistory").SaveOfficeIps);
    fastify.post("/createUser", UserController.CreateUser);
    fastify.post("/editUser", UserController.EditUser);
    fastify.post("/changeUserRole", require("./RoleChange").ChangeUserRole);
    fastify.post("/deleteUser", UserController.DeleteUser);
    fastify.post("/toggleUserStatus", UserController.ToggleUserStatus);
    // Users → Send message (Instant / SMS / Email, now or scheduled): only roles that manage users
    const UserMessages = require("./UserMessages");
    fastify.post("/getUserMessageSetup", UserMessages.GetUserMessageSetup);
    fastify.post("/sendUserMessage", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, UserMessages.SendUserMessage);
    fastify.post("/getUserMessages", UserMessages.GetUserMessages);
    fastify.post("/cancelUserMessage", UserMessages.CancelUserMessage);
    // Your own documents (shown on your profile)
    fastify.post("/getMyStaffDocuments", UserController.GetMyStaffDocuments);

    // User Verification & Document Logs
    fastify.post("/updateUserVerification", { preHandler: requireRole(1, 2, 3) }, UserController.UpdateUserVerification);
    fastify.post("/getUserDocumentLogs", { preHandler: requireRole(1, 2, 3) }, UserController.GetUserDocumentLogs);

    done();
}

module.exports = userRoutes;
