const jwt = require("jsonwebtoken");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const workspaces = require("../../../Database/workspaces");
const { issueSession } = require("../Login/Login");
const { hashPassword } = require("../../../Utils/Security");
const { authenticate } = require("../../../Middleware/Token");

/** Only a signed-in Admin may create a new workspace (sent with their session headers, like any app request). */
const ADMIN_ONLY = "Only an Admin can create a new workspace. Ask your company's Admin to add you, then sign in.";
const signedInAdmin = async (req) => {
    const { id, token, username } = req.headers || {};
    if (!id || !token) return null;
    const u = await authenticate({ id, token, username }).catch(() => null);
    return u && !u.guest && Number(u.type) === 1 && Number(u.status) !== 2 ? u : null;
};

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

        // Every workspace this Google / Apple account may open: the one it is linked to, plus accounts with the same
        // proven email (GBT accounts, or made with Google / Apple) — so nobody can pre-register someone else's email
        const linked = await workspaces.findBySocial(who.provider, who.sub);
        const matches = who.email ? (await workspaces.findAccounts(who.email)).filter((m) => Number(m.user.status) !== 2 && m.email_verified) : [];
        if (linked?.workspace && !matches.some((m) => m.workspace.id === linked.workspace.id && Number(m.user.id) === Number(linked.user_id))) {
            const [u] = await tenant.run(linked.workspace, () => excuteQuery("SELECT id, username, name, email, status, password FROM user WHERE id = ? AND (status IS NULL OR status <> 2)", [linked.user_id]));
            if (u) matches.unshift({ workspace: linked.workspace, user: { ...u, has_password: !!u.password }, email_verified: true });
        }
        const setupToken = () => jwt.sign({ purpose: "setup", provider: who.provider, sub: who.sub, email: who.email, name: who.name }, process.env.JWT_KEY, { expiresIn: SETUP_TTL });

        // They chose one from the list
        if (workspace_id) {
            const m = matches.find((x) => x.workspace.id === Number(workspace_id));
            if (!m) return fail(reply, "You don't have access to that workspace");
            const isLinked = linked?.workspace?.id === m.workspace.id && Number(linked.user_id) === Number(m.user.id);
            return signInAs(req, reply, m.workspace, m.user.id, isLinked ? null : link);
        }
        // Their workspaces: always show the list (like Slack), with the option to create another one
        if (matches.length) {
            const token = jwt.sign({ purpose: "pick", provider: who.provider, sub: who.sub, email: who.email, name: who.name }, process.env.JWT_KEY, { expiresIn: SETUP_TTL });
            return reply.send({ error: "False", code: "choose_workspace", data: { pick_token: token, setup_token: setupToken(), email: who.email, name: who.name, accounts: matches.map(card) } });
        }

        // Not registered anywhere yet: create a workspace (Personal or Business)
        return reply.send({ error: "False", code: "needs_setup", data: { setup_token: setupToken(), email: who.email, name: who.name } });
    } catch (e) {
        console.error("[Auth] SocialLogin", e);
        return fail(reply, "Could not sign you in. Please try again.");
    }
};

/** First Google/Apple sign-in: create a Personal space or a Business workspace. */
const SocialSetup = async (req, reply) => {
    try {
        if (!(await signedInAdmin(req))) return fail(reply, ADMIN_ONLY, { code: "admin_only" });
        const { setup_token, kind, workspace_name, name } = body(req);
        let who;
        try { who = jwt.verify(String(setup_token || ""), process.env.JWT_KEY); } catch { return fail(reply, "That sign-in took too long. Please start again."); }
        if (who.purpose !== "setup") return fail(reply, "Please sign in again");
        if (!["personal", "business"].includes(kind)) return fail(reply, "Choose Personal or Business");

        const person = String(name || who.name || (who.email || "").split("@")[0] || "New user").trim().slice(0, 100);
        let wsName = String(workspace_name || "").trim().slice(0, 80);
        if (kind === "business" && wsName.length < 2) return fail(reply, "Enter your company or team name");
        if (kind === "personal") wsName = `${person}'s space`;
        // The Google / Apple id stays linked to the account it was first linked to; a further workspace is found by its (proven) email
        const already = await workspaces.findBySocial(who.provider, who.sub);
        const link = already ? { verified: true } : who.provider === "apple" ? { apple_sub: who.sub } : { google_sub: who.sub };
        const { workspace, user } = await workspaces.create({ kind, name: wsName, owner: { name: person, email: who.email, link } });
        return signInAs(req, reply, workspace, user.id);
    } catch (e) {
        console.error("[Auth] SocialSetup", e);
        return fail(reply, e.code === "ER_DBACCESS_DENIED_ERROR" || e.code === "ER_SPECIFIC_ACCESS_DENIED_ERROR"
            ? "The server's database user isn't allowed to create workspaces yet. Ask your admin (see DEPLOY.md)."
            : "Could not create your workspace. Please try again.");
    }
};

/* ---------- Desktop app: Google sign-in happens in the real browser, then is handed to the app ----------
 * Google refuses to show its sign-in window inside desktop apps, so:
 *   1. the app asks for a pairing (desktopAuthStart) and opens the browser at …/#/DesktopSignIn?pair=<id>
 *   2. the person signs in with Google there; the page sends Google's proof here (desktopAuthComplete)
 *   3. the app, which alone holds the pairing's secret, picks the result up (desktopAuthPoll) and signs in
 * Both screens show the same short code, so nobody can be tricked into finishing a sign-in for someone else's app.
 */
