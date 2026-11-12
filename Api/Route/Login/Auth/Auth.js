const jwt = require("jsonwebtoken");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const { issueSession } = require("../Login/Login");
const { hashPassword } = require("../../../Utils/Security");

/**
 * Sign-in like Slack:
 *   1. Type your email (or username) → we show the account(s) it belongs to, then ask for the password.
 *   2. Or "Continue with Google / Apple". A first-time Google/Apple user chooses Personal or Business and
 *      gets a new workspace of their own (a personal space, or an empty company they own as Admin).
 *
 * Settings in Api/.env:  GOOGLE_CLIENT_ID, APPLE_SERVICE_ID, APPLE_REDIRECT_URI
 */
const body = (req) => req.body?.data || {};
const fail = (reply, message, extra = {}) => reply.send({ error: "True", message, ...extra });
const SETUP_TTL = "15m";

let jose = null;
const JWKS = {};
const verifyIdToken = async (provider, idToken) => {
    jose = jose || require("jose");
    if (provider === "google") {
        const aud = process.env.GOOGLE_CLIENT_ID;
        if (!aud) throw new Error("Google sign-in isn't set up on the server yet");
        JWKS.google = JWKS.google || jose.createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
        const { payload } = await jose.jwtVerify(idToken, JWKS.google, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: aud });
        if (!payload.email || payload.email_verified === false || payload.email_verified === "false") throw new Error("Your Google email isn't verified");
        return { sub: String(payload.sub), email: String(payload.email).toLowerCase(), name: payload.name || "", picture: payload.picture || "" };
    }
    if (provider === "apple") {
        const aud = process.env.APPLE_SERVICE_ID;
        if (!aud) throw new Error("Apple sign-in isn't set up on the server yet");
        JWKS.apple = JWKS.apple || jose.createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
        const { payload } = await jose.jwtVerify(idToken, JWKS.apple, { issuer: "https://appleid.apple.com", audience: aud });
        const verified = payload.email_verified === true || payload.email_verified === "true";
        return { sub: String(payload.sub), email: payload.email && verified ? String(payload.email).toLowerCase() : "", name: "", picture: "" };
    }
    throw new Error("Unknown sign-in provider");
};

const initials = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
/** What the sign-in screen may show about an account (no email, phone or ids). */
const card = (m) => ({
    workspace_id: m.workspace.id, workspace_name: m.workspace.name, workspace_kind: m.workspace.kind,
    name: m.user.name || m.user.username, initials: initials(m.user.name || m.user.username), username: m.user.username,
    has_password: !!m.user.has_password, active: Number(m.user.status) === 1,
});

/** Public settings the sign-in page needs (no secrets). */
const AuthConfig = async (req, reply) => reply.send({
    error: "False",
    data: {
        google_client_id: process.env.GOOGLE_CLIENT_ID || null,
        apple_service_id: process.env.APPLE_SERVICE_ID || null,
        apple_redirect_uri: process.env.APPLE_REDIRECT_URI || null,
    },
});

/** Step 1: which accounts does this email / username have? */
const LookupAccount = async (req, reply) => {
    try {
        const id = String(body(req).identifier || "").trim();
        if (!id || id.length > 320) return fail(reply, "Enter your email address or username");
        const found = await workspaces.findAccounts(id);
        return reply.send({ error: "False", data: { accounts: found.map(card) } });
    } catch (e) {
        console.error("[Auth] LookupAccount", e);
        return fail(reply, "Could not check that account. Please try again.");
    }
};

const signInAs = async (req, reply, ws, userId, link) => tenant.run(ws, async () => {
    const [user] = await excuteQuery("SELECT * FROM user WHERE id = ? LIMIT 1", [userId]);
    if (!user || Number(user.status) === 2) return fail(reply, "This account was deleted");
    if (Number(user.status) === 0) return fail(reply, "This account is turned off. Ask your workspace Admin.");
    if (link) await workspaces.register(ws, user, link);
    return issueSession(req, reply, ws, user);
});

/**
 * Google / Apple. Either signs in, asks which workspace (email in several), or asks
 * Personal vs Business for someone new (returns a short-lived setup_token).
 */
