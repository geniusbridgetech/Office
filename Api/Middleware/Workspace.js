const jwt = require("jsonwebtoken");
const tenant = require("../Database/tenant");
const workspaces = require("../Database/workspaces");

/** Workspace named in a login token (GBT when there is no valid token). */
const workspaceOfToken = async (token) => {
    if (!token) return tenant.main();
    let decoded;
    try { decoded = jwt.verify(String(token), process.env.JWT_KEY); } catch { return tenant.main(); }
    const ws = await workspaces.byId(decoded?.ws || tenant.MAIN_ID).catch(() => null);
    // A token for a removed workspace gets a workspace with no database, so every query fails safely
    if (!ws || ws.status !== 1) return { id: -1, db: "__no_workspace__", kind: "business", name: "" };
    return ws;
};

/** Root-level hook: the rest of the request (handlers, logging, socket emits) runs inside its workspace. */
const hook = (request, reply, done) => {
    workspaceOfToken(request.headers.token)
        .then((ws) => { request.workspace = ws; tenant.run(ws, done); })
        .catch(() => tenant.run(tenant.main(), done));
};

module.exports = { hook, workspaceOfToken };