const crypto = require("crypto");
const pairs = new Map(); // pair_id → { secret, code, at, who }
const PAIR_TTL = 10 * 60 * 1000;
const sweepPairs = () => { const now = Date.now(); for (const [k, v] of pairs) if (now - v.at > PAIR_TTL) pairs.delete(k); };

const DesktopAuthStart = async (req, reply) => {
    sweepPairs();
    if (pairs.size > 5000) return fail(reply, "Too many sign-ins in progress. Try again in a minute.");
    const id = crypto.randomBytes(16).toString("hex");
    const secret = crypto.randomBytes(24).toString("hex");
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const code = `${Array.from(crypto.randomBytes(3), (b) => letters[b % letters.length]).join("")}-${String(crypto.randomInt(0, 1000)).padStart(3, "0")}`;
    pairs.set(id, { secret, code, at: Date.now(), who: null });
    return reply.send({ error: "False", data: { pair_id: id, secret, code, expires_in: PAIR_TTL / 1000 } });
};

/** The browser page asks which code to show. */
const DesktopAuthInfo = async (req, reply) => {
    sweepPairs();
    const p = pairs.get(String(body(req).pair_id || ""));
    if (!p) return fail(reply, "This sign-in link has expired. Go back to the app and try again.");
    return reply.send({ error: "False", data: { code: p.code, done: !!p.who } });
};

const DesktopAuthComplete = async (req, reply) => {
    try {
        sweepPairs();
        const { pair_id, provider, id_token, name } = body(req);
        const p = pairs.get(String(pair_id || ""));
        if (!p) return fail(reply, "This sign-in link has expired. Go back to the app and try again.");
        if (p.who) return fail(reply, "This sign-in was already used.");
        if (!["google", "apple"].includes(provider) || !id_token) return fail(reply, "Sign-in details are missing");
        let who;
        try { who = { provider, ...(await verifyIdToken(provider, String(id_token))) }; } catch (e) { return fail(reply, e.message || "Could not verify your sign-in"); }
        if (provider === "apple" && name) who.name = String(name).slice(0, 100);
        p.who = who;
        return reply.send({ error: "False", data: { email: who.email, name: who.name } });
    } catch (e) {
        return fail(reply, "Could not finish the sign-in. Please try again.");
    }
};

/** The desktop app waits here. Once the browser step is done it gets a short-lived token to finish with /socialLogin. */
const DesktopAuthPoll = async (req, reply) => {
    sweepPairs();
    const { pair_id, secret } = body(req);
    const p = pairs.get(String(pair_id || ""));
    const a = Buffer.from(String(secret || "")); const b = Buffer.from(p?.secret || "");
    if (!p || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return fail(reply, "This sign-in has expired. Please try again.", { code: "expired" });
    if (!p.who) return reply.send({ error: "False", data: { pending: true } });
    pairs.delete(String(pair_id)); // one use
    const token = jwt.sign({ purpose: "pick", provider: p.who.provider, sub: p.who.sub, email: p.who.email, name: p.who.name }, process.env.JWT_KEY, { expiresIn: SETUP_TTL });
    return reply.send({ error: "False", data: { pick_token: token } });
};

const EMAIL_RE = /^[^\s@<>(),;:"\\[\]]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** "Create a new workspace" with an email and password (no Google / Apple needed). */
const CreateWorkspace = async (req, reply) => {
    try {
        const admin = await signedInAdmin(req);
        if (!admin) return fail(reply, ADMIN_ONLY, { code: "admin_only" });
        const { kind = "business", name, email, password, workspace_name, categories } = body(req);
        if (!["personal", "business"].includes(kind)) return fail(reply, "Choose Personal or Business");
        const cats = workspaces.cleanCategories(categories);
        if (kind === "business" && !cats.length) return fail(reply, "Choose what the workspace is for");
        const person = String(name || "").trim().slice(0, 100);
        const mail = String(email || "").trim().toLowerCase();
        const wsName = kind === "personal" ? `${person}'s space` : String(workspace_name || "").trim().slice(0, 80);
        if (person.length < 2) return fail(reply, "Enter your full name");
        if (!EMAIL_RE.test(mail) || mail.length > 254) return fail(reply, "Enter a valid email address");
        if (kind === "business" && wsName.length < 2) return fail(reply, "Enter your company or team name");
        const pw = String(password || "");
        if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return fail(reply, "Use at least 8 characters with letters and numbers");
        if (pw.length > 200) return fail(reply, "That password is too long");
        const { workspace } = await workspaces.create({ kind, name: wsName, categories: kind === "business" ? cats : [], owner: { name: person, email: mail, passwordHash: await hashPassword(pw) },
            creator: admin.workspace ? { workspace: admin.workspace, user_id: admin.id } : null });
        console.log(`[Auth] workspace ${workspace.id} "${workspace.name}" created by Admin ${admin.username} (workspace ${admin.workspace?.id})`);
        // the Admin stays where they are; the new workspace's owner signs in with the email and password given
        return reply.send({ error: "False", message: "Workspace created", data: { workspace: { id: workspace.id, name: workspace.name, kind: workspace.kind, categories: workspace.categories }, owner_email: mail } });
    } catch (e) {
        console.error("[Auth] CreateWorkspace", e);
        return fail(reply, e.code === "ER_DBACCESS_DENIED_ERROR" || e.code === "ER_SPECIFIC_ACCESS_DENIED_ERROR"
            ? "The server's database user isn't allowed to create workspaces yet. Ask your admin (see DEPLOY.md)."
            : "Could not create your workspace. Please try again.");
    }
};

module.exports = { AuthConfig, LookupAccount, SocialLogin, SocialSetup, CreateWorkspace, verifyIdToken, DesktopAuthStart, DesktopAuthInfo, DesktopAuthComplete, DesktopAuthPoll };
