const { excuteQuery, mainQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");

/**
 * Preferences → Connected accounts: the Google / Apple sign-ins linked to your account in this workspace,
 * and unlinking one. Google sign-in can still find you by a proven email address (your work email, or the
 * Google email an Admin set), so that is shown too.
 */
const mine = async (req) => {
    await workspaces.ensure();
    const ws = tenant.current();
    const [row] = await mainQuery("SELECT google_sub, apple_sub, google_email FROM workspace_accounts WHERE workspace_id = ? AND user_id = ? LIMIT 1", [ws.id, req.userdata.id]);
    const [u] = await excuteQuery("SELECT email, google_email, password FROM user WHERE id = ? LIMIT 1", [req.userdata.id]);
    return { ws, row: row || {}, user: u || {} };
};

/** POST /getMyConnectedAccounts */
const GetMyConnectedAccounts = async (req, reply) => {
    try {
        const { row, user } = await mine(req);
        return reply.send({
            error: "False",
            data: {
                google: { linked: !!row.google_sub },
                apple: { linked: !!row.apple_sub },
                email: user.email || null,
                google_email: user.google_email || row.google_email || null,
                has_password: !!user.password,
            },
        });
    } catch (e) {
        console.error("GetMyConnectedAccounts:", e);
        return reply.code(500).send({ error: "True", message: "Could not load your connected accounts" });
    }
};

/** POST /unlinkMyAccount { provider: 'google' | 'apple' } */
const UnlinkMyAccount = async (req, reply) => {
    try {
        const provider = (req.body?.data || req.body || {}).provider;
        if (!["google", "apple"].includes(provider)) return reply.send({ error: "True", message: "Choose Google or Apple" });
        const { ws, row, user } = await mine(req);
        const col = provider === "apple" ? "apple_sub" : "google_sub";
        if (!row[col]) return reply.send({ error: "True", message: "That account is not linked" });
        const other = provider === "apple" ? row.google_sub : row.apple_sub;
        // Never lock someone out: keep one way to sign in
        if (!user.password && !other) return reply.send({ error: "True", message: "Set a password on your profile first, so you can still sign in" });
        await mainQuery(`UPDATE workspace_accounts SET ${col} = NULL WHERE workspace_id = ? AND user_id = ?`, [ws.id, req.userdata.id]);
        return reply.send({ error: "False" });
    } catch (e) {
        console.error("UnlinkMyAccount:", e);
        return reply.code(500).send({ error: "True", message: "Could not unlink" });
    }
};

module.exports = { GetMyConnectedAccounts, UnlinkMyAccount };