const SocialLogin = async (req, reply) => {
    try {
        const { provider, id_token, pick_token, workspace_id, name } = body(req);
        let who;
        if (pick_token) {
            try { who = jwt.verify(String(pick_token), process.env.JWT_KEY); } catch { return fail(reply, "That sign-in took too long. Please try again."); }
            if (who.purpose !== "pick") return fail(reply, "Please sign in again");
        } else {
            if (!["google", "apple"].includes(provider) || !id_token) return fail(reply, "Sign-in details are missing");
            try { who = { provider, ...(await verifyIdToken(provider, String(id_token))) }; } catch (e) { return fail(reply, e.message || "Could not verify your sign-in"); }
            if (provider === "apple" && name) who.name = String(name).slice(0, 100);
        }
        const link = who.provider === "apple" ? { apple_sub: who.sub } : { google_sub: who.sub };

        // Already linked to an account
        const linked = await workspaces.findBySocial(who.provider, who.sub);
        if (linked?.workspace && !workspace_id) return signInAs(req, reply, linked.workspace, linked.user_id);

        // Same email as existing accounts — only ones whose email is proven (GBT accounts, or made with Google / Apple),
        // so nobody can pre-register someone else's email and catch their Google sign-in
        const matches = who.email ? (await workspaces.findAccounts(who.email)).filter((m) => Number(m.user.status) !== 2 && m.email_verified) : [];
        const pick = workspace_id ? matches.filter((m) => m.workspace.id === Number(workspace_id)) : matches;
        if (workspace_id && !pick.length && linked?.workspace?.id === Number(workspace_id)) return signInAs(req, reply, linked.workspace, linked.user_id);
        if (pick.length === 1) return signInAs(req, reply, pick[0].workspace, pick[0].user.id, link);
        if (pick.length > 1) {
            const token = jwt.sign({ purpose: "pick", provider: who.provider, sub: who.sub, email: who.email, name: who.name }, process.env.JWT_KEY, { expiresIn: SETUP_TTL });
            return reply.send({ error: "False", code: "choose_workspace", data: { pick_token: token, accounts: pick.map(card) } });
        }

        // New here: Personal or Business?
        const setup = jwt.sign({ purpose: "setup", provider: who.provider, sub: who.sub, email: who.email, name: who.name }, process.env.JWT_KEY, { expiresIn: SETUP_TTL });
        return reply.send({ error: "False", code: "needs_setup", data: { setup_token: setup, email: who.email, name: who.name } });
    } catch (e) {
        console.error("[Auth] SocialLogin", e);
        return fail(reply, "Could not sign you in. Please try again.");
    }
};

/** First Google/Apple sign-in: create a Personal space or a Business workspace. */
const SocialSetup = async (req, reply) => {
    try {
        const { setup_token, kind, workspace_name, name } = body(req);
        let who;
        try { who = jwt.verify(String(setup_token || ""), process.env.JWT_KEY); } catch { return fail(reply, "That sign-in took too long. Please start again."); }
        if (who.purpose !== "setup") return fail(reply, "Please sign in again");
        if (!["personal", "business"].includes(kind)) return fail(reply, "Choose Personal or Business");
        // Signed in meanwhile (double click, second tab)?
        const linked = await workspaces.findBySocial(who.provider, who.sub);
        if (linked?.workspace) return signInAs(req, reply, linked.workspace, linked.user_id);

        const person = String(name || who.name || (who.email || "").split("@")[0] || "New user").trim().slice(0, 100);
        let wsName = String(workspace_name || "").trim().slice(0, 80);
        if (kind === "business" && wsName.length < 2) return fail(reply, "Enter your company or team name");
        if (kind === "personal") wsName = `${person}'s space`;
        const link = who.provider === "apple" ? { apple_sub: who.sub } : { google_sub: who.sub };
        const { workspace, user } = await workspaces.create({ kind, name: wsName, owner: { name: person, email: who.email, link } });
        return signInAs(req, reply, workspace, user.id);
    } catch (e) {
        console.error("[Auth] SocialSetup", e);
        return fail(reply, e.code === "ER_DBACCESS_DENIED_ERROR" || e.code === "ER_SPECIFIC_ACCESS_DENIED_ERROR"
            ? "The server's database user isn't allowed to create workspaces yet. Ask your admin (see DEPLOY.md)."
            : "Could not create your workspace. Please try again.");
    }
};

const EMAIL_RE = /^[^\s@<>(),;:"\\[\]]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** "Create a new workspace" with an email and password (no Google / Apple needed). */
const CreateWorkspace = async (req, reply) => {
    try {
        const { kind = "business", name, email, password, workspace_name } = body(req);
        if (!["personal", "business"].includes(kind)) return fail(reply, "Choose Personal or Business");
        const person = String(name || "").trim().slice(0, 100);
        const mail = String(email || "").trim().toLowerCase();
        const wsName = kind === "personal" ? `${person}'s space` : String(workspace_name || "").trim().slice(0, 80);
        if (person.length < 2) return fail(reply, "Enter your full name");
        if (!EMAIL_RE.test(mail) || mail.length > 254) return fail(reply, "Enter a valid email address");
        if (kind === "business" && wsName.length < 2) return fail(reply, "Enter your company or team name");
        const pw = String(password || "");
        if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return fail(reply, "Use at least 8 characters with letters and numbers");
        if (pw.length > 200) return fail(reply, "That password is too long");
        const { workspace, user } = await workspaces.create({ kind, name: wsName, owner: { name: person, email: mail, passwordHash: await hashPassword(pw) } });
        return signInAs(req, reply, workspace, user.id);
    } catch (e) {
        console.error("[Auth] CreateWorkspace", e);
        return fail(reply, e.code === "ER_DBACCESS_DENIED_ERROR" || e.code === "ER_SPECIFIC_ACCESS_DENIED_ERROR"
            ? "The server's database user isn't allowed to create workspaces yet. Ask your admin (see DEPLOY.md)."
            : "Could not create your workspace. Please try again.");
    }
};

module.exports = { AuthConfig, LookupAccount, SocialLogin, SocialSetup, CreateWorkspace, verifyIdToken };
