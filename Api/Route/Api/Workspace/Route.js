const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const { issueSession } = require("../../Login/Login/Login");

/**
 * The workspace menu's list of workspaces (like Slack): the one you are in, and the ones your account is linked to
 * (an Admin and the workspaces they created). Switching signs this device in to the linked account; no password,
 * because the link was made by the server when that account was created.
 */
const ok = (reply, data, message = "OK") => reply.send({ error: "False", message, data });
const bad = (reply, message) => reply.send({ error: "True", message });
const card = (ws, current = false) => ({ id: ws.id, name: ws.name, kind: ws.kind, categories: ws.categories || [], current });

/** POST /getMyWorkspaces → [{ id, name, kind, categories, current }] */
const GetMyWorkspaces = async (req, reply) => {
    try {
        const ws = req.workspace;
        const me = Number(req.userdata?.id) || 0;
        const list = [card(ws, true)];
        for (const l of await workspaces.linked(ws.id, me)) {
            const [u] = await tenant.run(l.workspace, () => excuteQuery("SELECT id FROM user WHERE id = ? AND IFNULL(status, 1) = 1", [l.user_id]));
            if (u) list.push(card(l.workspace));
        }
        return ok(reply, list);
    } catch (e) {
        console.error("[Workspace] GetMyWorkspaces:", e);
        return bad(reply, "Could not load your workspaces");
    }
};

/** POST /switchWorkspace { workspace_id } → the same answer as signing in, for the linked account there. */
const SwitchWorkspace = async (req, reply) => {
    try {
        const ws = req.workspace;
        const me = Number(req.userdata?.id) || 0;
        const target = Number((req.body?.data || {}).workspace_id) || 0;
        const l = (await workspaces.linked(ws.id, me)).find((x) => x.workspace.id === target);
        if (!l) return bad(reply, "You are not a member of that workspace");
        return await tenant.run(l.workspace, async () => {
            const [user] = await excuteQuery("SELECT * FROM user WHERE id = ? LIMIT 1", [l.user_id]);
            if (!user || Number(user.status) === 2) return bad(reply, "Your account in that workspace was removed");
            if (Number(user.status) === 0) return bad(reply, "Your account in that workspace is turned off");
            return issueSession(req, reply, l.workspace, user);
        });
    } catch (e) {
        console.error("[Workspace] SwitchWorkspace:", e);
        return bad(reply, "Could not open that workspace");
    }
};

function workspaceRoutes(fastify, options, done) {
    fastify.post("/getMyWorkspaces", GetMyWorkspaces);
    fastify.post("/switchWorkspace", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, SwitchWorkspace);
    done();
}

module.exports = workspaceRoutes;
