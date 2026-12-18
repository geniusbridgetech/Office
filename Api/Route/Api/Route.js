// Middleware & Modular Sub-Route Registration
function itemRoutes(fastify, options, done) {
    fastify.register(require("../../Middleware/Accesskey"));
    fastify.register(require("../../Middleware/Token"));

    // Modular Feature Routers (Cleanly separated components)
    fastify.register(require("./Home/Route"));
    fastify.register(require("./User/Route"));
    fastify.register(require("./CloudVoice/Route"));
    fastify.register(require("./Salary/Route"));
    fastify.register(require("./Attendance/Route"));
    fastify.register(require("./Shift/Route"));
    fastify.register(require("./Sales/Route"));
    fastify.register(require("./Candidate/Route"));
    fastify.register(require("./Marketing/Route"));
    fastify.register(require("./Chat/Route"));
    fastify.register(require("./SystemLogs/Route"));
    fastify.register(require("./Pipeline/Route"));
    fastify.register(require("./Apply/Route"));
    fastify.register(require("./Office/Route"));
    fastify.register(require("./Portal/Route"));
    fastify.register(require("./Playbooks/Route"));
    fastify.register(require("./Calendar/Route"));
    fastify.register(require("./Reports/Route"));
    fastify.register(require("./Progress/Route"));
    fastify.register(require("./Browse/Route"));
    fastify.register(require("./Agents/Route"));
    fastify.register(require("../Website/Route").admin);
    fastify.register(require("./Parents/Route"));
    fastify.register(require("./Agreements/Route"));
    fastify.register(require("./Cvs/Route"));
    fastify.register(require("./AutoApply/Route"));
    fastify.register(require("./ResumeCheck/Route"));
    fastify.register(require("./JobHunter/Route"));
    fastify.register(require("./Recruiter/Route"));
    fastify.register(require("./Credentials/Route"));
    fastify.register(require("./AppLock/Route"));
    fastify.register(require("./Hiring/Route"));
    fastify.register(require("./Hr/Route"));
    fastify.register(require("./Work/Route"));
    fastify.register(require("./Dashboard/Route"));
    fastify.register(require("./Interviews/Route"));
    fastify.register(require("./Billing/Route"));
    fastify.register(require("./Calling/Route"));
    fastify.register(require("./Expenses/Route"));
    fastify.register(require("./Payroll/Route"));
    fastify.register(require("./Leads/Route"));
    fastify.register(require("./Festivals/Route"));
    fastify.register(require("./Cameras/Route"));
    fastify.register(require("./Security/Route"));
    fastify.register(require("./IdCards/Route"));
    fastify.register(require("./Social/Route"));
    fastify.register(require("./SalesCrew/Route"));
    fastify.register(require("./Tickets/Route"));
    fastify.register(require("./Bgc/Route"));
    fastify.register(require("./Board/Route"));
    fastify.register(require("./Business/Route")); // Hotel, Restaurant and ERP (workspaces created for them)
    fastify.register(require("./Workspace/Route")); // the workspace menu: your workspaces, and switching between them
    fastify.register(require("./Remote/Route"));

    // The bell in the top bar: everyone's saved alerts
    const Notify = require("../../Utils/Notify");
    fastify.post("/getMyNotifications", Notify.GetMyNotifications);
    fastify.post("/markNotificationsRead", Notify.MarkNotificationsRead);
    fastify.post("/clearNotifications", Notify.ClearNotifications);
    fastify.post("/getStaffNotifications", Notify.GetStaffNotifications); // Admin: another person's alerts

    done();
}

module.exports = itemRoutes;
